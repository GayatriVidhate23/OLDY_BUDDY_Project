# 📱 Oldy Buddy — Unified Android Mobile Application

Oldy Buddy is an integrated elderly care companion and caregiver monitoring mobile app built with **React Native**, **Expo**, and **TypeScript**. 

It is distributed as **ONE single Android APK** containing two distinct, role-based experiences:
1. **Elder Mode**: Voice-first, accessible, high-contrast, large text and buttons, SOS emergency triggering, reminder acknowledgement, and caregiver pairing.
2. **Caregiver Mode**: Real-time elder vitals, activity timeline, reminder management, SOS & alert triage/resolution, and pairing code generation.

---

## 📦 Downloaded / Built APK Path

The verified, installable Android APK is available at:
* **Primary Path**: `OldyBuddy.apk` (in project root)
* **Build Path**: `mobile-app/build/OldyBuddy.apk`
* **File Size**: ~218 MB (Universal debug/testing build with embedded Hermes runtime)

---

## 🚀 Setup & Local Development

### 1. Prerequisites
- **Node.js**: v18 or newer
- **npm**: v9 or newer
- **Expo Go** (from Google Play Store on your Android phone) or Android Studio / Emulator

### 2. Install Dependencies
```bash
cd mobile-app
npm install
```

### 3. Configure Backend Connection
Set your backend API URL in `.env`:
```env
# For physical devices over Wi-Fi, use your machine's LAN IP:
EXPO_PUBLIC_API_URL=http://<YOUR_LAN_IP>:8000

# Or for local development on emulators:
# EXPO_PUBLIC_API_URL=http://10.0.2.2:8000
```

### 4. Start Development Server
```bash
# Start Metro bundler with Expo Go support
npx expo start -g --host lan
```
Scan the displayed QR code with the Expo Go app.

---

## 🧪 Testing & Validation

### TypeScript Verification
Ensure all types and component props are strictly compliant:
```bash
npx tsc --noEmit
```

### Backend Test Suite
Run the comprehensive async pytest suite (over 350+ passing tests):
```bash
cd ../backend
$env:JWT_SECRET_KEY="oldy-buddy-test-secret-key-2026-very-long-random-value"
python -m pytest -v
```

---

## 🛠️ How to Build the Android APK

### Option A: Via GitHub Actions (Recommended)
A pre-configured CI/CD workflow is available at `.github/workflows/build-apk.yml`.
1. Push code to the `main` branch or trigger manually via GitHub Actions **workflow_dispatch**.
2. GitHub runs on `ubuntu-latest`, performs `npx expo prebuild -p android`, and executes `./gradlew assembleDebug`.
3. Download the artifact `Oldy-Buddy-APK`.

### Option B: Local Android Build
Ensure you have the **Android SDK** (API Level 34/35) and **Java 17/21** installed:
```bash
cd mobile-app
npx expo prebuild -p android
cd android
./gradlew assembleDebug
```
The generated APK will be at:
`mobile-app/android/app/build/outputs/apk/debug/app-debug.apk`

---

## 🌟 Role-Based Features

### 👴 1. Elder Mode (`(elder)`)
- **Voice-First Home Screen**: "Talk to Oldy" companion assistant with instant voice/text interaction.
- **Prominent SOS**: Dedicated emergency alert button with 5-second cancel safety countdown, sending instant alerts to backend.
- **Today's Reminders**: Large buttons for medication & routine check-in acknowledgement.
- **Family Calling**: Quick contacts list with one-tap phone calls.
- **Food & Groceries**: Simple request system for essential items.
- **Pairing & Consent**: Simple 6-digit code entry to link with caregivers securely.

### 👩‍⚕️ 2. Caregiver Mode (`(caregiver)`)
- **Dashboard**: Live elder status (Stable, Needs Check, Emergency), vitals (HR, BP, SpO2, Temperature), and 24h activity timeline.
- **Alert & SOS Resolution**: View, acknowledge, and resolve active alerts and critical SOS emergencies.
- **Reminder Management**: Create and schedule recurring medication, meals, and doctor check-ins.
- **Elder Linking**: Generate secure pairing codes and manage emergency contacts.
- **Timeline & History**: Audit log of elder check-ins, acknowledged medications, and system events.
