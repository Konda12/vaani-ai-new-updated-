# Gemini & Google ADK Integration

## Current Implementation

VaaniFlow AI integrates Google's **Gemini API** and **Google Agent Development Kit (`google-adk`)** on the server side:

1. **Multi-Agent Orchestrator (`backend/vaaniflow/agent/agent.py`):**
   - `vaaniflow_orchestrator` routes Telugu, Hindi, and English requests to `order_agent`, `inventory_agent`, and `payment_agent`.
   - Configured with `GEMINI_MODEL` (default: `gemini-3-flash-preview`) for turn-based ADK reasoning (`runner.run_async`).
   - `GEMINI_LIVE_MODEL` (default: `gemini-3.1-flash-live-preview`) is configured for bidirectional Gemini Live API native audio-to-audio streaming.
2. **Structured Intent Endpoint (`backend/vaaniflow/gemini_service.py`):**
   - `POST /api/voice/interpret` uses `google.genai.Client` with `response_schema=GeminiOrderIntent` and resolves extracted names against SQLite records.
3. **Graceful Fallback (`backend/vaaniflow/adk_service.py`):**
   - If `GOOGLE_API_KEY` is missing or returns `402`/`429`, `run_adk_agent()` automatically falls back to a stateful multi-turn slot engine supporting Telugu, Hindi, and English transcripts.

## Security & Reliability Rules

* Keep `GOOGLE_API_KEY` strictly server-side in `backend/.env` (never expose it in `frontend/src` or commit it to git).
* Agents only stage `pending` orders (`prepare_order_draft`) and `pending_confirmation` payments (`prepare_payment_confirmation`); database mutations only occur after explicit shopkeeper confirmation.

## Next Step: Full Bidirectional Live Audio

To upgrade from browser Web Speech API to end-to-end native audio streaming:
1. Add a FastAPI WebSocket endpoint (`/ws/live-voice`) using `runner.run_live()` with `GEMINI_LIVE_MODEL=gemini-3.1-flash-live-preview`.
2. Stream 16kHz PCM microphone audio from an `AudioWorklet` in `VoiceAssistant.tsx` and play returned audio chunks directly.
