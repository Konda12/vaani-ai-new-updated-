# VaaniFlow AI — System Architecture

## 1. High-Level Architecture

VaaniFlow AI uses a single-port architecture in production: FastAPI serves both the REST API (`/api/*`) and the compiled React + TypeScript SPA (`frontend/dist`).

```mermaid
flowchart LR
    User["Shopkeeper (Telugu / Hindi / English)"] -->|Voice or Text| UI["React SPA + Web Speech API + WebMCP"]
    UI -->|POST /api/agent/chat| API["FastAPI Backend"]
    UI -->|REST /api/orders, /api/products, /api/payments| Services["Business Service Layer"]
    API --> ADK["Google ADK Runner (adk_service.py)"]
    ADK --> Orch["vaaniflow_orchestrator"]
    Orch --> OA["order_agent"]
    Orch --> IA["inventory_agent"]
    Orch --> PA["payment_agent"]
    OA & IA & PA --> Services
    Services --> DB[("SQLite (WAL Mode)")]
```

---

## 2. Multi-Agent Design (Google ADK)

Defined in `backend/vaaniflow/agent/agent.py` and executed via `google.adk.runners.Runner` + `InMemorySessionService` in `backend/vaaniflow/adk_service.py`:

| Agent | Role | Tools |
|---|---|---|
| `vaaniflow_orchestrator` | Root multilingual router (`GEMINI_MODEL`) | Delegates to sub-agents |
| `order_agent` | Order drafting, stock & credit validation | `find_customer`, `list_inventory`, `check_stock`, `check_customer_credit`, `check_duplicate_order`, `prepare_order_draft` |
| `inventory_agent` | Stock lookups, restocking & store alerts | `list_inventory`, `check_stock`, `restock_product`, `get_low_stock_and_credit_alerts` |
| `payment_agent` | Customer balances, payment staging & order history | `find_customer`, `list_customers_summary`, `prepare_payment_confirmation`, `get_recent_orders` |

### Safety & Human Confirmation Invariant
* Agents **never** directly deduct stock, mutate customer balances, or finalize orders/payments.
* `prepare_order_draft` inserts a `pending` row in `orders`; only `POST /api/orders/{order_id}/confirm` (triggered by the shopkeeper clicking **Confirm**) deducts stock and increments `customers.outstanding` inside an atomic `BEGIN IMMEDIATE` transaction.
* `prepare_payment_confirmation` returns a `pending_confirmation` payload; only `POST /api/payments` (triggered after shopkeeper review) records the payment and reduces `customers.outstanding`.

---

## 3. Multilingual Voice & Clarification Flow

1. **Speech Capture:** `VoiceAssistant.tsx` uses the browser's `SpeechRecognition` (`te-IN`, `hi-IN`, `en-IN`) with `interimResults = true` to display live transcription while listening.
2. **Localization:** Switching the language dropdown updates all chat prompts, placeholders, buttons, and agent responses to Telugu, Hindi, or English.
3. **Multi-Turn Slot Resolution:** If a command is incomplete (e.g. missing customer, product, quantity, or payment method) or hits a credit limit, the backend preserves session slots and asks a targeted clarifying question with clickable quick-reply chips.
4. **Text-to-Speech (TTS):** Responses and confirmations are spoken aloud via `window.speechSynthesis` in the selected language.

---

## 4. Database Schema (`backend/vaaniflow/db.py`)

* **`customers`**: `id`, `name`, `phone` (UNIQUE), `credit_limit`, `outstanding`, `created_at`
* **`products`**: `id`, `name`, `unit`, `price`, `stock`, `low_stock_threshold`
* **`orders`**: `id`, `customer_id` (FK), `product_id` (FK), `quantity`, `unit`, `amount`, `payment_mode`, `status` (`pending` | `confirmed` | `cancelled`), `idempotency_key` (UNIQUE), `created_at`
* **`payments`**: `id`, `customer_id` (FK), `amount`, `method` (`cash` | `upi` | `bank`), `note`, `created_at`

---

## 5. WebMCP Browser Integration (`frontend/src/webmcp.ts`)

Registers 6 read/agent tools on `navigator.modelContext.registerTool` (and `window.__vaaniflowWebMCP`):
* `vaaniflow_ask_agent`
* `vaaniflow_list_products`
* `vaaniflow_list_customers`
* `vaaniflow_list_orders`
* `vaaniflow_list_payments`
* `vaaniflow_get_alerts`
