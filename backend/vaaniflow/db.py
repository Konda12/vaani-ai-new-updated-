import os
import sqlite3
from pathlib import Path
from contextlib import contextmanager

DB_PATH = os.getenv("DATABASE_PATH", "./vaaniflow.db")


@contextmanager
def connection():
    Path(DB_PATH).parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(DB_PATH, timeout=20, isolation_level=None)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON")
    conn.execute("PRAGMA journal_mode = WAL")
    try:
        yield conn
    finally:
        conn.close()


def init_db():
    with connection() as c:
        c.executescript("""
        CREATE TABLE IF NOT EXISTS customers(
          id TEXT PRIMARY KEY,
          name TEXT NOT NULL,
          phone TEXT UNIQUE,
          credit_limit REAL NOT NULL DEFAULT 0,
          outstanding REAL NOT NULL DEFAULT 0,
          created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
        );
        CREATE TABLE IF NOT EXISTS products(
          id TEXT PRIMARY KEY,
          name TEXT NOT NULL,
          unit TEXT NOT NULL,
          price REAL NOT NULL CHECK(price >= 0),
          stock REAL NOT NULL CHECK(stock >= 0),
          low_stock_threshold REAL NOT NULL DEFAULT 5
        );
        CREATE TABLE IF NOT EXISTS orders(
          id TEXT PRIMARY KEY,
          customer_id TEXT NOT NULL,
          product_id TEXT NOT NULL,
          quantity REAL NOT NULL,
          unit TEXT NOT NULL,
          amount REAL NOT NULL,
          payment_mode TEXT NOT NULL,
          status TEXT NOT NULL,
          idempotency_key TEXT NOT NULL UNIQUE,
          created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
          FOREIGN KEY(customer_id) REFERENCES customers(id),
          FOREIGN KEY(product_id) REFERENCES products(id)
        );
        CREATE TABLE IF NOT EXISTS payments(
          id TEXT PRIMARY KEY,
          customer_id TEXT NOT NULL,
          amount REAL NOT NULL CHECK(amount > 0),
          method TEXT NOT NULL,
          note TEXT DEFAULT '',
          created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
          FOREIGN KEY(customer_id) REFERENCES customers(id)
        );
        CREATE TABLE IF NOT EXISTS ledger(
          id TEXT PRIMARY KEY,
          customer_id TEXT NOT NULL,
          amount REAL NOT NULL CHECK(amount > 0),
          kind TEXT NOT NULL CHECK(kind IN ('debit', 'credit')),
          note TEXT DEFAULT '',
          created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
          FOREIGN KEY(customer_id) REFERENCES customers(id)
        );
        """)
        # Ensure columns exist for pre-existing DBs
        prod_cols = {r["name"] for r in c.execute("PRAGMA table_info(products)").fetchall()}
        if "low_stock_threshold" not in prod_cols:
            c.execute("ALTER TABLE products ADD COLUMN low_stock_threshold REAL NOT NULL DEFAULT 5")

        cust_cols = {r["name"] for r in c.execute("PRAGMA table_info(customers)").fetchall()}
        if "created_at" not in cust_cols:
            c.execute("ALTER TABLE customers ADD COLUMN created_at TEXT NOT NULL DEFAULT ''")

        count = c.execute("SELECT COUNT(*) n FROM products").fetchone()["n"]
        if count == 0:
            c.executemany(
                "INSERT INTO products(id,name,unit,price,stock,low_stock_threshold) VALUES(?,?,?,?,?,?)",
                [
                    ("RICE25", "Rice bag", "bag", 750.0, 30.0, 5.0),
                    ("OIL1", "Cooking oil", "litre", 145.0, 45.0, 10.0),
                    ("SUGAR1", "Sugar", "kg", 48.0, 80.0, 10.0),
                    ("DAL1", "Toor dal", "kg", 135.0, 35.0, 8.0),
                    ("WHEAT1", "Wheat flour", "kg", 45.0, 25.0, 8.0),
                    ("SALT1", "Salt", "kg", 24.0, 4.0, 8.0),
                ],
            )
        count = c.execute("SELECT COUNT(*) n FROM customers").fetchone()["n"]
        if count == 0:
            c.executemany(
                "INSERT INTO customers(id,name,phone,credit_limit,outstanding) VALUES(?,?,?,?,?)",
                [
                    ("CUST001", "Ramesh", "9999990001", 5000.0, 4000.0),
                    ("CUST002", "Suresh", "9999990002", 3000.0, 500.0),
                    ("CUST003", "Ananya", "9999990003", 2000.0, 0.0),
                ],
            )
        ledger_count = c.execute("SELECT COUNT(*) n FROM ledger").fetchone()["n"]
        if ledger_count == 0:
            due_customers = c.execute(
                "SELECT id, outstanding FROM customers WHERE outstanding > 0"
            ).fetchall()
            if due_customers:
                c.executemany(
                    "INSERT INTO ledger(id, customer_id, amount, kind, note) VALUES(?,?,?,?,?)",
                    [
                        (f"LDG-INIT-{row['id']}", row["id"], row["outstanding"], "debit", "Opening udhaar balance")
                        for row in due_customers
                    ],
                )
