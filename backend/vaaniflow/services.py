import uuid
import sqlite3
from .db import connection


class BusinessError(Exception):
    pass


def rows(sql, params=()):
    with connection() as c:
        return [dict(r) for r in c.execute(sql, params).fetchall()]


def get_customer(customer_id: str):
    with connection() as c:
        r = c.execute("SELECT * FROM customers WHERE id=?", (customer_id,)).fetchone()
        return dict(r) if r else None


def get_product(product_id: str):
    with connection() as c:
        r = c.execute("SELECT * FROM products WHERE id=?", (product_id,)).fetchone()
        return dict(r) if r else None


def find_customer(customer_name: str, phone_number: str = ""):
    with connection() as c:
        r = c.execute(
            "SELECT * FROM customers WHERE lower(name)=lower(?) OR (? <> '' AND phone=?)",
            (customer_name, phone_number, phone_number),
        ).fetchone()
        if r:
            return dict(r)
        if customer_name:
            r = c.execute(
                "SELECT * FROM customers WHERE lower(name) LIKE lower(?) LIMIT 1",
                (f"%{customer_name.strip()}%",),
            ).fetchone()
        return dict(r) if r else None


def create_product(name: str, unit: str, price: float, stock: float, low_stock_threshold: float = 5.0, product_id: str | None = None):
    pid = (product_id or f"PRD-{uuid.uuid4().hex[:6].upper()}").strip().upper()
    with connection() as c:
        try:
            c.execute(
                "INSERT INTO products(id, name, unit, price, stock, low_stock_threshold) VALUES(?,?,?,?,?,?)",
                (pid, name.strip(), unit.strip(), price, stock, low_stock_threshold),
            )
        except sqlite3.IntegrityError as exc:
            raise BusinessError(f"Product ID '{pid}' already exists.") from exc
    return get_product(pid)


def update_product(product_id: str, stock: float | None = None, price: float | None = None, low_stock_threshold: float | None = None):
    product = get_product(product_id)
    if not product:
        raise BusinessError("Product not found")
    new_stock = product["stock"] if stock is None else stock
    new_price = product["price"] if price is None else price
    new_thresh = product["low_stock_threshold"] if low_stock_threshold is None else low_stock_threshold
    with connection() as c:
        c.execute(
            "UPDATE products SET stock=?, price=?, low_stock_threshold=? WHERE id=?",
            (new_stock, new_price, new_thresh, product_id),
        )
    return get_product(product_id)


def create_customer(name: str, phone: str, credit_limit: float = 2000.0):
    cid = "CUST-" + uuid.uuid4().hex[:6].upper()
    with connection() as c:
        try:
            c.execute(
                "INSERT INTO customers(id, name, phone, credit_limit, outstanding) VALUES(?,?,?,?,0)",
                (cid, name.strip(), phone.strip(), credit_limit),
            )
        except sqlite3.IntegrityError as exc:
            raise BusinessError(f"Customer with phone '{phone}' already exists.") from exc
    return get_customer(cid)


def check_stock(product_id: str, requested_quantity: float, unit: str = ""):
    p = get_product(product_id)
    if not p:
        return {"status": "not_found", "message": "Product not found"}
    unit_ok = True if not unit else (p["unit"].lower() == unit.lower())
    return {
        "status": "ok",
        "product_id": p["id"],
        "product": p["name"],
        "available_quantity": p["stock"],
        "unit": p["unit"],
        "unit_matches": unit_ok,
        "sufficient_stock": unit_ok and p["stock"] >= requested_quantity,
    }


def check_customer_credit(customer_id: str, order_amount: float):
    customer = get_customer(customer_id)
    if not customer:
        return {"status": "not_found"}
    remaining = max(0.0, customer["credit_limit"] - customer["outstanding"])
    return {
        "status": "ok",
        "customer_id": customer["id"],
        "customer_name": customer["name"],
        "credit_limit": customer["credit_limit"],
        "outstanding_balance": customer["outstanding"],
        "remaining_credit": remaining,
        "credit_approved": order_amount <= remaining,
    }


def check_duplicate_order(customer_id: str, idempotency_key: str):
    with connection() as c:
        r = c.execute(
            "SELECT id,status,amount FROM orders WHERE idempotency_key=? AND customer_id=?",
            (idempotency_key, customer_id),
        ).fetchone()
        return {
            "duplicate_found": bool(r),
            "existing_order_id": r["id"] if r else None,
            "existing_status": r["status"] if r else None,
        }


def create_order_draft(customer_id, product_id, quantity, payment_mode, idempotency_key):
    customer, product = get_customer(customer_id), get_product(product_id)
    if not customer:
        raise BusinessError("Customer not found")
    if not product:
        raise BusinessError("Product not found")
    if quantity <= 0:
        raise BusinessError("Quantity must be positive")
    existing = check_duplicate_order(customer_id, idempotency_key)
    if existing["duplicate_found"]:
        return {"status": "duplicate", "order_id": existing["existing_order_id"]}
    if product["stock"] < quantity:
        raise BusinessError(f"Insufficient stock. Available: {product['stock']} {product['unit']}")
    amount = round(product["price"] * quantity, 2)
    if payment_mode == "credit":
        credit = check_customer_credit(customer_id, amount)
        if not credit["credit_approved"]:
            raise BusinessError(
                f"Credit limit exceeded. Remaining credit: ₹{credit['remaining_credit']:.2f}"
            )
    order_id = "ORD-" + uuid.uuid4().hex[:10].upper()
    with connection() as c:
        try:
            c.execute(
                """INSERT INTO orders
                (id,customer_id,product_id,quantity,unit,amount,payment_mode,status,idempotency_key)
                VALUES(?,?,?,?,?,?,?,'pending',?)""",
                (order_id, customer_id, product_id, quantity, product["unit"],
                 amount, payment_mode, idempotency_key),
            )
        except Exception as e:
            r = c.execute("SELECT id FROM orders WHERE idempotency_key=?", (idempotency_key,)).fetchone()
            if r:
                return {"status": "duplicate", "order_id": r["id"]}
            raise e
    return {
        "status": "pending_confirmation",
        "order_id": order_id,
        "customer_id": customer["id"],
        "customer": customer["name"],
        "product_id": product["id"],
        "product": product["name"],
        "quantity": quantity,
        "unit": product["unit"],
        "amount": amount,
        "payment_mode": payment_mode,
        "available_stock": product["stock"],
    }


def confirm_order(order_id: str):
    with connection() as c:
        c.execute("BEGIN IMMEDIATE")
        order = c.execute("SELECT * FROM orders WHERE id=?", (order_id,)).fetchone()
        if not order:
            c.rollback()
            raise BusinessError("Order not found")
        if order["status"] == "confirmed":
            c.commit()
            return {"status": "already_confirmed", "order_id": order_id}
        if order["status"] != "pending":
            c.rollback()
            raise BusinessError("Order is not pending")
        product = c.execute("SELECT * FROM products WHERE id=?", (order["product_id"],)).fetchone()
        customer = c.execute("SELECT * FROM customers WHERE id=?", (order["customer_id"],)).fetchone()
        if product["stock"] < order["quantity"]:
            c.rollback()
            raise BusinessError("Stock changed; insufficient stock at confirmation")
        if order["payment_mode"] == "credit":
            remaining = customer["credit_limit"] - customer["outstanding"]
            if order["amount"] > remaining:
                c.rollback()
                raise BusinessError("Credit limit changed; order cannot be confirmed")
            c.execute(
                "UPDATE customers SET outstanding=outstanding+? WHERE id=?",
                (order["amount"], order["customer_id"]),
            )
            c.execute(
                "INSERT INTO ledger(id,customer_id,amount,kind,note) VALUES(?,?,?,?,?)",
                (f"LDG-{uuid.uuid4().hex[:10].upper()}", order["customer_id"], order["amount"], "debit", f"Order {order_id}"),
            )
        elif order["payment_mode"] in ("cash", "upi"):
            c.execute(
                "INSERT INTO payments(id,customer_id,amount,method,note) VALUES(?,?,?,?,?)",
                (f"PAY-{uuid.uuid4().hex[:10].upper()}", order["customer_id"], order["amount"], order["payment_mode"], f"Order {order_id}"),
            )
        c.execute(
            "UPDATE products SET stock=stock-? WHERE id=?",
            (order["quantity"], order["product_id"]),
        )
        c.execute("UPDATE orders SET status='confirmed' WHERE id=?", (order_id,))
        c.commit()
        return {
            "status": "confirmed",
            "order_id": order_id,
            "amount": order["amount"],
            "remaining_stock": product["stock"] - order["quantity"],
        }


def cancel_order(order_id: str):
    with connection() as c:
        c.execute("BEGIN IMMEDIATE")
        order = c.execute("SELECT * FROM orders WHERE id=?", (order_id,)).fetchone()
        if not order:
            c.rollback()
            raise BusinessError("Order not found")
        if order["status"] == "cancelled":
            c.commit()
            return {"status": "already_cancelled", "order_id": order_id}
        if order["status"] != "pending":
            c.rollback()
            raise BusinessError("Only pending orders can be cancelled")
        c.execute("UPDATE orders SET status='cancelled' WHERE id=?", (order_id,))
        c.commit()
        return {"status": "cancelled", "order_id": order_id}


def record_payment(customer_id: str, amount: float, method: str, note: str = ""):
    customer = get_customer(customer_id)
    if not customer:
        raise BusinessError("Customer not found")
    payment_id = "PAY-" + uuid.uuid4().hex[:10].upper()
    ledger_id = "LDG-" + uuid.uuid4().hex[:10].upper()
    with connection() as c:
        c.execute("BEGIN IMMEDIATE")
        c.execute(
            "INSERT INTO payments(id,customer_id,amount,method,note) VALUES(?,?,?,?,?)",
            (payment_id, customer_id, amount, method, note),
        )
        if method == "credit":
            c.execute(
                "INSERT INTO ledger(id,customer_id,amount,kind,note) VALUES(?,?,?,?,?)",
                (ledger_id, customer_id, amount, "debit", note or "Credit / Udhaar added"),
            )
            c.execute(
                "UPDATE customers SET outstanding=outstanding+? WHERE id=?",
                (amount, customer_id),
            )
            result_note = "Credit / udhaar entry recorded and added to customer outstanding."
        else:
            c.execute(
                "INSERT INTO ledger(id,customer_id,amount,kind,note) VALUES(?,?,?,?,?)",
                (ledger_id, customer_id, amount, "credit", note or "Payment received"),
            )
            c.execute(
                "UPDATE customers SET outstanding=MAX(0,outstanding-?) WHERE id=?",
                (amount, customer_id),
            )
            result_note = "Payment recorded; external UPI/bank settlement is not verified by this demo."
        c.commit()
    return {
        "status": "recorded",
        "payment_id": payment_id,
        "ledger_id": ledger_id,
        "note": result_note,
    }


def repay_udhaar(customer_id: str, amount: float, method: str = "cash", note: str = ""):
    customer = get_customer(customer_id)
    if not customer:
        raise BusinessError("Customer not found")
    if amount <= 0:
        raise BusinessError("Repayment amount must be positive")
    if method not in ("cash", "upi", "bank"):
        raise BusinessError("Repayment method must be cash, upi, or bank")
    payment_id = "PAY-" + uuid.uuid4().hex[:10].upper()
    ledger_id = "LDG-" + uuid.uuid4().hex[:10].upper()
    clean_note = note.strip() or "Udhaar repayment"
    with connection() as c:
        c.execute("BEGIN IMMEDIATE")
        c.execute(
            "INSERT INTO payments(id,customer_id,amount,method,note) VALUES(?,?,?,?,?)",
            (payment_id, customer_id, amount, method, clean_note),
        )
        c.execute(
            "INSERT INTO ledger(id,customer_id,amount,kind,note) VALUES(?,?,?,?,?)",
            (ledger_id, customer_id, amount, "credit", clean_note),
        )
        c.execute(
            "UPDATE customers SET outstanding=MAX(0,outstanding-?) WHERE id=?",
            (amount, customer_id),
        )
        c.commit()
    updated = get_customer(customer_id)
    return {
        "ok": True,
        "status": "repaid",
        "payment_id": payment_id,
        "ledger_id": ledger_id,
        "customer_id": customer_id,
        "remaining_outstanding": updated["outstanding"] if updated else 0.0,
        "note": clean_note,
    }


def get_customer_ledger(customer_id: str):
    if not get_customer(customer_id):
        raise BusinessError("Customer not found")
    return rows(
        """
        SELECT l.*, c.name AS customer_name
        FROM ledger l JOIN customers c ON c.id=l.customer_id
        WHERE l.customer_id=?
        ORDER BY l.created_at DESC, l.rowid DESC
        LIMIT 100
        """,
        (customer_id,),
    )


def get_udhaar_summary():
    due_customers = rows(
        "SELECT id, name, phone, credit_limit, outstanding FROM customers WHERE outstanding > 0 ORDER BY outstanding DESC"
    )
    ledger = rows(
        """
        SELECT l.*, c.name AS customer_name
        FROM ledger l JOIN customers c ON c.id=l.customer_id
        ORDER BY l.created_at DESC, l.rowid DESC
        LIMIT 100
        """
    )
    total_outstanding = round(sum(float(c["outstanding"]) for c in due_customers), 2)
    return {
        "total_outstanding": total_outstanding,
        "due_customers": due_customers,
        "ledger": ledger,
    }


def get_alerts():
    alerts = []
    products = rows("SELECT * FROM products ORDER BY stock ASC")
    for p in products:
        if p["stock"] <= p["low_stock_threshold"]:
            alerts.append({
                "id": f"LOW-STOCK-{p['id']}",
                "type": "low_stock",
                "severity": "high" if p["stock"] <= 2 else "medium",
                "title": f"Low stock: {p['name']}",
                "message": f"Only {p['stock']} {p['unit']} left (threshold: {p['low_stock_threshold']} {p['unit']}).",
                "entity_id": p["id"],
            })
    customers = rows("SELECT * FROM customers ORDER BY outstanding DESC")
    for c in customers:
        if c["credit_limit"] > 0 and c["outstanding"] >= 0.8 * c["credit_limit"]:
            pct = round((c["outstanding"] / c["credit_limit"]) * 100)
            alerts.append({
                "id": f"HIGH-CREDIT-{c['id']}",
                "type": "credit_limit",
                "severity": "high" if c["outstanding"] >= c["credit_limit"] else "medium",
                "title": f"High credit usage: {c['name']}",
                "message": f"Outstanding ₹{c['outstanding']:.2f} of ₹{c['credit_limit']:.2f} limit ({pct}%).",
                "entity_id": c["id"],
            })
    return alerts


def get_dashboard_summary():
    with connection() as c:
        sales_row = c.execute(
            "SELECT COALESCE(SUM(amount), 0) AS total_sales, COUNT(*) AS confirmed_orders FROM orders WHERE status='confirmed'"
        ).fetchone()
        pending_row = c.execute(
            "SELECT COUNT(*) AS pending_orders FROM orders WHERE status='pending'"
        ).fetchone()
        cust_row = c.execute(
            "SELECT COUNT(*) AS customer_count, COALESCE(SUM(outstanding), 0) AS total_outstanding FROM customers"
        ).fetchone()
        prod_row = c.execute(
            "SELECT COUNT(*) AS product_count, COALESCE(SUM(stock), 0) AS total_units FROM products"
        ).fetchone()
    alerts = get_alerts()
    return {
        "total_sales": round(sales_row["total_sales"], 2),
        "confirmed_orders": sales_row["confirmed_orders"],
        "pending_orders": pending_row["pending_orders"],
        "customer_count": cust_row["customer_count"],
        "total_outstanding": round(cust_row["total_outstanding"], 2),
        "product_count": prod_row["product_count"],
        "total_units": round(prod_row["total_units"], 2),
        "alert_count": len(alerts),
    }
