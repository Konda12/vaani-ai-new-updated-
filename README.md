# VaaniFlow AI

**Your business. Your language. Your voice.**

VaaniFlow AI is a multilingual, voice-first operations assistant for neighborhood kirana stores. Shopkeepers can speak or type commands in **Telugu (తెలుగు)**, **Hindi (हिन्दी)**, or **English** to create orders, check inventory, manage customer credit balances, record payments, and monitor automated low-stock/credit alerts—with human confirmation required before any stock or balance is modified.

## Key Capabilities

* **Multi-Agent Google ADK Orchestrator (`vaaniflow_orchestrator`):** Routes natural-language and voice commands to specialized ADK sub-agents (`order_agent`, `inventory_agent`, `payment_agent`) with multi-turn clarification when details (customer, product, quantity, payment method) are missing or ambiguous.
* **Multilingual Voice & Localized Chat (`te-IN`, `hi-IN`, `en-IN`):** Browser Web Speech API (`SpeechRecognition` + `speechSynthesis` TTS) with live interim transcripts, Telugu/Hindi/English UI localization, and phonetic/script normalization.
* **Human-in-the-Loop Confirmation:** Pending orders and pending payments are staged for shopkeeper review (`Confirm` / `Cancel`) before deducting stock or updating customer balances.
* **Smart Inventory & Automated Alerts:** Tracks stock levels, low-stock thresholds, quick restocking (`+5`/`+10`), and ≥80% customer credit-limit utilization alerts.
* **WebMCP Browser Tools:** Registers 6 store tools (`vaaniflow_ask_agent`, `vaaniflow_list_products`, `vaaniflow_list_customers`, `vaaniflow_list_orders`, `vaaniflow_list_payments`, `vaaniflow_get_alerts`) via `navigator.modelContext.registerTool`.
* **Graceful Offline/Quota Fallback:** If `GOOGLE_API_KEY` is missing or returns `402`/`429`, the backend automatically switches to its stateful multi-turn slot engine so every workflow remains operational.

---

## Architecture

```text
React + TypeScript SPA (frontend/src) + WebMCP Tools
              │
              │ HTTP / JSON (/api/*)
              ▼
       FastAPI Server (backend/vaaniflow/main.py)
        ├── Google ADK Multi-Agent Runner (adk_service.py)
        │     └── vaaniflow_orchestrator
        │           ├── order_agent
        │           ├── inventory_agent
        │           └── payment_agent
        ├── Gemini Structured Intent (gemini_service.py)
        └── Business Service Layer (services.py)
              │
              ▼
       SQLite Database (db.py · WAL mode)
```

For full system diagrams, ADK agent definitions, and data flows, see [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

---

## Quick Start (Local Setup)

### Prerequisites
* **Python 3.11+**
* **Node.js 20+** and **npm**
* Chrome or Microsoft Edge (recommended for browser Web Speech API voice input)

### 1. Clone the Repository
```bash
git clone https://github.com/ArsheelPatel06/Vaani-Flow.git
cd Vaani-Flow
```

### 2. Configure Environment Variables
Copy the example environment file and add your Google AI Studio / Gemini API key:

**Windows PowerShell:**
```powershell
Copy-Item backend\.env.example backend\.env
```
**macOS / Linux:**
```bash
cp backend/.env.example backend/.env
```

Edit `backend/.env`:
```env
GOOGLE_API_KEY=your_gemini_api_key_here
GEMINI_MODEL=gemini-3-flash-preview
GEMINI_LIVE_MODEL=gemini-3.1-flash-live-preview
DATABASE_PATH=./vaaniflow.db
```

### 3. Build the React Frontend
```bash
cd frontend
npm install
npm run build
cd ..
```

### 4. Start the Backend Server (Single-Port Full Stack)

**Windows PowerShell:**
```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install -r requirements.txt
python -m uvicorn vaaniflow.main:app --host 127.0.0.1 --port 8000
```

**macOS / Linux:**
```bash
cd backend
python3 -m venv .venv
source .venv/bin/activate
python -m pip install -r requirements.txt
python -m uvicorn vaaniflow.main:app --host 127.0.0.1 --port 8000
```

### 5. Access the Application
* **VaaniFlow AI Dashboard:** `http://127.0.0.1:8000`
* **Interactive API Docs (Swagger):** `http://127.0.0.1:8000/docs`
* **Health Check:** `http://127.0.0.1:8000/api/health`

*(Optional for frontend hot-reload during development: run `npm run dev` inside `frontend/` on `http://localhost:5173`, which proxies `/api` to port `8000`.)*

---

## Run with Docker

```bash
docker compose up --build
```
Open `http://localhost:8000`. Stop with `Ctrl+C` or `docker compose down`. SQLite data persists in the `vaaniflow_data` volume.

---

## Project Structure

```text
Vaani-Flow/
├── backend/
│   ├── .env.example
│   ├── requirements.txt
│   └── vaaniflow/
│       ├── agent/
│       │   └── agent.py          # Google ADK multi-agent hierarchy & FunctionTools
│       ├── adk_service.py        # ADK Runner, session state, Telugu/Hindi/English fallback
│       ├── db.py                 # SQLite schema & sample kirana seed data
│       ├── gemini_service.py     # Structured Gemini intent parser
│       ├── main.py               # FastAPI routes & React SPA static hosting
│       ├── schemas.py            # Pydantic v2 request/response models
│       └── services.py           # Transactional order, stock, credit, payment & alert logic
├── frontend/
│   ├── package.json
│   ├── vite.config.ts
│   └── src/
│       ├── App.tsx               # Overview, Voice, Orders, Inventory, Customers & Payments
│       ├── components/
│       │   └── VoiceAssistant.tsx # Localized mobile-sized voice/chat UI + confirmations
│       ├── api.ts                # Typed REST client
│       ├── types.ts              # Shared TypeScript interfaces
│       ├── webmcp.ts             # WebMCP browser tool registration
│       └── index.css             # Responsive dashboard & mobile chat styles
├── docs/
│   ├── ARCHITECTURE.md           # System, multi-agent & database architecture
│   ├── API.md                    # Complete REST API reference
│   └── GEMINI_LIVE_INTEGRATION.md # Gemini & Live API integration details
├── Dockerfile                    # Multi-stage Node + Python production build
├── docker-compose.yml
└── README.md
```

---

## Documentation
* [System Architecture](docs/ARCHITECTURE.md)
* [REST API Reference](docs/API.md)
* [Gemini & Live API Integration](docs/GEMINI_LIVE_INTEGRATION.md)
