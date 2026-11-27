"""Audit script to inspect the FastAPI SQLite database."""
import sqlite3
from pathlib import Path
import csv

BASE_DIR = Path(__file__).resolve().parent
DB_FILE = BASE_DIR / "fashion_capstone.sqlite"
CSV_FILE = BASE_DIR / "fashion_model" / "product_catalog.csv"

print("=" * 60)
print("DATABASE AUDIT")
print("=" * 60)

conn = sqlite3.connect(DB_FILE)
c = conn.cursor()

# Count products
c.execute("SELECT COUNT(*) FROM products")
print(f"Total products: {c.fetchone()[0]}")

# Schema
c.execute("PRAGMA table_info(products)")
print("\nSchema columns:")
for col in c.fetchall():
    print(f"  {col[1]} ({col[2]})")

# Sample rows
c.execute("SELECT id, article_id, name, category, image_url, sales_history_count FROM products LIMIT 5")
print("\nSample products:")
for r in c.fetchall():
    print(f"  id={r[0]}, article_id={r[1]}, name={r[2]}, cat={r[3]}, img={r[4][:50]}..., sales={r[5]}")

# Placeholder image count
c.execute("SELECT COUNT(*) FROM products WHERE image_url LIKE '%placeholder%'")
print(f"\nPlaceholder images: {c.fetchone()[0]}")

# Article ID stats
c.execute("SELECT COUNT(DISTINCT article_id) FROM products WHERE article_id IS NOT NULL")
print(f"Unique article_ids: {c.fetchone()[0]}")

c.execute("SELECT COUNT(*) FROM products WHERE article_id IS NULL")
print(f"Products without article_id: {c.fetchone()[0]}")

# Category distribution
c.execute("SELECT category, COUNT(*) FROM products GROUP BY category ORDER BY COUNT(*) DESC LIMIT 10")
print("\nCategories:")
for r in c.fetchall():
    print(f"  {r[0]}: {r[1]}")

# Cold-start items
c.execute("SELECT COUNT(*) FROM products WHERE sales_history_count = 0")
print(f"\nCold-start items (0 sales): {c.fetchone()[0]}")

# Out of stock
c.execute("SELECT COUNT(*) FROM products WHERE in_stock = 0")
print(f"Out of stock: {c.fetchone()[0]}")

# Tables
c.execute("SELECT name FROM sqlite_master WHERE type='table'")
print(f"\nAll tables: {[r[0] for r in c.fetchall()]}")

conn.close()

# CSV audit
print("\n" + "=" * 60)
print("PRODUCT CATALOG CSV AUDIT")
print("=" * 60)

if CSV_FILE.exists():
    import pandas as pd
    df = pd.read_csv(CSV_FILE)
    print(f"Rows: {len(df)}")
    print(f"Columns: {list(df.columns)}")
    print(f"\nSample:")
    print(df.head(3).to_string())
    print(f"\nArticle ID range: {df['article_id'].min()} - {df['article_id'].max()}")
    print(f"Unique article IDs: {df['article_id'].nunique()}")
else:
    print(f"CSV not found at {CSV_FILE}")
