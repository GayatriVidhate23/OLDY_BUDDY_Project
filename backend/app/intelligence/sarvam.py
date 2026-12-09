"""Sarvam.ai provider implementations for STT, LLM, and TTS using async httpx."""

import re
import os
import io
import json
import uuid
import wave
import base64
import asyncio
import logging
import weakref
from array import array
from typing import Any, Optional
import httpx

from app.intelligence.base import STTProvider, LLMProvider, TTSProvider
from app.intelligence.exceptions import ProviderError

logger = logging.getLogger(__name__)

DEFAULT_SARVAM_BASE_URL = "https://api.sarvam.ai"
DEFAULT_SARVAM_CLONE_WS_URL = "wss://api.sarvam.ai/voices/clone/ws"
DEFAULT_TIMEOUT_SECONDS = 30.0
DEFAULT_BULBUL_V3_SPEAKER = "neha"
DEFAULT_TTS_PACE = 0.94

_LOOP_HTTP_CLIENTS: "weakref.WeakKeyDictionary[asyncio.AbstractEventLoop, httpx.AsyncClient]" = (
    weakref.WeakKeyDictionary()
)


def _get_shared_http_client(timeout: float = DEFAULT_TIMEOUT_SECONDS) -> httpx.AsyncClient:
    """Reuse a keep-alive AsyncClient per event loop to avoid repeated TLS handshake latency."""
    loop = asyncio.get_running_loop()
    client = _LOOP_HTTP_CLIENTS.get(loop)
    if client is None or client.is_closed:
        client = httpx.AsyncClient(
            timeout=timeout,
            limits=httpx.Limits(max_connections=20, max_keepalive_connections=10),
        )
        _LOOP_HTTP_CLIENTS[loop] = client
    return client

_DEVANAGARI_RE = re.compile(r"[\u0900-\u097F]")
_HINDI_CUE_RE = re.compile(
    r"\b("
    r"hoon|hai|hain|aap|aapka|aapki|aapke|aapko|kaise|kaisa|kaisi|kripaya|kripya|"
    r"madad|bataiye|batayiye|batao|dawa|dawaai|dawai|tabiyat|chinta|ghabraiye|"
    r"bilkul|aaram|baithiye|yahin|samay|accha|achha|sakta|sakti|sakte|hum|"
    r"mera|meri|mere|mujhe|aaj|kya|nahi|nahin|theek|thik|karoon|kijiye|karein|samajh|lekin|kyunki|agar|"
    r"zaroorat|zaroori|hamesha|saath|rakhiye|lijiye|bhook|khana|chai|shaam|"
    r"subah|raat|sehat|ghoomne|chahiye|sunai|diya|gayi|gaya|mat|turant|bhej|"
    r"dhyan|bolengi|kshama|vinamra|sunkar|akele|akeli|akela|udas|paani|pareshan|"
    r"namaste|ji|mein|ghar|khush|lena|lene|dena"
    r")\b",
    re.IGNORECASE,
)

# Multi-word phrases first, followed by individual Romanized Hinglish/Hindi words
_ROMAN_TO_DEVANAGARI_PAIRS: tuple[tuple[str, str], ...] = (
    ("ओल्डी बड्डी", "Oldie Buddy"),
    ("ओल्डी बडी", "Oldie Buddy"),
    ("oldy buddy", "Oldie Buddy"),
    ("oldy", "Oldie"),
    ("ma'am", "मैम"),
    ("maam", "मैम"),
    ("mam", "मैम"),
    ("namaste", "नमस्ते"),
    ("hello", "हैलो"),
    ("sir", "सर"),
    ("ji", "जी"),
    ("main", "मैं"),
    ("mein", "में"),
    ("hoon", "हूँ"),
    ("hain", "हैं"),
    ("hai", "है"),
    ("ho", "हो"),
    ("aapka", "आपका"),
    ("aapki", "आपकी"),
    ("aapke", "आपके"),
    ("aapko", "आपको"),
    ("aapse", "आपसे"),
    ("aap", "आप"),
    ("kaise", "कैसे"),
    ("kaisa", "कैसा"),
    ("kaisi", "कैसी"),
    ("kripaya", "कृपया"),
    ("kripya", "कृपया"),
    ("bataiye", "बताइए"),
    ("batayiye", "बताइए"),
    ("batao", "बताओ"),
    ("sunaiye", "सुनाइए"),
    ("madad", "मदद"),
    ("karoon", "करूँ"),
    ("karu", "करूँ"),
    ("karein", "करें"),
    ("karen", "करें"),
    ("kijiye", "कीजिए"),
    ("kar", "कर"),
    ("sakta", "सकता"),
    ("sakti", "सकती"),
    ("sakte", "सकते"),
    ("mera", "मेरा"),
    ("meri", "मेरी"),
    ("mere", "मेरे"),
    ("mujhe", "मुझे"),
    ("hum", "हम"),
    ("kya", "क्या"),
    ("kyon", "क्यों"),
    ("kyun", "क्यूँ"),
    ("abhi", "अभी"),
    ("aaj", "आज"),
    ("kal", "कल"),
    ("ab", "अब"),
    ("bilkul", "बिल्कुल"),
    ("chinta", "चिंता"),
    ("ghabraiye", "घबराइए"),
    ("mat", "मत"),
    ("theek", "ठीक"),
    ("thik", "ठीक"),
    ("accha", "अच्छा"),
    ("achha", "अच्छा"),
    ("aaram", "आराम"),
    ("baithiye", "बैठिए"),
    ("yahin", "यहीं"),
    ("hamesha", "हमेशा"),
    ("saath", "साथ"),
    ("tabiyat", "तबीयत"),
    ("sehat", "सेहत"),
    ("dawaai", "दवाई"),
    ("dawai", "दवाई"),
    ("dawa", "दवा"),
    ("dard", "दर्द"),
    ("samajh", "समझ"),
    ("pareshan", "परेशान"),
    ("lekin", "लेकिन"),
    ("kyunki", "क्योंकि"),
    ("agar", "अगर"),
    ("khush", "ख़ुश"),
    ("ghar", "घर"),
    ("lene", "लेने"),
    ("lena", "लेना"),
    ("dena", "देना"),
    ("karna", "करना"),
    ("karni", "करनी"),
    ("karo", "करो"),
    ("rahe", "रहे"),
    ("rahein", "रहें"),
    ("samay", "समय"),
    ("poora", "पूरा"),
    ("dhyan", "ध्यान"),
    ("rakhiye", "रखिए"),
    ("lijiye", "लीजिए"),
    ("khana", "खाना"),
    ("chai", "चाय"),
    ("nashta", "नाश्ता"),
    ("paani", "पानी"),
    ("bhook", "भूख"),
    ("nahin", "नहीं"),
    ("nahi", "नहीं"),
    ("aur", "और"),
    ("ya", "या"),
    ("toh", "तो"),
    ("bhi", "भी"),
    ("ke", "के"),
    ("ki", "की"),
    ("ka", "का"),
    ("ko", "को"),
    ("se", "से"),
    ("ne", "ने"),
    ("par", "पर"),
    ("liya", "लिया"),
    ("diya", "दिया"),
    ("bhej", "भेज"),
    ("turant", "तुरंत"),
    ("zaroorat", "ज़रूरत"),
    ("zarurat", "ज़रूरत"),
    ("zaroori", "ज़रूरी"),
    ("cheez", "चीज़"),
    ("kis", "किस"),
    ("koi", "कोई"),
    ("kuch", "कुछ"),
    ("mann", "मन"),
    ("dil", "दिल"),
    ("baatein", "बातें"),
    ("baat", "बात"),
    ("pyaari", "प्यारी"),
    ("bachpan", "बचपन"),
    ("kahaniyan", "कहानियाँ"),
    ("kahani", "कहानी"),
    ("shaam", "शाम"),
    ("subah", "सुबह"),
    ("raat", "रात"),
    ("ghoomne", "घूमने"),
    ("akeli", "अकेली"),
    ("akela", "अकेला"),
    ("akele", "अकेले"),
    ("udas", "उदास"),
    ("sunkar", "सुनकर"),
    ("sun", "सुन"),
    ("raha", "रहा"),
    ("rahi", "रही"),
    ("aage", "आगे"),
    ("kshama", "क्षमा"),
    ("aawaaz", "आवाज़"),
    ("saaf", "साफ़"),
    ("sunai", "सुनाई"),
    ("phir", "फिर"),
    ("bolengi", "बोलेंगी"),
    ("liye", "लिए"),
    ("maine", "मैंने"),
    ("aapne", "आपने"),
    ("apne", "अपने"),
    ("unki", "उनकी"),
    ("dono", "दोनों"),
    ("taaza", "ताज़ा"),
    ("rehte", "रहते"),
    ("pasand", "पसंद"),
    ("lag", "लग"),
    ("bura", "बुरा"),
    ("di", "दी"),
    ("pehle", "पहले"),
    ("shuru", "शुरू"),
)

_ROMAN_TO_DEVANAGARI_PATTERNS: tuple[tuple[re.Pattern[str], str], ...] = tuple(
    (re.compile(rf"(?<![A-Za-z0-9_]){re.escape(src)}(?![A-Za-z0-9_])", re.IGNORECASE), dst)
    for src, dst in _ROMAN_TO_DEVANAGARI_PAIRS
)


def normalize_hindi_text_for_tts(text: str, language: str = "hi-IN") -> str:
    """Convert Romanized Hinglish tokens to Devanagari for crystal-clear Hindi TTS pronunciation."""
    cleaned = " ".join((text or "").split()).strip()
    if not cleaned:
        return ""
    if not (language or "").strip().lower().startswith("hi"):
        return cleaned
    if not _DEVANAGARI_RE.search(cleaned) and not _HINDI_CUE_RE.search(cleaned):
        return cleaned

    out = cleaned
    for pattern, replacement in _ROMAN_TO_DEVANAGARI_PATTERNS:
        out = pattern.sub(replacement, out)
    # Replace ASCII sentence period immediately after Devanagari text with danda for natural pauses
    out = re.sub(r"(?<=[\u0900-\u097F])\.(?=\s|$)", "।", out)
    return out


def _resolve_sarvam_voice_id(voice_id: Optional[str]) -> str:
    """Resolve optional cloned voice ID; default to Bulbul v3 unless cloned voice is explicitly enabled."""
    if voice_id is not None:
        return voice_id.strip()
    if os.getenv("SARVAM_USE_CLONED_VOICE", "").strip().lower() == "true":
        return os.getenv("SARVAM_VOICE_ID", "").strip()
    return ""


def normalize_wav_audio(audio_bytes: bytes, target_peak_ratio: float = 0.80) -> bytes:
    """Peak-normalize 16-bit PCM WAV audio and apply smooth 10ms fades to avoid clipping/pops."""
    if not audio_bytes or len(audio_bytes) < 44 or not audio_bytes.startswith(b"RIFF"):
        return audio_bytes
    try:
        with wave.open(io.BytesIO(audio_bytes), "rb") as wf_in:
            nchannels = wf_in.getnchannels()
            sampwidth = wf_in.getsampwidth()
            framerate = wf_in.getframerate()
            comptype = wf_in.getcomptype()
            raw_frames = wf_in.readframes(wf_in.getnframes())
        if sampwidth != 2 or comptype != "NONE" or not raw_frames:
            return audio_bytes

        samples = array("h")
        samples.frombytes(raw_frames)
        if not samples:
            return audio_bytes

        max_abs = max((abs(s) for s in samples), default=0)
        target_peak = max(1, int(32767 * target_peak_ratio))
        scale = (target_peak / max_abs) if max_abs > 0 else 1.0
        # Avoid amplifying near-silence background hiss excessively
        scale = min(scale, 4.0)

        fade_samples = min(len(samples) // 4, max(1, int((framerate * 0.01) * nchannels)))
        total_len = len(samples)
        for i in range(total_len):
            val = samples[i] * scale
            if i < fade_samples:
                val *= i / fade_samples
            elif i >= total_len - fade_samples:
                val *= (total_len - 1 - i) / fade_samples
            if val > 32767:
                val = 32767
            elif val < -32768:
                val = -32768
            samples[i] = int(val)

        out_buf = io.BytesIO()
        with wave.open(out_buf, "wb") as wf_out:
            wf_out.setnchannels(nchannels)
            wf_out.setsampwidth(sampwidth)
            wf_out.setframerate(framerate)
            wf_out.writeframes(samples.tobytes())
        return out_buf.getvalue()
    except Exception:
        return audio_bytes


class SarvamSTT(STTProvider):
    """Speech-to-Text provider using Sarvam.ai Saaras model."""

    def __init__(
        self,
        api_key: str,
        base_url: str = DEFAULT_SARVAM_BASE_URL,
        model: str = "saaras:v4",
        timeout: float = DEFAULT_TIMEOUT_SECONDS,
    ) -> None:
        if not api_key:
            raise ProviderError("API key is required for SarvamSTT", provider_name="SarvamSTT")
        self.api_key = api_key
        self.base_url = base_url.rstrip("/")
        self.model = model
        self.timeout = timeout

    @staticmethod
    def _detect_audio_upload_meta(audio_bytes: bytes) -> tuple[str, str]:
        """Infer filename and MIME type from audio container header for Sarvam STT."""
        if len(audio_bytes) >= 12 and audio_bytes.startswith(b"RIFF") and audio_bytes[8:12] == b"WAVE":
            return "input.wav", "audio/wav"
        if len(audio_bytes) >= 8 and audio_bytes[4:8] == b"ftyp":
            return "input.m4a", "audio/mp4"
        if len(audio_bytes) >= 2 and audio_bytes[0] == 0xFF and (audio_bytes[1] & 0xF6) == 0xF0:
            return "input.aac", "audio/aac"
        if audio_bytes.startswith(b"ID3") or (len(audio_bytes) >= 2 and audio_bytes[0] == 0xFF and (audio_bytes[1] & 0xE0) == 0xE0):
            return "input.mp3", "audio/mpeg"
        if audio_bytes.startswith(b"OggS"):
            return "input.ogg", "audio/ogg"
        if audio_bytes.startswith(b"\x1aE\xdf\xa3"):
            return "input.webm", "audio/webm"
        return "input.wav", "audio/wav"

    async def transcribe(self, audio_bytes: bytes, language: str = "hi-IN") -> str:
        """Transcribe speech audio bytes into text via Sarvam STT REST API."""
        if not audio_bytes:
            raise ProviderError("Cannot transcribe empty audio bytes", provider_name="SarvamSTT")

        endpoint = f"{self.base_url}/speech-to-text"
        headers = {"api-subscription-key": self.api_key}
        fname, mime = self._detect_audio_upload_meta(audio_bytes)
        files = {"file": (fname, audio_bytes, mime)}
        data = {
            "model": self.model,
            "language_code": language,
        }
        if self.model == "saaras:v4" and (language or "").lower().startswith("hi"):
            data["mode"] = "codemix"

        try:
            client = _get_shared_http_client(self.timeout)
            response = await client.post(endpoint, headers=headers, files=files, data=data)

            if response.status_code != 200:
                raise ProviderError(
                    f"STT transcription failed with status {response.status_code}: {response.text}",
                    provider_name="SarvamSTT",
                    status_code=response.status_code,
                )

            payload = response.json()
            transcript = payload.get("transcript")
            if transcript is None:
                raise ProviderError("Missing 'transcript' in response payload", provider_name="SarvamSTT")

            return str(transcript)

        except httpx.HTTPError as err:
            raise ProviderError(f"HTTP network error during STT: {err}", provider_name="SarvamSTT") from err
        except Exception as err:
            if isinstance(err, ProviderError):
                raise
            raise ProviderError(f"Unexpected error during STT: {err}", provider_name="SarvamSTT") from err


class SarvamLLM(LLMProvider):
    """Large Language Model provider using Sarvam.ai Chat Completions API."""

    def __init__(
        self,
        api_key: str,
        base_url: str = DEFAULT_SARVAM_BASE_URL,
        model: str = "sarvam-105b-conversations",
        timeout: float = DEFAULT_TIMEOUT_SECONDS,
    ) -> None:
        if not api_key:
            raise ProviderError("API key is required for SarvamLLM", provider_name="SarvamLLM")
        self.api_key = api_key
        self.base_url = base_url.rstrip("/")
        self.model = model
        self.timeout = timeout

    async def complete(self, messages: list[dict[str, str]], **opts: Any) -> str:
        """Generate a chat completion response using Sarvam LLM API."""
        if not messages:
            raise ProviderError("Messages list cannot be empty", provider_name="SarvamLLM")

        endpoint = f"{self.base_url}/v1/chat/completions"
        headers = {
            "api-subscription-key": self.api_key,
            "Content-Type": "application/json",
        }
        payload: dict[str, Any] = {
            "model": opts.pop("model", self.model),
            "messages": messages,
            **opts,
        }

        try:
            client = _get_shared_http_client(self.timeout)
            response = await client.post(endpoint, headers=headers, json=payload)

            if response.status_code != 200:
                raise ProviderError(
                    f"LLM completion failed with status {response.status_code}: {response.text}",
                    provider_name="SarvamLLM",
                    status_code=response.status_code,
                )

            data = response.json()
            choices = data.get("choices")
            if not choices or not isinstance(choices, list):
                raise ProviderError("Invalid response format: 'choices' missing or empty", provider_name="SarvamLLM")

            message = choices[0].get("message", {})
            content = message.get("content")
            if content is None:
                raise ProviderError("Missing 'content' in completion choice message", provider_name="SarvamLLM")

            return str(content)

        except httpx.HTTPError as err:
            raise ProviderError(f"HTTP network error during LLM completion: {err}", provider_name="SarvamLLM") from err
        except Exception as err:
            if isinstance(err, ProviderError):
                raise
            raise ProviderError(f"Unexpected error during LLM completion: {err}", provider_name="SarvamLLM") from err


class SarvamTTS(TTSProvider):
    """Text-to-Speech provider using Sarvam.ai Instant Voice Cloning or Bulbul v3 fallback."""

    def __init__(
        self,
        api_key: str,
        base_url: str = DEFAULT_SARVAM_BASE_URL,
        model: str = "bulbul:v3",
        speaker: Optional[str] = None,
        voice_id: Optional[str] = None,
        pace: float = DEFAULT_TTS_PACE,
        timeout: float = DEFAULT_TIMEOUT_SECONDS,
    ) -> None:
        if not api_key:
            raise ProviderError("API key is required for SarvamTTS", provider_name="SarvamTTS")
        self.api_key = api_key
        self.base_url = base_url.rstrip("/")
        self.model = model
        self.speaker = speaker or os.getenv("SARVAM_TTS_SPEAKER") or DEFAULT_BULBUL_V3_SPEAKER
        self.voice_id = _resolve_sarvam_voice_id(voice_id)
        self.pace = pace
        self.timeout = timeout

    async def _synthesize_cloned(self, text: str, language: str) -> bytes:
        """Synthesize speech using Sarvam Instant Voice Cloning (/voices/clone)."""
        endpoint = f"{self.base_url}/voices/clone"
        headers = {"api-subscription-key": self.api_key}
        form_data: dict[str, str] = {
            "voice_id": self.voice_id,
            "text": text[:1000],
        }
        if language:
            form_data["language_code"] = language

        async with httpx.AsyncClient(timeout=self.timeout) as client:
            response = await client.post(endpoint, headers=headers, data=form_data)

        if response.status_code != 200:
            raise ProviderError(
                f"Cloned TTS synthesis failed with status {response.status_code}: {response.text}",
                provider_name="SarvamTTS",
                status_code=response.status_code,
            )

        data = response.json()
        audio_b64 = data.get("audio_b64") or data.get("audio")
        if not audio_b64 and isinstance(data.get("audios"), list) and data["audios"]:
            audio_b64 = data["audios"][0]
        if not audio_b64:
            raise ProviderError("Missing audio payload in cloned TTS response", provider_name="SarvamTTS")

        return base64.b64decode(audio_b64)

    async def _synthesize_bulbul(
        self,
        text: str,
        language: str,
        output_audio_codec: Optional[str] = None,
    ) -> bytes:
        """Synthesize speech using Sarvam Bulbul TTS REST API (/text-to-speech)."""
        endpoint = f"{self.base_url}/text-to-speech"
        headers = {
            "api-subscription-key": self.api_key,
            "Content-Type": "application/json",
        }
        payload: dict[str, Any] = {
            "text": text,
            "language_code": language,
            "speaker": self.speaker,
            "model": self.model,
            "pace": self.pace,
        }
        if output_audio_codec:
            payload["output_audio_codec"] = output_audio_codec
        if self.model == "bulbul:v2":
            payload["enable_preprocessing"] = True

        client = _get_shared_http_client(self.timeout)
        response = await client.post(endpoint, headers=headers, json=payload)

        if response.status_code != 200:
            raise ProviderError(
                f"TTS synthesis failed with status {response.status_code}: {response.text}",
                provider_name="SarvamTTS",
                status_code=response.status_code,
            )

        data = response.json()
        audios = data.get("audios")
        if not audios or not isinstance(audios, list):
            raise ProviderError("Missing or empty 'audios' in TTS response", provider_name="SarvamTTS")

        return base64.b64decode(audios[0])

    async def synthesize(self, text: str, language: str = "hi-IN") -> bytes:
        """Synthesize text into speech audio bytes via cloned voice or Bulbul v3 fallback."""
        if not text or not text.strip():
            raise ProviderError("Cannot synthesize empty text", provider_name="SarvamTTS")

        spoken_text = normalize_hindi_text_for_tts(text, language=language)

        try:
            if self.voice_id:
                try:
                    raw = await self._synthesize_cloned(spoken_text, language)
                    return normalize_wav_audio(raw)
                except Exception as clone_err:
                    logger.warning("Cloned TTS failed (%s); falling back to %s (%s)", clone_err, self.model, self.speaker)
            raw = await self._synthesize_bulbul(spoken_text, language)
            return normalize_wav_audio(raw)
        except httpx.HTTPError as err:
            raise ProviderError(f"HTTP network error during TTS synthesis: {err}", provider_name="SarvamTTS") from err
        except Exception as err:
            if isinstance(err, ProviderError):
                raise
            raise ProviderError(f"Unexpected error during TTS synthesis: {err}", provider_name="SarvamTTS") from err


def create_livekit_tts(
    *,
    api_key: Optional[str] = None,
    voice_id: Optional[str] = None,
    fallback_speaker: Optional[str] = None,
    target_language_code: str = "hi-IN",
    pace: float = DEFAULT_TTS_PACE,
) -> Any:
    """Create the LiveKit TTS plugin, preferring the configured soft Bulbul v3 voice."""
    from livekit.plugins import sarvam as lk_sarvam

    resolved_key = api_key or os.getenv("SARVAM_API_KEY", "")
    resolved_speaker = fallback_speaker or os.getenv("SARVAM_TTS_SPEAKER") or DEFAULT_BULBUL_V3_SPEAKER
    fallback_tts = lk_sarvam.TTS(
        api_key=resolved_key,
        target_language_code=target_language_code,
        model="bulbul:v3",
        speaker=resolved_speaker,
        pace=pace,
        min_buffer_size=20,
        output_audio_codec="mp3",
    )

    resolved_voice_id = _resolve_sarvam_voice_id(voice_id)
    if not resolved_voice_id:
        return fallback_tts

    return _build_sarvam_cloned_livekit_tts(
        api_key=resolved_key,
        voice_id=resolved_voice_id,
        target_language_code=target_language_code,
        fallback_tts=fallback_tts,
    )


def _build_sarvam_cloned_livekit_tts(
    *,
    api_key: str,
    voice_id: str,
    target_language_code: str,
    fallback_tts: Any,
) -> Any:
    """Build a LiveKit tts.TTS streaming adapter for Sarvam Instant Voice Cloning."""
    import aiohttp
    from livekit.agents import (
        APIConnectionError,
        APIConnectOptions,
        DEFAULT_API_CONNECT_OPTIONS,
        tokenize,
        tts,
        utils,
    )

    class _SarvamClonedSynthesizeStream(tts.SynthesizeStream):
        def __init__(self, *, parent_tts: "_SarvamClonedLiveKitTTS", conn_options: APIConnectOptions) -> None:
            super().__init__(tts=parent_tts, conn_options=conn_options)
            self._parent = parent_tts

        async def _stream_cloned_segment(
            self,
            sentence_text: str,
            segment_id: str,
            output_emitter: tts.AudioEmitter,
        ) -> bool:
            """Stream one sentence from Sarvam /voices/clone/ws; return True if audio was emitted."""
            emitted_any = False
            session = self._parent._ensure_session()
            url = f"{DEFAULT_SARVAM_CLONE_WS_URL}?send_completion_event=true"
            headers = {"api-subscription-key": self._parent._api_key}

            async with session.ws_connect(
                url,
                headers=headers,
                timeout=aiohttp.ClientTimeout(total=self._conn_options.timeout),
            ) as ws:
                await ws.send_str(json.dumps({
                    "type": "config",
                    "data": {
                        "voice_id": self._parent._voice_id,
                        "target_language_code": self._parent._target_language_code,
                        "output_audio_codec": "mp3",
                        "speech_sample_rate": str(self._parent.sample_rate),
                    },
                }))
                await ws.send_str(json.dumps({
                    "type": "text",
                    "data": {"text": sentence_text[:2500]},
                }))
                await ws.send_str(json.dumps({"type": "flush"}))

                async for msg in ws:
                    if msg.type == aiohttp.WSMsgType.TEXT:
                        ev = json.loads(msg.data)
                        ev_type = ev.get("type")
                        if ev_type == "audio":
                            b64 = ev.get("data", {}).get("audio")
                            if b64:
                                if not emitted_any:
                                    self._mark_started()
                                    emitted_any = True
                                output_emitter.push(base64.b64decode(b64))
                        elif ev_type == "event" and ev.get("data", {}).get("event_type") == "final":
                            break
                        elif ev_type == "error":
                            raise APIConnectionError(f"Sarvam clone WS error: {ev}")
                    elif msg.type in (aiohttp.WSMsgType.CLOSE, aiohttp.WSMsgType.CLOSED, aiohttp.WSMsgType.ERROR):
                        break

            return emitted_any

        async def _run(self, output_emitter: tts.AudioEmitter) -> None:
            request_id = utils.shortuuid()
            output_emitter.initialize(
                request_id=request_id,
                sample_rate=self._parent.sample_rate,
                num_channels=1,
                mime_type="audio/mp3",
                stream=True,
                frame_size_ms=50,
            )

            tokenizer = tokenize.basic.SentenceTokenizer()
            segments_ch = utils.aio.Chan[tokenize.SentenceStream]()

            async def _tokenize_input() -> None:
                word_stream = None
                async for item in self._input_ch:
                    if isinstance(item, str):
                        if word_stream is None:
                            word_stream = tokenizer.stream()
                            segments_ch.send_nowait(word_stream)
                        word_stream.push_text(item)
                    elif isinstance(item, self._FlushSentinel):
                        if word_stream is not None:
                            word_stream.end_input()
                            word_stream = None
                if word_stream is not None:
                    word_stream.end_input()
                segments_ch.close()

            async def _process_segments() -> None:
                async for word_stream in segments_ch:
                    parts = [word.token async for word in word_stream if word.token.strip()]
                    sentence_text = " ".join(parts).strip()
                    if not sentence_text:
                        continue
                    segment_id = uuid.uuid4().hex[:12]
                    output_emitter.start_segment(segment_id=segment_id)
                    emitted = False
                    try:
                        emitted = await self._stream_cloned_segment(sentence_text, segment_id, output_emitter)
                    except Exception as clone_err:
                        if emitted:
                            raise
                        logger.warning("Cloned LiveKit WS failed (%s); falling back to Bulbul v3", clone_err)

                    if not emitted:
                        rest_tts = SarvamTTS(
                            api_key=self._parent._api_key,
                            voice_id="",
                            speaker=getattr(self._parent._fallback_tts._opts, "speaker", DEFAULT_BULBUL_V3_SPEAKER),
                            pace=getattr(self._parent._fallback_tts._opts, "pace", 0.92),
                        )
                        mp3_bytes = await rest_tts._synthesize_bulbul(
                            sentence_text,
                            self._parent._target_language_code,
                            output_audio_codec="mp3",
                        )
                        self._mark_started()
                        output_emitter.push(mp3_bytes)
                    output_emitter.end_segment()

            tasks = [
                asyncio.create_task(_tokenize_input()),
                asyncio.create_task(_process_segments()),
            ]
            try:
                await asyncio.gather(*tasks)
            finally:
                await utils.aio.gracefully_cancel(*tasks)
                output_emitter.end_input()

    class _SarvamClonedLiveKitTTS(tts.TTS):
        def __init__(self) -> None:
            super().__init__(
                capabilities=tts.TTSCapabilities(streaming=True),
                sample_rate=22050,
                num_channels=1,
            )
            self._api_key = api_key
            self._voice_id = voice_id
            self._target_language_code = target_language_code
            self._fallback_tts = fallback_tts
            self._http_session: Optional[aiohttp.ClientSession] = None

        @property
        def model(self) -> str:
            return "sarvam-voice-cloning"

        @property
        def provider(self) -> str:
            return "Sarvam"

        def _ensure_session(self) -> aiohttp.ClientSession:
            if self._http_session is None or self._http_session.closed:
                self._http_session = aiohttp.ClientSession()
            return self._http_session

        def synthesize(
            self, text: str, *, conn_options: APIConnectOptions = DEFAULT_API_CONNECT_OPTIONS
        ) -> tts.ChunkedStream:
            return self._synthesize_with_stream(text, conn_options=conn_options)

        def stream(
            self, *, conn_options: APIConnectOptions = DEFAULT_API_CONNECT_OPTIONS
        ) -> tts.SynthesizeStream:
            return _SarvamClonedSynthesizeStream(parent_tts=self, conn_options=conn_options)

        async def aclose(self) -> None:
            if self._http_session and not self._http_session.closed:
                await self._http_session.close()
            if self._fallback_tts is not None:
                await self._fallback_tts.aclose()

    return _SarvamClonedLiveKitTTS()
