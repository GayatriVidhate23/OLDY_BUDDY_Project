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
                assert "Hello Ma'am, main Oldy Buddy hoon. Aap kaise hain?" == data["text"]
                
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
        ConverseRequest(session_id=session_id, text="start", elder_id=101, elder_name="Sunita ji", language="hi-IN"),
        db=db,
    )
    assert r1.reply_text == "Hello Ma'am, main Oldy Buddy hoon. Aap kaise hain?"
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


def test_sanitize_reply_no_personal_name():
    from app.api import _sanitize_reply_no_personal_name, _normalize_companion_language
    out = _sanitize_reply_no_personal_name("Hello Sunita ji, aap kaise hain?", honorific="Ma'am")
    assert "Sunita" not in out
    assert "Hello Ma'am" in out
    assert _normalize_companion_language("mr-IN") == "mr-IN"
    assert _normalize_companion_language("hi-IN") == "hi-IN"
    assert _normalize_companion_language("en-IN") == "en-IN"


def test_normalize_wav_audio_smooths_loudness():
    import io, wave
    from array import array
    from app.intelligence.sarvam import normalize_wav_audio

    buf = io.BytesIO()
    with wave.open(buf, "wb") as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(24000)
        wf.writeframes(array("h", [5000] * 1000).tobytes())

    normalized = normalize_wav_audio(buf.getvalue())
    assert normalized.startswith(b"RIFF")
    with wave.open(io.BytesIO(normalized), "rb") as wf_out:
        out_samples = array("h")
        out_samples.frombytes(wf_out.readframes(wf_out.getnframes()))
    assert max(abs(s) for s in out_samples) <= int(32767 * 0.80) + 1
    assert out_samples[0] == 0
    assert out_samples[-1] == 0


def test_normalize_hindi_text_for_tts_and_english_guard():
    from app.intelligence.sarvam import normalize_hindi_text_for_tts

    deva = normalize_hindi_text_for_tts(
        "Hello Ma'am, main Oldy Buddy hoon. Aap kaise hain?",
        language="hi-IN",
    )
    assert "मैं" in deva
    assert "हूँ" in deva
    assert "Oldie Buddy" in deva
    assert "main" not in deva.lower()
    assert "hoon" not in deva.lower()

    pure_en = "Your evening medicine is scheduled at 8 PM, Ma'am."
    assert normalize_hindi_text_for_tts(pure_en, language="hi-IN") == pure_en
    assert normalize_hindi_text_for_tts(pure_en, language="en-IN") == pure_en


def test_sarvam_tts_defaults_to_bulbul_unless_cloned_opt_in(monkeypatch):
    from app.intelligence.sarvam import SarvamTTS, DEFAULT_BULBUL_V3_SPEAKER

    monkeypatch.setenv("SARVAM_VOICE_ID", "svc-env-clone")
    monkeypatch.delenv("SARVAM_USE_CLONED_VOICE", raising=False)
    tts_default = SarvamTTS(api_key="test_key")
    assert tts_default.voice_id == ""
    assert tts_default.speaker == DEFAULT_BULBUL_V3_SPEAKER

    monkeypatch.setenv("SARVAM_USE_CLONED_VOICE", "true")
    tts_opted_in = SarvamTTS(api_key="test_key")
    assert tts_opted_in.voice_id == "svc-env-clone"


def test_indian_hinglish_and_only_english_hindi_language_options():
    from app.intelligence.sarvam import normalize_hindi_text_for_tts
    from app.api import build_companion_system_prompt
    from app.schemas import ElderProfileBase

    hinglish = normalize_hindi_text_for_tts(
        "Ji Ma'am, sham ki medicine aur groceries time par le lijiye.",
        language="hi-IN",
    )
    assert "जी मैम" in hinglish
    assert "medicine" in hinglish
    assert "groceries" in hinglish

    hi_prompt = build_companion_system_prompt("Ma'am", "female", language="hi-IN")
    en_prompt = build_companion_system_prompt("Ma'am", "female", language="en-IN")
    assert "female" in hi_prompt.lower()
    assert "hindi" in hi_prompt.lower()
    assert "Indian English" in en_prompt

    assert ElderProfileBase(language_code="hi-IN").language_code == "hi-IN"
    assert ElderProfileBase(language_code="mr-IN").language_code == "mr-IN"
    assert ElderProfileBase(language_code="en-IN").language_code == "en-IN"
    with pytest.raises(ValueError):
        ElderProfileBase(language_code="fr-FR")


@pytest.mark.asyncio
async def test_sarvam_stt_detects_phone_audio_formats_and_converse_audio_transcript(db, monkeypatch):
    import base64
    from app.intelligence.sarvam import SarvamSTT
    from app.api import converse_companion_audio
    from app.schemas import ConverseAudioRequest

    assert SarvamSTT._detect_audio_upload_meta(b"\x00\x00\x00\x20ftypM4A ") == ("input.m4a", "audio/mp4")
    assert SarvamSTT._detect_audio_upload_meta(b"RIFF\x00\x00\x00\x00WAVEfmt ") == ("input.wav", "audio/wav")
    assert SarvamSTT._detect_audio_upload_meta(b"\xff\xf1\x4c\x80\x56") == ("input.aac", "audio/aac")

    monkeypatch.setenv("SARVAM_API_KEY", "test_key")

    async def fake_transcribe(self, audio_bytes: bytes, language: str = "hi-IN") -> str:
        return "Shaam ki dawai le li?"

    async def fake_synth(text: str, key: str, language: str = "hi-IN"):
        return None

    async def fake_complete(self, messages, max_tokens=150, temperature=0.5):
        return "जी मैम, समय पर दवाई ले लीजिएगा।"

    monkeypatch.setattr(SarvamSTT, "transcribe", fake_transcribe)
    monkeypatch.setattr("app.api._synthesize_companion_audio", fake_synth)
    monkeypatch.setattr("app.intelligence.sarvam.SarvamLLM.complete", fake_complete)

    sample_b64 = base64.b64encode(b"\x00\x00\x00\x20ftypM4A ").decode("utf-8")
    resp = await converse_companion_audio(
        ConverseAudioRequest(session_id="phone-mic-1", audio_base64=sample_b64, elder_id=1, language="hi-IN"),
        db=db,
    )
    assert resp.transcript == "Shaam ki dawai le li?"
    assert "दवाई" in resp.reply_text
