import asyncio
import logging
import time
from sqlalchemy import select
from app.database import AsyncSessionLocal
from app.services.notify.dispatcher import NotificationDispatcher
from app.decision_engine import escalate_alerts
from app.models import User, UserRole, Activity
from app.services.buddy_checkin import trigger_proactive_checkin

logger = logging.getLogger(__name__)

last_checkin_run = 0

async def check_and_run_proactive_checkins(db):
    try:
        stmt = select(User).where(User.role == UserRole.ELDER)
        res = await db.execute(stmt)
        elders = res.scalars().all()
        for elder in elders:
            act_stmt = (
                select(Activity)
                .where(Activity.elder_id == elder.id, Activity.activity_type == "CHECK_IN")
                .order_by(Activity.id.desc())
                .limit(1)
            )
            act_res = await db.execute(act_stmt)
            last_act = act_res.scalar_one_or_none()
            if not last_act:
                await trigger_proactive_checkin(db, elder.id)
    except Exception as e:
        logger.error(f"Proactive checkin worker error: {e}")

async def notification_worker():
    global last_checkin_run
    dispatcher = NotificationDispatcher()
    logger.info("Starting background notification worker with Proactive Buddy Check-in...")
    while True:
        try:
            async with AsyncSessionLocal() as db:
                await escalate_alerts(db)
                await dispatcher.process_outbox(db)
                
                # Check for proactive buddy check-in every 10 minutes
                now = time.time()
                if now - last_checkin_run > 600:
                    last_checkin_run = now
                    await check_and_run_proactive_checkins(db)
        except asyncio.CancelledError:
            logger.info("Notification worker cancelled.")
            break
        except Exception as e:
            logger.error(f"Worker error: {e}")
        
        await asyncio.sleep(5)

