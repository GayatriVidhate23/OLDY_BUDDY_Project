import pytest
from httpx import AsyncClient
from fastapi.testclient import TestClient
from app.main import app
from app.database import get_db

@pytest.mark.asyncio
async def test_voice_simulator_websocket(db):
    async def override_get_db():
        yield db
    app.dependency_overrides[get_db] = override_get_db
    
    from app.models import User, UserRole
    # Add dummy user for foreign key constraints
    await db.execute(User.__table__.insert().values(id=1, email="testelder@oldybuddy.internal", hashed_password="pw", role=UserRole.ELDER))
    await db.commit()
    
    try:
        with TestClient(app) as client:
            with client.websocket_connect("/api/v1/voice/ws?elder_id=1") as websocket:
                # AI Greeting
                data = websocket.receive_json()
                assert data["event"] == "say"
                assert "Oldy Buddy" in data["text"]
                assert "Sunita" not in data["text"]
                assert "Hello Ma'am, main Oldy Buddy hoon. Aap kaise ho?" == data["text"]
                
                # User speaks
                websocket.send_json({"event": "speech_recognized", "text": "I need help"})
                
                # AI Response
                data = websocket.receive_json()
                assert data["event"] == "say"
                assert "Emergency alert triggered" in data["text"]
                websocket.close()
    finally:
        app.dependency_overrides.clear()
        import asyncio
        await asyncio.sleep(0.05)


@pytest.mark.asyncio
async def test_converse_greeting_no_personal_name_and_no_repeat(db, monkeypatch):
    """Verify /v1/converse greets once without speaking elder personal name and responds dynamically."""
    from app.api import converse_companion, _CONVERSE_SESSIONS
    from app.schemas import ConverseRequest
    from app.models import User, UserRole

    monkeypatch.delenv("SARVAM_API_KEY", raising=False)
    _CONVERSE_SESSIONS.clear()

    elder = User(
        id=101,
        email="sunitatest@oldybuddy.internal",
        hashed_password="pw",
        role=UserRole.ELDER,
        full_name="Sunita Sharma",
    )
    db.add(elder)
    await db.commit()

    session_id = "test-session-greeting-1"

    # 1. Session start -> exact greeting without personal name
    r1 = await converse_companion(
        ConverseRequest(session_id=session_id, text="start", elder_id=101, elder_name="Sunita ji"),
        db=db,
    )
    assert r1.reply_text == "Hello Ma'am, main Oldy Buddy hoon. Aap kaise ho?"
    assert "Sunita" not in r1.reply_text

    # 2. Ongoing turn saying 'hello' again -> must NOT repeat initial intro greeting
    r2 = await converse_companion(
        ConverseRequest(session_id=session_id, text="hello", elder_id=101, elder_name="Sunita ji"),
        db=db,
    )
    assert "Sunita" not in r2.reply_text
    assert "main Oldy Buddy hoon" not in r2.reply_text

    # 3. Hinglish ongoing turn -> natural reply without personal name
    r3 = await converse_companion(
        ConverseRequest(session_id=session_id, text="Mujhe groceries chahiye", elder_id=101),
        db=db,
    )
    assert "Sunita" not in r3.reply_text
    assert "main Oldy Buddy hoon" not in r3.reply_text


@pytest.mark.asyncio
async def test_sarvam_tts_cloned_fallback_on_error(monkeypatch):
    """Verify SarvamTTS tries /voices/clone when voice_id is set and falls back to Bulbul v3 on error."""
    from app.intelligence.sarvam import SarvamTTS, DEFAULT_BULBUL_V3_SPEAKER

    tts = SarvamTTS(api_key="test_key", voice_id="svc-test-123")
    assert tts.speaker == DEFAULT_BULBUL_V3_SPEAKER
    assert tts.speaker != "meera"

    calls = []

    async def fake_cloned(text: str, language: str) -> bytes:
        calls.append("clone")
        raise RuntimeError("Simulated clone failure")

    async def fake_bulbul(text: str, language: str, output_audio_codec=None) -> bytes:
        calls.append("bulbul")
        return b"FAKE_AUDIO"

    monkeypatch.setattr(tts, "_synthesize_cloned", fake_cloned)
    monkeypatch.setattr(tts, "_synthesize_bulbul", fake_bulbul)

    audio = await tts.synthesize("Hello Ma'am", language="hi-IN")
    assert audio == b"FAKE_AUDIO"
    assert calls == ["clone", "bulbul"]
