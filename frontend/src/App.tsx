import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  Boxes,
  CheckCircle2,
  IndianRupee,
  LayoutDashboard,
  Mic,
  Plus,
  RefreshCw,
  ShoppingBag,
  Users,
  Video,
  Wallet,
  XCircle,
} from "lucide-react";
import { api } from "./api";
import { VideoAssistant } from "./components/VideoAssistant";
import { VoiceAssistant } from "./components/VoiceAssistant";
import { registerVaaniFlowWebMCPTools } from "./webmcp";
import type {
  Customer,
  DashboardSummary,
  HealthStatus,
  Order,
  Payment,
  PendingOrderDraft,
  Product,
  StoreAlert,
  UdhaarSummary,
} from "./types";

type Tab = "overview" | "voice" | "orders" | "inventory" | "customers" | "payments" | "video";

const money = (v: number) =>
  new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR" }).format(v || 0);

export function App() {
  const [tab, setTab] = useState<Tab>("overview");
  const [health, setHealth] = useState<HealthStatus | null>(null);
  const [summary, setSummary] = useState<DashboardSummary | null>(null);
  const [alerts, setAlerts] = useState<StoreAlert[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [orders, setOrders] = useState<Order[]>([]);
  const [payments, setPayments] = useState<Payment[]>([]);
  const [udhaar, setUdhaar] = useState<UdhaarSummary>({ total_outstanding: 0, due_customers: [], ledger: [] });
  const [loading, setLoading] = useState(true);
  const [globalError, setGlobalError] = useState<string | null>(null);
  const [webMcpCount, setWebMcpCount] = useState(0);

  // Order form state
  const [orderCustomer, setOrderCustomer] = useState("");
  const [orderProduct, setOrderProduct] = useState("");
  const [orderQty, setOrderQty] = useState("1");
  const [orderPaymentMode, setOrderPaymentMode] = useState<"credit" | "cash" | "upi">("credit");
  const [draft, setDraft] = useState<PendingOrderDraft | null>(null);
  const [orderMsg, setOrderMsg] = useState<{ text: string; isError?: boolean } | null>(null);

  // Payment & Udhaar form state
  const [payCustomer, setPayCustomer] = useState("");
  const [payAmount, setPayAmount] = useState("");
  const [payMethod, setPayMethod] = useState<"cash" | "upi" | "bank" | "credit">("cash");
  const [payNote, setPayNote] = useState("");
  const [payMsg, setPayMsg] = useState<{ text: string; isError?: boolean } | null>(null);
  const [repayInputs, setRepayInputs] = useState<Record<string, string>>({});

  // Add Product form state
  const [newProdName, setNewProdName] = useState("");
  const [newProdUnit, setNewProdUnit] = useState("kg");
  const [newProdPrice, setNewProdPrice] = useState("");
  const [newProdStock, setNewProdStock] = useState("");
  const [newProdThresh, setNewProdThresh] = useState("5");

  // Add Customer form state
  const [newCustName, setNewCustName] = useState("");
  const [newCustPhone, setNewCustPhone] = useState("");
  const [newCustLimit, setNewCustLimit] = useState("2000");

  const loadAll = useCallback(async () => {
    setLoading(true);
    setGlobalError(null);
    try {
      const [h, d, a, p, c, o, pay, u] = await Promise.all([
        api.health(),
        api.dashboard(),
        api.alerts(),
        api.products(),
        api.customers(),
        api.orders(),
        api.payments(),
        api.udhaar(),
      ]);
      setHealth(h);
      setSummary(d);
      setAlerts(a);
      setProducts(p);
      setCustomers(c);
      setOrders(o);
      setPayments(pay);
      setUdhaar(u);
      if (c.length && !orderCustomer) setOrderCustomer(c[0].id);
      if (c.length && !payCustomer) setPayCustomer(c[0].id);
      if (p.length && !orderProduct) setOrderProduct(p[0].id);
    } catch (err) {
      setGlobalError(err instanceof Error ? err.message : "Failed to load store data");
    } finally {
      setLoading(false);
    }
  }, [orderCustomer, orderProduct, payCustomer]);

  useEffect(() => {
    setWebMcpCount(registerVaaniFlowWebMCPTools());
    void loadAll();
  }, [loadAll]);

  const estimatedTotal = useMemo(() => {
    const prod = products.find((p) => p.id === orderProduct);
    const qty = Number(orderQty || 0);
    return prod && Number.isFinite(qty) && qty > 0 ? prod.price * qty : 0;
  }, [products, orderProduct, orderQty]);

  const handleDraftOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    setOrderMsg(null);
    setDraft(null);
    const qty = Number(orderQty);
    if (!Number.isFinite(qty) || qty <= 0) {
      setOrderMsg({ text: "Enter a quantity greater than zero.", isError: true });
      return;
    }
    try {
      const res = await api.draftOrder({
        customer_id: orderCustomer,
        product_id: orderProduct,
        quantity: qty,
        payment_mode: orderPaymentMode,
        idempotency_key: crypto.randomUUID(),
      });
      setDraft(res);
    } catch (err) {
      setOrderMsg({ text: err instanceof Error ? err.message : "Draft failed", isError: true });
    }
  };

  const handleConfirmOrderId = async (orderId: string) => {
    try {
      const res = await api.confirmOrder(orderId);
      setDraft(null);
      setOrderMsg({ text: `Order ${res.order_id} confirmed. Remaining stock: ${res.remaining_stock}.` });
      await loadAll();
    } catch (err) {
      setOrderMsg({ text: err instanceof Error ? err.message : "Confirm failed", isError: true });
    }
  };

  const handleCancelOrderId = async (orderId: string) => {
    try {
      await api.cancelOrder(orderId);
      setDraft(null);
      setOrderMsg({ text: `Order ${orderId} cancelled. No stock deducted.` });
      await loadAll();
    } catch (err) {
      setOrderMsg({ text: err instanceof Error ? err.message : "Cancel failed", isError: true });
    }
  };

  const handleRecordPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    setPayMsg(null);
    const amount = Number(payAmount);
    if (!Number.isFinite(amount) || amount <= 0) {
      setPayMsg({ text: "Enter a valid payment amount.", isError: true });
      return;
    }
    try {
      const res = await api.recordPayment({
        customer_id: payCustomer,
        amount,
        method: payMethod,
        note: payNote.trim() || (payMethod === "credit" ? "Udhaar given from dashboard" : "Recorded from VaaniFlow dashboard"),
      });
      setPayMsg({ text: `${res.payment_id}: ${res.note}` });
      setPayAmount("");
      setPayNote("");
      await loadAll();
    } catch (err) {
      setPayMsg({ text: err instanceof Error ? err.message : "Payment failed", isError: true });
    }
  };

  const handleQuickRepay = async (customer: Customer) => {
    setPayMsg(null);
    const raw = repayInputs[customer.id];
    const amount = raw ? Number(raw) : customer.outstanding;
    if (!Number.isFinite(amount) || amount <= 0) {
      setPayMsg({ text: `Enter a valid repayment amount for ${customer.name}.`, isError: true });
      return;
    }
    try {
      const res = await api.repayUdhaar(customer.id, {
        amount,
        method: "cash",
        note: "Udhaar repayment",
      });
      setPayMsg({
        text: `${res.payment_id}: Repaid ${money(amount)} for ${customer.name}. Remaining udhaar: ${money(res.remaining_outstanding)}.`,
      });
      setRepayInputs((prev) => ({ ...prev, [customer.id]: "" }));
      await loadAll();
    } catch (err) {
      setPayMsg({ text: err instanceof Error ? err.message : "Repayment failed", isError: true });
    }
  };

  const handleAddProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await api.createProduct({
        name: newProdName,
        unit: newProdUnit,
        price: Number(newProdPrice),
        stock: Number(newProdStock),
        low_stock_threshold: Number(newProdThresh || 5),
      });
      setNewProdName("");
      setNewProdPrice("");
      setNewProdStock("");
      await loadAll();
    } catch (err) {
      setGlobalError(err instanceof Error ? err.message : "Could not add product");
    }
  };

  const handleRestock = async (product: Product, delta: number) => {
    try {
      await api.updateProduct(product.id, { stock: Math.max(0, product.stock + delta) });
      await loadAll();
    } catch (err) {
      setGlobalError(err instanceof Error ? err.message : "Restock failed");
    }
  };

  const handleAddCustomer = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await api.createCustomer({
        name: newCustName,
        phone: newCustPhone,
        credit_limit: Number(newCustLimit || 2000),
      });
      setNewCustName("");
      setNewCustPhone("");
      await loadAll();
    } catch (err) {
      setGlobalError(err instanceof Error ? err.message : "Could not add customer");
    }
  };

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="brand">
          <span className="brand-mark">V</span>
          <div>
            <strong>VaaniFlow AI</strong>
            <small>Your Business. Your Voice.</small>
          </div>
        </div>

        <nav className="side-nav" aria-label="Primary navigation">
          <button className={tab === "overview" ? "active" : ""} onClick={() => setTab("overview")}>
            <LayoutDashboard size={17} /> Overview
          </button>
          <button className={tab === "voice" ? "active" : ""} onClick={() => setTab("voice")}>
            <Mic size={17} /> Voice &amp; ADK Agent
          </button>
          <button className={tab === "orders" ? "active" : ""} onClick={() => setTab("orders")}>
            <ShoppingBag size={17} /> Orders
          </button>
          <button className={tab === "inventory" ? "active" : ""} onClick={() => setTab("inventory")}>
            <Boxes size={17} /> Inventory
          </button>
          <button className={tab === "customers" ? "active" : ""} onClick={() => setTab("customers")}>
            <Users size={17} /> Customers
          </button>
          <button className={tab === "payments" ? "active" : ""} onClick={() => setTab("payments")}>
            <Wallet size={17} /> Payments &amp; Udhaar
          </button>
          <button className={tab === "video" ? "active" : ""} onClick={() => setTab("video")}>
            <Video size={17} /> Video Assistant
          </button>
        </nav>

        <div className="sidebar-footer">
          <div className="status-pill">
            <span className="dot" />
            <span>
              ADK Agent: {health?.adk_agent ?? "vaaniflow_kirana_agent"}
            </span>
          </div>
          <small>
            Gemini Key: {health?.gemini_configured ? "Configured (Server)" : "Not configured"}
          </small>
          <small>WebMCP: {webMcpCount} tools registered</small>
        </div>
      </aside>

      <main className="main">
        <header className="topbar">
          <div>
            <h1>Krishna Stores · Kirana Operations</h1>
            <p>Multilingual Voice-First Assistant (Telugu · Hindi · English)</p>
          </div>
          <button className="btn-ghost" onClick={() => void loadAll()} disabled={loading}>
            <RefreshCw size={16} className={loading ? "spin" : ""} /> Refresh
          </button>
        </header>

        {globalError && <div className="error-banner">{globalError}</div>}

        {tab === "overview" && (
          <div className="overview-layout">
            <div className="stack">
              <section className="kpi-grid">
                <article className="kpi-card">
                  <span>TOTAL CONFIRMED SALES</span>
                  <strong>{money(summary?.total_sales ?? 0)}</strong>
                  <small>{summary?.confirmed_orders ?? 0} confirmed · {summary?.pending_orders ?? 0} pending</small>
                </article>
                <article className="kpi-card">
                  <span>OUTSTANDING CREDIT</span>
                  <strong>{money(summary?.total_outstanding ?? 0)}</strong>
                  <small>Across {summary?.customer_count ?? 0} customers</small>
                </article>
                <article className="kpi-card">
                  <span>INVENTORY ITEMS</span>
                  <strong>{summary?.product_count ?? 0}</strong>
                  <small>{summary?.total_units ?? 0} total units in stock</small>
                </article>
                <article className="kpi-card alert-kpi">
                  <span>AUTOMATED ALERTS</span>
                  <strong>{summary?.alert_count ?? 0}</strong>
                  <small>{alerts.length ? "Action needed" : "All levels healthy"}</small>
                </article>
              </section>

              {alerts.length > 0 && (
                <section className="card">
                  <div className="card-head">
                    <h2><AlertTriangle size={18} /> Automated Store Alerts</h2>
                  </div>
                  <div className="alert-list">
                    {alerts.map((a) => (
                      <div key={a.id} className={`alert-item ${a.severity}`}>
                        <strong>{a.title}</strong>
                        <span>{a.message}</span>
                      </div>
                    ))}
                  </div>
                </section>
              )}

              <section className="card">
                <div className="card-head">
                  <h2><Boxes size={18} /> Items &amp; Stock</h2>
                  <button className="link-btn" onClick={() => setTab("inventory")}>Manage →</button>
                </div>
                <div className="table-wrap">
                  <table>
                    <thead>
                      <tr>
                        <th>Item</th>
                        <th>Price</th>
                        <th>Stock</th>
                        <th>Status</th>
                        <th>Restock</th>
                      </tr>
                    </thead>
                    <tbody>
                      {products.map((p) => {
                        const low = p.stock <= p.low_stock_threshold;
                        return (
                          <tr key={p.id}>
                            <td><strong>{p.name}</strong></td>
                            <td>{money(p.price)} / {p.unit}</td>
                            <td><strong>{p.stock} {p.unit}</strong></td>
                            <td><span className={`badge ${low ? "pending" : "confirmed"}`}>{low ? "Low Stock" : "In Stock"}</span></td>
                            <td>
                              <div className="row-actions">
                                <button className="btn-xs ok" onClick={() => void handleRestock(p, 10)}>+10</button>
                                <button className="btn-xs" onClick={() => void handleRestock(p, 5)}>+5</button>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </section>

              <section className="card">
                <div className="card-head">
                  <h2><Users size={18} /> Customers &amp; Credit Balances</h2>
                  <button className="link-btn" onClick={() => setTab("customers")}>Manage →</button>
                </div>
                <div className="table-wrap">
                  <table>
                    <thead>
                      <tr>
                        <th>Customer</th>
                        <th>Phone</th>
                        <th>Outstanding</th>
                        <th>Credit Limit</th>
                        <th>Remaining</th>
                      </tr>
                    </thead>
                    <tbody>
                      {customers.map((c) => (
                        <tr key={c.id}>
                          <td><strong>{c.name}</strong></td>
                          <td>{c.phone}</td>
                          <td>{money(c.outstanding)}</td>
                          <td>{money(c.credit_limit)}</td>
                          <td><strong>{money(Math.max(0, c.credit_limit - c.outstanding))}</strong></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>

              <section className="card">
                <div className="card-head">
                  <h2><ShoppingBag size={18} /> Recent Orders</h2>
                  <button className="link-btn" onClick={() => setTab("orders")}>View all →</button>
                </div>
                <div className="table-wrap">
                  <table>
                    <thead>
                      <tr>
                        <th>Order ID</th>
                        <th>Customer</th>
                        <th>Product</th>
                        <th>Qty</th>
                        <th>Amount</th>
                        <th>Mode</th>
                        <th>Status</th>
                        <th>Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {orders.slice(0, 8).map((o) => (
                        <tr key={o.id}>
                          <td>{o.id}</td>
                          <td>{o.customer_name}</td>
                          <td>{o.product_name}</td>
                          <td>{o.quantity} {o.unit}</td>
                          <td>{money(o.amount)}</td>
                          <td>{o.payment_mode}</td>
                          <td><span className={`badge ${o.status}`}>{o.status}</span></td>
                          <td>
                            {o.status === "pending" && (
                              <div className="row-actions">
                                <button className="btn-xs ok" onClick={() => void handleConfirmOrderId(o.id)}>Confirm</button>
                                <button className="btn-xs" onClick={() => void handleCancelOrderId(o.id)}>Cancel</button>
                              </div>
                            )}
                          </td>
                        </tr>
                      ))}
                      {orders.length === 0 && (
                        <tr><td colSpan={8} className="empty">No orders yet. Use the Voice Assistant or Orders tab.</td></tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </section>

              <section className="card">
                <div className="card-head">
                  <h2><Wallet size={18} /> Pending Udhaar</h2>
                  <button className="link-btn" onClick={() => setTab("payments")}>Manage Udhaar →</button>
                </div>
                {udhaar.due_customers.length > 0 ? (
                  <div className="udhaar-due-list">
                    {udhaar.due_customers.map((c) => (
                      <div key={c.id} className="udhaar-due-row">
                        <div>
                          <strong>{c.name}</strong>
                          <small>{c.phone || "No phone"} · Limit {money(c.credit_limit)}</small>
                        </div>
                        <span className="due-pill">{money(c.outstanding)} due</span>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="empty">No pending customer udhaar balances.</p>
                )}
              </section>

              <section className="card">
                <div className="card-head">
                  <h2><IndianRupee size={18} /> Recent Payments</h2>
                  <button className="link-btn" onClick={() => setTab("payments")}>Record →</button>
                </div>
                <div className="table-wrap">
                  <table>
                    <thead>
                      <tr>
                        <th>Payment ID</th>
                        <th>Customer</th>
                        <th>Amount</th>
                        <th>Method</th>
                        <th>Note</th>
                      </tr>
                    </thead>
                    <tbody>
                      {payments.slice(0, 6).map((p) => (
                        <tr key={p.id}>
                          <td>{p.id}</td>
                          <td>{p.customer_name}</td>
                          <td><strong>{money(p.amount)}</strong></td>
                          <td>{p.method}</td>
                          <td>{p.note}</td>
                        </tr>
                      ))}
                      {payments.length === 0 && (
                        <tr><td colSpan={5} className="empty">No payments recorded yet.</td></tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </section>
            </div>

            <aside className="mobile-chat-dock">
              <VoiceAssistant onOrderUpdated={loadAll} compact />
            </aside>
          </div>
        )}

        {tab === "voice" && <VoiceAssistant onOrderUpdated={loadAll} />}

        {tab === "orders" && (
          <div className="stack">
            <section className="card">
              <div className="card-head">
                <h2>Create Order (Manual Review Flow)</h2>
              </div>
              <form className="form-grid" onSubmit={handleDraftOrder}>
                <label>
                  Customer
                  <select value={orderCustomer} onChange={(e) => setOrderCustomer(e.target.value)}>
                    {customers.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name} (due {money(c.outstanding)})
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  Product
                  <select value={orderProduct} onChange={(e) => setOrderProduct(e.target.value)}>
                    {products.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name} · {money(p.price)}/{p.unit} ({p.stock} left)
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  Quantity
                  <input type="number" min="0.01" step="0.01" value={orderQty} onChange={(e) => setOrderQty(e.target.value)} />
                </label>
                <label>
                  Payment Mode
                  <select value={orderPaymentMode} onChange={(e) => setOrderPaymentMode(e.target.value as "credit" | "cash" | "upi")}>
                    <option value="credit">Customer Credit</option>
                    <option value="cash">Cash</option>
                    <option value="upi">UPI (record only)</option>
                  </select>
                </label>
                <div className="form-footer">
                  <span>Estimated Total: <strong>{money(estimatedTotal)}</strong></span>
                  <button type="submit" className="btn-primary">Review Order</button>
                </div>
              </form>

              {draft && (
                <div className="confirm-card" style={{ marginTop: 16 }}>
                  <div>
                    <span className="eyebrow">REVIEW BEFORE SAVE</span>
                    <h3>{draft.customer} · {draft.quantity} {draft.unit} {draft.product}</h3>
                    <p>Total: <strong>{money(draft.amount)}</strong> · Mode: {draft.payment_mode.toUpperCase()}</p>
                  </div>
                  <div className="confirm-actions">
                    <button className="btn-primary" onClick={() => void handleConfirmOrderId(draft.order_id)}>
                      <CheckCircle2 size={16} /> Confirm &amp; Save
                    </button>
                    <button className="btn-ghost" onClick={() => void handleCancelOrderId(draft.order_id)}>
                      <XCircle size={16} /> Cancel
                    </button>
                  </div>
                </div>
              )}

              {orderMsg && (
                <div className={orderMsg.isError ? "error-banner" : "status-banner"} style={{ marginTop: 12 }}>
                  {orderMsg.text}
                </div>
              )}
            </section>

            <section className="card">
              <div className="card-head"><h2>All Orders</h2></div>
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Order ID</th>
                      <th>Customer</th>
                      <th>Product</th>
                      <th>Quantity</th>
                      <th>Amount</th>
                      <th>Mode</th>
                      <th>Status</th>
                      <th>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {orders.map((o) => (
                      <tr key={o.id}>
                        <td>{o.id}</td>
                        <td>{o.customer_name}</td>
                        <td>{o.product_name}</td>
                        <td>{o.quantity} {o.unit}</td>
                        <td>{money(o.amount)}</td>
                        <td>{o.payment_mode}</td>
                        <td><span className={`badge ${o.status}`}>{o.status}</span></td>
                        <td>
                          {o.status === "pending" && (
                            <div className="row-actions">
                              <button className="btn-xs ok" onClick={() => void handleConfirmOrderId(o.id)}>Confirm</button>
                              <button className="btn-xs" onClick={() => void handleCancelOrderId(o.id)}>Cancel</button>
                            </div>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          </div>
        )}

        {tab === "inventory" && (
          <div className="stack">
            <section className="card">
              <div className="card-head"><h2>Add New Product</h2></div>
              <form className="inline-form" onSubmit={handleAddProduct}>
                <input placeholder="Product name" value={newProdName} onChange={(e) => setNewProdName(e.target.value)} required />
                <input placeholder="Unit (kg, bag, litre)" value={newProdUnit} onChange={(e) => setNewProdUnit(e.target.value)} required />
                <input type="number" step="0.01" placeholder="Price (₹)" value={newProdPrice} onChange={(e) => setNewProdPrice(e.target.value)} required />
                <input type="number" step="0.01" placeholder="Initial stock" value={newProdStock} onChange={(e) => setNewProdStock(e.target.value)} required />
                <input type="number" step="0.01" placeholder="Low stock alert" value={newProdThresh} onChange={(e) => setNewProdThresh(e.target.value)} required />
                <button type="submit" className="btn-primary"><Plus size={16} /> Add Product</button>
              </form>
            </section>

            <section className="card">
              <div className="card-head"><h2>Smart Inventory</h2></div>
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>ID</th>
                      <th>Product</th>
                      <th>Price</th>
                      <th>Stock</th>
                      <th>Alert Threshold</th>
                      <th>Status</th>
                      <th>Quick Restock</th>
                    </tr>
                  </thead>
                  <tbody>
                    {products.map((p) => {
                      const low = p.stock <= p.low_stock_threshold;
                      return (
                        <tr key={p.id}>
                          <td>{p.id}</td>
                          <td><strong>{p.name}</strong></td>
                          <td>{money(p.price)} / {p.unit}</td>
                          <td><strong>{p.stock} {p.unit}</strong></td>
                          <td>{p.low_stock_threshold} {p.unit}</td>
                          <td>
                            <span className={`badge ${low ? "pending" : "confirmed"}`}>
                              {low ? "Low Stock" : "In Stock"}
                            </span>
                          </td>
                          <td>
                            <div className="row-actions">
                              <button className="btn-xs ok" onClick={() => void handleRestock(p, 10)}>+10</button>
                              <button className="btn-xs" onClick={() => void handleRestock(p, 5)}>+5</button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </section>
          </div>
        )}

        {tab === "customers" && (
          <div className="stack">
            <section className="card">
              <div className="card-head"><h2>Add Customer</h2></div>
              <form className="inline-form" onSubmit={handleAddCustomer}>
                <input placeholder="Customer name" value={newCustName} onChange={(e) => setNewCustName(e.target.value)} required />
                <input placeholder="Phone number" value={newCustPhone} onChange={(e) => setNewCustPhone(e.target.value)} required />
                <input type="number" step="100" placeholder="Credit limit (₹)" value={newCustLimit} onChange={(e) => setNewCustLimit(e.target.value)} required />
                <button type="submit" className="btn-primary"><Plus size={16} /> Add Customer</button>
              </form>
            </section>

            <section className="card">
              <div className="card-head">
                <h2>Customer Accounts</h2>
                <button className="link-btn" onClick={() => setTab("payments")}>Payments &amp; Udhaar →</button>
              </div>
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>ID</th>
                      <th>Name</th>
                      <th>Phone</th>
                      <th>Outstanding</th>
                      <th>Credit Limit</th>
                      <th>Remaining Credit</th>
                      <th>Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {customers.map((c) => (
                      <tr key={c.id}>
                        <td>{c.id}</td>
                        <td><strong>{c.name}</strong></td>
                        <td>{c.phone}</td>
                        <td>{money(c.outstanding)}</td>
                        <td>{money(c.credit_limit)}</td>
                        <td><strong>{money(Math.max(0, c.credit_limit - c.outstanding))}</strong></td>
                        <td>
                          <span className={`badge ${c.outstanding > 0 ? "pending" : "confirmed"}`}>
                            {c.outstanding > 0 ? "Payment due" : "Clear"}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          </div>
        )}

        {tab === "payments" && (
          <div className="stack">
            <section className="kpi-grid">
              <article className="kpi-card">
                <span>TOTAL UDHAAR DUE</span>
                <strong>{money(udhaar.total_outstanding)}</strong>
                <small>{udhaar.due_customers.length} customers with pending balance</small>
              </article>
              <article className="kpi-card">
                <span>RECORDED PAYMENTS</span>
                <strong>{payments.length}</strong>
                <small>Cash, UPI, Bank &amp; Credit entries</small>
              </article>
              <article className="kpi-card">
                <span>UDHAAR LEDGER ENTRIES</span>
                <strong>{udhaar.ledger.length}</strong>
                <small>Debits &amp; repayments tracked</small>
              </article>
            </section>

            <section className="card">
              <div className="card-head">
                <h2><Wallet size={18} /> Record Payment or Udhaar</h2>
              </div>
              <form className="inline-form" onSubmit={handleRecordPayment}>
                <select value={payCustomer} onChange={(e) => setPayCustomer(e.target.value)}>
                  {customers.map((c) => (
                    <option key={c.id} value={c.id}>{c.name} (due {money(c.outstanding)})</option>
                  ))}
                </select>
                <input type="number" min="0.01" step="0.01" placeholder="Amount (₹)" value={payAmount} onChange={(e) => setPayAmount(e.target.value)} required />
                <select value={payMethod} onChange={(e) => setPayMethod(e.target.value as "cash" | "upi" | "bank" | "credit")}>
                  <option value="cash">Cash (Repayment)</option>
                  <option value="upi">UPI (Repayment)</option>
                  <option value="bank">Bank transfer (Repayment)</option>
                  <option value="credit">Credit / Give Udhaar</option>
                </select>
                <input placeholder="Note (optional)" value={payNote} onChange={(e) => setPayNote(e.target.value)} />
                <button type="submit" className="btn-primary">
                  {payMethod === "credit" ? "Add Udhaar" : "Record Payment"}
                </button>
              </form>
              {payMsg && (
                <div className={payMsg.isError ? "error-banner" : "status-banner"} style={{ marginTop: 12 }}>
                  {payMsg.text}
                </div>
              )}
            </section>

            <section className="card">
              <div className="card-head">
                <h2><IndianRupee size={18} /> Pending Udhaar &amp; Quick Repayment</h2>
              </div>
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Customer</th>
                      <th>Phone</th>
                      <th>Outstanding Udhaar</th>
                      <th>Credit Limit</th>
                      <th>Quick Repay (Cash)</th>
                    </tr>
                  </thead>
                  <tbody>
                    {udhaar.due_customers.map((c) => (
                      <tr key={c.id}>
                        <td><strong>{c.name}</strong></td>
                        <td>{c.phone || "—"}</td>
                        <td><span className="due-pill">{money(c.outstanding)}</span></td>
                        <td>{money(c.credit_limit)}</td>
                        <td>
                          <div className="repay-inline">
                            <input
                              type="number"
                              min="0.01"
                              step="0.01"
                              placeholder={String(c.outstanding)}
                              value={repayInputs[c.id] ?? ""}
                              onChange={(e) => setRepayInputs((prev) => ({ ...prev, [c.id]: e.target.value }))}
                            />
                            <button className="btn-xs ok" type="button" onClick={() => void handleQuickRepay(c)}>
                              Repay
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                    {udhaar.due_customers.length === 0 && (
                      <tr><td colSpan={5} className="empty">No pending udhaar balances. All customers are clear.</td></tr>
                    )}
                  </tbody>
                </table>
              </div>
            </section>

            <section className="card">
              <div className="card-head"><h2>Udhaar Ledger (Debits &amp; Credits)</h2></div>
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Date</th>
                      <th>Customer</th>
                      <th>Type</th>
                      <th>Amount</th>
                      <th>Note</th>
                    </tr>
                  </thead>
                  <tbody>
                    {udhaar.ledger.map((entry) => (
                      <tr key={entry.id}>
                        <td>{entry.created_at}</td>
                        <td><strong>{entry.customer_name}</strong></td>
                        <td>
                          <span className={`badge ${entry.kind === "credit" ? "confirmed" : "pending"}`}>
                            {entry.kind === "debit" ? "Udhaar (Debit)" : "Repaid (Credit)"}
                          </span>
                        </td>
                        <td><strong>{money(entry.amount)}</strong></td>
                        <td>{entry.note}</td>
                      </tr>
                    ))}
                    {udhaar.ledger.length === 0 && (
                      <tr><td colSpan={5} className="empty">No udhaar ledger entries yet.</td></tr>
                    )}
                  </tbody>
                </table>
              </div>
            </section>

            <section className="card">
              <div className="card-head"><h2>Payment History</h2></div>
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Date</th>
                      <th>Payment ID</th>
                      <th>Customer</th>
                      <th>Amount</th>
                      <th>Method</th>
                      <th>Note</th>
                    </tr>
                  </thead>
                  <tbody>
                    {payments.map((p) => (
                      <tr key={p.id}>
                        <td>{p.created_at}</td>
                        <td>{p.id}</td>
                        <td>{p.customer_name}</td>
                        <td><strong>{money(p.amount)}</strong></td>
                        <td><span className="badge confirmed">{p.method.toUpperCase()}</span></td>
                        <td>{p.note}</td>
                      </tr>
                    ))}
                    {payments.length === 0 && (
                      <tr><td colSpan={6} className="empty">No payments recorded yet.</td></tr>
                    )}
                  </tbody>
                </table>
              </div>
            </section>
          </div>
        )}

        {tab === "video" && <VideoAssistant />}
      </main>
    </div>
  );
}

export default App;
