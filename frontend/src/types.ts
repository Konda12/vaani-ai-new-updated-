export interface Product {
  id: string;
  name: string;
  unit: string;
  price: number;
  stock: number;
  low_stock_threshold: number;
}

export interface Customer {
  id: string;
  name: string;
  phone: string;
  credit_limit: number;
  outstanding: number;
}

export interface Order {
  id: string;
  customer_id: string;
  customer_name: string;
  product_id: string;
  product_name: string;
  quantity: number;
  unit: string;
  amount: number;
  payment_mode: "credit" | "cash" | "upi";
  status: "pending" | "confirmed" | "cancelled";
  created_at: string;
}

export interface Payment {
  id: string;
  customer_id: string;
  customer_name: string;
  amount: number;
  method: "cash" | "upi" | "bank" | "credit";
  note: string;
  created_at: string;
}

export interface LedgerEntry {
  id: string;
  customer_id: string;
  customer_name: string;
  amount: number;
  kind: "debit" | "credit";
  note: string;
  created_at: string;
}

export interface UdhaarSummary {
  total_outstanding: number;
  due_customers: Customer[];
  ledger: LedgerEntry[];
}

export interface StoreAlert {
  id: string;
  type: "low_stock" | "credit_limit";
  severity: "high" | "medium";
  title: string;
  message: string;
  entity_id: string;
}

export interface DashboardSummary {
  total_sales: number;
  confirmed_orders: number;
  pending_orders: number;
  customer_count: number;
  total_outstanding: number;
  product_count: number;
  total_units: number;
  alert_count: number;
}

export interface PendingOrderDraft {
  status: string;
  order_id: string;
  customer_id: string;
  customer: string;
  product_id: string;
  product: string;
  quantity: number;
  unit: string;
  amount: number;
  payment_mode: "credit" | "cash" | "upi";
  available_stock?: number;
}

export interface PendingPaymentDraft {
  status: string;
  customer_id: string;
  customer_name: string;
  amount: number;
  method: "cash" | "upi" | "bank";
  current_outstanding: number;
  projected_outstanding: number;
  note: string;
}

export interface AgentToolCall {
  name: string;
  args?: Record<string, unknown>;
  result?: Record<string, unknown>;
}

export interface AgentChatResponse {
  mode: "adk" | "fallback";
  agent: string;
  sub_agent?: string;
  session_id?: string;
  reply: string;
  speech_text?: string;
  tool_calls: AgentToolCall[];
  pending_order: PendingOrderDraft | null;
  pending_payment: PendingPaymentDraft | null;
  suggested_replies: string[];
  warning: string | null;
}

export interface HealthStatus {
  status: string;
  app: string;
  gemini_configured: boolean;
  adk_agent: string;
}
