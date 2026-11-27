"""Audit root-level SQLite database."""
import sqlite3
from pathlib import Path

DB_FILE = Path(__file__).resolve().parent / "fashion_capstone.sqlite"

conn = sqlite3.connect(DB_FILE)
c = conn.cursor()

c.execute("SELECT name FROM sqlite_master WHERE type='table'")
print("Root DB tables:", [r[0] for r in c.fetchall()])

c.execute("PRAGMA table_info(products)")
print("\nRoot DB schema:")
for col in c.fetchall():
    print(f"  {col[1]} ({col[2]})")

c.execute("SELECT COUNT(*) FROM products")
print(f"\nRoot DB count: {c.fetchone()[0]}")

c.execute("SELECT id, name FROM products LIMIT 3")
print("\nSample rows:")
for r in c.fetchall():
    print(f"  {r}")

conn.close()

# Check if H&M image directory exists
import os
hm_image_dirs = [
    r"F:\h-and-m-personalized-fashion-recommendations\images",
    r"F:\h-and-m-personalized-fashion-recommendations",
    os.path.join(str(Path(__file__).resolve().parent), "images"),
    os.path.join(str(Path(__file__).resolve().parent.parent), "images"),
]

print("\n\nH&M Image Directory Search:")
for d in hm_image_dirs:
    exists = os.path.exists(d)
    print(f"  {d}: {'EXISTS' if exists else 'NOT FOUND'}")
    if exists and os.path.isdir(d):
        contents = os.listdir(d)[:5]
        print(f"    Contents (first 5): {contents}")
