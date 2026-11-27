
import re
import sqlite3
from pathlib import Path
from collections import Counter

import pandas as pd

BASE = Path(r"F:\h-and-m-personalized-fashion-recommendations")
DB = Path(__file__).resolve().parent / "fashion_capstone.sqlite"
ARTICLES = BASE / "articles.csv"
TRANSACTIONS = BASE / "transactions_train.csv"

if not ARTICLES.exists() or not TRANSACTIONS.exists():
    raise FileNotFoundError("Required original H&M CSV files are missing.")

# Explicit material terms only. This is a heuristic, not laboratory data.
MATERIALS = [
    "cotton", "polyester", "viscose", "wool", "linen", "silk",
    "denim", "leather", "nylon", "elastane", "spandex",
    "acrylic", "cashmere", "modal", "lyocell", "jersey"
]

COLOR_HEX = {
    "black": "#222222", "white": "#F5F5F0",
    "grey": "#808080", "gray": "#808080",
    "dark grey": "#555555", "light grey": "#C0C0C0",
    "beige": "#D8C3A5", "brown": "#795548",
    "blue": "#3266A8", "dark blue": "#203864",
    "light blue": "#8BB8E8", "red": "#C62828",
    "pink": "#E8A0B5", "green": "#39805A",
    "yellow": "#E5C343", "orange": "#D98236",
    "purple": "#8064A2", "turquoise": "#48A9A6",
    "off white": "#F4F0E6", "cream": "#F3E7C9",
}

def norm_id(value):
    if value is None:
        return ""

    value = str(value).strip()

    if value.endswith(".0"):
        value = value[:-2]

    return value.lstrip("0")

def infer_material(description):
    text = (description or "").lower()
    found = [m for m in MATERIALS if re.search(r"\b" + re.escape(m) + r"\b", text)]
    return ", ".join(found) if found else "Unknown"

def infer_gender(index_group):
    value = (index_group or "").lower()
    if "ladieswear" in value:
        return "Women"
    if "menswear" in value:
        return "Men"
    if "baby" in value or "children" in value:
        return "Kids"
    return "Unisex"

# Read source-backed metadata.
cols = [
    "article_id", "prod_name", "product_group_name",
    "product_type_name", "colour_group_name",
    "perceived_colour_master_name", "index_group_name",
    "detail_desc"
]
articles = pd.read_csv(
    ARTICLES, usecols=cols, dtype={"article_id": str}
).fillna("")

articles["article_id"] = articles["article_id"].map(norm_id)
articles = articles.drop_duplicates("article_id", keep="first")
source = articles.set_index("article_id").to_dict("index")

conn = sqlite3.connect(DB)
conn.row_factory = sqlite3.Row
cur = conn.cursor()

db_rows = cur.execute(
    "SELECT id, article_id FROM products"
).fetchall()
target_ids = {norm_id(r["article_id"]): r["id"] for r in db_rows}
matched = target_ids.keys() & source.keys()

# Count transaction rows only for articles in this catalog.
# The original CSV may be large, so read it in chunks.
sales = Counter()
chunk_size = 500_000
rows_scanned = 0

for chunk in pd.read_csv(
    TRANSACTIONS,
    usecols=["article_id"],
    dtype={"article_id": str},
    chunksize=chunk_size
):
    chunk["article_id"] = chunk["article_id"].map(norm_id)
    counts = chunk["article_id"].value_counts()
    for article_id, count in counts.items():
        if article_id in target_ids:
            sales[article_id] += int(count)
    rows_scanned += len(chunk)
    if rows_scanned % (chunk_size * 10) == 0:
        print(f"Transaction rows scanned: {rows_scanned:,}")

# Update existing records only. Keep image paths, IDs, and stock unchanged.
updated = 0
for article_id in matched:
    item = source[article_id]
    color = (
        item["colour_group_name"]
        or item["perceived_colour_master_name"]
        or "Unknown"
    )
    description = item["detail_desc"] or ""
    material = infer_material(description)
    color_key = color.lower().strip()
    color_hex = COLOR_HEX.get(color_key, "#808080")

    cur.execute("""
        UPDATE products
        SET name = CASE WHEN ? <> '' THEN ? ELSE name END,
            category = CASE WHEN ? <> '' THEN ? ELSE category END,
            sub_category = CASE WHEN ? <> '' THEN ? ELSE sub_category END,
            color = ?,
            color_hex = ?,
            fabric = CASE WHEN ? <> 'Unknown' THEN ? ELSE fabric END,
            gender = ?,
            description = CASE WHEN ? <> '' THEN ? ELSE description END,
            sales_history_count = ?
        WHERE id = ?
    """, (
        item["prod_name"], item["prod_name"],
        item["product_group_name"], item["product_group_name"],
        item["product_type_name"], item["product_type_name"],
        color, color_hex,
        material, material,
        infer_gender(item["index_group_name"]),
        description, description,
        int(sales.get(article_id, 0)),
        target_ids[article_id]
    ))
    updated += cur.rowcount

conn.commit()

print("\n=== ENRICHMENT RESULTS ===")
print(f"Catalog products before: {len(db_rows):,}")
print(f"Products matched to articles.csv: {len(matched):,}")
print(f"Products updated: {updated:,}")
print(f"Transaction rows scanned: {rows_scanned:,}")
print(f"Catalog articles with recorded transactions: "
      f"{sum(sales.get(a, 0) > 0 for a in target_ids):,}")
print(f"Catalog articles with zero records in transaction file: "
      f"{sum(sales.get(a, 0) == 0 for a in target_ids):,}")

print("\n=== FIELD SUMMARY ===")
for column in ["color", "fabric", "gender", "sales_history_count"]:
    print(f"\n{column}:")
    for row in cur.execute(f"""
        SELECT "{column}", COUNT(*)
        FROM products
        GROUP BY "{column}"
        ORDER BY COUNT(*) DESC
        LIMIT 8
    """):
        print(tuple(row))

print("\n=== SAMPLE PRODUCTS ===")
for row in cur.execute("""
    SELECT article_id, name, color, fabric, gender,
           sales_history_count, image_url
    FROM products LIMIT 8
"""):
    print(tuple(row))

conn.close()
print("\nDone. Existing image paths and stock values were preserved.")
