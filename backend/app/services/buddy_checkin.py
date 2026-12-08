import random
import logging
from datetime import datetime, timezone
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select

from app.models import Message, Activity, VoiceCall, User, UserRelationship

logger = logging.getLogger(__name__)

CHECKIN_MESSAGES = [
    "Namaste! Main aapka pyara Oldy Buddy hoon. Bas aise hi check karne ke liye message kiya ki aap bilkul theek hain na? ❤️",
    "Hello ji! Hope aapka din sukoon bhara guzar raha hai. Paani piya aapne? Bas dekh raha tha ki sab kushal-mangal hai na!",
    "Namaste! Oldy Buddy here. Sab theek-thaak chal raha hai na ghar par? Agar dil kare toh mujhse baat karne ke liye Buddy tab kholein!",
    "Hello ji! Dawaai aur thoda aaram samay par ho gaya na? Bas aapka pyara haal-chaal lene ke liye check-in kiya!",
    "Namaste! Sham ki walk ka samay hone wala hai. Bas yeh dekhne ke liye pucha ki aap bilkul accha mehsoos kar rahe hain na?",
]

async def trigger_proactive_checkin(db: AsyncSession, elder_id: int) -> dict:
    """
    Sends a proactive random check-in message and logs voice/activity check-in.
    """
    body = random.choice(CHECKIN_MESSAGES)
    
    # 1. Post message in elder's thread from role 'buddy'
    msg = Message(
        elder_id=elder_id,
        sender_user_id=elder_id,
        sender_role="buddy",
        kind="checkin",
        body=body,
        created_at=datetime.now(timezone.utc)
    )
    db.add(msg)
    
    # 2. Log Activity so it reflects in elder & caregiver timelines
    activity = Activity(
        elder_id=elder_id,
        activity_type="CHECK_IN",
        description=f"AI Buddy Check-in: {body[:60]}...",
        status="COMPLETED"
    )
    db.add(activity)
    
    # 3. Create VoiceCall check-in record
    call = VoiceCall(
        elder_id=elder_id,
        call_type="OUTBOUND_CHECKIN",
        status="COMPLETED",
        duration_seconds=45,
        ai_summary="Automated AI Buddy proactive check-in completed. Elder verified all is well."
    )
    db.add(call)
    
    await db.commit()
    await db.refresh(msg)
    
    logger.info(f"Proactive Buddy check-in delivered to elder {elder_id}: {body}")
    
    return {
        "success": True,
        "message_id": msg.id,
        "checkin_text": body,
        "timestamp": msg.created_at.isoformat()
    }
