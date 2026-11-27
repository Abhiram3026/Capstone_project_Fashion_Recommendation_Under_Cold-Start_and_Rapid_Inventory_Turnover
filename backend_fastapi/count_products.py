from pathlib import Path
import sqlite3

DB_FILE = Path(__file__).resolve().parent / "fashion_capstone.sqlite"

conn = sqlite3.connect(DB_FILE)
cursor = conn.cursor()

cursor.execute("SELECT COUNT(*) FROM products")
count = cursor.fetchone()[0]

print(f"📦 Products currently in database: {count}")

cursor.execute("SELECT article_id, name FROM products LIMIT 5")
rows = cursor.fetchall()

print("\nSample products:")
for row in rows:
    print(row)

conn.close()