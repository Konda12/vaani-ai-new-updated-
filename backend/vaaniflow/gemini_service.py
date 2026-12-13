import os
from typing import Optional
from google import genai
from google.genai import errors as genai_errors
from google.genai import types
from . import services
from .schemas import GeminiOrderIntent


class GeminiServiceError(Exception):
    def __init__(self, message: str, status_code: int = 502):
        super().__init__(message)
        self.status_code = status_code


def _api_key() -> str:
    return os.getenv("GOOGLE_API_KEY", "").strip()


def _model_name() -> str:
    return os.getenv("GEMINI_MODEL", "gemini-3-flash-preview").strip() or "gemini-3-flash-preview"


def is_gemini_configured() -> bool:
    return bool(_api_key())


def _resolve_product(products: list[dict], product_id: Optional[str], product_name: Optional[str]) -> Optional[dict]:
    if product_id:
        for p in products:
            if p["id"].lower() == product_id.strip().lower():
                return p
    if product_name:
        needle = product_name.strip().lower()
        for p in products:
            if p["name"].lower() == needle or needle in p["name"].lower():
                return p
    return None


def interpret_voice_order(transcript: str, language: str = "en-IN") -> dict:
    api_key = _api_key()
    if not api_key:
        raise GeminiServiceError("GOOGLE_API_KEY is not configured on the server.", status_code=503)

    customers = services.rows("SELECT id, name, phone FROM customers ORDER BY name")
    products = services.rows("SELECT id, name, unit, price, stock FROM products ORDER BY name")

    catalog_lines = [f"- {p['id']}: {p['name']} ({p['unit']}, ₹{p['price']})" for p in products]
    customer_lines = [f"- {c['id']}: {c['name']}" for c in customers]

    prompt = (
        "Extract a structured kirana shop order from the following voice transcript.\n"
        f"Language hint: {language}\n"
        f"Transcript: {transcript}\n\n"
        "Registered customers:\n" + "\n".join(customer_lines) + "\n\n"
        "Product catalog:\n" + "\n".join(catalog_lines) + "\n\n"
        "Rules: Match customer_name and product_id/product_name only from the lists above when possible. "
        "Default payment_mode to 'credit' unless cash or UPI is explicitly mentioned."
    )

    model = _model_name()
    client = genai.Client(api_key=api_key)
    try:
        response = client.models.generate_content(
            model=model,
            contents=prompt,
            config=types.GenerateContentConfig(
                response_mime_type="application/json",
                response_schema=GeminiOrderIntent,
                temperature=0.1,
            ),
        )
    except genai_errors.APIError as exc:
        code = getattr(exc, "code", 502) or 502
        msg = getattr(exc, "message", str(exc))
        raise GeminiServiceError(f"Gemini API error ({code}): {msg}", status_code=code if code in (400, 401, 402, 403, 429) else 502) from exc

    raw_text = (response.text or "").strip()
    if not raw_text:
        raise GeminiServiceError("Gemini returned an empty response.", status_code=502)

    parsed = GeminiOrderIntent.model_validate_json(raw_text)
    quantity = parsed.quantity if (parsed.quantity is not None and parsed.quantity > 0) else None

    matched_customer = services.find_customer(parsed.customer_name) if parsed.customer_name else None
    matched_product = _resolve_product(products, parsed.product_id, parsed.product_name)

    return {
        "source": "gemini",
        "model": model,
        "intent": parsed.intent,
        "customer_id": matched_customer["id"] if matched_customer else None,
        "customer_name": matched_customer["name"] if matched_customer else parsed.customer_name,
        "product_id": matched_product["id"] if matched_product else None,
        "product_name": matched_product["name"] if matched_product else parsed.product_name,
        "quantity": quantity,
        "payment_mode": parsed.payment_mode,
        "notes": parsed.notes,
    }
