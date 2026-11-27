"""
Update image_url in the FastAPI database to point to the real H&M images
served via FastAPI static files.

Image URL pattern: /images/{subdir}/{filename}
Example: article_id=377277001 → /images/037/0377277001.jpg
"""

import sqlite3
import pandas as pd
from pathlib import Path
import os

BASE_DIR = Path(__file__).resolve().parent
DB_FILE = BASE_DIR / "fashion_capstone.sqlite"
CSV_FILE = BASE_DIR / "fashion_model" / "product_catalog.csv"
HM_IMAGE_DIR = Path(r"F:\h-and-m-personalized-fashion-recommendations\images")

print("=" * 60)
print("UPDATING IMAGE URLs IN DATABASE")
print("=" * 60)

# Read CSV to get article_id → image_path mapping
df = pd.read_csv(CSV_FILE)
print(f"CSV rows: {len(df)}")

# Build article_id → relative image path mapping
article_to_image = {}
found = 0
missing = 0

for _, row in df.iterrows():
    article_id = str(row["article_id"]).strip()
    image_path = str(row.get("image_path", "")).strip()

    if image_path and os.path.exists(image_path):
        # Convert absolute path to relative path under the images dir
        # e.g., F:\h-and-m-personalized-fashion-recommendations\images\037\0377277001.jpg
        # → /hm-images/037/0377277001.jpg
        rel_path = os.path.relpath(image_path, HM_IMAGE_DIR)
        # Normalize to forward slashes
        rel_path = rel_path.replace("\\", "/")
        article_to_image[article_id] = f"/hm-images/{rel_path}"
        found += 1
    else:
        missing += 1

print(f"Image mappings: {found} found, {missing} missing")

# Update database
conn = sqlite3.connect(DB_FILE)
cursor = conn.cursor()

updated = 0
not_found = 0

for article_id, image_url in article_to_image.items():
    cursor.execute(
        "UPDATE products SET image_url = ? WHERE article_id = ?",
        (image_url, article_id)
    )
    if cursor.rowcount > 0:
        updated += 1
    else:
        not_found += 1

conn.commit()

# Verify the update
cursor.execute("SELECT COUNT(*) FROM products WHERE image_url LIKE '/hm-images/%'")
mapped_count = cursor.fetchone()[0]

cursor.execute("SELECT COUNT(*) FROM products WHERE image_url LIKE '%placeholder%'")
placeholder_count = cursor.fetchone()[0]

cursor.execute("SELECT article_id, image_url FROM products LIMIT 5")
print("\nSample updated rows:")
for row in cursor.fetchall():
    print(f"  article_id={row[0]}, image_url={row[1]}")

conn.close()

print(f"\n{'=' * 60}")
print(f"RESULTS")
print(f"{'=' * 60}")
print(f"Updated: {updated}")
print(f"Article IDs not in DB: {not_found}")
print(f"Products with real images: {mapped_count}")
print(f"Products still placeholder: {placeholder_count}")
