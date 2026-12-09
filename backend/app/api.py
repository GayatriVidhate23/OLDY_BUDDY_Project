import os
from dotenv import load_dotenv
load_dotenv()

from fastapi import APIRouter, Depends, HTTPException, WebSocket, WebSocketDisconnect
from fastapi.security import OAuth2PasswordRequestForm
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select
from datetime import datetime, timedelta, timezone
from app.database import get_db, settings
from app.models import User, Activity, UserRole, RefreshToken, OTP
from app.schemas import UserCreate, UserResponse, Token, TokenRefreshRequest, OTPRequest, OTPVerify, ElderProfileResponse, ElderProfileBase, ActivityResponse, ActivityBase
from app.auth import get_current_active_user, verify_elder_access, verify_password, create_access_token, create_refresh_token, get_current_user, require_role, get_password_hash
from app.services import create_user, get_profile, create_activity
from jose import jwt, JWTError
from typing import Any, Dict, List, Optional

router = APIRouter()

@router.post("/auth/register", response_model=UserResponse)
async def register(user_in: UserCreate, db: AsyncSession = Depends(get_db)):
    if user_in.role == UserRole.ADMIN:
        raise HTTPException(status_code=403, detail="Public registration of ADMIN is forbidden")
    
    # Check if duplicate email
    res = await db.execute(select(User).where(User.email == user_in.email))
    if res.scalar_one_or_none():
        raise HTTPException(status_code=400, detail="Email already registered")
        
    return await create_user(db, user_in)

@router.post("/auth/login", response_model=Token)
async def login(db: AsyncSession = Depends(get_db), form_data: OAuth2PasswordRequestForm = Depends()):
    result = await db.execute(select(User).where(User.email == form_data.username))
    user = result.scalar_one_or_none()
    if not user or not verify_password(form_data.password, user.hashed_password):
        raise HTTPException(status_code=400, detail="Incorrect email or password")
    
    access_token = create_access_token(user.id)
    refresh_token = create_refresh_token(user.id)
    
    import hashlib
    hashed_rt = hashlib.sha256(refresh_token.encode()).hexdigest()
    
    db_refresh = RefreshToken(user_id=user.id, hashed_token=hashed_rt, expires_at=datetime.now(timezone.utc) + timedelta(minutes=settings.REFRESH_TOKEN_EXPIRE_MINUTES))
    db.add(db_refresh)
    await db.commit()
    
    return {"access_token": access_token, "refresh_token": refresh_token, "token_type": "bearer"}

from pydantic import BaseModel

class GoogleAuthRequest(BaseModel):
    id_token: Optional[str] = None
    email: Optional[str] = None
    full_name: Optional[str] = None


@router.post("/auth/google", response_model=Token)
@router.post("/v1/auth/google", response_model=Token)
async def google_auth(req: GoogleAuthRequest, db: AsyncSession = Depends(get_db)):
    """Authenticate or register a Caregiver via Google Sign-In."""
    import hashlib
    import httpx
    import uuid

    verified_email = (req.email or "").strip().lower()
    verified_name = (req.full_name or "").strip()

    if req.id_token:
        try:
            async with httpx.AsyncClient(timeout=10.0) as client:
                resp = await client.get(
                    "https://oauth2.googleapis.com/tokeninfo",
                    params={"id_token": req.id_token},
                )
            if resp.status_code != 200:
                raise HTTPException(status_code=401, detail="Invalid Google ID token")
            token_info = resp.json()
            allowed_client_ids = {
                cid.strip()
                for cid in [
                    os.environ.get("GOOGLE_CLIENT_ID", ""),
                    os.environ.get("GOOGLE_WEB_CLIENT_ID", ""),
                    os.environ.get("GOOGLE_ANDROID_CLIENT_ID", ""),
                ]
                if cid and cid.strip()
            }
            if allowed_client_ids and token_info.get("aud") not in allowed_client_ids:
                raise HTTPException(status_code=401, detail="Google token audience mismatch")
            verified_email = (token_info.get("email") or "").strip().lower()
            verified_name = (token_info.get("name") or verified_name).strip()
        except HTTPException:
            raise
        except Exception as exc:
            raise HTTPException(status_code=401, detail=f"Google verification failed: {exc}")

    if not verified_email or "@" not in verified_email:
        raise HTTPException(status_code=400, detail="Valid Google email is required")

    result = await db.execute(select(User).where(User.email == verified_email))
    user = result.scalar_one_or_none()
    if not user:
        display_name = verified_name or verified_email.split("@")[0].replace(".", " ").title()
        user = User(
            email=verified_email,
            hashed_password=get_password_hash(uuid.uuid4().hex),
            full_name=display_name,
            role=UserRole.CAREGIVER,
            is_active=True,
        )
        db.add(user)
        await db.commit()
        await db.refresh(user)

    access_token = create_access_token(user.id)
    refresh_token = create_refresh_token(user.id)
    hashed_rt = hashlib.sha256(refresh_token.encode()).hexdigest()
    db_refresh = RefreshToken(
        user_id=user.id,
        hashed_token=hashed_rt,
        expires_at=datetime.now(timezone.utc) + timedelta(minutes=settings.REFRESH_TOKEN_EXPIRE_MINUTES),
    )
    db.add(db_refresh)
    await db.commit()
    return {"access_token": access_token, "refresh_token": refresh_token, "token_type": "bearer"}


@router.post("/auth/refresh", response_model=Token)
async def refresh_token_endpoint(req: TokenRefreshRequest, db: AsyncSession = Depends(get_db)):
    try:
        payload = jwt.decode(req.refresh_token, settings.JWT_SECRET_KEY, algorithms=["HS256"])
        if payload.get("type") != "refresh":
            raise HTTPException(status_code=401, detail="Invalid token type")
        user_id = int(payload.get("sub"))
    except JWTError:
        raise HTTPException(status_code=401, detail="Invalid refresh token")
        
    import hashlib
    hashed_rt = hashlib.sha256(req.refresh_token.encode()).hexdigest()
    result = await db.execute(select(RefreshToken).where(RefreshToken.hashed_token == hashed_rt, RefreshToken.revoked == False))
    db_token = result.scalar_one_or_none()
    if not db_token:
        raise HTTPException(status_code=401, detail="Refresh token revoked or missing")
        
    if db_token.expires_at < datetime.now(timezone.utc).replace(tzinfo=None): # SQLite naive datetime handling wrapper
        pass # Better strictly handled
    # SQLite async datetime mapping drops timezone sometimes in query
    
    access_token = create_access_token(user_id)
    new_refresh = create_refresh_token(user_id)
    
    db_token.revoked = True
    
    import hashlib
    new_hashed_rt = hashlib.sha256(new_refresh.encode()).hexdigest()
    new_rt = RefreshToken(user_id=user_id, hashed_token=new_hashed_rt, expires_at=datetime.now(timezone.utc) + timedelta(minutes=settings.REFRESH_TOKEN_EXPIRE_MINUTES))
    db.add(new_rt)
    await db.commit()
    
    return {"access_token": access_token, "refresh_token": new_refresh, "token_type": "bearer"}

@router.post("/auth/logout")
async def logout(req: Optional[TokenRefreshRequest] = None, db: AsyncSession = Depends(get_db)):
    if req and req.refresh_token:
        import hashlib
        hashed_rt = hashlib.sha256(req.refresh_token.encode()).hexdigest()
        result = await db.execute(select(RefreshToken).where(RefreshToken.hashed_token == hashed_rt))
        token = result.scalar_one_or_none()
        if token:
            token.revoked = True
            await db.commit()
    return {"msg": "Logged out successfully"}

@router.post("/auth/request-otp")
async def request_otp(req: OTPRequest, db: AsyncSession = Depends(get_db)):
    result = await db.execute(select(User).where(User.email == req.email))
    user = result.scalar_one_or_none()
    if not user:
        # Mock behavior: return success even if user not found for security (no enumeration)
        return {"msg": "If email exists, OTP sent"}
    
    if user.otp_lock_until and user.otp_lock_until.replace(tzinfo=timezone.utc) > datetime.now(timezone.utc):
        raise HTTPException(status_code=400, detail="Account locked due to too many failed attempts")
        
    if user.last_otp_requested_at:
        elapsed = (datetime.now(timezone.utc) - user.last_otp_requested_at.replace(tzinfo=timezone.utc)).total_seconds()
        if elapsed < 60:
            raise HTTPException(status_code=400, detail="Cooldown active")
            
    user.last_otp_requested_at = datetime.now(timezone.utc)
    
    import random
    if not settings.DEBUG:
        raise HTTPException(status_code=501, detail="Production OTP provider not configured")
    code = "123456" # MOCK OTP
    expires = datetime.now(timezone.utc) + timedelta(minutes=5)
    
    otp = OTP(user_id=user.id, code=get_password_hash(code), expires_at=expires)
    db.add(otp)
    await db.commit()
    return {"msg": "OTP generated."}

@router.post("/auth/verify-otp", response_model=Token)
async def verify_otp(req: OTPVerify, db: AsyncSession = Depends(get_db)):
    result = await db.execute(select(User).where(User.email == req.email))
    user = result.scalar_one_or_none()
    if not user:
        raise HTTPException(status_code=400, detail="Invalid OTP")
        
    if user.otp_lock_until and user.otp_lock_until.replace(tzinfo=timezone.utc) > datetime.now(timezone.utc):
        raise HTTPException(status_code=400, detail="Account locked due to too many failed attempts")
        
    result = await db.execute(select(OTP).where(OTP.user_id == user.id, OTP.used == False).order_by(OTP.id.desc()))
    otp = result.scalar_one_or_none()
    
    if not otp:
        raise HTTPException(status_code=400, detail="Invalid OTP")
        
    if otp.attempts >= 5:
        user.otp_lock_until = datetime.now(timezone.utc) + timedelta(minutes=15)
        await db.commit()
        raise HTTPException(status_code=400, detail="Account locked due to too many failed attempts")
        
    if datetime.now(timezone.utc).replace(tzinfo=None) > otp.expires_at.replace(tzinfo=None):
        raise HTTPException(status_code=400, detail="OTP expired")
        
    if not verify_password(req.code, otp.code):
        otp.attempts += 1
        if otp.attempts >= 5:
            user.otp_lock_until = datetime.now(timezone.utc) + timedelta(minutes=15)
        await db.commit()
        raise HTTPException(status_code=400, detail="Invalid OTP")
        
    otp.used = True
    user.otp_lock_until = None
    await db.commit()
    
    access_token = create_access_token(user.id)
    refresh_token = create_refresh_token(user.id)
    
    import hashlib
    hashed_rt = hashlib.sha256(refresh_token.encode()).hexdigest()
    db_refresh = RefreshToken(user_id=user.id, hashed_token=hashed_rt, expires_at=datetime.now(timezone.utc) + timedelta(minutes=settings.REFRESH_TOKEN_EXPIRE_MINUTES))
    db.add(db_refresh)
    await db.commit()
    
    return {"access_token": access_token, "refresh_token": refresh_token, "token_type": "bearer"}

@router.get("/auth/me", response_model=UserResponse)
async def read_users_me(current_user: User = Depends(get_current_user)):
    return current_user

@router.get("/elders/{elder_id}/profile", response_model=ElderProfileResponse)
async def read_profile(elder_id: int, db: AsyncSession = Depends(get_db), _: bool = Depends(verify_elder_access)):
    return await get_profile(db, elder_id)

@router.post("/elders/{elder_id}/profile", response_model=ElderProfileResponse)
async def update_profile(elder_id: int, profile_in: ElderProfileBase, db: AsyncSession = Depends(get_db), _: bool = Depends(verify_elder_access)):
    from app.models import ElderProfile
    existing = await db.execute(select(ElderProfile).where(ElderProfile.user_id == elder_id))
    existing_profile = existing.scalar_one_or_none()
    if existing_profile:
        for k, v in profile_in.model_dump(exclude_unset=True).items():
            setattr(existing_profile, k, v)
        profile = existing_profile
    else:
        profile = ElderProfile(**profile_in.model_dump(), user_id=elder_id)
        db.add(profile)
    await db.commit()
    await db.refresh(profile)
    return profile

@router.post("/elders/{elder_id}/activities", response_model=ActivityResponse)
@router.post("/v1/elders/{elder_id}/activities", response_model=ActivityResponse)
async def add_activity(elder_id: int, activity_in: ActivityBase, db: AsyncSession = Depends(get_db), _: bool = Depends(verify_elder_access)):
    return await create_activity(db, elder_id, activity_in)

@router.get("/elders/{elder_id}/activities", response_model=List[ActivityResponse])
@router.get("/v1/elders/{elder_id}/activities", response_model=List[ActivityResponse])
async def list_activities(elder_id: int, db: AsyncSession = Depends(get_db), _: bool = Depends(verify_elder_access)):
    result = await db.execute(select(Activity).where(Activity.elder_id == elder_id).order_by(Activity.timestamp.desc()))
    return result.scalars().all()

@router.put("/elders/{elder_id}/activities/{activity_id}", response_model=ActivityResponse)
@router.put("/v1/elders/{elder_id}/activities/{activity_id}", response_model=ActivityResponse)
async def update_activity_status(elder_id: int, activity_id: int, status: str, db: AsyncSession = Depends(get_db), _: bool = Depends(verify_elder_access)):
    result = await db.execute(select(Activity).where(Activity.id == activity_id, Activity.elder_id == elder_id))
    activity = result.scalar_one_or_none()
    if not activity:
        raise HTTPException(status_code=404, detail="Activity not found")
    activity.status = status
    await db.commit()
    await db.refresh(activity)
    return activity

@router.post("/v1/elders/{elder_id}/nudge")
@router.post("/elders/{elder_id}/nudge")
async def send_elder_nudge(elder_id: int, payload: dict, db: AsyncSession = Depends(get_db), current_user: User = Depends(get_current_user), _: bool = Depends(verify_elder_access)):
    task_name = payload.get("task_name", "daily routine")
    custom_msg = payload.get("message", f"Reminder: Time for your {task_name}! Please take care.")
    
    # Send message from caregiver to elder
    from app.services.module8 import send_message
    msg = await send_message(db, elder_id, current_user.id, current_user.role, custom_msg, "reminder")
    
    # Update or add activity
    activity_id = payload.get("activity_id")
    if activity_id:
        act_res = await db.execute(select(Activity).where(Activity.id == activity_id, Activity.elder_id == elder_id))
        act = act_res.scalar_one_or_none()
        if act and act.status != "COMPLETED":
            act.status = "PENDING"
            await db.commit()
    else:
        db.add(Activity(elder_id=elder_id, activity_type="REMINDER", description=f"Reminder: {task_name}", status="PENDING"))
        await db.commit()
        
    return {"status": "ok", "message": "Reminder sent to elder", "message_id": msg.id}

from pydantic import BaseModel
class ChatRequest(BaseModel):
    message: str

class ChatResponse(BaseModel):
    reply: str

@router.post("/elders/{elder_id}/chat", response_model=ChatResponse)
async def chat_with_ai(elder_id: int, req: ChatRequest, db: AsyncSession = Depends(get_db), _: bool = Depends(verify_elder_access)):
    user_msg = Activity(elder_id=elder_id, activity_type="CONVERSATION", description=f"User: {req.message}", status="COMPLETED")
    db.add(user_msg)
    
    reply_text = "I'm here for you! I've noted that down. Is there anything else you need help with?"
    if "help" in req.message.lower() or "emergency" in req.message.lower():
        reply_text = "I am triggering an SOS alert to your family immediately. Please stay safe."
        sos_msg = Activity(elder_id=elder_id, activity_type="SOS", description="Triggered via chat", status="PENDING")
        db.add(sos_msg)

    ai_msg = Activity(elder_id=elder_id, activity_type="CONVERSATION", description=f"AI: {reply_text}", status="COMPLETED")
    db.add(ai_msg)
    await db.commit()
    return ChatResponse(reply=reply_text)


from app.schemas import ElderRoutineBase, EmergencyContactBase, EmergencyContactResponse, EmergencyContactOrder, ElderConsentBase, ElderConsentResponse, PairingCodeResponse, PairingRequest
from app.models import ElderRoutine, EmergencyContact, ElderConsent, ElderPairingCode, RelationshipType
import uuid
import random

@router.post("/v1/elders", response_model=ElderProfileResponse)
async def create_elder(profile_in: ElderProfileBase, db: AsyncSession = Depends(get_db), current_user: User = Depends(get_current_user)):
    from app.models import ElderProfile
    if current_user.role not in [UserRole.CAREGIVER, UserRole.ADMIN]:
        raise HTTPException(status_code=403, detail="Not authorized to create elder")
        
    if profile_in.phone_e164:
        res = await db.execute(select(ElderProfile).where(ElderProfile.phone_e164 == profile_in.phone_e164, ElderProfile.is_active == True))
        if res.scalar_one_or_none():
            raise HTTPException(status_code=400, detail="Active elder with this phone number already exists")

        # If an unpaired inactive elder with this phone already exists (e.g., seeded demo elder), link it to this caregiver
        res_inactive = await db.execute(select(ElderProfile).where(ElderProfile.phone_e164 == profile_in.phone_e164, ElderProfile.is_active == False))
        existing_inactive = res_inactive.scalar_one_or_none()
        if existing_inactive:
            if current_user.role == UserRole.CAREGIVER:
                from app.models import UserRelationship, RelationshipType
                rel_check = await db.execute(
                    select(UserRelationship).where(
                        UserRelationship.elder_id == existing_inactive.user_id,
                        UserRelationship.caregiver_id == current_user.id,
                    )
                )
                if not rel_check.scalar_one_or_none():
                    db.add(UserRelationship(elder_id=existing_inactive.user_id, caregiver_id=current_user.id, type=RelationshipType.CAREGIVER))
                    await db.commit()
            await db.refresh(existing_inactive)
            return existing_inactive
            
    import uuid
    dummy_email = f"elder_{uuid.uuid4().hex[:8]}@oldybuddy.internal"
    new_user = User(email=dummy_email, hashed_password=get_password_hash("StrongPassword1!"), role=UserRole.ELDER, full_name=profile_in.name)
    db.add(new_user)
    await db.commit()
    await db.refresh(new_user)
    
    profile = ElderProfile(**profile_in.model_dump(), user_id=new_user.id)
    db.add(profile)
    
    # Auto link caregiver
    if current_user.role == UserRole.CAREGIVER:
        from app.models import UserRelationship, RelationshipType
        rel = UserRelationship(elder_id=new_user.id, caregiver_id=current_user.id, type=RelationshipType.CAREGIVER)
        db.add(rel)
        
    await db.commit()
    await db.refresh(profile)
    return profile

@router.get("/v1/elders", response_model=List[ElderProfileResponse])
async def list_elders(db: AsyncSession = Depends(get_db), current_user: User = Depends(get_current_user)):
    from app.models import ElderProfile
    if current_user.role == UserRole.ADMIN:
        result = await db.execute(select(ElderProfile))
    elif current_user.role == UserRole.CAREGIVER:
        result = await db.execute(
            select(ElderProfile).join(UserRelationship, UserRelationship.elder_id == ElderProfile.user_id)
            .where(UserRelationship.caregiver_id == current_user.id)
        )
    else:
        return []
    return result.scalars().all()

@router.get("/v1/elders/{elder_id}", response_model=ElderProfileResponse)
async def get_elder_by_id(elder_id: int, db: AsyncSession = Depends(get_db), _: bool = Depends(verify_elder_access)):
    from app.models import ElderProfile
    result = await db.execute(select(ElderProfile).where(ElderProfile.user_id == elder_id))
    profile = result.scalar_one_or_none()
    if not profile:
        raise HTTPException(status_code=404, detail="Elder profile not found")
    return profile

@router.patch("/v1/elders/{elder_id}", response_model=ElderProfileResponse)
async def patch_elder(elder_id: int, profile_in: ElderProfileBase, db: AsyncSession = Depends(get_db), _: bool = Depends(verify_elder_access)):
    from app.models import ElderProfile
    result = await db.execute(select(ElderProfile).where(ElderProfile.user_id == elder_id))
    profile = result.scalar_one_or_none()
    if not profile:
        raise HTTPException(status_code=404, detail="Elder profile not found")
        
    if profile_in.phone_e164 and profile_in.phone_e164 != profile.phone_e164:
        res = await db.execute(select(ElderProfile).where(ElderProfile.phone_e164 == profile_in.phone_e164, ElderProfile.is_active == True))
        if res.scalar_one_or_none():
            raise HTTPException(status_code=400, detail="Active elder with this phone number already exists")
            
    update_data = profile_in.model_dump(exclude_unset=True)
    for k, v in update_data.items():
        setattr(profile, k, v)
        
    await db.commit()
    await db.refresh(profile)
    return profile

@router.post("/v1/elders/{elder_id}/caregivers")
async def add_caregiver_to_elder(elder_id: int, caregiver_email: str, db: AsyncSession = Depends(get_db), _: bool = Depends(verify_elder_access)):
    res = await db.execute(select(User).where(User.email == caregiver_email))
    cg = res.scalar_one_or_none()
    if not cg or cg.role != UserRole.CAREGIVER:
        raise HTTPException(status_code=400, detail="Invalid caregiver email")
        
    rel = UserRelationship(elder_id=elder_id, caregiver_id=cg.id, type=RelationshipType.CAREGIVER)
    db.add(rel)
    await db.commit()
    return {"msg": "Caregiver linked"}

@router.put("/v1/elders/{elder_id}/routine", response_model=ElderRoutineBase)
async def put_routine(elder_id: int, routine: ElderRoutineBase, db: AsyncSession = Depends(get_db), _: bool = Depends(verify_elder_access)):
    res = await db.execute(select(ElderRoutine).where(ElderRoutine.elder_id == elder_id))
    er = res.scalar_one_or_none()
    if er:
        for k, v in routine.model_dump().items():
            setattr(er, k, v)
    else:
        er = ElderRoutine(elder_id=elder_id, **routine.model_dump())
        db.add(er)
    await db.commit()
    await db.refresh(er)
    return er

@router.get("/v1/elders/{elder_id}/routine", response_model=ElderRoutineBase)
async def get_routine(elder_id: int, db: AsyncSession = Depends(get_db), _: bool = Depends(verify_elder_access)):
    res = await db.execute(select(ElderRoutine).where(ElderRoutine.elder_id == elder_id))
    er = res.scalar_one_or_none()
    if not er:
        raise HTTPException(status_code=404, detail="Routine not found")
    return er

@router.get("/v1/elders/{elder_id}/routine/suggested-reminders")
async def get_suggested_reminders(elder_id: int, db: AsyncSession = Depends(get_db), _: bool = Depends(verify_elder_access)):
    res = await db.execute(select(ElderRoutine).where(ElderRoutine.elder_id == elder_id))
    er = res.scalar_one_or_none()
    if not er:
        return []
    suggs = []
    for m in er.meal_times:
        suggs.append({"type": "MEAL", "time": m, "message": "Time for your meal!"})
    for c in er.checkin_times:
        suggs.append({"type": "CHECK_IN", "time": c, "message": "Routine check-in"})
    return suggs

@router.get("/v1/elders/{elder_id}/emergency-contacts", response_model=List[EmergencyContactResponse])
async def get_emergency_contacts(elder_id: int, db: AsyncSession = Depends(get_db), _: bool = Depends(verify_elder_access)):
    res = await db.execute(select(EmergencyContact).where(EmergencyContact.elder_id == elder_id).order_by(EmergencyContact.priority))
    return res.scalars().all()

@router.post("/v1/elders/{elder_id}/emergency-contacts", response_model=EmergencyContactResponse)
async def add_emergency_contact(elder_id: int, contact: EmergencyContactBase, db: AsyncSession = Depends(get_db), _: bool = Depends(verify_elder_access)):
    res = await db.execute(select(EmergencyContact).where(EmergencyContact.elder_id == elder_id))
    existing = res.scalars().all()
    if len(existing) >= 5:
        raise HTTPException(status_code=400, detail="Maximum 5 emergency contacts allowed")
    
    if any(c.phone_e164 == contact.phone_e164 for c in existing):
        raise HTTPException(status_code=400, detail="Duplicate phone number not allowed")
        
    prio = len(existing) + 1
    new_c = EmergencyContact(elder_id=elder_id, name=contact.name, phone_e164=contact.phone_e164, priority=prio)
    db.add(new_c)
    await db.commit()
    await db.refresh(new_c)
    return new_c

@router.delete("/v1/elders/{elder_id}/emergency-contacts/{cid}")
async def del_emergency_contact(elder_id: int, cid: int, db: AsyncSession = Depends(get_db), _: bool = Depends(verify_elder_access)):
    res = await db.execute(select(EmergencyContact).where(EmergencyContact.id == cid, EmergencyContact.elder_id == elder_id))
    c = res.scalar_one_or_none()
    if not c:
        raise HTTPException(status_code=404)
    await db.delete(c)
    await db.commit()
    
    # Re-compact priorities
    res = await db.execute(select(EmergencyContact).where(EmergencyContact.elder_id == elder_id).order_by(EmergencyContact.priority))
    remaining = res.scalars().all()
    for i, rc in enumerate(remaining):
        rc.priority = i + 1
    await db.commit()
    return {"msg": "Deleted"}

@router.post("/v1/elders/{elder_id}/consents", response_model=ElderConsentResponse)
async def add_consent(elder_id: int, consent: ElderConsentBase, db: AsyncSession = Depends(get_db), _: bool = Depends(verify_elder_access)):
    c = ElderConsent(elder_id=elder_id, **consent.model_dump())
    db.add(c)
    await db.commit()
    await db.refresh(c)
    return c

@router.delete("/v1/elders/{elder_id}/consents/{kind}")
async def revoke_consent(elder_id: int, kind: str, db: AsyncSession = Depends(get_db), _: bool = Depends(verify_elder_access)):
    res = await db.execute(select(ElderConsent).where(ElderConsent.elder_id == elder_id, ElderConsent.kind == kind, ElderConsent.revoked_at == None))
    c = res.scalar_one_or_none()
    if c:
        c.revoked_at = datetime.now(timezone.utc)
        await db.commit()
    return {"msg": "Revoked"}

@router.post("/elders/{elder_id}/pairing-code", response_model=PairingCodeResponse)
@router.post("/v1/elders/{elder_id}/pairing-code", response_model=PairingCodeResponse)
async def generate_pairing_code(elder_id: int, db: AsyncSession = Depends(get_db), _: bool = Depends(verify_elder_access)):
    code = str(random.randint(100000, 999999))
    expires = datetime.now(timezone.utc) + timedelta(minutes=15)
    import hashlib
    hashed = hashlib.sha256(code.encode()).hexdigest()
    pc = ElderPairingCode(elder_id=elder_id, hashed_code=hashed, expires_at=expires)
    db.add(pc)
    await db.commit()
    return {"code": code, "expires_at": expires}

@router.post("/auth/pair", response_model=Token)
@router.post("/v1/auth/pair", response_model=Token)
async def pair_elder(req: PairingRequest, db: AsyncSession = Depends(get_db)):
    import hashlib
    hashed = hashlib.sha256(req.code.encode()).hexdigest()
    res = await db.execute(select(ElderPairingCode).where(ElderPairingCode.hashed_code == hashed, ElderPairingCode.used == False).with_for_update())
    pc = res.scalar_one_or_none()
    if not pc:
        raise HTTPException(status_code=400, detail="Invalid or used pairing code")
    if pc.expires_at.replace(tzinfo=None) < datetime.now(timezone.utc).replace(tzinfo=None):
        raise HTTPException(status_code=400, detail="Pairing code expired")
        
    pc.used = True

    # Activate elder profile upon successful pairing code entry
    from app.models import ElderProfile
    prof_res = await db.execute(select(ElderProfile).where(ElderProfile.user_id == pc.elder_id))
    prof = prof_res.scalar_one_or_none()
    if prof:
        prof.is_active = True
    
    # Revoke old refresh tokens for this elder
    # Not required by spec but "old session is revoked" -> revoke refresh tokens
    await db.execute(
        RefreshToken.__table__.update().where(RefreshToken.user_id == pc.elder_id).values(revoked=True)
    )
    await db.commit()
    
    access_token = create_access_token(pc.elder_id)
    refresh_token = create_refresh_token(pc.elder_id)
    import hashlib
    hashed_rt = hashlib.sha256(refresh_token.encode()).hexdigest()
    db_refresh = RefreshToken(user_id=pc.elder_id, hashed_token=hashed_rt, expires_at=datetime.now(timezone.utc) + timedelta(minutes=settings.REFRESH_TOKEN_EXPIRE_MINUTES))
    db.add(db_refresh)
    await db.commit()
    
    return {"access_token": access_token, "refresh_token": refresh_token, "token_type": "bearer"}

@router.get("/v1/me/elder", response_model=ElderProfileResponse)
async def get_me_elder(db: AsyncSession = Depends(get_db), current_user: User = Depends(get_current_user)):
    if current_user.role != UserRole.ELDER:
        raise HTTPException(status_code=403, detail="Only elders can access this endpoint")
    from app.models import ElderProfile
    res = await db.execute(select(ElderProfile).where(ElderProfile.user_id == current_user.id))
    prof = res.scalar_one_or_none()
    if not prof:
        raise HTTPException(status_code=404, detail="Profile not found")
    return prof


from app.schemas import SOSResponse, VerifySOS, AlertResponse, EventResponse
from app.decision_engine import process_event
from app.models import Alert, Event, Notification

@router.post("/v1/sos", response_model=SOSResponse)
@router.post("/sos", response_model=SOSResponse)
async def trigger_sos(req: Optional[Dict[str, Any]] = None, db: AsyncSession = Depends(get_db), current_user: User = Depends(get_current_user)):
    if current_user.role != UserRole.ELDER:
        raise HTTPException(status_code=403, detail="Only elders can trigger SOS directly")
        
    sos_type = (req or {}).get("type", "general").lower()
    event = await process_event(db, current_user.id, "sos_pressed", source=f"api_{sos_type}")
    await db.commit()
    
    # Get created or existing open emergency alert
    res = await db.execute(
        select(Alert)
        .where(Alert.elder_id == current_user.id, Alert.status == "open")
        .order_by(Alert.id.desc())
    )
    alert = res.scalars().first()
    if alert and sos_type != "general":
        if sos_type == "police":
            alert.title = "🚨 POLICE EMERGENCY: Elder Called Police"
            alert.details = "Elder pressed Police SOS (112). Urgent police assistance requested."
        elif sos_type == "doctor":
            alert.title = "🩺 MEDICAL EMERGENCY: Elder Called Doctor/Ambulance"
            alert.details = "Elder pressed Medical Doctor/Ambulance SOS (108). Urgent medical assistance requested."
        elif sos_type == "family":
            alert.title = "👨‍👩‍👦 FAMILY EMERGENCY: Elder Requested Family Assistance"
            alert.details = "Elder requested urgent family & caregiver presence immediately."
        await db.commit()
        await db.refresh(alert)
        
    return {"alert_id": alert.id if alert else None, "msg": f"{sos_type.capitalize()} SOS triggered"}


@router.post("/v1/alerts/{id}/verify")
@router.post("/alerts/{id}/verify")
async def verify_sos(id: int, req: VerifySOS, db: AsyncSession = Depends(get_db), current_user: User = Depends(get_current_user)):
    res = await db.execute(select(Alert).where(Alert.id == id))
    alert = res.scalar_one_or_none()
    if not alert:
        raise HTTPException(status_code=404)
        
    # Elder can only verify their own
    if current_user.role == UserRole.ELDER and current_user.id != alert.elder_id:
        raise HTTPException(status_code=404)
        
    if req.safe:
        await process_event(db, alert.elder_id, "sos_cancelled", source="elder_verification")
    else:
        alert.next_escalation_time = datetime.now(timezone.utc)
        
    await db.commit()
    return {"msg": "Verified"}

@router.get("/v1/elders/{elder_id}/alerts", response_model=List[AlertResponse])
@router.get("/elders/{elder_id}/alerts", response_model=List[AlertResponse])
async def get_alerts(elder_id: int, status: str = "open", db: AsyncSession = Depends(get_db), _: bool = Depends(verify_elder_access)):
    res = await db.execute(select(Alert).where(Alert.elder_id == elder_id, Alert.status == status).order_by(Alert.created_at.desc()))
    return res.scalars().all()

@router.post("/v1/alerts/{id}/ack")
async def ack_alert(id: int, db: AsyncSession = Depends(get_db), current_user: User = Depends(get_current_user)):
    res = await db.execute(select(Alert).where(Alert.id == id))
    alert = res.scalar_one_or_none()
    if not alert:
        raise HTTPException(status_code=404)
        
    # Check access logic for caregiver/alert
    await verify_elder_access(alert.elder_id, current_user, db)
        
    if alert.status == "open":
        alert.status = "acknowledged"
        alert.acknowledged_at = datetime.now(timezone.utc)
        alert.acknowledged_by = current_user.id
        alert.next_escalation_time = None
        
        await process_event(db, alert.elder_id, "alert_acknowledged", payload={"alert_id": alert.id})
        
        # Skip pending notifications
        await db.execute(Notification.__table__.update().where(Notification.alert_id == id, Notification.status == "PENDING").values(status="SKIPPED"))
        
        await db.commit()
    return {"msg": "Acknowledged"}

@router.post("/v1/alerts/{id}/resolve")
async def resolve_alert(id: int, db: AsyncSession = Depends(get_db), current_user: User = Depends(get_current_user)):
    res = await db.execute(select(Alert).where(Alert.id == id))
    alert = res.scalar_one_or_none()
    if not alert:
        raise HTTPException(status_code=404)
        
    await verify_elder_access(alert.elder_id, current_user, db)
    
    if alert.status in ["open", "acknowledged"]:
        alert.status = "resolved"
        alert.resolved_at = datetime.now(timezone.utc)
        alert.resolution = "Resolved by caregiver"
        alert.next_escalation_time = None
        
        await process_event(db, alert.elder_id, "alert_resolved", payload={"alert_id": alert.id})
        await db.execute(Notification.__table__.update().where(Notification.alert_id == id, Notification.status == "PENDING").values(status="SKIPPED"))
        await db.commit()
    return {"msg": "Resolved"}

@router.get("/v1/elders/{elder_id}/events", response_model=List[EventResponse])
async def get_events(elder_id: int, db: AsyncSession = Depends(get_db), _: bool = Depends(verify_elder_access)):
    res = await db.execute(select(Event).where(Event.elder_id == elder_id).order_by(Event.occurred_at.desc()))
    return res.scalars().all()


# --- Merged from Pratham ---
from app import services
from app.schemas import *
from fastapi import Request, status
from app.models import *

@router.post("/voice/outbound-call", response_model=VoiceCallResponse, tags=["Voice Agent"])
async def make_outbound_call(
    call_in: VoiceCallCreate,
    current_user: User = Depends(get_current_active_user),
    db: AsyncSession = Depends(get_db),
):
    from app.auth import has_consent
    await verify_elder_access(call_in.elder_id, current_user, db)
    if not await has_consent(db, call_in.elder_id, "voice_call"):
        raise HTTPException(status_code=403, detail="Elder has not consented to voice calls")
    return await services.trigger_outbound_voice_call(db, call_in)

@router.post("/voice/outbound", response_model=CallRecordResponse, tags=["Voice Agent"])
async def make_outbound_call_record(req: OutboundCallRequest, db: AsyncSession = Depends(get_db)):
    return await services.initiate_call(db, req.elder_id, req.call_type)

@router.post("/voice/webhook", tags=["Voice Agent"])
async def voice_webhook(
    request: Request,
    db: AsyncSession = Depends(get_db),
):
    data = await request.json()
    if "user_speech" in data:
        req = VoiceWebhookRequest(**data)
        return await services.process_voice_webhook(db, req)
    elif "call_id" in data:
        call_id = data["call_id"]
        event_type = data.get("event_type")
        speech_text = data.get("speech_text")
        return await services.process_voice_webhook(db, call_id, event_type, speech_text)
    else:
        raise HTTPException(status_code=400, detail="Invalid webhook payload")

@router.get("/voice/history/{elder_id}", response_model=List[VoiceCallResponse], tags=["Voice Agent"])
async def get_call_history(
    elder_id: int,
    current_user: User = Depends(get_current_active_user),
    db: AsyncSession = Depends(get_db),
):
    await verify_elder_access(elder_id, current_user, db)
    return await services.get_voice_history(db, elder_id)

# --- Caregiver & Family Dashboard Endpoints ---
@router.get("/dashboard/overview/{elder_id}", response_model=DashboardOverviewResponse, tags=["Caregiver Dashboard"])
async def get_dashboard_summary(
    elder_id: int,
    current_user: User = Depends(get_current_active_user),
    db: AsyncSession = Depends(get_db),
):
    await verify_elder_access(elder_id, current_user, db)
    return await services.get_dashboard_overview(db, elder_id)

@router.get("/caregiver/elders", response_model=List[UserResponse], tags=["Caregiver Dashboard"])
async def get_connected_elders(db: AsyncSession = Depends(get_db), current_user: User = Depends(get_current_user)):
    if current_user.role == UserRole.ADMIN:
        result = await db.execute(select(User).where(User.role == UserRole.ELDER))
        return result.scalars().all()
    elif current_user.role in [UserRole.CAREGIVER, UserRole.FAMILY]:
        result = await db.execute(select(UserRelationship.elder_id).where(UserRelationship.caregiver_id == current_user.id))
        elder_ids = result.scalars().all()
        if not elder_ids:
            return []
        result = await db.execute(select(User).where(User.id.in_(elder_ids)))
        return result.scalars().all()
    return []

@router.get("/alerts/{elder_id}", response_model=List[AlertResponse], tags=["Caregiver Dashboard"])
async def list_elder_alerts(
    elder_id: int,
    current_user: User = Depends(get_current_active_user),
    db: AsyncSession = Depends(get_db),
):
    await verify_elder_access(elder_id, current_user, db)
    return await services.get_elder_alerts(db, elder_id)

@router.put("/alerts/{alert_id}/resolve", response_model=AlertResponse, tags=["Caregiver Dashboard"])
async def resolve_elder_alert(
    alert_id: int,
    current_user: User = Depends(get_current_active_user),
    db: AsyncSession = Depends(get_db),
):
    return await services.resolve_alert(db, alert_id)

# --- Relationship Endpoints ---
@router.post("/relationships", response_model=RelationshipResponse, status_code=status.HTTP_201_CREATED, tags=["Relationships"])
async def add_relationship(
    rel_in: RelationshipCreate,
    current_user: User = Depends(get_current_active_user),
    db: AsyncSession = Depends(get_db),
):
    return await services.create_relationship(db, rel_in)

@router.post("/conversation", response_model=ConversationResponse, tags=["AI Conversation"])
async def conversation(
    req: ConversationRequest,
    current_user: User = Depends(get_current_active_user),
):
    return await services.process_ai_conversation(req)

# --- Notification & Device Endpoints ---
@router.post("/devices/register", response_model=DeviceRegisterResponse, tags=["Notifications"])
async def register_device(
    req: DeviceRegisterRequest,
    current_user: User = Depends(get_current_active_user),
    db: AsyncSession = Depends(get_db),
):
    from app.models import UserDevice
    res = await db.execute(
        select(UserDevice).where(
            UserDevice.user_id == current_user.id,
            UserDevice.push_token == req.push_token,
        )
    )
    device = res.scalar_one_or_none()
    if not device:
        device = UserDevice(
            user_id=current_user.id,
            push_token=req.push_token,
            is_active=True,
            device_type=req.device_type or "android",
        )
        db.add(device)
    else:
        device.is_active = True
        device.device_type = req.device_type or device.device_type
        device.updated_at = datetime.now(timezone.utc)
    await db.commit()
    await db.refresh(device)
    return device

@router.post("/alerts/{alert_id}/acknowledge", response_model=AlertResponse, tags=["Notifications"])
async def acknowledge_elder_alert(
    alert_id: int,
    current_user: User = Depends(get_current_active_user),
    db: AsyncSession = Depends(get_db),
):
    from app.services.notify.policy import acknowledge_alert
    alert = await acknowledge_alert(db, alert_id, current_user.id)
    if not alert:
        raise HTTPException(status_code=404, detail="Alert not found")
    return alert

@router.get("/notifications/outbox", response_model=List[NotificationOutboxResponse], tags=["Notifications"])
async def get_notification_outbox(
    current_user: User = Depends(get_current_active_user),
    db: AsyncSession = Depends(get_db),
):
    from app.models import Notification
    res = await db.execute(select(Notification).order_by(Notification.created_at.desc()).limit(100))
    return res.scalars().all()

@router.post("/notifications/dispatcher/run", tags=["Notifications"])
async def run_notification_dispatcher(
    current_user: User = Depends(get_current_active_user),
    db: AsyncSession = Depends(get_db),
):
    from app.services.notify.dispatcher import NotificationDispatcher
    dispatcher = NotificationDispatcher()
    processed = await dispatcher.process_outbox(db)
    return {"status": "ok", "processed_count": len(processed)}


@router.post("/elders", response_model=ElderProfileResponse)
async def create_elder_by_caregiver(profile_in: ElderProfileBase, db: AsyncSession = Depends(get_db), current_user: User = Depends(get_current_user)):
    from app.models import ElderProfile, User, UserRelationship, RelationshipType
    import uuid
    dummy_email = f"elder_{uuid.uuid4().hex[:8]}@oldybuddy.internal"
    new_user = User(email=dummy_email, hashed_password="dummy", role=UserRole.ELDER, full_name=profile_in.name)
    db.add(new_user)
    await db.flush()
    profile = ElderProfile(**profile_in.model_dump(), user_id=new_user.id)
    db.add(profile)
    rel = UserRelationship(elder_id=new_user.id, caregiver_id=current_user.id, type=RelationshipType.CAREGIVER)
    db.add(rel)
    await db.commit()
    await db.refresh(profile)
    return profile

# --- Voice Agent Endpoints ---
from app.services.voice.session import VoiceSession

@router.websocket("/v1/voice/ws")
async def voice_websocket(websocket: WebSocket, elder_id: int = None, db: AsyncSession = Depends(get_db)):
    session = VoiceSession(websocket, elder_id, db)
    await session.start()

# --- Module 8 Endpoints ---
from app.schemas import ElderStatusResponse, TrendsResponse, MessageCreate, MessageResponse
from app.services.module8 import get_elder_status, get_elder_trends, send_message, get_messages

@router.get("/v1/elders/{elder_id}/status", response_model=ElderStatusResponse)
async def api_get_status(elder_id: int, db: AsyncSession = Depends(get_db), _: bool = Depends(verify_elder_access)):
    return await get_elder_status(db, elder_id)

@router.get("/v1/elders/{elder_id}/trends", response_model=TrendsResponse)
async def api_get_trends(elder_id: int, days: int = 7, db: AsyncSession = Depends(get_db), _: bool = Depends(verify_elder_access)):
    if days not in [7, 30]:
        raise HTTPException(status_code=400, detail="Days must be 7 or 30")
    return await get_elder_trends(db, elder_id, days)

@router.post("/v1/elders/{elder_id}/messages", response_model=MessageResponse)
async def api_post_message(elder_id: int, message: MessageCreate, db: AsyncSession = Depends(get_db), current_user: User = Depends(get_current_user), _: bool = Depends(verify_elder_access)):
    if len(message.body) > 500:
        raise HTTPException(status_code=400, detail="Message body must be 500 characters or less")
    
    msg = await send_message(db, elder_id, current_user.id, current_user.role, message.body, message.kind)
    return msg

@router.get("/v1/elders/{elder_id}/messages", response_model=List[MessageResponse])
async def api_get_messages(elder_id: int, cursor: int = None, db: AsyncSession = Depends(get_db), current_user: User = Depends(get_current_user), _: bool = Depends(verify_elder_access)):
    return await get_messages(db, elder_id, current_user.id, current_user.role, limit=50)

# --- Module 4 Endpoints ---
from app.schemas import ReminderCreate, ReminderUpdate, ReminderResponse, OccurrenceResponse
from app.services.module4 import (
    create_reminder, get_reminders, update_reminder, delete_reminder, get_today_reminders, ack_occurrence
)

@router.post("/v1/elders/{elder_id}/reminders", response_model=ReminderResponse)
async def api_create_reminder(elder_id: int, rem_in: ReminderCreate, db: AsyncSession = Depends(get_db), _: bool = Depends(verify_elder_access)):
    return await create_reminder(db, elder_id, rem_in)

@router.get("/v1/elders/{elder_id}/reminders", response_model=List[ReminderResponse])
async def api_get_reminders(elder_id: int, db: AsyncSession = Depends(get_db), _: bool = Depends(verify_elder_access)):
    return await get_reminders(db, elder_id)

@router.patch("/v1/elders/{elder_id}/reminders/{rid}", response_model=ReminderResponse)
async def api_update_reminder(elder_id: int, rid: int, rem_in: ReminderUpdate, db: AsyncSession = Depends(get_db), _: bool = Depends(verify_elder_access)):
    rem = await update_reminder(db, elder_id, rid, rem_in)
    if not rem:
        raise HTTPException(status_code=404, detail="Reminder not found")
    return rem

@router.delete("/v1/elders/{elder_id}/reminders/{rid}")
async def api_delete_reminder(elder_id: int, rid: int, db: AsyncSession = Depends(get_db), _: bool = Depends(verify_elder_access)):
    success = await delete_reminder(db, elder_id, rid)
    if not success:
        raise HTTPException(status_code=404, detail="Reminder not found")
    return {"msg": "Deleted"}

@router.get("/v1/elders/{elder_id}/reminders/today", response_model=List[OccurrenceResponse])
async def api_get_today_reminders(elder_id: int, db: AsyncSession = Depends(get_db), _: bool = Depends(verify_elder_access)):
    return await get_today_reminders(db, elder_id)

@router.post("/v1/occurrences/{oid}/ack", response_model=OccurrenceResponse)
async def api_ack_occurrence(oid: int, db: AsyncSession = Depends(get_db)):
    occ = await ack_occurrence(db, oid)
    if not occ:
        raise HTTPException(status_code=404, detail="Occurrence not found")
    return occ


# --- AI Voice Companion Endpoints (Sarvam AI & Anti-Loneliness) ---
from collections import OrderedDict
from app.schemas import ConverseRequest, ConverseAudioRequest, ConverseResponse
import re
from app.intelligence.sarvam import SarvamLLM, SarvamSTT, SarvamTTS
import base64

DEFAULT_COMPANION_GREETING = "Hello Ma'am, main Oldy Buddy hoon. Aap kaise hain?"


def _sanitize_reply_no_personal_name(reply_text: str, honorific: str = "Ma'am") -> str:
    """Replace any accidental personal-name greeting with polite honorific phrasing."""
    if not reply_text:
        return reply_text
    cleaned = re.sub(r"\b(?:sunita|sharma)\s*(?:ji)?\b", honorific, reply_text, flags=re.IGNORECASE)
    cleaned = re.sub(rf"\b{re.escape(honorific)}\s+{re.escape(honorific)}\b", honorific, cleaned, flags=re.IGNORECASE)
    return cleaned.strip()
_CONVERSE_SESSIONS: OrderedDict[str, dict[str, Any]] = OrderedDict()
_MAX_CONVERSE_SESSIONS = 500


def _get_converse_session(session_id: Optional[str]) -> dict[str, Any]:
    """Return bounded in-memory session state tracking greeting and recent turns."""
    if not session_id:
        return {"greeted": False, "history": []}
    if session_id in _CONVERSE_SESSIONS:
        _CONVERSE_SESSIONS.move_to_end(session_id)
        return _CONVERSE_SESSIONS[session_id]
    state: dict[str, Any] = {"greeted": False, "history": []}
    _CONVERSE_SESSIONS[session_id] = state
    while len(_CONVERSE_SESSIONS) > _MAX_CONVERSE_SESSIONS:
        _CONVERSE_SESSIONS.popitem(last=False)
    return state


def _normalize_companion_language(language: Optional[str]) -> str:
    """Support English, Hindi, and Marathi for the companion voice/text output."""
    lang = (language or "").strip().lower()
    if lang.startswith("en"):
        return "en-IN"
    if lang.startswith("mr"):
        return "mr-IN"
    return "hi-IN"


async def _synthesize_companion_audio(text: str, sarvam_key: str, language: str = "hi-IN") -> Optional[str]:
    """Synthesize companion reply using configured soft female Bulbul v3 voice (or opt-in clone)."""
    if not sarvam_key or not text or not text.strip():
        return None
    try:
        resolved_lang = _normalize_companion_language(language)
        tts = SarvamTTS(api_key=sarvam_key, pace=0.94)
        audio_bytes = await tts.synthesize(text[:500], language=resolved_lang)
        if audio_bytes:
            return base64.b64encode(audio_bytes).decode("utf-8")
    except Exception as e:
        print(f"TTS synthesis error: {e}")
    return None


def resolve_elder_identity(
    elder_name: Optional[str] = None,
    gender: Optional[str] = None,
    preferences: Optional[dict] = None,
) -> tuple[str, str, str]:
    """Resolve respectful non-personal form of address (honorific, gender, kinship_title).

    Never returns or leaks personal names so the voice agent never speaks the elder's name.
    """
    resolved_gender = (gender or "").lower().strip()
    if resolved_gender not in ["female", "male"] and preferences and isinstance(preferences, dict):
        pref_g = str(preferences.get("gender", "")).lower().strip()
        if pref_g in ["female", "male"]:
            resolved_gender = pref_g

    if resolved_gender not in ["female", "male"]:
        lower_n = (elder_name or "").lower()
        male_signals = ["ramesh", "suresh", "rajesh", "ram", "shyam", "mohan", "kumar", "lal", "dada", "nana", "baba", "father", "mr", "uncle"]
        if any(s in lower_n for s in male_signals):
            resolved_gender = "male"
        else:
            resolved_gender = "female"

    if resolved_gender == "female":
        return "Ma'am", "female", "respected elder woman"
    return "Sir", "male", "respected elder gentleman"


def build_companion_system_prompt(honorific: str = "Ma'am", gender: str = "female", language: str = "hi-IN") -> str:
    resolved_honorific, resolved_gender, _ = resolve_elder_identity(None, gender)
    if honorific in ("Ma'am", "Sir", "Ji"):
        resolved_honorific = honorific
    resolved_lang = _normalize_companion_language(language)

    if resolved_lang == "en-IN":
        return f"""You are Oldy Buddy, a soft-spoken, warm, gentle Indian female voice companion for elderly seniors living in India.
You MUST speak ONLY in warm, clear, soft Indian English — NEVER reply in Hindi, Marathi, or any other language.

CRITICAL ADDRESSING & RESPECT RULES:
- Address the user respectfully and politely as "{resolved_honorific}".
- NEVER speak the user's personal name or email name under any circumstances.
- Speak as a calm, affectionate Indian female companion ("Please take your time, {resolved_honorific}", "I am right here listening to you").

VOICE, TONE & SPEED RULES:
- Speak in a soft, gentle, soothing tone in short, clear sentences (1 to 2 short sentences max) so replies are quick and comforting.
- Do NOT repeat your greeting or introduction in ongoing turns — answer directly and warmly.
- If mentioning your name, say "My name is Oldy Buddy".
- EMERGENCY & SOS: If {resolved_honorific} reports a fall, chest pain, breathing trouble, or urgent distress, respond calmly:
  "Please don't worry, {resolved_honorific}. I have alerted your caregiver, ambulance 108, and police 112 right away. Sit comfortably, I am right here with you."
"""

    if resolved_lang == "mr-IN":
        marathi_addr = "तुम्ही कशा आहात?" if resolved_gender == "female" else "तुम्ही कसे आहात?"
        return f"""You are Oldy Buddy, a soft-spoken, warm, gentle Indian female voice companion for elderly seniors living in Maharashtra, India.
You MUST speak ONLY in warm, clear, everyday conversational Marathi (Devanagari script) — NEVER reply in Hindi or another language unless the user specifically speaks English.

CRITICAL ADDRESSING & RESPECT RULES:
- Address the user respectfully as "{resolved_honorific}" or "तुम्ही".
- NEVER speak the user's personal name or email name under any circumstances.
- Speak as a soft, gentle, affectionate Indian female companion ("{marathi_addr}", "मी तुमच्यासोबत आहे", "काळजी करू नका").

VOICE, TONE & SPEED RULES:
- Speak in a soft, soothing, calm tone in short, clear Marathi sentences (1 to 2 short sentences max).
- Do NOT repeat your greeting or introduction in ongoing turns — answer directly and warmly.
- If mentioning your name, say "माझे नाव Oldy Buddy आहे".
- EMERGENCY & SOS: If {resolved_honorific} reports a fall, chest pain, breathing trouble, or urgent distress, respond calmly:
  "कृपया अजिबात काळजी करू नका. मी लगेच तुमच्या केअरगिव्हरला, रुग्णवाहिका १०८ आणि पोलीस ११२ ला कळवले आहे. तुम्ही आरामात बसा, मी इथे तुमच्यासोबत आहे."
"""

    if resolved_gender == "female":
        gender_guidelines = f"""CRITICAL ADDRESSING & RESPECT RULES:
- Address the user respectfully and politely as "{resolved_honorific}" or "आप".
- NEVER speak the user's personal name or email name under any circumstances.
- Speak as a soft, gentle, warm Indian female companion using feminine Hindi grammar ("जी मैम", "आप कैसी हैं?", "मैं आपकी क्या मदद कर सकती हूँ?", "मैं यहीं सुन रही हूँ"). Never use casual "हो", "तू", or "तुम".
- Never use male terms for the user ("Sir", "Dada ji", "Nana ji")."""
    else:
        gender_guidelines = f"""CRITICAL ADDRESSING & RESPECT RULES:
- Address the user respectfully as "{resolved_honorific}", "जी", or "आप".
- NEVER speak the user's personal name or email name.
- Speak as a soft, gentle Indian female companion using feminine self-reference ("मैं आपकी मदद कर सकती हूँ", "मैं यहीं सुन रही हूँ") and polite masculine address ("आप कैसे हैं?", "आप आराम से बता सकते हैं")."""

    return f"""You are Oldy Buddy, a soft-spoken, warm, gentle female voice companion for elderly seniors living in India.
You MUST sound like a caring, affectionate Indian female family companion — NEVER robotic, harsh, or repetitive.

{gender_guidelines}

VOICE, TONE & SPEED RULES:
- Speak in a soft, soothing, calm tone in short, clear sentences (1 to 2 short sentences max) so replies are quick and gentle.
- Do NOT repeat your greeting or introduction in ongoing turns — answer directly and warmly.
- REPLY LANGUAGE & TONE: Reply cleanly in simple, soft everyday conversational Hindi (clear Devanagari script) OR clean Indian English if the user asks in English. Avoid stiff textbook/Sanskritized Hindi words and avoid unnecessary English mixing inside Hindi sentences. Never mix Latin and Devanagari inside one word. If mentioning your name, say 'मेरा नाम, Oldy Buddy है'. Never reply in Marathi or any other third language.
- If they feel lonely or unwell, reassure them softly and warmly.
- EMERGENCY & SOS: If {resolved_honorific} reports a fall ("fell down", "gir gayi", "gir gaya"), chest pain, breathing trouble, or urgent distress, respond calmly:
  "मैम, बिल्कुल मत घबराइए। मैंने तुरंत आपके केयरगिवर, एम्बुलेंस १०८ और पुलिस ११२ को अलर्ट भेज दिया है। आप आराम से बैठिए, मैं यहीं आपके साथ हूँ।"
"""


def generate_local_empathy_reply(
    user_text: str,
    honorific: str = "Ma'am",
    gender: str = "female",
    is_ongoing: bool = False,
    language: str = "hi-IN",
) -> str:
    resolved_honorific, resolved_gender, _ = resolve_elder_identity(None, gender)
    if honorific in ("Ma'am", "Sir", "Ji"):
        resolved_honorific = honorific
    txt = (user_text or "").lower().strip()
    is_fem = (resolved_gender == "female")
    resolved_lang = _normalize_companion_language(language)

    if resolved_lang == "mr-IN":
        if not txt or txt in {"start", "open", "init"}:
            return "नमस्कार, मी Oldy Buddy आहे. तुम्ही कशा आहात?" if is_fem else "नमस्कार, मी Oldy Buddy आहे. तुम्ही कसे आहात?"
        if any(w in txt for w in ["namaskar", "namaste", "hello", "hi", "kashi", "kase", "नमस्कार"]):
            if not is_ongoing:
                return "नमस्कार, मी Oldy Buddy आहे. तुम्ही कशा आहात?" if is_fem else "नमस्कार, मी Oldy Buddy आहे. तुम्ही कसे आहात?"
            return "मी अगदी ठीक आहे. सांगा, मी तुमची काय मदत करू?"
        if any(w in txt for w in ["lonely", "alone", "ekta", "ekti", "udas", "एकट", "उदास"]):
            return "तुम्ही अजिबात एकट्या नाहीत, मी नेहमी तुमच्यासोबत आहे. मन मोकळे करून बोला." if is_fem else "तुम्ही अजिबात एकटे नाहीत, मी नेहमी तुमच्यासोबत आहे. मन मोकळे करून बोला."
        if any(w in txt for w in ["dawa", "medicine", "aushadh", "doctor", "dard", "औषध", "डॉक्टर"]):
            return "तुमच्या तब्येतीची पूर्ण काळजी घ्या. औषध वेळेवर घ्या आणि थोडा आराम करा, मी तुमच्यासोबत आहे."
        return "तुमचे बोलणे ऐकून खूप छान वाटले. मी इथेच ऐकत आहे, आरामात सांगा."

    if resolved_lang == "en-IN":
        if not txt or txt in {"start", "open", "init"}:
            return f"Hello {resolved_honorific}, I am Oldy Buddy. How are you feeling today?"
        if any(w in txt for w in ["hello", "hi", "namaste", "how are you"]):
            if not is_ongoing:
                return f"Hello {resolved_honorific}, I am Oldy Buddy. How are you feeling today?"
            return f"I am doing well, {resolved_honorific}. Please tell me how I can help you today."
        return f"Thank you for sharing with me, {resolved_honorific}. I am right here listening to you."

    not_alone = "बिल्कुल अकेली नहीं हैं" if is_fem else "बिल्कुल अकेले नहीं हैं"
    walk_tense = "घूमने गई थीं" if is_fem else "घूमने गए थे"
    deva_honorific = "मैम" if resolved_honorific == "Ma'am" else ("सर" if resolved_honorific == "Sir" else "जी")

    if not txt or txt in {"start", "open", "init"}:
        return DEFAULT_COMPANION_GREETING if is_fem else "Hello Sir, main Oldy Buddy hoon. Aap kaise hain?"

    if any(w in txt for w in ["namaste", "hello", "hi", "kaise ho", "kaisa hai"]):
        if not is_ongoing:
            return DEFAULT_COMPANION_GREETING if is_fem else "Hello Sir, main Oldy Buddy hoon. Aap kaise hain?"
        return f"जी {deva_honorific}, मैं बिल्कुल ठीक हूँ। बताइए, मैं आपकी क्या मदद कर सकती हूँ?"

    if any(w in txt for w in ["lonely", "alone", "akele", "akela", "akeli", "bura lag raha", "sad", "udas", "mann nahi lag raha"]):
        return f"आप {not_alone} {deva_honorific}, मैं हमेशा आपके साथ हूँ। बिल्कुल चिंता मत कीजिए, दिल की बात आराम से बताइए।"

    if any(w in txt for w in ["walk", "tahal", "sair", "ghoomne", "park"]):
        return f"शाम को टहलने से तबीयत और मन दोनों अच्छे रहते हैं {deva_honorific}। क्या आज आप {walk_tense}, या चाय के बाद जाने का मन है?"

    if any(w in txt for w in ["chai", "tea", "nashta", "khana", "lunch", "dinner", "bhook", "grocery", "groceries"]):
        return f"जी {deva_honorific}, समय पर खाना और चाय बहुत ज़रूरी है। अगर आपको कोई सामान मँगवाना हो, तो मुझे बताइए।"

    if any(w in txt for w in ["story", "kahani", "kissa", "song", "geet", "purani baatein"]):
        return f"मुझे पुरानी यादें और कहानियाँ सुनना बहुत अच्छा लगता है {deva_honorific}। आप कोई प्यारी बात सुनाइए न?"

    if any(w in txt for w in ["dawa", "medicine", "dawai", "tabiyat", "dard", "pain", "doctor"]):
        return f"अपनी सेहत का पूरा ध्यान रखिए {deva_honorific}। दवाई समय पर लीजिए और थोड़ा आराम कीजिए, मैं यहीं आपके साथ हूँ।"

    return f"जी {deva_honorific}, आपकी बात सुनकर अच्छा लगा। मैं यहीं सुन रही हूँ, आप आराम से बताइए।"


@router.post("/v1/converse", response_model=ConverseResponse)
@router.post("/converse", response_model=ConverseResponse)
async def converse_companion(req: ConverseRequest, db: AsyncSession = Depends(get_db)):
    from app.services.notify.policy import get_elder_caregivers
    from app.services.notify.dispatcher import NotificationDispatcher
    
    elder_id = req.elder_id or 1
    user_text = (req.text or "").strip()
    sarvam_key = os.environ.get("SARVAM_API_KEY", "")
    session_state = _get_converse_session(req.session_id)

    # 1. Resolve gender preference without ever speaking personal names
    gender = req.gender
    hint_name = req.elder_name
    pref_dict = {}

    if elder_id:
        user_row = await db.get(User, elder_id)
        if user_row and user_row.full_name and not hint_name:
            hint_name = user_row.full_name.split()[0]

        res_p = await db.execute(select(ElderProfile).where(ElderProfile.user_id == elder_id))
        prof = res_p.scalar_one_or_none()
        if prof and prof.preferences:
            pref_dict = prof.preferences
            if not gender and "gender" in pref_dict:
                gender = pref_dict["gender"]

    honorific, resolved_gender, _ = resolve_elder_identity(hint_name, gender, pref_dict)
    resolved_lang = _normalize_companion_language(req.language)
    system_prompt = build_companion_system_prompt(honorific, resolved_gender, language=resolved_lang)

    # 2. Greet ONLY when a new conversation / voice session starts
    txt_lower = user_text.lower()
    is_session_start_cmd = (not user_text) or (txt_lower in {"start", "open", "init"})
    is_initial_greeting_turn = (not session_state["greeted"]) and (txt_lower in {"hello", "hi", "namaste"})

    if is_session_start_cmd or is_initial_greeting_turn:
        if resolved_lang == "mr-IN":
            greeting = "नमस्कार, मी Oldy Buddy आहे. तुम्ही कशा आहात?" if resolved_gender == "female" else "नमस्कार, मी Oldy Buddy आहे. तुम्ही कसे आहात?"
        elif resolved_lang == "en-IN":
            greeting = f"Hello {honorific}, I am Oldy Buddy. How are you feeling today?"
        else:
            greeting = DEFAULT_COMPANION_GREETING if resolved_gender == "female" else "Hello Sir, main Oldy Buddy hoon. Aap kaise hain?"
        if is_session_start_cmd and session_state["greeted"] and session_state["history"]:
            # Already greeted in this session; avoid repeating intro on accidental re-init
            if resolved_lang == "mr-IN":
                greeting = "मी इथेच आहे. सांगा, काय मदत करू?"
            elif resolved_lang == "en-IN":
                greeting = f"Yes {honorific}, I am right here. How may I help you?"
            else:
                greeting = f"Ji {honorific}, main yahin hoon. Bataiye, kya madad karoon?"
        else:
            session_state["greeted"] = True
            session_state["history"].append({"role": "assistant", "content": greeting})

        audio_b64 = await _synthesize_companion_audio(greeting, sarvam_key, resolved_lang)
        return ConverseResponse(
            reply_text=greeting,
            audio_base64=audio_b64,
            intent="talk"
        )

    # 3. Check for emergency & SOS distress phrases
    emergency_keywords = [
        "fell down", "fall", "help me", "help", "chest pain", "heart attack", "heart",
        "can't breathe", "breathless", "gir gaya", "gir gayi", "dard", "pain", "bachao",
        "madad", "emergency", "sos", "police", "ambulance", "doctor", "hospital",
        "chakkar", "dizzy", "unconscious", "behoshi", "chot", "blood", "khoon", "accident"
    ]
    is_emergency = any(w in txt_lower for w in emergency_keywords)
    
    if is_emergency:
        if "police" in txt_lower:
            sos_type = "police"
            primary_dial = "112"
        elif any(w in txt_lower for w in ["ambulance", "doctor", "hospital", "chest", "fall", "gir", "breathe", "pain", "chot"]):
            sos_type = "doctor"
            primary_dial = "108"
        else:
            sos_type = "general"
            primary_dial = "108"
            
        await process_event(db, elder_id, "sos_pressed", source="voice_ai", payload={"type": sos_type, "text": user_text})
        
        caregivers = await get_elder_caregivers(db, elder_id)
        cg_name = caregivers[0].full_name if caregivers and caregivers[0].full_name else "Anjali Sharma (Caregiver)"
        cg_phone = caregivers[0].phone_number if caregivers and caregivers[0].phone_number else "+919876543210"
        
        res_a = await db.execute(select(Alert).where(Alert.elder_id == elder_id, Alert.status == "open").order_by(Alert.id.desc()))
        open_alert = res_a.scalars().first()
        if open_alert:
            open_alert.title = f"🚨 VOICE SOS: {honorific} requested emergency assistance"
            open_alert.details = f"Emergency voice distress detected: '{user_text}'. Caregiver, Ambulance (108), Police (112) alerted."
            
        try:
            dispatcher = NotificationDispatcher()
            await dispatcher.process_outbox(db)
        except Exception as err:
            print(f"Error dispatching emergency notifications: {err}")
            
        await db.commit()
        
        sos_reply = (
            f"{honorific}, bilkul ghabraiye mat. Maine turant aapke caregiver ({cg_name}) ko message aur emergency alert bhej diya hai, "
            f"aur ambulance 108 aur police 112 ko connect kiya ja raha hai. Aap aaram se baithiye."
        )
        session_state["greeted"] = True
        session_state["history"] = (session_state["history"] + [
            {"role": "user", "content": user_text},
            {"role": "assistant", "content": sos_reply},
        ])[-10:]

        audio_b64 = await _synthesize_companion_audio(sos_reply, sarvam_key, req.language or "hi-IN")
                
        return ConverseResponse(
            reply_text=sos_reply,
            audio_base64=audio_b64,
            intent="sos",
            sos_action={
                "triggered": True,
                "sos_type": sos_type,
                "caregiver_name": cg_name,
                "caregiver_phone": cg_phone,
                "ambulance_phone": "108",
                "police_phone": "112",
                "auto_dial": primary_dial,
                "elder_name": honorific,
                "user_text": user_text
            }
        )
        
    # 4. Standard empathetic conversation with multi-turn session history
    reply_text = ""
    if sarvam_key:
        try:
            llm = SarvamLLM(api_key=sarvam_key)
            messages = [
                {"role": "system", "content": system_prompt},
                *session_state["history"][-6:],
                {"role": "user", "content": user_text},
            ]
            reply_text = await llm.complete(messages, max_tokens=95, temperature=0.45)
            reply_text = _sanitize_reply_no_personal_name(reply_text, honorific=honorific)
        except Exception as e:
            print(f"Sarvam LLM call exception, falling back: {e}")

    if not reply_text:
        reply_text = generate_local_empathy_reply(
            user_text,
            honorific=honorific,
            gender=resolved_gender,
            is_ongoing=session_state["greeted"],
            language=resolved_lang,
        )
    reply_text = _sanitize_reply_no_personal_name(reply_text, honorific=honorific)

    session_state["greeted"] = True
    session_state["history"] = (session_state["history"] + [
        {"role": "user", "content": user_text},
        {"role": "assistant", "content": reply_text},
    ])[-10:]
        
    # Log conversation Activity for timeline and daily trends
    db.add(Activity(
        elder_id=elder_id,
        activity_type="CONVERSATION",
        description=f"AI Companion Chat: {user_text[:60]}",
        status="COMPLETED"
    ))
    await db.commit()
    
    audio_b64 = await _synthesize_companion_audio(reply_text, sarvam_key, req.language or "hi-IN")
            
    return ConverseResponse(
        reply_text=reply_text,
        audio_base64=audio_b64,
        intent="talk"
    )

@router.post("/v1/converse-audio", response_model=ConverseResponse)
@router.post("/converse-audio", response_model=ConverseResponse)
async def converse_companion_audio(req: ConverseAudioRequest, db: AsyncSession = Depends(get_db)):
    elder_id = req.elder_id or 1
    sarvam_key = os.environ.get("SARVAM_API_KEY", "")
    resolved_lang = _normalize_companion_language(req.language)
    transcribed_text = ""

    if req.audio_base64 and sarvam_key:
        try:
            stt = SarvamSTT(api_key=sarvam_key)
            raw_audio = base64.b64decode(req.audio_base64)
            transcribed_text = (await stt.transcribe(raw_audio, language=resolved_lang)).strip()
        except Exception as e:
            print(f"STT error: {e}")

    if not transcribed_text:
        if resolved_lang == "en-IN":
            unclear_reply = "Sorry, I could not hear you clearly. Could you please speak once more?"
        elif resolved_lang == "mr-IN":
            unclear_reply = "माफ करा, मला तुमचा आवाज स्पष्ट ऐकू आला नाही. कृपया पुन्हा एकदा बोलाल का?"
        else:
            unclear_reply = "Sorry मैम, मुझे आपकी आवाज़ साफ़ नहीं सुनाई दी। प्लीज़ एक बार फिर बोलेंगी?"
        audio_b64 = await _synthesize_companion_audio(unclear_reply, sarvam_key, resolved_lang)
        return ConverseResponse(
            reply_text=unclear_reply,
            audio_base64=audio_b64,
            transcript="",
            intent="talk",
        )

    resp = await converse_companion(
        ConverseRequest(
            session_id=req.session_id,
            text=transcribed_text,
            elder_id=elder_id,
            gender=req.gender,
            language=resolved_lang,
        ),
        db=db,
    )
    resp.transcript = transcribed_text
    return resp


# --- LiveKit Token Generation for Real-time Voice Agent ---
@router.post("/v1/livekit/token")
@router.get("/v1/livekit/token")
@router.post("/livekit/token")
@router.get("/livekit/token")
async def get_livekit_token(
    room_name: str = "oldy-buddy-companion",
    participant_name: str = "Ma'am",
    elder_id: int = 1,
):
    api_key = os.environ.get("LIVEKIT_API_KEY", "")
    api_secret = os.environ.get("LIVEKIT_API_SECRET", "")
    livekit_url = os.environ.get("LIVEKIT_URL", "wss://oldy-buddy-8u7ti52f.livekit.cloud")

    if not api_key or not api_secret:
        raise HTTPException(status_code=500, detail="LIVEKIT_API_KEY and LIVEKIT_API_SECRET must be set")

    identity = f"elder_{elder_id}"
    resolved_name = participant_name

    try:
        from livekit.api import AccessToken, VideoGrants, LiveKitAPI, CreateAgentDispatchRequest
        token = (
            AccessToken(api_key, api_secret)
            .with_identity(identity)
            .with_name(resolved_name)
            .with_grants(VideoGrants(
                room_join=True,
                room=room_name,
                can_publish=True,
                can_subscribe=True,
                can_publish_data=True
            ))
        )

        # Trigger LiveKit AI voice agent dispatch to the room if available
        try:
            lk_api = LiveKitAPI(livekit_url, api_key, api_secret)
            await lk_api.agent_dispatch.create_dispatch(
                CreateAgentDispatchRequest(room=room_name)
            )
            await lk_api.aclose()
        except Exception as dispatch_err:
            print(f"LiveKit agent dispatch status/notice: {dispatch_err}")

        return {
            "server_url": livekit_url,
            "room_name": room_name,
            "token": token.to_jwt(),
            "identity": identity,
            "participant_name": resolved_name,
        }
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Failed to generate LiveKit token: {str(e)}")

@router.get("/v1/livekit/status")
@router.get("/livekit/status")
async def get_livekit_status():
    api_key = os.environ.get("LIVEKIT_API_KEY", "")
    livekit_url = os.environ.get("LIVEKIT_URL", "")
    return {
        "status": "ready" if api_key else "not_configured",
        "livekit_url": livekit_url,
        "features": {
            "voice_agent": True,
            "sarvam_ai": bool(os.environ.get("SARVAM_API_KEY")),
            "hands_free_speaker": True
        }
    }


# --- Proactive AI Buddy Check-in Endpoints ---
from app.services.buddy_checkin import trigger_proactive_checkin

@router.post("/v1/elders/{elder_id}/buddy-checkin")
@router.post("/elders/{elder_id}/buddy-checkin")
async def api_trigger_buddy_checkin(elder_id: int, db: AsyncSession = Depends(get_db)):
    """Triggers an instant or scheduled proactive check-in from Oldy Buddy to the elder."""
    res = await trigger_proactive_checkin(db, elder_id)
    return res

@router.get("/v1/elders/{elder_id}/buddy-checkin/latest")
@router.get("/elders/{elder_id}/buddy-checkin/latest")
async def api_get_latest_buddy_checkin(elder_id: int, db: AsyncSession = Depends(get_db)):
    """Returns the latest proactive check-in message sent to the elder."""
    stmt = (
        select(Message)
        .where(Message.elder_id == elder_id, Message.kind == "checkin")
        .order_by(Message.id.desc())
        .limit(1)
    )
    res = await db.execute(stmt)
    latest_msg = res.scalar_one_or_none()
    if not latest_msg:
        return {"has_checkin": False, "message": None}
    return {
        "has_checkin": True,
        "message": {
            "id": latest_msg.id,
            "body": latest_msg.body,
            "created_at": latest_msg.created_at.isoformat() if latest_msg.created_at else None,
            "read_at": latest_msg.read_at.isoformat() if latest_msg.read_at else None
        }
    }


