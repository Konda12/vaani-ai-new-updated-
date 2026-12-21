import json
import os
import re
import uuid
from google.adk.runners import Runner
from google.adk.sessions import InMemorySessionService
from google.genai import errors as genai_errors
from google.genai import types
from .agent.agent import root_agent
from . import services

APP_NAME = "vaaniflow_ai"
_session_service = InMemorySessionService()
_runner = Runner(agent=root_agent, app_name=APP_NAME, session_service=_session_service)

_session_slots: dict[str, dict] = {}

# Multilingual / phonetic speech-to-text normalization (Telugu, Hindi, English)
_PHRASE_ALIASES = {
    "రమేష్": " ramesh ",
    "సురేష్": " suresh ",
    "అనన్య": " ananya ",
    "रमेश": " ramesh ",
    "सुरेश": " suresh ",
    "अनन्या": " ananya ",
    "రైస్": " rice bag ",
    "బియ్యం": " rice bag ",
    "चावल": " rice bag ",
    "ఆయిల్": " cooking oil ",
    "నూనె": " cooking oil ",
    "तेल": " cooking oil ",
    "చక్కెర": " sugar ",
    "పంచదార": " sugar ",
    "షుగర్": " sugar ",
    "चीनी": " sugar ",
    "పప్పు": " toor dal ",
    "దాల్": " toor dal ",
    "दाल": " toor dal ",
    "ఆర్డర్": " order ",
    "చెయ్యి": " order ",
    "చేయి": " order ",
    "కావాలి": " order ",
    "ऑर्डर": " order ",
    "चाहिए": " order ",
    "రూపాయలు": " rupees ",
    "రూపాయ": " rupees ",
    "చెల్లించాడు": " paid ",
    "కట్టాడు": " paid ",
    "दिए": " paid ",
    "भुगतान": " payment ",
    "बकाया": " due ",
    "रुपये": " rupees ",
    "క్యాష్": " cash ",
    "నగదు": " cash ",
    "नकद": " cash ",
    "యూపీఐ": " upi ",
    "వన్": " 1 ",
    "ఒకటి": " 1 ",
    "ఒక": " 1 ",
    "एक": " 1 ",
    "టు": " 2 ",
    "టూ": " 2 ",
    "రెండు": " 2 ",
    "दो": " 2 ",
    "త్రీ": " 3 ",
    "మూడు": " 3 ",
    "तीन": " 3 ",
    "ఫోర్": " 4 ",
    "నాలుగు": " 4 ",
    "चार": " 4 ",
    "ఫైవ్": " 5 ",
    "ఐదు": " 5 ",
    "पांच": " 5 ",
    "టెన్": " 10 ",
    "పది": " 10 ",
    "दस": " 10 ",
}

_WORD_NUMBERS = {
    "one": "1",
    "two": "2",
    "three": "3",
    "four": "4",
    "five": "5",
    "six": "6",
    "seven": "7",
    "eight": "8",
    "nine": "9",
    "ten": "10",
}


def _normalize_transcript(raw: str) -> str:
    text = raw.lower()
    # Collapse spaced thousands from STT (e.g. "4 000" -> "4000")
    text = re.sub(r"(\d)\s+(000\b)", r"\1\2", text)
    for src, dst in _PHRASE_ALIASES.items():
        text = text.replace(src, dst)
    for word, digit in _WORD_NUMBERS.items():
        text = re.sub(rf"\b{word}\b", digit, text)
    return re.sub(r"\s+", " ", text).strip()


def _lang_code(language: str) -> str:
    if language.startswith("te"):
        return "te"
    if language.startswith("hi"):
        return "hi"
    return "en"


_MESSAGES = {
    "en": {
        "cleared": "Cleared the current request. How can I help you next?",
        "alerts_healthy": "All stock levels and customer credit balances look healthy.",
        "alerts_header": "Active store alerts:\n{lines}",
        "inventory_item": "{name} has {stock} {unit} in stock (₹{price}/{unit}).",
        "inventory_all": "Current inventory: {summary}.",
        "ask_pay_customer": "Which customer made this payment?",
        "ask_pay_amount": "How much did {name} pay? (Current outstanding: ₹{due})",
        "ask_pay_method": "Confirming ₹{amount} payment from {name}: was it Cash, UPI, or Bank transfer?",
        "confirm_payment": "Please confirm payment: {name} paid ₹{amount} via {method}. Outstanding will drop from ₹{cur} to ₹{proj}.",
        "ask_order_customer": "Which customer is this order for?",
        "ask_order_product": "Which product would {name} like to order?",
        "ask_order_qty": "How many {unit}s of {product} does {name} need? (In stock: {stock} {unit})",
        "order_prepared": "Prepared pending order {order_id} for {customer}: {qty} {unit} of {product} totaling ₹{amount} ({mode}). Please review and confirm to update stock.",
        "credit_exceeded": "{err}. Should I prepare this order as Cash or UPI instead?",
        "order_rejected": "Cannot prepare order: {err}",
        "help": "I can help with orders, customer payments, inventory stock, or alerts. Try: “Ramesh ki 2 rice bags order cheyyi” or “Ramesh paid 500 cash”.",
    },
    "te": {
        "cleared": "ప్రస్తుత అభ్యర్థనను క్లియర్ చేశాను. తర్వాత ఎలా సహాయం చేయను?",
        "alerts_healthy": "స్టాక్ మరియు కస్టమర్ క్రెడిట్ బ్యాలెన్స్‌లు అన్నీ బాగున్నాయి.",
        "alerts_header": "ప్రస్తుత స్టోర్ అలర్ట్‌లు:\n{lines}",
        "inventory_item": "{name} స్టాక్‌లో {stock} {unit} అందుబాటులో ఉంది (₹{price}/{unit}).",
        "inventory_all": "ప్రస్తుత స్టాక్: {summary}.",
        "ask_pay_customer": "ఈ పేమెంట్ ఏ కస్టమర్ చేశారు?",
        "ask_pay_amount": "{name} ఎంత పేమెంట్ చేశారు? (ప్రస్తుత బాకీ: ₹{due})",
        "ask_pay_method": "{name} చేసిన ₹{amount} పేమెంట్ Cash, UPI, లేదా Bank ద్వారా జరిగిందా?",
        "confirm_payment": "దయచేసి పేమెంట్ నిర్ధారించండి: {name} ₹{amount} ({method}) చెల్లించారు. బాకీ ₹{cur} నుండి ₹{proj}కి తగ్గుతుంది.",
        "ask_order_customer": "ఈ ఆర్డర్ ఏ కస్టమర్ కోసం?",
        "ask_order_product": "{name} ఏ వస్తువు ఆర్డర్ చేయాలనుకుంటున్నారు?",
        "ask_order_qty": "{name} కి {product} ఎన్ని {unit} కావాలి? (స్టాక్: {stock} {unit})",
        "order_prepared": "{customer} కోసం ఆర్డర్ {order_id} సిద్ధమైంది: {qty} {unit} {product}, మొత్తం ₹{amount} ({mode}). స్టాక్ అప్‌డేట్ చేయడానికి నిర్ధారించండి.",
        "credit_exceeded": "{err}. ఈ ఆర్డర్‌ను Cash లేదా UPI ద్వారా సిద్ధం చేయమంటారా?",
        "order_rejected": "ఆర్డర్ సిద్ధం చేయలేకపోయాము: {err}",
        "help": "ఆర్డర్లు, పేమెంట్లు, స్టాక్ లేదా అలర్ట్‌లలో నేను సహాయం చేయగలను. ఉదా: “రమేష్ కి 2 రైస్ బ్యాగ్స్ ఆర్డర్ చెయ్యి” లేదా “రమేష్ 500 క్యాష్ కట్టాడు”.",
    },
    "hi": {
        "cleared": "मौजूदा अनुरोध साफ़ कर दिया है। आगे मैं आपकी क्या मदद करूँ?",
        "alerts_healthy": "सभी स्टॉक और ग्राहक क्रेडिट बैलेंस ठीक हैं।",
        "alerts_header": "सक्रिय स्टोर अलर्ट:\n{lines}",
        "inventory_item": "{name} का स्टॉक {stock} {unit} उपलब्ध है (₹{price}/{unit})।",
        "inventory_all": "वर्तमान स्टॉक: {summary}।",
        "ask_pay_customer": "यह भुगतान किस ग्राहक ने किया है?",
        "ask_pay_amount": "{name} ने कितने रुपये दिए? (बकाया: ₹{due})",
        "ask_pay_method": "{name} का ₹{amount} भुगतान Cash, UPI, या Bank से हुआ?",
        "confirm_payment": "कृपया भुगतान की पुष्टि करें: {name} ने {method} से ₹{amount} दिए। बकाया ₹{cur} से ₹{proj} हो जाएगा।",
        "ask_order_customer": "यह ऑर्डर किस ग्राहक के लिए है?",
        "ask_order_product": "{name} को कौन सा सामान ऑर्डर करना है?",
        "ask_order_qty": "{name} को {product} के कितने {unit} चाहिए? (स्टॉक: {stock} {unit})",
        "order_prepared": "{customer} के लिए ऑर्डर {order_id} तैयार है: {qty} {unit} {product}, कुल ₹{amount} ({mode})। स्टॉक अपडेट करने के लिए पुष्टि करें।",
        "credit_exceeded": "{err}। क्या मैं यह ऑर्डर Cash या UPI से तैयार करूँ?",
        "order_rejected": "ऑर्डर तैयार नहीं हो सका: {err}",
        "help": "मैं ऑर्डर, भुगतान, स्टॉक और अलर्ट में मदद कर सकता हूँ। जैसे: “रमेश को 2 राइस बैग ऑर्डर करो” या “रमेश ने 500 कैश दिए”।",
    },
}


def _msg(language: str, key: str, **kwargs) -> str:
    lang = _lang_code(language)
    template = _MESSAGES.get(lang, _MESSAGES["en"])[key]
    return template.format(**kwargs)


def _language_label(language: str) -> str:
    if language.startswith("te"):
        return "Telugu (or clear English if needed)"
    if language.startswith("hi"):
        return "Hindi (or clear English if needed)"
    return "English"


def _match_product(normalized: str, products: list[dict]):
    for p in products:
        if p["name"].lower() in normalized or p["id"].lower() in normalized:
            return p
    for p in products:
        first_word = p["name"].lower().split()[0]
        if len(first_word) >= 3 and first_word in normalized:
            return p
    return None


def _match_customer(normalized: str, customers: list[dict]):
    for c in customers:
        if c["name"].lower() in normalized or (c["phone"] and c["phone"] in normalized):
            return c
    return None


def _extract_method(normalized: str) -> str | None:
    if "cash" in normalized:
        return "cash"
    if "upi" in normalized or "gpay" in normalized or "phonepe" in normalized or "paytm" in normalized:
        return "upi"
    if "bank" in normalized or "transfer" in normalized or "neft" in normalized:
        return "bank"
    if "credit" in normalized or "khata" in normalized or "udhar" in normalized:
        return "credit"
    return None


def _q(value: object) -> str:
    return json.dumps(str(value), ensure_ascii=False)


def _openui_card(message: str, title: str | None = None) -> str:
    if title:
        return (
            "root = Stack([header, body])\n"
            f"header = CardHeader({_q(title)})\n"
            f"body = Card([TextContent({_q(message)})])"
        )
    return (
        "root = Stack([body])\n"
        f"body = Card([TextContent({_q(message)})])"
    )


def _openui_callout(variant: str, title: str, description: str) -> str:
    safe_variant = variant if variant in ("info", "warning", "error", "success", "neutral") else "info"
    return (
        "root = Stack([notice])\n"
        f"notice = Callout({_q(safe_variant)}, {_q(title)}, {_q(description)})"
    )


def _openui_alerts(alerts: list[dict], language: str) -> str:
    if not alerts:
        return _openui_callout("success", "Store Alerts", _msg(language, "alerts_healthy"))
    lines = ["root = Stack([header, " + ", ".join(f"alert{i}" for i in range(len(alerts))) + "])"]
    lines.append('header = CardHeader("Active Store Alerts")')
    for i, a in enumerate(alerts):
        variant = "error" if a.get("severity") == "high" else "warning"
        lines.append(f"alert{i} = Callout({_q(variant)}, {_q(a['title'])}, {_q(a['message'])})")
    return "\n".join(lines)


def _openui_inventory_table(products: list[dict]) -> str:
    names = json.dumps([p["name"] for p in products], ensure_ascii=False)
    stocks = json.dumps([f"{p['stock']} {p['unit']}" for p in products], ensure_ascii=False)
    prices = json.dumps([f"₹{p['price']:.2f}/{p['unit']}" for p in products], ensure_ascii=False)
    return (
        "root = Stack([header, tbl])\n"
        'header = CardHeader("Current Inventory", "Live stock snapshot")\n'
        f'tbl = Table([Col("Item", {names}), Col("Stock", {stocks}), Col("Price", {prices})])'
    )


def _fallback_agent_response(session_id: str, message: str, language: str, upstream_error: str) -> dict:
    """Multi-agent stateful fallback handling Telugu/Hindi/English STT and slot clarification."""
    normalized = _normalize_transcript(message)
    tool_calls = []

    if normalized in ("reset", "cancel", "clear", "start over"):
        _session_slots.pop(session_id, None)
        speech = _msg(language, "cleared")
        return {
            "mode": "fallback",
            "agent": root_agent.name,
            "sub_agent": "vaaniflow_orchestrator",
            "session_id": session_id,
            "reply": _openui_card(speech),
            "speech_text": speech,
            "tool_calls": [],
            "pending_order": None,
            "pending_payment": None,
            "suggested_replies": ["Ramesh ki 2 rice bags order cheyyi", "Ramesh paid 500 cash", "Check low stock alerts"],
            "warning": upstream_error,
        }

    # 1. Alerts query -> inventory_agent
    if "alert" in normalized or "low stock" in normalized or "warning" in normalized:
        _session_slots.pop(session_id, None)
        alerts = services.get_alerts()
        tool_calls.append({"name": "get_low_stock_and_credit_alerts", "result": {"count": len(alerts)}})
        speech = (
            _msg(language, "alerts_healthy")
            if not alerts
            else _msg(language, "alerts_header", lines="\n".join(f"• {a['title']}: {a['message']}" for a in alerts))
        )
        return {
            "mode": "fallback",
            "agent": root_agent.name,
            "sub_agent": "inventory_agent",
            "session_id": session_id,
            "reply": _openui_alerts(alerts, language),
            "speech_text": speech,
            "tool_calls": tool_calls,
            "pending_order": None,
            "pending_payment": None,
            "suggested_replies": [],
            "warning": upstream_error,
        }

    products = services.rows("SELECT * FROM products ORDER BY name")
    customers = services.rows("SELECT * FROM customers ORDER BY name")

    matched_product = _match_product(normalized, products)
    matched_customer = _match_customer(normalized, customers)
    qty_match = re.search(r"\b(\d+(?:\.\d+)?)\b", normalized)
    num_val = float(qty_match.group(1)) if qty_match else None
    method_val = _extract_method(normalized)

    is_payment_phrase = any(w in normalized for w in ("pay", "paid", "payment", "received", "rupees", "rs", "₹", "due"))
    is_order_phrase = "order" in normalized or matched_product is not None

    slots = _session_slots.get(session_id, {})

    # Switch intent if the user explicitly speaks a different action
    if is_payment_phrase and not matched_product:
        if slots.get("intent") == "order":
            slots = {}
        intent = "payment"
    elif is_order_phrase and not is_payment_phrase:
        if slots.get("intent") == "payment":
            slots = {}
        intent = "order"
    else:
        intent = slots.get("intent") or "order"

    # 2. Inventory / stock query -> inventory_agent
    if not slots and ("how many" in normalized or "stock" in normalized or "available" in normalized) and not (matched_customer and num_val):
        tool_calls.append({"name": "list_inventory", "result": {"product_count": len(products)}})
        if matched_product:
            speech = _msg(language, "inventory_item", name=matched_product["name"], stock=matched_product["stock"], unit=matched_product["unit"], price=f"{matched_product['price']:.2f}")
            reply = _openui_card(speech, matched_product["name"])
        else:
            summary = ", ".join(f"{p['name']}: {p['stock']} {p['unit']}" for p in products)
            speech = _msg(language, "inventory_all", summary=summary)
            reply = _openui_inventory_table(products)
        return {
            "mode": "fallback",
            "agent": root_agent.name,
            "sub_agent": "inventory_agent",
            "session_id": session_id,
            "reply": reply,
            "speech_text": speech,
            "tool_calls": tool_calls,
            "pending_order": None,
            "pending_payment": None,
            "suggested_replies": [],
            "warning": upstream_error,
        }

    # 3. Payment flow -> payment_agent
    if intent == "payment":
        slots["intent"] = "payment"
        if matched_customer:
            slots["customer_id"] = matched_customer["id"]
            slots["customer_name"] = matched_customer["name"]
        if num_val and num_val > 0:
            slots["amount"] = num_val
        if method_val and method_val in ("cash", "upi", "bank"):
            slots["method"] = method_val

        _session_slots[session_id] = slots

        if not slots.get("customer_id"):
            speech = _msg(language, "ask_pay_customer")
            return {
                "mode": "fallback",
                "agent": root_agent.name,
                "sub_agent": "payment_agent",
                "session_id": session_id,
                "reply": _openui_card(speech, "Payment"),
                "speech_text": speech,
                "tool_calls": tool_calls,
                "pending_order": None,
                "pending_payment": None,
                "suggested_replies": [c["name"] for c in customers[:4]],
                "warning": upstream_error,
            }
        if not slots.get("amount"):
            cust = services.get_customer(slots["customer_id"])
            due = cust["outstanding"] if cust else 0
            speech = _msg(language, "ask_pay_amount", name=slots["customer_name"], due=f"{due:.2f}")
            return {
                "mode": "fallback",
                "agent": root_agent.name,
                "sub_agent": "payment_agent",
                "session_id": session_id,
                "reply": _openui_card(speech, "Payment Amount"),
                "speech_text": speech,
                "tool_calls": tool_calls,
                "pending_order": None,
                "pending_payment": None,
                "suggested_replies": ["500", "1000", str(int(due)) if due > 0 else "250"],
                "warning": upstream_error,
            }
        if not slots.get("method"):
            speech = _msg(language, "ask_pay_method", amount=f"{slots['amount']:.2f}", name=slots["customer_name"])
            return {
                "mode": "fallback",
                "agent": root_agent.name,
                "sub_agent": "payment_agent",
                "session_id": session_id,
                "reply": _openui_card(speech, "Payment Method"),
                "speech_text": speech,
                "tool_calls": tool_calls,
                "pending_order": None,
                "pending_payment": None,
                "suggested_replies": ["Cash", "UPI", "Bank transfer"],
                "warning": upstream_error,
            }

        cust = services.get_customer(slots["customer_id"])
        pending_payment = {
            "status": "pending_confirmation",
            "customer_id": cust["id"],
            "customer_name": cust["name"],
            "amount": round(float(slots["amount"]), 2),
            "method": slots["method"],
            "current_outstanding": cust["outstanding"],
            "projected_outstanding": max(0.0, round(cust["outstanding"] - float(slots["amount"]), 2)),
            "note": "Voice-initiated payment",
        }
        tool_calls.append({"name": "prepare_payment_confirmation", "result": pending_payment})
        _session_slots.pop(session_id, None)
        speech = _msg(
            language,
            "confirm_payment",
            name=cust["name"],
            amount=f"{pending_payment['amount']:.2f}",
            method=pending_payment["method"].upper(),
            cur=f"{cust['outstanding']:.2f}",
            proj=f"{pending_payment['projected_outstanding']:.2f}",
        )
        return {
            "mode": "fallback",
            "agent": root_agent.name,
            "sub_agent": "payment_agent",
            "session_id": session_id,
            "reply": _openui_callout("info", "Confirm Payment", speech),
            "speech_text": speech,
            "tool_calls": tool_calls,
            "pending_order": None,
            "pending_payment": pending_payment,
            "suggested_replies": [],
            "warning": upstream_error,
        }

    # 4. Order flow -> order_agent
    if matched_customer or matched_product or num_val or slots:
        slots["intent"] = "order"
        if matched_customer:
            slots["customer_id"] = matched_customer["id"]
            slots["customer_name"] = matched_customer["name"]
        if matched_product:
            slots["product_id"] = matched_product["id"]
            slots["product_name"] = matched_product["name"]
        if num_val and num_val > 0 and num_val < 1000:
            slots["quantity"] = num_val
        if method_val and method_val in ("credit", "cash", "upi"):
            slots["payment_mode"] = method_val

        _session_slots[session_id] = slots

        if not slots.get("customer_id"):
            speech = _msg(language, "ask_order_customer")
            return {
                "mode": "fallback",
                "agent": root_agent.name,
                "sub_agent": "order_agent",
                "session_id": session_id,
                "reply": _openui_card(speech, "New Order"),
                "speech_text": speech,
                "tool_calls": tool_calls,
                "pending_order": None,
                "pending_payment": None,
                "suggested_replies": [c["name"] for c in customers[:4]],
                "warning": upstream_error,
            }
        if not slots.get("product_id"):
            speech = _msg(language, "ask_order_product", name=slots["customer_name"])
            return {
                "mode": "fallback",
                "agent": root_agent.name,
                "sub_agent": "order_agent",
                "session_id": session_id,
                "reply": _openui_card(speech, "Select Product"),
                "speech_text": speech,
                "tool_calls": tool_calls,
                "pending_order": None,
                "pending_payment": None,
                "suggested_replies": [p["name"] for p in products[:4]],
                "warning": upstream_error,
            }
        if not slots.get("quantity"):
            prod = services.get_product(slots["product_id"])
            speech = _msg(language, "ask_order_qty", unit=prod["unit"], product=prod["name"], name=slots["customer_name"], stock=prod["stock"])
            return {
                "mode": "fallback",
                "agent": root_agent.name,
                "sub_agent": "order_agent",
                "session_id": session_id,
                "reply": _openui_card(speech, "Order Quantity"),
                "speech_text": speech,
                "tool_calls": tool_calls,
                "pending_order": None,
                "pending_payment": None,
                "suggested_replies": ["1", "2", "5", "10"],
                "warning": upstream_error,
            }

        payment_mode = slots.get("payment_mode", "credit")
        cust = services.get_customer(slots["customer_id"])
        prod = services.get_product(slots["product_id"])
        qty = float(slots["quantity"])
        tool_calls.append({"name": "find_customer", "result": {"id": cust["id"], "name": cust["name"]}})
        tool_calls.append({"name": "check_stock", "result": services.check_stock(prod["id"], qty, prod["unit"])})

        try:
            draft = services.create_order_draft(
                cust["id"], prod["id"], qty, payment_mode, f"fb-{uuid.uuid4().hex[:12]}"
            )
            tool_calls.append({"name": "prepare_order_draft", "result": draft})
            _session_slots.pop(session_id, None)
            speech = _msg(
                language,
                "order_prepared",
                order_id=draft["order_id"],
                customer=draft["customer"],
                qty=draft["quantity"],
                unit=draft["unit"],
                product=draft["product"],
                amount=f"{draft['amount']:.2f}",
                mode=payment_mode.upper(),
            )
            return {
                "mode": "fallback",
                "agent": root_agent.name,
                "sub_agent": "order_agent",
                "session_id": session_id,
                "reply": _openui_callout("info", f"Confirm Order {draft['order_id']}", speech),
                "speech_text": speech,
                "tool_calls": tool_calls,
                "pending_order": draft if draft.get("status") == "pending_confirmation" else None,
                "pending_payment": None,
                "suggested_replies": [],
                "warning": upstream_error,
            }
        except services.BusinessError as exc:
            err_text = str(exc)
            if "Credit limit exceeded" in err_text:
                speech = _msg(language, "credit_exceeded", err=err_text)
                return {
                    "mode": "fallback",
                    "agent": root_agent.name,
                    "sub_agent": "order_agent",
                    "session_id": session_id,
                    "reply": _openui_callout("warning", "Credit Limit Exceeded", speech),
                    "speech_text": speech,
                    "tool_calls": tool_calls,
                    "pending_order": None,
                    "pending_payment": None,
                    "suggested_replies": ["Cash", "UPI", "Reset"],
                    "warning": upstream_error,
                }
            _session_slots.pop(session_id, None)
            speech = _msg(language, "order_rejected", err=err_text)
            return {
                "mode": "fallback",
                "agent": root_agent.name,
                "sub_agent": "order_agent",
                "session_id": session_id,
                "reply": _openui_callout("error", "Order Rejected", speech),
                "speech_text": speech,
                "tool_calls": tool_calls,
                "pending_order": None,
                "pending_payment": None,
                "suggested_replies": [],
                "warning": upstream_error,
            }

    speech = _msg(language, "help")
    return {
        "mode": "fallback",
        "agent": root_agent.name,
        "sub_agent": "vaaniflow_orchestrator",
        "session_id": session_id,
        "reply": _openui_card(speech, "VaaniFlow Assistant"),
        "speech_text": speech,
        "tool_calls": tool_calls,
        "pending_order": None,
        "pending_payment": None,
        "suggested_replies": ["Ramesh ki 2 rice bags order cheyyi", "Ramesh paid 500 cash", "Check low stock alerts"],
        "warning": upstream_error,
    }


async def run_adk_agent(message: str, language: str = "en-IN", session_id: str | None = None) -> dict:
    sid = session_id or f"sess-{uuid.uuid4().hex[:10]}"
    api_key = os.getenv("GOOGLE_API_KEY", "").strip()
    if not api_key:
        return _fallback_agent_response(sid, message, language, "GOOGLE_API_KEY is not configured")

    user_id = "shopkeeper"
    existing = await _session_service.get_session(app_name=APP_NAME, user_id=user_id, session_id=sid)
    if not existing:
        await _session_service.create_session(app_name=APP_NAME, user_id=user_id, session_id=sid)

    user_prompt = f"[Preferred response language: {_language_label(language)}]\n{message}"
    content = types.Content(role="user", parts=[types.Part(text=user_prompt)])

    tool_calls = []
    pending_order = None
    pending_payment = None
    final_parts = []
    sub_agent = root_agent.name

    try:
        async for event in _runner.run_async(user_id=user_id, session_id=sid, new_message=content):
            author = getattr(event, "author", "")
            if author and author != "user":
                sub_agent = author
            if not getattr(event, "content", None) or not getattr(event.content, "parts", None):
                continue
            for part in event.content.parts:
                if getattr(part, "function_call", None):
                    fc = part.function_call
                    tool_calls.append({"name": fc.name, "args": dict(fc.args or {})})
                if getattr(part, "function_response", None):
                    fr = part.function_response
                    resp = dict(fr.response or {}) if isinstance(fr.response, dict) else {"value": fr.response}
                    if fr.name == "prepare_order_draft" and resp.get("status") == "pending_confirmation":
                        pending_order = resp
                    if fr.name == "prepare_payment_confirmation" and resp.get("status") == "pending_confirmation":
                        pending_payment = resp
                if getattr(part, "text", None) and author != "user":
                    final_parts.append(part.text)
    except genai_errors.APIError as exc:
        code = getattr(exc, "code", 502) or 502
        msg = getattr(exc, "message", str(exc))
        return _fallback_agent_response(sid, message, language, f"Gemini API {code}: {msg}")
    except Exception as exc:
        return _fallback_agent_response(sid, message, language, str(exc))

    reply = "\n".join(p.strip() for p in final_parts if p and p.strip()) or "Done."
    return {
        "mode": "adk",
        "agent": root_agent.name,
        "sub_agent": sub_agent,
        "session_id": sid,
        "reply": reply,
        "tool_calls": tool_calls,
        "pending_order": pending_order,
        "pending_payment": pending_payment,
        "suggested_replies": [],
        "warning": None,
    }
