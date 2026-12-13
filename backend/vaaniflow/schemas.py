from pydantic import BaseModel, Field
from typing import Literal, Optional


class OrderDraft(BaseModel):
    customer_id: str
    product_id: str
    quantity: float = Field(gt=0)
    payment_mode: Literal["credit", "cash", "upi"] = "credit"
    idempotency_key: str = Field(min_length=8, max_length=120)


class ConfirmOrder(BaseModel):
    confirmation_text: Literal["CONFIRM"]


class PaymentInput(BaseModel):
    customer_id: str
    amount: float = Field(gt=0)
    method: Literal["cash", "upi", "bank", "credit"] = "cash"
    note: str = ""


class UdhaarRepayInput(BaseModel):
    amount: float = Field(gt=0)
    method: Literal["cash", "upi", "bank"] = "cash"
    note: str = ""


class ProductCreate(BaseModel):
    id: Optional[str] = Field(default=None, max_length=32)
    name: str = Field(min_length=1, max_length=100)
    unit: str = Field(min_length=1, max_length=30)
    price: float = Field(ge=0)
    stock: float = Field(ge=0)
    low_stock_threshold: float = Field(default=5.0, ge=0)


class ProductUpdate(BaseModel):
    stock: Optional[float] = Field(default=None, ge=0)
    price: Optional[float] = Field(default=None, ge=0)
    low_stock_threshold: Optional[float] = Field(default=None, ge=0)


class CustomerCreate(BaseModel):
    name: str = Field(min_length=1, max_length=100)
    phone: str = Field(min_length=6, max_length=20)
    credit_limit: float = Field(default=2000.0, ge=0)


class VoiceInterpretInput(BaseModel):
    transcript: str = Field(min_length=1, max_length=500)
    language: str = Field(default="en-IN", max_length=20)


class GeminiOrderIntent(BaseModel):
    intent: Literal["create_order", "unknown"] = "create_order"
    customer_name: Optional[str] = None
    product_id: Optional[str] = None
    product_name: Optional[str] = None
    quantity: Optional[float] = None
    payment_mode: Literal["credit", "cash", "upi"] = "credit"
    notes: str = ""


class AgentChatInput(BaseModel):
    message: str = Field(min_length=1, max_length=1000)
    language: str = Field(default="en-IN", max_length=20)
    session_id: Optional[str] = Field(default=None, max_length=100)
