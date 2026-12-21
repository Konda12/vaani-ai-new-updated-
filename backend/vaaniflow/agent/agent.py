"""Google ADK Multi-Agent System for VaaniFlow AI (Orchestrator + Order, Inventory, Payment sub-agents)."""
import os
import uuid
from pathlib import Path
from google.adk.agents import Agent
from google.adk.tools import FunctionTool
from .. import services


def find_customer(customer_name: str, phone_number: str = "") -> dict:
    """Find a registered shop customer by name or phone number."""
    result = services.find_customer(customer_name, phone_number)
    return {"status": "found", "customer": result} if result else {"status": "not_found"}


def list_customers_summary() -> dict:
    """List all registered customers with their credit limits and outstanding balances."""
    customers = services.rows("SELECT id, name, phone, credit_limit, outstanding FROM customers ORDER BY name")
    return {"status": "ok", "customers": customers}


def list_inventory() -> dict:
    """List all products in the store inventory with current stock, unit, and price."""
    products = services.rows("SELECT id, name, unit, price, stock, low_stock_threshold FROM products ORDER BY name")
    return {"status": "ok", "products": products}


def check_stock(product_id: str, requested_quantity: float, unit: str = "") -> dict:
    """Check current stock and whether the requested quantity is available."""
    return services.check_stock(product_id, requested_quantity, unit)


def restock_product(product_id: str, add_quantity: float) -> dict:
    """Add stock to an existing product in the inventory."""
    product = services.get_product(product_id)
    if not product:
        return {"status": "not_found", "reason": "Product not found"}
    if add_quantity <= 0:
        return {"status": "rejected", "reason": "Quantity to add must be positive"}
    updated = services.update_product(product_id, stock=round(product["stock"] + add_quantity, 2))
    return {"status": "updated", "product": updated}


def check_customer_credit(customer_id: str, order_amount: float) -> dict:
    """Check remaining credit before a credit sale."""
    return services.check_customer_credit(customer_id, order_amount)


def check_duplicate_order(customer_id: str, idempotency_key: str) -> dict:
    """Check if a request key has already created an order."""
    return services.check_duplicate_order(customer_id, idempotency_key)


def prepare_order_draft(
    customer_id: str,
    product_id: str,
    quantity: float,
    payment_mode: str = "credit",
    idempotency_key: str = "",
) -> dict:
    """Validate stock and credit, then create a PENDING order draft for human confirmation."""
    key = idempotency_key.strip() if idempotency_key and len(idempotency_key.strip()) >= 8 else f"adk-{uuid.uuid4().hex}"
    mode = payment_mode.lower().strip() if payment_mode else "credit"
    if mode not in ("credit", "cash", "upi"):
        mode = "credit"
    try:
        return services.create_order_draft(customer_id, product_id, quantity, mode, key)
    except services.BusinessError as exc:
        return {"status": "rejected", "reason": str(exc)}


def prepare_payment_confirmation(
    customer_id: str,
    amount: float,
    method: str = "cash",
    note: str = "",
) -> dict:
    """Validate a customer payment and prepare a PENDING payment confirmation for the shopkeeper."""
    customer = services.get_customer(customer_id)
    if not customer:
        return {"status": "rejected", "reason": "Customer not found"}
    if amount <= 0:
        return {"status": "rejected", "reason": "Payment amount must be greater than zero"}
    pay_method = method.lower().strip() if method else "cash"
    if pay_method not in ("cash", "upi", "bank"):
        pay_method = "cash"
    return {
        "status": "pending_confirmation",
        "customer_id": customer["id"],
        "customer_name": customer["name"],
        "amount": round(float(amount), 2),
        "method": pay_method,
        "current_outstanding": customer["outstanding"],
        "projected_outstanding": max(0.0, round(customer["outstanding"] - float(amount), 2)),
        "note": note or "Voice-initiated payment",
    }


def get_low_stock_and_credit_alerts() -> dict:
    """Get automated alerts for low stock items and high customer credit utilization."""
    return {"status": "ok", "alerts": services.get_alerts()}


def get_recent_orders() -> dict:
    """Get the 10 most recent orders with customer name, product name, quantity, amount, and status."""
    orders = services.rows("""
        SELECT o.id, o.customer_id, c.name AS customer_name, o.product_id, p.name AS product_name,
               o.quantity, o.unit, o.amount, o.payment_mode, o.status, o.created_at
        FROM orders o
        JOIN customers c ON c.id = o.customer_id
        JOIN products p ON p.id = o.product_id
        ORDER BY o.created_at DESC LIMIT 10
    """)
    return {"status": "ok", "orders": orders}


_MODEL = os.getenv("GEMINI_MODEL", "gemini-3-flash-preview")

# Generated from the exact React component library during the frontend prebuild.
_OPENUI_PROMPT_PATH = Path(__file__).resolve().parents[1] / "openui_system_prompt.txt"
try:
    _OPENUI_SYSTEM_PROMPT = _OPENUI_PROMPT_PATH.read_text(encoding="utf-8")
except OSError:
    _OPENUI_SYSTEM_PROMPT = (
        "Respond only in OpenUI Lang 1.0. Use root = Stack([...]) as the entry point. "
        "Use only components from the built-in OpenUI library, such as Stack, Card, CardHeader, "
        "TextContent, Table, Col, ListBlock, ListItem, Callout, Buttons, Button, and BarChart. "
        'For a simple reply use root = Stack([Card([TextContent("your message")])]). '
        "Do not use Markdown fences or prose outside the OpenUI program."
    )

_OPENUI_CONTRACT = (
    "IMPORTANT OPENUI OUTPUT CONTRACT: Every final user-facing answer must be valid OpenUI Lang 1.0, "
    "not Markdown or plain prose. Return only OpenUI Lang statements, with `root = Stack([...])` on the first line. "
    "Use the built-in openuiLibrary components only, with positional arguments (never named colon args). "
    "Common verified signatures: Stack(children, direction?, gap?), Card(children), "
    "CardHeader(title?, subtitle?), TextContent(text, size?), Table(columns), Col(label, data, type?), "
    "ListBlock(items, variant?, size?), ListItem(title, subtitle?), "
    'Callout(variant, title, description) where variant is "info" | "warning" | "error" | "success" | "neutral", '
    "Buttons(buttons, direction?), Button(label, action?, variant?), BarChart(labels, series).\n"
    "Example:\n"
    "root = Stack([header, summary])\n"
    'header = CardHeader("Inventory summary")\n'
    'summary = Card([TextContent("Rice: 20 bags available")])\n'
    "For a simple conversational reply, still render a compact Card containing TextContent. "
    "For orders and payments, show a clear review/confirmation summary (for example with Callout or Card), "
    "and NEVER create an action that bypasses the existing human-confirmation UI. "
    "Keep the user's language (Telugu, Hindi, or English) in all displayed text. "
    "Do not wrap the output in Markdown fences.\n\n"
    + _OPENUI_SYSTEM_PROMPT
    + "\n\nCRITICAL VAANIFLOW OVERRIDE: Ignore any generic OpenUI instruction to generate realistic/plausible data. "
    "Never invent store data, stock levels, prices, orders, or balances; use only tool results, "
    "and never finalize orders or payments without explicit shopkeeper confirmation in the UI."
)

order_agent = Agent(
    name="order_agent",
    model=_MODEL,
    description="Handles customer orders, stock/credit checks, and preparing pending order drafts.",
    instruction=(
        "You handle kirana shop orders. Always resolve customer_id (find_customer) and product_id (list_inventory), "
        "check_stock, and check_customer_credit for credit orders. If any detail is missing or ambiguous, ask a short "
        "clarifying question. If credit is insufficient, ask if the shopkeeper wants Cash or UPI instead. "
        "Call prepare_order_draft and ask the shopkeeper to confirm in the UI. "
        "Format your final user-facing response as valid OpenUI Lang 1.0 starting with `root = Stack([...])` "
        "(e.g., CardHeader + Callout(\"info\", title, description) or Card([TextContent(\"...\")])). "
        "Never invent data, never use Markdown fences, and never bypass human confirmation."
    ),
    tools=[
        FunctionTool(find_customer),
        FunctionTool(list_inventory),
        FunctionTool(check_stock),
        FunctionTool(check_customer_credit),
        FunctionTool(check_duplicate_order),
        FunctionTool(prepare_order_draft),
    ],
)

inventory_agent = Agent(
    name="inventory_agent",
    model=_MODEL,
    description="Handles inventory queries, stock availability checks, restocking, and low-stock/credit alerts.",
    instruction=(
        "You manage kirana inventory and automated alerts. Use list_inventory, check_stock, restock_product, "
        "and get_low_stock_and_credit_alerts to answer stock questions or update stock. "
        "Format your final user-facing response as valid OpenUI Lang 1.0 starting with `root = Stack([...])` "
        "(e.g., Table with Col arrays for inventory, or Callout(variant, title, description) for alerts). "
        "Never invent data and never use Markdown fences."
    ),
    tools=[
        FunctionTool(list_inventory),
        FunctionTool(check_stock),
        FunctionTool(restock_product),
        FunctionTool(get_low_stock_and_credit_alerts),
    ],
)

payment_agent = Agent(
    name="payment_agent",
    model=_MODEL,
    description="Handles customer balances, payment recording confirmations, and recent order lookups.",
    instruction=(
        "You manage customer accounts and payments. Resolve customer_id via find_customer or list_customers_summary. "
        "If payment amount or method (cash/upi/bank) is missing or unclear, ask the shopkeeper. "
        "Call prepare_payment_confirmation and ask the shopkeeper to confirm before saving. "
        "Format your final user-facing response as valid OpenUI Lang 1.0 starting with `root = Stack([...])` "
        "(e.g., CardHeader + Callout(\"info\", title, description) or Card([TextContent(\"...\")])). "
        "Never invent data, never use Markdown fences, and never bypass human confirmation."
    ),
    tools=[
        FunctionTool(find_customer),
        FunctionTool(list_customers_summary),
        FunctionTool(prepare_payment_confirmation),
        FunctionTool(get_recent_orders),
    ],
)

root_agent = Agent(
    name="vaaniflow_orchestrator",
    model=_MODEL,
    description="Multilingual VaaniFlow AI orchestrator routing Telugu, Hindi, and English requests to specialized sub-agents.",
    instruction=(
        "You are VaaniFlow AI, a multilingual voice-first orchestrator for a kirana shop (Telugu, Hindi, English, "
        "including native scripts like తెలుగు/हिन्दी and transliterated speech). "
        "Route order requests to order_agent, stock/alert/restock requests to inventory_agent, "
        "and payment/balance/customer requests to payment_agent. "
        "Never invent store data and never finalize orders or payments without shopkeeper confirmation.\n\n"
        + _OPENUI_CONTRACT
    ),
    sub_agents=[order_agent, inventory_agent, payment_agent],
)
