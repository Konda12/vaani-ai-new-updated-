# VaaniFlow AI — REST API Reference

Base URL (local): `http://127.0.0.1:8000`
Interactive OpenAPI / Swagger UI: `http://127.0.0.1:8000/docs`

---

## System & Dashboard

| Method | Endpoint | Description |
|---|---|---|
| `GET` | `/api/health` | Returns `status`, `gemini_configured`, `adk_agent`, `gemini_model`, `gemini_live_model` |
| `GET` | `/api/dashboard` | Returns total confirmed sales, order counts, outstanding credit, inventory counts, alert count |
| `GET` | `/api/alerts` | Returns active low-stock and ≥80% credit-utilization alerts |

---

## Products & Inventory

| Method | Endpoint | Description |
|---|---|---|
| `GET` | `/api/products` | List all products ordered by name |
| `POST` | `/api/products` | Create a new product (`name`, `unit`, `price`, `stock`, `low_stock_threshold`) |
| `PATCH` | `/api/products/{product_id}` | Update `stock`, `price`, or `low_stock_threshold` |

---

## Customers & Payments

| Method | Endpoint | Description |
|---|---|---|
| `GET` | `/api/customers` | List all customers with `credit_limit` and `outstanding` |
| `POST` | `/api/customers` | Register a new customer (`name`, `phone`, `credit_limit`) |
| `GET` | `/api/payments` | List recent payment records |
| `POST` | `/api/payments` | Record a payment (`cash`/`upi`/`bank`) reducing `outstanding`, or `credit` adding Udhaar debit |
| `GET` | `/api/udhaar` | Get `total_outstanding`, `due_customers`, and recent Udhaar `ledger` entries |
| `GET` | `/api/customers/{customer_id}/ledger` | Get Udhaar debit/credit ledger entries for a customer |
| `POST` | `/api/customers/{customer_id}/repay` | Record an Udhaar repayment (`amount`, `method`: `cash`/`upi`/`bank`, `note`) |

---

## Orders (Two-Step Draft & Confirm)

| Method | Endpoint | Description |
|---|---|---|
| `GET` | `/api/orders` | List recent 100 orders joined with customer and product names |
| `POST` | `/api/orders/draft` | Validate stock, credit, and `idempotency_key`; create a `pending` order |
| `POST` | `/api/orders/{order_id}/confirm` | Atomically re-validate and confirm order, deduct stock, update credit |
| `POST` | `/api/orders/{order_id}/cancel` | Cancel a `pending` order without modifying stock or credit |

### Example: Draft an Order
```json
POST /api/orders/draft
{
  "customer_id": "CUST001",
  "product_id": "RICE25",
  "quantity": 2,
  "payment_mode": "cash",
  "idempotency_key": "demo-order-0001"
}
```

---

## Voice & Google ADK Multi-Agent

| Method | Endpoint | Description |
|---|---|---|
| `POST` | `/api/agent/chat` | Run `vaaniflow_orchestrator` (`message`, `language`, `session_id`); returns `reply`, `sub_agent`, `tool_calls`, `pending_order`, `pending_payment`, `suggested_replies` |
| `POST` | `/api/voice/interpret` | Structured Gemini intent extraction (`transcript`, `language`) |

### Example: Multi-Agent Chat
```json
POST /api/agent/chat
{
  "message": "రమేష్ కి 2 రైస్ బ్యాగ్స్ ఆర్డర్ చెయ్యి",
  "language": "te-IN",
  "session_id": "vf-demo-1"
}
```

---

## Live Video Assistance (WebRTC Signaling)

| Protocol | Endpoint | Description |
|---|---|---|
| `WS` | `/ws/video/{room_id}` | In-memory WebRTC signaling room relaying `peer-joined`, `offer`, `answer`, `ice`, `hangup`, and `peer-left` messages |
