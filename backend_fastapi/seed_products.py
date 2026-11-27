
from pathlib import Path
import sqlite3
import pandas as pd
import uuid
import json
from datetime import datetime

# File paths
BASE_DIR = Path(__file__).resolve().parent
CSV_FILE = BASE_DIR / "fashion_model" / "product_catalog.csv"
DB_FILE = BASE_DIR / "fashion_capstone.sqlite"

# Check whether the CSV exists
if not CSV_FILE.exists():
    print(f"❌ CSV file not found: {CSV_FILE}")
    raise SystemExit(1)

# Read the CSV file
print("📖 Reading product catalog...")

try:
    df = pd.read_csv(CSV_FILE)
except Exception as error:
    print(f"❌ Could not read CSV file: {error}")
    raise SystemExit(1)

# Check required column
if "article_id" not in df.columns:
    print("❌ The CSV does not contain the 'article_id' column.")
    raise SystemExit(1)

# Remove duplicate products
df = df.drop_duplicates(subset=["article_id"])

print(f"✅ Unique products found: {len(df)}")

# Connect to SQLite database
conn = sqlite3.connect(DB_FILE)
cursor = conn.cursor()

# Check whether the products table exists
cursor.execute(
    """
    SELECT name
    FROM sqlite_master
    WHERE type = 'table' AND name = 'products'
    """
)

if cursor.fetchone() is None:
    print("❌ The 'products' table does not exist.")
    conn.close()
    raise SystemExit(1)

inserted = 0
skipped = 0

for _, row in df.iterrows():

    # Safely read CSV values
    article_id = str(row["article_id"]).strip()

    name = str(row.get("prod_name", "Fashion Product"))
    if name == "nan":
        name = "Fashion Product"

    category = str(row.get("product_group_name", "Fashion"))
    if category == "nan":
        category = "Fashion"

    sub_category = str(row.get("product_type_name", "General"))
    if sub_category == "nan":
        sub_category = "General"

    description = str(row.get("detail_desc", ""))
    if description == "nan":
        description = ""

    # Convert price into a demo price in rupees
    try:
        csv_price = float(row.get("price", 0))
        price = round(csv_price * 10000, 2)
    except (ValueError, TypeError):
        price = 499.0

    if price <= 0:
        price = 499.0

    # Default product information
    image_url = "https://via.placeholder.com/400?text=Fashion"
    color = "Unknown"
    color_hex = "#808080"
    color_palette = "[]"
    fabric = "Unknown"
    style = "Casual"
    season = "All Season"
    gender = "Unisex"

    # Product tags
    tags = json.dumps([
        category,
        sub_category,
        "fashion",
        "cold-start"
    ])

    # Generate unique product ID and creation date
    product_id = str(uuid.uuid4())
    created_at = datetime.now().isoformat(timespec="seconds")

    try:
        cursor.execute(
            """
            INSERT OR IGNORE INTO products (
                id,
                article_id,
                name,
                category,
                sub_category,
                price,
                image_url,
                color,
                color_hex,
                color_palette,
                fabric,
                style,
                season,
                gender,
                sales_history_count,
                in_stock,
                stock_count,
                description,
                tags,
                created_at
            )
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                product_id,
                article_id,
                name,
                category,
                sub_category,
                price,
                image_url,
                color,
                color_hex,
                color_palette,
                fabric,
                style,
                season,
                gender,
                0,
                1,
                10,
                description,
                tags,
                created_at
            )
        )

        if cursor.rowcount > 0:
            inserted += 1
        else:
            skipped += 1

    except sqlite3.Error as error:
        skipped += 1
        print(f"⚠️ Could not insert {article_id}: {error}")

# Save changes
conn.commit()

# Close database connection
conn.close()

print("\n📊 Import summary")
print(f"✅ Products inserted: {inserted}")
print(f"ℹ️ Products skipped: {skipped}")
print("🎉 Product import completed!")