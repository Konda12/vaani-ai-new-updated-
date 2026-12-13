import os
import re
from pathlib import Path
from fastapi import FastAPI, HTTPException, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from dotenv import load_dotenv

load_dotenv()

from .db import init_db
from . import adk_service, gemini_service, services
from .schemas import (
    AgentChatInput,
    CustomerCreate,
    OrderDraft,
    PaymentInput,
    ProductCreate,
    ProductUpdate,
    UdhaarRepayInput,
    VoiceInterpretInput,
)

app = FastAPI(title="VaaniFlow AI", version="1.0.0")
app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173", "http://127.0.0.1:5173"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)
init_db()

BASE = Path(__file__).resolve().parents[2]
FRONTEND_DIST = BASE / "frontend" / "dist"


@app.get("/api/health")
def health():
    return {
        "status": "ok",
        "app": "VaaniFlow AI",
        "gemini_configured": gemini_service.is_gemini_configured(),
        "adk_agent": adk_service.root_agent.name,
        "gemini_model": os.getenv("GEMINI_MODEL", "gemini-3-flash-preview"),
        "gemini_live_model": os.getenv("GEMINI_LIVE_MODEL", "gemini-3.1-flash-live-preview"),
    }


@app.get("/api/dashboard")
def dashboard():
    return services.get_dashboard_summary()


@app.get("/api/alerts")
def alerts():
    return services.get_alerts()


@app.get("/api/products")
def products():
    return services.rows("SELECT * FROM products ORDER BY name")


@app.post("/api/products")
def add_product(payload: ProductCreate):
    try:
        return services.create_product(
            payload.name,
            payload.unit,
            payload.price,
            payload.stock,
            payload.low_stock_threshold,
            payload.id,
        )
    except services.BusinessError as e:
        raise HTTPException(status_code=400, detail=str(e))


@app.patch("/api/products/{product_id}")
def edit_product(product_id: str, payload: ProductUpdate):
    try:
        return services.update_product(
            product_id,
            stock=payload.stock,
            price=payload.price,
            low_stock_threshold=payload.low_stock_threshold,
        )
    except services.BusinessError as e:
        raise HTTPException(status_code=404, detail=str(e))


@app.get("/api/customers")
def customers():
    return services.rows("SELECT id,name,phone,credit_limit,outstanding FROM customers ORDER BY name")


@app.post("/api/customers")
def add_customer(payload: CustomerCreate):
    try:
        return services.create_customer(payload.name, payload.phone, payload.credit_limit)
    except services.BusinessError as e:
        raise HTTPException(status_code=400, detail=str(e))


@app.get("/api/orders")
def orders():
    return services.rows("""
        SELECT o.*, c.name customer_name, p.name product_name
        FROM orders o JOIN customers c ON c.id=o.customer_id
        JOIN products p ON p.id=o.product_id
        ORDER BY o.created_at DESC LIMIT 100
    """)


@app.post("/api/orders/draft")
def order_draft(payload: OrderDraft):
    try:
        return services.create_order_draft(
            payload.customer_id,
            payload.product_id,
            payload.quantity,
            payload.payment_mode,
            payload.idempotency_key,
        )
    except services.BusinessError as e:
        raise HTTPException(status_code=400, detail=str(e))


@app.post("/api/orders/{order_id}/confirm")
def order_confirm(order_id: str):
    try:
        return services.confirm_order(order_id)
    except services.BusinessError as e:
        raise HTTPException(status_code=400, detail=str(e))


@app.post("/api/orders/{order_id}/cancel")
def order_cancel(order_id: str):
    try:
        return services.cancel_order(order_id)
    except services.BusinessError as e:
        raise HTTPException(status_code=400, detail=str(e))


@app.get("/api/payments")
def list_payments():
    return services.rows("""
        SELECT p.*, c.name customer_name
        FROM payments p JOIN customers c ON c.id=p.customer_id
        ORDER BY p.created_at DESC LIMIT 100
    """)


@app.post("/api/payments")
def payment(payload: PaymentInput):
    try:
        return services.record_payment(
            payload.customer_id, payload.amount, payload.method, payload.note
        )
    except services.BusinessError as e:
        raise HTTPException(status_code=400, detail=str(e))


@app.get("/api/udhaar")
def udhaar_summary():
    return services.get_udhaar_summary()


@app.get("/api/customers/{customer_id}/ledger")
def customer_ledger(customer_id: str):
    try:
        return services.get_customer_ledger(customer_id)
    except services.BusinessError as e:
        raise HTTPException(status_code=404, detail=str(e))


@app.post("/api/customers/{customer_id}/repay")
def repay_customer_udhaar(customer_id: str, payload: UdhaarRepayInput):
    try:
        return services.repay_udhaar(
            customer_id, payload.amount, payload.method, payload.note
        )
    except services.BusinessError as e:
        status = 404 if "not found" in str(e).lower() else 400
        raise HTTPException(status_code=status, detail=str(e))


@app.post("/api/voice/interpret")
def voice_interpret(payload: VoiceInterpretInput):
    try:
        return gemini_service.interpret_voice_order(payload.transcript, payload.language)
    except gemini_service.GeminiServiceError as e:
        raise HTTPException(status_code=e.status_code, detail=str(e))


@app.post("/api/agent/chat")
async def agent_chat(payload: AgentChatInput):
    return await adk_service.run_adk_agent(
        payload.message, language=payload.language, session_id=payload.session_id
    )


# Lightweight in-memory WebRTC signaling. Media travels peer-to-peer; this server
# only relays call setup messages. Use HTTPS/WSS in production.
video_rooms: dict[str, set[WebSocket]] = {}


@app.websocket("/ws/video/{room_id}")
async def video_signaling(websocket: WebSocket, room_id: str):
    room_id = re.sub(r"[^a-zA-Z0-9_-]", "", room_id)[:64]
    if not room_id:
        await websocket.close(code=1008)
        return
    await websocket.accept()
    peers = video_rooms.setdefault(room_id, set())
    peers.add(websocket)
    try:
        # Let existing participants know another shop/customer joined.
        for peer in list(peers):
            if peer is not websocket:
                await peer.send_json({"type": "peer-joined"})
        while True:
            message = await websocket.receive_json()
            for peer in list(peers):
                if peer is not websocket:
                    try:
                        await peer.send_json(message)
                    except Exception:
                        peers.discard(peer)
    except WebSocketDisconnect:
        pass
    finally:
        peers.discard(websocket)
        for peer in list(peers):
            try:
                await peer.send_json({"type": "peer-left"})
            except Exception:
                peers.discard(peer)
        if not peers:
            video_rooms.pop(room_id, None)


if (FRONTEND_DIST / "assets").exists():
    app.mount("/assets", StaticFiles(directory=str(FRONTEND_DIST / "assets")), name="assets")


@app.get("/")
def home():
    index_file = FRONTEND_DIST / "index.html"
    if index_file.exists():
        return FileResponse(index_file)
    return {"message": "VaaniFlow AI API is running. Build frontend/ to serve the React UI."}
