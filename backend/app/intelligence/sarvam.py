"""Sarvam.ai provider implementations for STT, LLM, and TTS using async httpx."""

import os
import json
import uuid
import base64
import asyncio
import logging
from typing import Any, Optional
import httpx

from app.intelligence.base import STTProvider, LLMProvider, TTSProvider
from app.intelligence.exceptions import ProviderError

logger = logging.getLogger(__name__)

DEFAULT_SARVAM_BASE_URL = "https://api.sarvam.ai"
DEFAULT_SARVAM_CLONE_WS_URL = "wss://api.sarvam.ai/voices/clone/ws"
DEFAULT_TIMEOUT_SECONDS = 30.0
DEFAULT_BULBUL_V3_SPEAKER = "ashutosh"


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

    async def transcribe(self, audio_bytes: bytes, language: str = "hi-IN") -> str:
        """Transcribe speech audio bytes into text via Sarvam STT REST API."""
        if not audio_bytes:
            raise ProviderError("Cannot transcribe empty audio bytes", provider_name="SarvamSTT")

        endpoint = f"{self.base_url}/speech-to-text"
        headers = {"api-subscription-key": self.api_key}
        files = {"file": ("input.wav", audio_bytes, "audio/wav")}
        data = {
            "model": self.model,
            "language_code": language,
        }

        try:
            async with httpx.AsyncClient(timeout=self.timeout) as client:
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
            async with httpx.AsyncClient(timeout=self.timeout) as client:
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
        pace: float = 0.92,
        timeout: float = DEFAULT_TIMEOUT_SECONDS,
    ) -> None:
        if not api_key:
            raise ProviderError("API key is required for SarvamTTS", provider_name="SarvamTTS")
        self.api_key = api_key
        self.base_url = base_url.rstrip("/")
        self.model = model
        self.speaker = speaker or os.getenv("SARVAM_TTS_SPEAKER") or DEFAULT_BULBUL_V3_SPEAKER
        env_voice_id = os.getenv("SARVAM_VOICE_ID", "").strip()
        self.voice_id = env_voice_id if voice_id is None else voice_id.strip()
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

        async with httpx.AsyncClient(timeout=self.timeout) as client:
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

        try:
            if self.voice_id:
                try:
                    return await self._synthesize_cloned(text, language)
                except Exception as clone_err:
                    logger.warning("Cloned TTS failed (%s); falling back to %s (%s)", clone_err, self.model, self.speaker)
            return await self._synthesize_bulbul(text, language)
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
    pace: float = 0.92,
) -> Any:
    """Create the LiveKit TTS plugin, preferring the cloned reference voice when configured."""
    from livekit.plugins import sarvam as lk_sarvam

    resolved_key = api_key or os.getenv("SARVAM_API_KEY", "")
    resolved_speaker = fallback_speaker or os.getenv("SARVAM_TTS_SPEAKER") or DEFAULT_BULBUL_V3_SPEAKER
    fallback_tts = lk_sarvam.TTS(
        api_key=resolved_key,
        target_language_code=target_language_code,
        model="bulbul:v3",
        speaker=resolved_speaker,
        pace=pace,
        output_audio_codec="mp3",
    )

    resolved_voice_id = (os.getenv("SARVAM_VOICE_ID", "").strip() if voice_id is None else voice_id.strip())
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
