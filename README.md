# Oldy Buddy — Complete Elderly Care Platform (Backend & Mobile)

Oldy Buddy is an integrated elderly care companion platform. This repository contains the **unified backend API** built with Python FastAPI and SQLite/PostgreSQL, paired with a React Native Expo **mobile app** for Elders and Caregivers.

---

## 🚀 Key Modules & Capabilities

- **M0 — Foundation:** Async SQLAlchemy configuration, Pydantic schemas, and structured logging.
- **M1 — Authentication & RBAC:** JWT authentication, password policies, token refreshing, and Role-Based Access Control for `ELDER` and `CAREGIVER`.
- **M2 — User Profiles & Relationships:** Multi-language preferences, vitals, routines, and Caregiver-Elder relationship linking.
- **M3 — Intelligence & Anti-Loneliness Companion:** Sarvam AI (Saaras STT, 105B LLM, Bulbul TTS) & LiveKit integration, compassion guardrails preventing medical advice, and empathy dialogues for elderly loneliness.
- **M4 — Reminders & Routine Synchronization:** Recurring medication, daily walks (e.g. 4:00 PM walk), live sync between Elder and Caregiver.
- **M5 — Events & Decision Engine:** Deterministic rule engine triggering actions, evaluating SOS protocols, and logging timeline activities.
- **M6 — Immediate Notifications:** Multi-channel alerting (Push, SMS, Call) with escalation ladder for emergency indicators.
- **M7 & M8 — Caregiver Dashboard & Voice Agent:** Outbound check-in calls, voice webhooks, direct family messaging on caregiver dashboard, daily work & routine adherence trends.

---

## 📂 Repository Structure

```
OLDY_BUDDY_Project/
│
├── backend/                  # FastAPI Backend API & Database
│   ├── alembic/              # Database migration configurations
│   ├── app/
│   │   ├── intelligence/     # Sarvam STT/LLM/TTS, guardrails, & classifiers
│   │   ├── services/         # Core business logic & Notification dispatch
│   │   ├── models/           # SQLAlchemy DB Models
│   │   ├── main.py           # Application startup & middleware
│   │   ├── database.py       # Async SQLAlchemy database & settings
│   │   ├── schemas.py        # Pydantic validation schemas
│   │   ├── auth.py           # JWT Authentication & RBAC security
│   │   ├── decision_engine.py# Event evaluation & SOS escalation logic
│   │   └── api.py            # API routing handlers & voice companion
│   ├── tests/                # Async Pytest suite
│   ├── requirements.txt      # Python dependencies
│   └── seed_data.py          # Realistic database seeder
│
├── mobile-app/               # Expo React Native Mobile App
│   ├── src/
│   │   ├── app/(auth)/       # Login & Language selection
│   │   ├── app/(elder)/      # Elder Home, AI Companion Buddy, Daily Status, SOS
│   │   ├── app/(caregiver)/  # Caregiver Dashboard, Live Daily Schedule, Trends, Chat
│   │   ├── components/       # Accessible UI Components
│   │   └── services/         # API client & local persistence
│   └── package.json
│
├── run_backend.bat           # Run FastAPI server on 0.0.0.0:8000
├── run_mobile_web.bat        # Run mobile app in web browser
└── README.md
```

---

## 🛠️ Quick Start

### 1. Run Backend API
```bash
# Double-click run_backend.bat or run:
cd backend
python -m uvicorn app.main:app --reload --host 0.0.0.0 --port 8000
```
- API is available at `http://localhost:8000`
- Swagger interactive docs at `http://localhost:8000/docs`

### 2. Run Mobile App
```bash
# Double-click run_mobile_web.bat or run:
cd mobile-app
npx expo start --web
```
- Web interface opens at `http://localhost:8081`

### 3. Demo Credentials
- **Elder:** `sunita@oldybuddy.com` / `elder`
- **Caregiver:** `anjali@example.com` / `pass`
