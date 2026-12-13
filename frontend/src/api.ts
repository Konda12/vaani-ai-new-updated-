import type {
  AgentChatResponse,
  Customer,
  DashboardSummary,
  HealthStatus,
  LedgerEntry,
  Order,
  Payment,
  PendingOrderDraft,
  Product,
  StoreAlert,
  UdhaarSummary,
} from "./types";

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const res = await fetch(path, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      ...(options.headers || {}),
    },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error((data as { detail?: string }).detail || `Request failed (${res.status})`);
  }
  return data as T;
}

export const api = {
  health: () => request<HealthStatus>("/api/health"),
  dashboard: () => request<DashboardSummary>("/api/dashboard"),
  alerts: () => request<StoreAlert[]>("/api/alerts"),
  products: () => request<Product[]>("/api/products"),
  createProduct: (payload: {
    name: string;
    unit: string;
    price: number;
    stock: number;
    low_stock_threshold: number;
  }) => request<Product>("/api/products", { method: "POST", body: JSON.stringify(payload) }),
  updateProduct: (id: string, payload: { stock?: number; price?: number; low_stock_threshold?: number }) =>
    request<Product>(`/api/products/${encodeURIComponent(id)}`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    }),
  customers: () => request<Customer[]>("/api/customers"),
  createCustomer: (payload: { name: string; phone: string; credit_limit: number }) =>
    request<Customer>("/api/customers", { method: "POST", body: JSON.stringify(payload) }),
  orders: () => request<Order[]>("/api/orders"),
  draftOrder: (payload: {
    customer_id: string;
    product_id: string;
    quantity: number;
    payment_mode: "credit" | "cash" | "upi";
    idempotency_key: string;
  }) => request<PendingOrderDraft>("/api/orders/draft", { method: "POST", body: JSON.stringify(payload) }),
  confirmOrder: (orderId: string) =>
    request<{ status: string; order_id: string; remaining_stock?: number }>(
      `/api/orders/${encodeURIComponent(orderId)}/confirm`,
      { method: "POST", body: "{}" }
    ),
  cancelOrder: (orderId: string) =>
    request<{ status: string; order_id: string }>(
      `/api/orders/${encodeURIComponent(orderId)}/cancel`,
      { method: "POST", body: "{}" }
    ),
  payments: () => request<Payment[]>("/api/payments"),
  recordPayment: (payload: {
    customer_id: string;
    amount: number;
    method: "cash" | "upi" | "bank" | "credit";
    note: string;
  }) => request<{ status: string; payment_id: string; ledger_id?: string; note: string }>("/api/payments", {
    method: "POST",
    body: JSON.stringify(payload),
  }),
  udhaar: () => request<UdhaarSummary>("/api/udhaar"),
  customerLedger: (customerId: string) =>
    request<LedgerEntry[]>(`/api/customers/${encodeURIComponent(customerId)}/ledger`),
  repayUdhaar: (
    customerId: string,
    payload: { amount: number; method: "cash" | "upi" | "bank"; note: string }
  ) =>
    request<{
      ok: boolean;
      status: string;
      payment_id: string;
      ledger_id: string;
      customer_id: string;
      remaining_outstanding: number;
      note: string;
    }>(`/api/customers/${encodeURIComponent(customerId)}/repay`, {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  agentChat: (payload: { message: string; language: string; session_id?: string }) =>
    request<AgentChatResponse>("/api/agent/chat", { method: "POST", body: JSON.stringify(payload) }),
};
