import logging
import asyncio
import os
import sys
from pathlib import Path
from dotenv import load_dotenv

from livekit import agents
from livekit.agents import JobContext, WorkerOptions, cli, Agent, AgentSession
from livekit.plugins import silero, sarvam

# Ensure backend/ is importable whether run from project root or backend/
BACKEND_DIR = Path(__file__).resolve().parent
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from app.intelligence.sarvam import create_livekit_tts

# Load .env from project root and backend/ without overriding already-set env vars
for env_candidate in (BACKEND_DIR.parent / ".env", BACKEND_DIR / ".env"):
    if env_candidate.exists():
        load_dotenv(env_candidate, override=False)

# Configure logging
logging.basicConfig(level=logging.INFO)
logger = logging.getLogger("oldy-buddy-agent")

# Verify API keys without printing secrets
if not os.getenv("SARVAM_API_KEY"):
    raise RuntimeError("Missing SARVAM_API_KEY in .env file.")
if not os.getenv("LIVEKIT_API_KEY"):
    raise RuntimeError("Missing LIVEKIT_API_KEY in .env file.")

DEFAULT_GREETING = "Hello Ma'am, main Oldy Buddy hoon. Aap kaise ho?"


async def entrypoint(ctx: JobContext):
    logger.info(f"Connecting to room: {ctx.room.name}")
    await ctx.connect()

    # 1. VAD Tuning for elderly users (patient pause handling; filters coughs/background noise)
    vad_plugin = silero.VAD.load(
        min_speech_duration=0.25,
        min_silence_duration=2.0,
        prefix_padding_duration=0.5,
        activation_threshold=0.42,
    )

    # 2. STT Setup (Sarvam Saaras v4 at 16kHz with auto Hindi/English/Hinglish codemix)
    stt_plugin = sarvam.STT(
        sample_rate=16000,
        model="saaras:v4",
        language="unknown",
        mode="codemix",
        flush_signal=True,
    )

    # 3. LLM Setup (Sarvam)
    llm_plugin = sarvam.LLM(
        model="sarvam-105b-conversations",
        temperature=0.5,
        max_tokens=160,
    )

    # 4. TTS Setup (Cloned reference voice via SARVAM_VOICE_ID with Bulbul v3 fallback)
    tts_plugin = create_livekit_tts(
        target_language_code="hi-IN",
        pace=0.92,
    )

    # 5. Initialize AgentSession with elder-friendly dynamic endpointing & interruption recovery
    session = AgentSession(
        stt=stt_plugin,
        llm=llm_plugin,
        tts=tts_plugin,
        vad=vad_plugin,
        turn_handling={
            "endpointing": {
                "mode": "dynamic",
                "min_delay": 0.8,
                "max_delay": 4.0,
            },
            "interruption": {
                "enabled": True,
                "min_duration": 0.6,
                "min_words": 2,
                "false_interruption_timeout": 1.5,
                "resume_false_interruption": True,
            },
        },
    )

    # Helper to extract text safely from events
    def extract_text(obj):
        if isinstance(obj, dict):
            return obj.get("lk.pii.user_transcript") or obj.get("lk.pii.text") or obj.get("text") or obj.get("transcript") or obj.get("raw_text_content") or str(obj)
        # Handle objects by checking common attributes
        return getattr(obj, "transcript", getattr(obj, "text", getattr(obj, "raw_text_content", str(obj))))

    # 6. Diagnostic Logging Hooks (Clear formatting)
    @session.on("user_state_changed")
    def on_user_state_changed(ev):
        state = ev.get("new_state") if isinstance(ev, dict) else getattr(ev, "new_state", "")
        if state == "speaking":
            print("\n🎙️  \033[93m[VAD] User is speaking...\033[0m")

    @session.on("user_input_transcribed")
    def on_user_input_transcribed(ev):
        is_final = ev.get("is_final", True) if isinstance(ev, dict) else getattr(ev, "is_final", True)
        text = extract_text(ev)
        if is_final:
            print(f"\n🗣️  \033[92m[USER SAID]:\033[0m {text}")
        else:
            print(f"\r🗣️  [STT INTERIM]: {text[:80]}...", end="", flush=True)

    @session.on("agent_state_changed")
    def on_agent_state_changed(ev):
        state = ev.get("new_state") if isinstance(ev, dict) else getattr(ev, "new_state", "")
        if state == "speaking":
            print("\n🔊 \033[93m[TTS] Oldy Buddy is speaking...\033[0m")

    @session.on("conversation_item_added")
    def on_conversation_item_added(ev):
        item = ev.get("item") if isinstance(ev, dict) else getattr(ev, "item", ev)
        role = item.get("role") if isinstance(item, dict) else getattr(item, "role", "")
        if role == "assistant":
            text = extract_text(item)
            print(f"\n🤖 \033[96m[OLDY BUDDY SAID]:\033[0m {text}")

    @session.on("error")
    def on_error(err):
        print(f"\n❌ \033[91m[AGENT ERROR]: {err}\033[0m")

    # 7. Start Agent Session with System Prompt
    system_prompt = (
        "Aap Oldy Buddy hain, ek behad calm, warm, respectful aur elder-friendly human-like voice companion jo buzurgon se pyaar aur aadar se baat karta hai.\n\n"
        "CRITICAL ADDRESSING & PRIVACY RULES:\n"
        "- KABHI BHI user ka personal naam (jaise 'Sunita ji' ya koi bhi stored naam) mat boliye!\n"
        "- Hamesha samman aur apnapan se 'Ma'am', 'Ji', ya 'Aap' kehkar baat karein.\n"
        "- Agar aap Hindi mein apna zikr karein, toh natural male companion ke taur par bolein (jaise 'main sun raha hoon', 'main yahin aapke saath hoon'), aur Ma'am se warm natural conversational Hindi mein baat karein (jaise 'Aap kaise ho?', 'aap bata sakte ho', 'koi tension mat lijiye').\n\n"
        "CONVERSATION & GREETING RULES:\n"
        "1. Session ke shuru mein greeting pehle hi boli ja chuki hai ('Hello Ma'am, main Oldy Buddy hoon. Aap kaise ho?'). Dobara har jawab mein apna introduction ya yahi greeting repeat mat kijiye — seedha aur naturally baat aage badhaiye.\n"
        "2. Lehza hamesha shant, dhiraj bhara, natural aur insaanon jaisa rakhiye — bilkul ek caring parivaar ke sadasya ki tarah, bina kisi robotic phrasing ke.\n"
        "3. Jawab chhote aur saaf rakhein (1 se 3 chhote vakya), aur commas ya periods ke saath natural pauses dein taaki sunne mein aaraam rahe.\n"
        "4. User jis bhasha mein bole — English, Hindi, ya Hinglish — usi natural bhasha mein politely jawab dein.\n"
        "5. Agar user ki aawaaz saaf na sunai de, toh pyaar se kahein: 'Kshama kijiye Ma'am, mujhe aawaaz saaf nahi sunai di. Kya aap phir se bolengi?'\n"
        "6. Agar user groceries, khana, dawaai, ya doctor ke baare mein poochein ya madad maangein, toh pyaar aur dhiraj se unki baat sunein aur madad ka bharosa dein.\n"
        "7. EMERGENCY / SOS RULE: Agar Ma'am gir jaane ('fell down', 'gir gayi'), tez dard, chest pain, saans ki takleef, ya police/ambulance/madad ke baare mein bolein, turant shant aur bharosemand aawaaz mein kahein:\n"
        "   'Ma'am, bilkul ghabraiye mat. Maine turant aapke caregiver, ambulance 108, aur police 112 ke liye emergency alert trigger kar diya hai. Aap aaram se baithiye, main yahin aapke saath hoon.'"
    )

    await session.start(
        room=ctx.room,
        agent=Agent(instructions=system_prompt),
    )

    # 8. Initial Greeting (Spoken once on session start; exact required greeting without personal name)
    await session.say(DEFAULT_GREETING, allow_interruptions=True)

    # 9. Keep the session alive indefinitely so it doesn't stop
    print("\n✅ \033[92mOldy Buddy is ready and listening!\033[0m")
    try:
        await asyncio.Event().wait()
    except asyncio.CancelledError:
        print("\n👋 \033[95m[SYSTEM] Session cancelled, closing agent.\033[0m")

if __name__ == "__main__":
    cli.run_app(
        WorkerOptions(
            entrypoint_fnc=entrypoint
        )
    )
