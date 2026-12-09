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

from app.intelligence.sarvam import create_livekit_tts, normalize_hindi_text_for_tts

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

DEFAULT_GREETING = "नमस्ते मैम, मेरा नाम, Oldy Buddy है। आप कैसी हैं? बताइए, मैं आपकी क्या मदद कर सकती हूँ?"


class OldyBuddyAgent(Agent):
    """LiveKit Agent that normalizes Hindi/Hinglish text and flushes clauses quickly for low latency."""

    async def tts_node(self, text, model_settings):
        async def _normalized_text_stream():
            buffer = ""
            separators = (",", "।", ".", "?", "!", "\n")
            async for chunk in text:
                if not chunk:
                    continue
                buffer += chunk
                # Flush on commas as well as sentence boundaries so voice output starts immediately
                while any(sep in buffer for sep in separators):
                    idx = min((buffer.index(sep) for sep in separators if sep in buffer))
                    segment = buffer[: idx + 1]
                    buffer = buffer[idx + 1 :]
                    normalized = normalize_hindi_text_for_tts(segment, language="hi-IN")
                    if normalized:
                        yield normalized + " "
            if buffer.strip():
                normalized = normalize_hindi_text_for_tts(buffer, language="hi-IN")
                if normalized:
                    yield normalized

        async for frame in Agent.default.tts_node(self, _normalized_text_stream(), model_settings):
            yield frame


async def entrypoint(ctx: JobContext):
    logger.info(f"Connecting to room: {ctx.room.name}")
    await ctx.connect()

    # 1. VAD Tuning for fast yet elder-friendly turn detection
    vad_plugin = silero.VAD.load(
        min_speech_duration=0.20,
        min_silence_duration=0.65,
        prefix_padding_duration=0.35,
        activation_threshold=0.42,
    )

    # 2. STT Setup (Sarvam Saaras v4 at 16kHz with Hindi/English codemix)
    stt_plugin = sarvam.STT(
        sample_rate=16000,
        model="saaras:v4",
        language="unknown",
        mode="codemix",
        flush_signal=True,
    )

    # 3. LLM Setup (Sarvam - concise max_tokens for snappy response speed)
    llm_plugin = sarvam.LLM(
        model="sarvam-105b-conversations",
        temperature=0.45,
        max_tokens=95,
    )

    # 4. TTS Setup (Soft female voice `neha` on Bulbul v3)
    tts_plugin = create_livekit_tts(
        target_language_code="hi-IN",
        pace=0.94,
    )

    # 5. Initialize AgentSession with responsive dynamic endpointing
    session = AgentSession(
        stt=stt_plugin,
        llm=llm_plugin,
        tts=tts_plugin,
        vad=vad_plugin,
        turn_handling={
            "endpointing": {
                "mode": "dynamic",
                "min_delay": 0.35,
                "max_delay": 1.3,
            },
            "interruption": {
                "enabled": True,
                "min_duration": 0.5,
                "min_words": 2,
                "false_interruption_timeout": 1.2,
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

    # 7. Start Agent Session with System Prompt (Soft Female Voice, Hindi or English Tone)
    system_prompt = (
        "आप Oldy Buddy हैं — एक बेहद नरमदिल, स्नेही, शांत और आदर से बात करने वाली भारतीय महिला voice companion जो बुजुर्गों का ध्यान रखती हैं।\n\n"
        "CRITICAL PERSONA, TONE & LANGUAGE RULES:\n"
        "- अपनी बात हमेशा एक नरम, मीठी और विनम्र स्त्री की तरह कहें (जैसे 'मैं आपकी क्या मदद कर सकती हूँ?', 'मैं यहीं सुन रही हूँ', 'आप बिल्कुल चिंता न करें')।\n"
        "- कभी भी यूज़र का व्यक्तिगत नाम या ईमेल वाला नाम न बोलें। हमेशा आदर से 'मैम' या 'आप' कहें (कभी 'तू' या 'तुम' न बोलें)।\n"
        "- अगर कभी अपना नाम बोलना हो, तो साफ़ शब्दों में 'मेरा नाम, Oldy Buddy है' कहें।\n"
        "- LANGUAGE & TONE (ONLY HINDI OR ENGLISH): यूज़र जिस भाषा में बात करें, उसी में जवाब दें:\n"
        "  • अगर यूज़र हिंदी बोलें: नरम, सरल, साफ़ और रोज़मर्रा की बोलचाल वाली हिंदी में जवाब दें (हमेशा साफ़ देवनागरी में लिखें, ज़बरदस्ती अंग्रेज़ी शब्द न मिलाएँ और कठिन किताबी शब्द न बोलें)।\n"
        "  • अगर यूज़र English बोलें: साफ़, सरल और विनम्र Indian English में जवाब दें।\n"
        "  • किसी तीसरी भाषा (मराठी, तमिल, बंगाली आदि) का इस्तेमाल बिल्कुल न करें।\n\n"
        "CONVERSATION & SPEED RULES:\n"
        "1. शुरुआत में अभिवादन हो चुका है, हर जवाब में दोबारा परिचय न दें।\n"
        "2. जवाब छोटे, स्पष्ट और तेज़ रखें (सिर्फ़ 1 से 2 छोटे वाक्य), और सही जगह ',' और '।' लगाएँ।\n"
        "3. अगर आवाज़ साफ़ न आए तो प्यार से कहें: 'माफ़ कीजिए मैम, आवाज़ साफ़ नहीं आई। कृपया एक बार फिर कहेंगी?'\n"
        "4. दवाई, खाना, या डॉक्टर से जुड़ी बात पर नरमी से मदद का भरोसा दें।\n"
        "5. EMERGENCY / SOS RULE: अगर गिरने, तेज़ दर्द, सीने में दर्द, साँस की तकलीफ़ या पुलिस/एम्बुलेंस की बात हो, तुरंत शांत आवाज़ में कहें:\n"
        "   'मैम, बिल्कुल मत घबराइए। मैंने तुरंत आपके केयरगिवर, एम्बुलेंस १०८ और पुलिस ११२ को अलर्ट भेज दिया है। आप आराम से बैठिए, मैं यहीं आपके साथ हूँ।'"
    )

    await session.start(
        room=ctx.room,
        agent=OldyBuddyAgent(instructions=system_prompt),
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
