"""Interactive terminal script to test Oldy Buddy voice replies on laptop speakers without a mic."""

import argparse
import asyncio
import io
import os
import re
import sys
import tempfile
import time
import wave
import winsound
from pathlib import Path

from dotenv import load_dotenv

BACKEND_DIR = Path(__file__).resolve().parent.parent
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

for env_candidate in (BACKEND_DIR.parent / ".env", BACKEND_DIR / ".env"):
    if env_candidate.exists():
        load_dotenv(env_candidate, override=False)

from app.api import (
    _normalize_companion_language,
    _sanitize_reply_no_personal_name,
    build_companion_system_prompt,
    generate_local_empathy_reply,
)
from app.intelligence.sarvam import DEFAULT_TTS_PACE, SarvamLLM, SarvamTTS, _HINDI_CUE_RE, _DEVANAGARI_RE

SOFT_FEMALE_GREETING = "नमस्ते मैम, मेरा नाम, Oldy Buddy है। आप कैसी हैं? बताइए, मैं आपकी क्या मदद कर सकती हूँ?"


def detect_turn_language(user_text: str, default_lang: str) -> str:
    """Reply in clean Indian English when user writes English, or Hindi when Hindi/Devanagari."""
    if _DEVANAGARI_RE.search(user_text or "") or _HINDI_CUE_RE.search(user_text or ""):
        return "hi-IN"
    if re.search(r"[A-Za-z]", user_text or ""):
        return "en-IN"
    return _normalize_companion_language(default_lang)


def play_wav_bytes(audio_bytes: bytes, output_device: int | str | None = None) -> None:
    """Play WAV audio bytes through the selected speaker device or default Windows audio."""
    if not audio_bytes:
        return
    if output_device is not None and audio_bytes.startswith(b"RIFF"):
        try:
            import numpy as np
            import sounddevice as sd

            with wave.open(io.BytesIO(audio_bytes), "rb") as wf:
                sr = wf.getframerate()
                ch = wf.getnchannels()
                raw = wf.readframes(wf.getnframes())
            pcm = np.frombuffer(raw, dtype=np.int16)
            if ch > 1:
                pcm = pcm.reshape(-1, ch)
            dev = int(output_device) if str(output_device).isdigit() else output_device
            sd.play(pcm, samplerate=sr, device=dev, blocking=True)
            return
        except Exception as err:
            print(f"[Audio device fallback to default: {err}]")

    if audio_bytes.startswith(b"RIFF"):
        winsound.PlaySound(audio_bytes, winsound.SND_MEMORY)
        return

    with tempfile.NamedTemporaryFile(suffix=".wav", delete=False) as tmp:
        tmp.write(audio_bytes)
        tmp_path = tmp.name
    try:
        winsound.PlaySound(tmp_path, winsound.SND_FILENAME)
    finally:
        try:
            os.remove(tmp_path)
        except OSError:
            pass


async def speak_reply(
    tts: SarvamTTS | None,
    text: str,
    language: str,
    output_device: int | str | None = None,
    latency_s: float | None = None,
) -> None:
    timing = f" ({latency_s:.2f}s)" if latency_s is not None else ""
    print(f"\nOldy Buddy{timing}: {text}")
    if tts is None:
        print("[Notice] SARVAM_API_KEY not configured; audio playback skipped.")
        return
    audio_bytes = await tts.synthesize(text[:500], language=_normalize_companion_language(language))
    await asyncio.to_thread(play_wav_bytes, audio_bytes, output_device)


async def run_chat(
    single_prompt: str | None = None,
    language: str = "hi-IN",
    output_device: int | str | None = None,
    skip_greeting: bool = False,
) -> None:
    sarvam_key = os.getenv("SARVAM_API_KEY", "").strip()
    if not sarvam_key:
        raise RuntimeError("Missing SARVAM_API_KEY in .env")

    resolved_lang = _normalize_companion_language(language)
    llm = SarvamLLM(api_key=sarvam_key)
    tts = SarvamTTS(api_key=sarvam_key, pace=DEFAULT_TTS_PACE)
    history: list[dict[str, str]] = [{"role": "assistant", "content": SOFT_FEMALE_GREETING}]

    if not skip_greeting:
        greeting_text = (
            "Hello Ma'am, my name is Oldy Buddy. How are you? How can I help you today?"
            if resolved_lang == "en-IN"
            else SOFT_FEMALE_GREETING
        )
        await speak_reply(tts, greeting_text, resolved_lang, output_device=output_device)

    prompts = [single_prompt] if single_prompt is not None else None

    while True:
        if prompts is not None:
            if not prompts:
                break
            user_text = prompts.pop(0).strip()
        else:
            try:
                user_text = input("\nYou (Hindi/English, 'exit' to quit): ").strip()
            except (EOFError, KeyboardInterrupt):
                print("\nExiting.")
                break

        if not user_text:
            continue
        if user_text.lower() in {"exit", "quit", "q"}:
            break

        turn_lang = detect_turn_language(user_text, resolved_lang)
        system_prompt = build_companion_system_prompt(honorific="Ma'am", gender="female", language=turn_lang)
        t0 = time.perf_counter()

        try:
            messages = [
                {"role": "system", "content": system_prompt},
                *history[-6:],
                {"role": "user", "content": user_text},
            ]
            reply_text = await llm.complete(messages, max_tokens=95, temperature=0.45)
        except Exception as err:
            print(f"[LLM fallback notice: {err}]")
            reply_text = generate_local_empathy_reply(
                user_text, honorific="Ma'am", gender="female", is_ongoing=True
            )

        reply_text = _sanitize_reply_no_personal_name(reply_text, honorific="Ma'am")
        history = (history + [
            {"role": "user", "content": user_text},
            {"role": "assistant", "content": reply_text},
        ])[-10:]

        # Synthesize audio immediately and print with total generation latency
        audio_bytes = await tts.synthesize(reply_text[:500], language=turn_lang)
        elapsed = time.perf_counter() - t0
        print(f"\nOldy Buddy [{turn_lang}, {elapsed:.2f}s]: {reply_text}")
        await asyncio.to_thread(play_wav_bytes, audio_bytes, output_device)


def main() -> None:
    parser = argparse.ArgumentParser(description="Test Oldy Buddy text input with fast soft-female voice reply.")
    parser.add_argument("--text", type=str, default=None, help="Optional single prompt to speak and exit.")
    parser.add_argument("--lang", type=str, default="hi-IN", help="Default language: hi-IN or en-IN.")
    parser.add_argument("--output-device", type=str, default=None, help="Optional audio output device ID or name.")
    parser.add_argument("--no-greeting", action="store_true", help="Skip initial greeting for instant chat prompt.")
    args = parser.parse_args()
    asyncio.run(
        run_chat(
            single_prompt=args.text,
            language=args.lang,
            output_device=args.output_device,
            skip_greeting=args.no_greeting,
        )
    )


if __name__ == "__main__":
    main()
