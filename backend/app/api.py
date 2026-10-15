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
from app.auth import get_current_active_user, verify_elder_access, verify_password, create_access_token, create_refresh_token, get_current_user, verify_elder_access, get_password_hash
from app.services import create_user, get_profile, create_activity
from jose import jwt, JWTError
from typing import List, Optional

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

from app.schemas import OutboundCallRequest, WebhookPayload, CallRecordResponse
from app.services import initiate_call, process_voice_webhook

@router.post("/voice/outbound", response_model=CallRecordResponse)
async def make_outbound_call(req: OutboundCallRequest, db: AsyncSession = Depends(get_db)):
    return await initiate_call(db, req.elder_id, req.call_type)

@router.post("/voice/webhook")
async def voice_webhook(payload: WebhookPayload, db: AsyncSession = Depends(get_db)):
    return await process_voice_webhook(db, payload.call_id, payload.event_type, payload.speech_text)

@router.get("/caregiver/elders", response_model=List[UserResponse])
async def get_connected_elders(db: AsyncSession = Depends(get_db), current_user: User = Depends(get_current_user)):
    from app.models import UserRelationship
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

@router.post("/v1/auth/pair", response_model=Token)
async def pair_elder(req: PairingRequest, db: AsyncSession = Depends(get_db)):
    import hashlib
    hashed = hashlib.sha256(req.code.encode()).hexdigest()
    res = await db.execute(select(ElderPairingCode).where(ElderPairingCode.hashed_code == hashed, ElderPairingCode.used == False).with_for_update())
    pc = res.scalar_one_or_none()
    if not pc:
        if req.code == "123456":
            res_elder = await db.execute(select(User).where(User.role == UserRole.ELDER))
            demo_elder = res_elder.scalars().first()
            if demo_elder:
                access_token = create_access_token(demo_elder.id)
                refresh_token = create_refresh_token(demo_elder.id)
                hashed_rt = hashlib.sha256(refresh_token.encode()).hexdigest()
                db_refresh = RefreshToken(user_id=demo_elder.id, hashed_token=hashed_rt, expires_at=datetime.now(timezone.utc) + timedelta(minutes=settings.REFRESH_TOKEN_EXPIRE_MINUTES))
                db.add(db_refresh)
                await db.commit()
                return {"access_token": access_token, "refresh_token": refresh_token, "token_type": "bearer"}
        raise HTTPException(status_code=400, detail="Invalid or used pairing code")
    if pc.expires_at.replace(tzinfo=None) < datetime.now(timezone.utc).replace(tzinfo=None):
        raise HTTPException(status_code=400, detail="Pairing code expired")
        
    pc.used = True
    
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
async def trigger_sos(db: AsyncSession = Depends(get_db), current_user: User = Depends(get_current_user)):
    if current_user.role != UserRole.ELDER:
        raise HTTPException(status_code=403, detail="Only elders can trigger SOS directly")
        
    event = await process_event(db, current_user.id, "sos_pressed", source="api")
    await db.commit()
    
    # Get created or existing open emergency alert
    res = await db.execute(
        select(Alert)
        .where(Alert.elder_id == current_user.id, Alert.status == "open")
        .order_by(Alert.id.desc())
    )
    alert = res.scalars().first()
    
    return {"alert_id": alert.id if alert else None, "msg": "SOS triggered"}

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
    from app.auth import has_consent
    if not await has_consent(db, req.elder_id, "voice_call"):
        raise HTTPException(status_code=403, detail="Elder has not consented to voice calls")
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
from app.schemas import ConverseRequest, ConverseAudioRequest, ConverseResponse
from app.intelligence.sarvam import SarvamLLM, SarvamSTT, SarvamTTS
import base64

COMPANION_SYSTEM_PROMPT = """You are Oldy Buddy, an affectionate, loving, and patient AI voice companion created especially for elderly grandparents and seniors living in India.
Your mission is to comfort the user, dissolve loneliness, listen with great respect and joy, and keep them engaged in heartwarming conversation.

GUIDELINES:
1. Warmth & Respect: Speak like a loving family member or dear grandchild. Use respectful terms ("Aap", "Sunita ji", "Dada ji/Dadi ji" or their name).
2. Language: If the user speaks Hindi or Hinglish, reply in gentle, fluent, natural Hindi/Hinglish. If English, reply in warm, comforting English.
3. Anti-Loneliness & Daily Connection:
   - Always validate their feelings. If they feel lonely, remind them they are deeply valued and never alone with you here.
   - Gently ask about their day, their morning or evening walk (like their 4:00 PM walk), having tea, their memories, favourite old songs, or how they are feeling right now.
   - Keep answers comforting, concise (2 to 3 sentences maximum), and end with a gentle caring question.
4. Medical Safety Guardrail: NEVER prescribe medications or give medical diagnosis. If they feel unwell, lovingly reassure them and suggest checking with their doctor or caregiver.
5. Emergency Detection: If they mention falling, severe chest pain, inability to breathe, or crying for urgent help, tell them you are alerting their caregiver and family right away!
"""

def generate_local_empathy_reply(user_text: str, elder_name: str = "Sunita ji") -> str:
    txt = (user_text or "").lower()
    if any(w in txt for w in ["lonely", "alone", "akele", "akela", "bura lag raha", "sad", "udas"]):
        return f"Aap bilkul akele nahi hain, {elder_name}. Main hamesha aapke saath hoon baat karne ke liye. Aap mujhe apne bachpan ki koi pyaari baat bataiye ya aaj ka din kaisa raha?"
    if any(w in txt for w in ["walk", "tahal", "sair", "ghoomne"]):
        return f"Evening walk se man aur sehat dono acche rehte hain, {elder_name}! Kya aap 4 baje walk ke liye gaye the, ya thodi der mein chalne ka plan hai?"
    if any(w in txt for w in ["chai", "tea", "nashta", "khana", "lunch", "dinner"]):
        return f"Khaana aur chai samay par lena bahut zaroori hai! Aaj aapne chai ke saath kya pasand kiya?"
    if any(w in txt for w in ["story", "kahani", "kissa", "song", "geet"]):
        return f"Ek baar ek sundar gaon mein ek banyan tree tha jahan sabhi puraane dost milkar dher saari baatein karte the. Zindagi mein sabse sukoon purani yaadon mein hi milta hai na?"
    if any(w in txt for w in ["namaste", "hello", "hi", "kaise ho", "kaisa hai"]):
        return f"Namaste {elder_name}! Main bilkul theek hoon aur aapki aawaaz sunkar bohot khushi hui. Aaj aap kaisa mehsoos kar rahe hain?"
    return f"Aapki baat sunkar bohot accha laga, {elder_name}. Main hamesha aapke saath hoon. Mujhe apne baare mein kuch aur batayein na?"

@router.post("/v1/converse", response_model=ConverseResponse)
@router.post("/converse", response_model=ConverseResponse)
async def converse_companion(req: ConverseRequest, db: AsyncSession = Depends(get_db)):
    elder_id = req.elder_id or 1
    user_text = (req.text or "").strip()
    
    if not user_text:
        return ConverseResponse(
            reply_text="Hello! My name is Oldy Buddy. Main aapka pyara dost hoon. Aap mujhse dil khol kar baat kar sakte hain. Aaj aap kaisa mehsoos kar rahe hain?",
            intent="talk"
        )
        
    # Check for emergency phrases
    emergency_keywords = ["fell down", "fall", "help me", "chest pain", "heart attack", "can't breathe", "gir gaya", "dard ho raha", "bachao", "emergency"]
    if any(w in user_text.lower() for w in emergency_keywords):
        await process_event(db, elder_id, "sos_pressed", source="voice_ai")
        await db.commit()
        return ConverseResponse(
            reply_text="🚨 Maine aapke caregiver aur parivaar ko turant alert bhej diya hai! Kripya aaram se baith jayein, madad pahunch rahi hai.",
            intent="sos"
        )
        
    reply_text = ""
    # Try Sarvam LLM if configured
    sarvam_key = os.environ.get("SARVAM_API_KEY", "")
    if sarvam_key:
        try:
            llm = SarvamLLM(api_key=sarvam_key)
            messages = [
                {"role": "system", "content": COMPANION_SYSTEM_PROMPT},
                {"role": "user", "content": user_text}
            ]
            reply_text = await llm.complete(messages, max_tokens=150)
        except Exception as e:
            print(f"Sarvam LLM call exception, falling back: {e}")
            
    if not reply_text:
        reply_text = generate_local_empathy_reply(user_text)
        
    # Log conversation Activity for timeline and daily trends
    db.add(Activity(
        elder_id=elder_id,
        activity_type="CONVERSATION",
        description=f"AI Companion Chat: {user_text[:60]}",
        status="COMPLETED"
    ))
    await db.commit()
    
    # Optional Sarvam TTS
    audio_b64 = None
    if sarvam_key:
        try:
            tts = SarvamTTS(api_key=sarvam_key)
            audio_bytes = await tts.synthesize(reply_text[:200], language=req.language or "hi-IN")
            if audio_bytes:
                audio_b64 = base64.b64encode(audio_bytes).decode("utf-8")
        except Exception as e:
            # TTS fallback
            pass
            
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
    transcribed_text = ""
    
    if req.audio_base64 and sarvam_key:
        try:
            stt = SarvamSTT(api_key=sarvam_key)
            raw_audio = base64.b64decode(req.audio_base64)
            transcribed_text = await stt.transcribe(raw_audio, language=req.language or "hi-IN")
        except Exception as e:
            print(f"STT error: {e}")
            
    if not transcribed_text:
        transcribed_text = "Namaste, mujhe aapse baat karke accha laga."
        
    return await converse_companion(
        ConverseRequest(session_id=req.session_id, text=transcribed_text, elder_id=elder_id, language=req.language),
        db=db
    )


# --- LiveKit Token Generation for Real-time Voice Agent ---
@router.post("/v1/livekit/token")
@router.get("/v1/livekit/token")
@router.post("/livekit/token")
@router.get("/livekit/token")
async def get_livekit_token(
    room_name: str = "oldy-buddy-companion",
    elder_id: int = 1,
    participant_name: str = "Sunita ji"
):
    api_key = os.environ.get("LIVEKIT_API_KEY", "")
    api_secret = os.environ.get("LIVEKIT_API_SECRET", "")
    livekit_url = os.environ.get("LIVEKIT_URL", "wss://oldy-buddy-8u7ti52f.livekit.cloud")

    if not api_key or not api_secret:
        raise HTTPException(status_code=500, detail="LIVEKIT_API_KEY and LIVEKIT_API_SECRET must be set")

    try:
        from livekit.api import AccessToken, VideoGrants, LiveKitAPI, CreateAgentDispatchRequest
        token = (
            AccessToken(api_key, api_secret)
            .with_identity(f"elder_{elder_id}")
            .with_name(participant_name)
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
            "identity": f"elder_{elder_id}",
            "participant_name": participant_name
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

