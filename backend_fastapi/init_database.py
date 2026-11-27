from pathlib import Path
import sqlite3

BASE_DIR = Path(__file__).resolve().parent
DB_FILE = BASE_DIR / "fashion_capstone.sqlite"
SCHEMA_FILE = BASE_DIR / "schema.sql"

if not SCHEMA_FILE.exists():
    print("❌ schema.sql not found")
    exit()

conn = sqlite3.connect(DB_FILE)

with open(SCHEMA_FILE, "r", encoding="utf-8") as file:
    schema = file.read()

conn.executescript(schema)
conn.commit()
conn.close()

print("✅ Database initialized successfully")