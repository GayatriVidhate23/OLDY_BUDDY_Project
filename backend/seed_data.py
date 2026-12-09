import asyncio
import datetime
from sqlalchemy.ext.asyncio import create_async_engine, AsyncSession, async_sessionmaker
from app.models import Base, User, UserRole, ElderProfile, UserRelationship, RelationshipType, Activity
from app.auth import get_password_hash

DATABASE_URL = "sqlite+aiosqlite:///./test.db"
engine = create_async_engine(DATABASE_URL, echo=False)
AsyncSessionLocal = async_sessionmaker(engine, class_=AsyncSession, expire_on_commit=False)

async def seed():
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)

    async with AsyncSessionLocal() as db:
        from sqlalchemy import select
        res_e = await db.execute(select(User).where(User.email == "sunita@oldybuddy.com"))
        elder = res_e.scalar_one_or_none()
        if not elder:
            elder = User(email="sunita@oldybuddy.com", hashed_password=get_password_hash("elder"), full_name="Sunita Sharma", phone_number="+919876543211", role=UserRole.ELDER)
            db.add(elder)
            await db.commit()
            await db.refresh(elder)
        else:
            elder.phone_number = "+919876543211"

        # Create or update Profile
        res_p = await db.execute(select(ElderProfile).where(ElderProfile.user_id == elder.id))
        profile = res_p.scalar_one_or_none()
        profile_data = {
            "gender": "female",
            "age": 72,
            "location": "Nagpur, Maharashtra",
            "language": "Hindi",
            "routine": {
                "Morning wake-up": "7:00 AM",
                "Breakfast": "8:00 AM",
                "Daily Evening Walk": "4:00 PM",
                "Dinner": "8:00 PM",
                "Sleep": "10:00 PM"
            },
            "medications": [
                "Morning medicine — 8:30 AM",
                "Afternoon medicine — 1:30 PM",
                "Night medicine — 8:30 PM"
            ],
            "appointment": "Tomorrow, 11:00 AM - Doctor",
            "demo_vitals": {
                "Heart Rate": "76 BPM",
                "Blood Pressure": "124/78 mmHg",
                "SpO2": "97%",
                "Temperature": "36.6°C",
                "Steps": "3,842",
                "Sleep": "7h 20m",
                "Water": "5 / 8 glasses"
            }
        }
        if not profile:
            profile = ElderProfile(user_id=elder.id, name="Sunita Sharma", phone_e164="+919876543211", is_active=False, preferences=profile_data, emergency_contact="Anjali Sharma (Daughter) - +919876543210")
            db.add(profile)
        else:
            profile.name = "Sunita Sharma"
            profile.phone_e164 = "+919876543211"
            profile.is_active = False
            profile.preferences = profile_data
            profile.emergency_contact = "Anjali Sharma (Daughter) - +919876543210"

        # Caregiver
        res_c = await db.execute(select(User).where(User.email == "anjali@example.com"))
        caregiver = res_c.scalar_one_or_none()
        if not caregiver:
            caregiver = User(email="anjali@example.com", hashed_password=get_password_hash("pass"), full_name="Anjali Sharma", phone_number="+919876543210", role=UserRole.CAREGIVER)
            db.add(caregiver)
            await db.commit()
            await db.refresh(caregiver)
        else:
            caregiver.phone_number = "+919876543210"
            db.add(caregiver)
            await db.commit()
            await db.refresh(caregiver)

        # Do not pre-link caregiver & elder: pairing must happen via 6-digit pairing code
        await db.execute(
            UserRelationship.__table__.delete().where(
                UserRelationship.elder_id == elder.id,
                UserRelationship.caregiver_id == caregiver.id,
            )
        )
        await db.commit()

        # Add Activities for Timeline and Daily Work Trends
        now = datetime.datetime.now(datetime.timezone.utc)
        
        timeline = [
            ("ACTIVITY", "Night medication acknowledged", "COMPLETED", now - datetime.timedelta(hours=20)),
            ("ROUTINE", "Morning Walk & Yoga — 7:00 AM", "COMPLETED", now - datetime.timedelta(hours=5)),
            ("REMINDER", "Morning medication — 8:30 AM", "COMPLETED", now - datetime.timedelta(hours=4)),
            ("CHECK_IN", "Voice check-in completed", "COMPLETED", now - datetime.timedelta(hours=2)),
            ("WALK", "Daily Evening Walk — 4:00 PM", "PENDING", now),
            ("ROUTINE", "Evening Tea & Rest — 5:30 PM", "PENDING", now + datetime.timedelta(hours=1)),
            ("REMINDER", "Night medication — 8:30 PM", "PENDING", now + datetime.timedelta(hours=4)),
        ]

        for act_type, desc, status, ts in timeline:
            act = Activity(elder_id=elder.id, activity_type=act_type, description=desc, status=status)
            act.timestamp = ts # Override for realistic timeline
            db.add(act)

        # Add initial Family Messages
        from app.models import Message
        msg1 = Message(elder_id=elder.id, sender_user_id=elder.id, sender_role="ELDER", kind="text", body="Namaste Anjali beta, I am feeling good today.", created_at=now - datetime.timedelta(hours=3))
        msg2 = Message(elder_id=elder.id, sender_user_id=caregiver.id, sender_role="CAREGIVER", kind="text", body="Good morning Mom! Please don't forget your 4:00 PM walk today. ❤️", created_at=now - datetime.timedelta(hours=2))
        msg3 = Message(elder_id=elder.id, sender_user_id=elder.id, sender_role="ELDER", kind="text", body="Yes, I will definitely go for the walk at 4 PM.", created_at=now - datetime.timedelta(hours=1))
        db.add_all([msg1, msg2, msg3])

        await db.commit()
        print("Database seeded with realistic demo data for Sunita and Anjali.")

if __name__ == "__main__":
    asyncio.run(seed())
