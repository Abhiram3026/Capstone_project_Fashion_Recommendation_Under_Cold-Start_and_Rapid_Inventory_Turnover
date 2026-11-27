from pathlib import Path
import sqlite3

project_folder = Path(__file__).resolve().parent

database_files = list(project_folder.rglob("*.sqlite")) + list(
    project_folder.rglob("*.db")
)

if not database_files:
    print("❌ No database file found.")
else:
    print("Database files found:")

    for db_file in database_files:
        print(f"\n📁 Checking: {db_file}")

        conn = sqlite3.connect(f"file:{db_file}?mode=ro", uri=True)
        cursor = conn.cursor()

        cursor.execute(
            "SELECT name FROM sqlite_master WHERE type='table'"
        )
        tables = cursor.fetchall()

        print("Tables:", tables)

        if ("products",) in tables:
            cursor.execute("PRAGMA table_info(products)")
            columns = cursor.fetchall()
            print("Products table columns:")

            for column in columns:
                print(" -", column[1])
        else:
            print("⚠️ Products table not found.")

        conn.close()