"""
FastAPI Backend: Fashion Recommendation Under Cold-Start and Rapid Inventory Turnover
"""

import base64
import binascii
import csv
import hashlib
import io
import os
import sqlite3
import json
import math
from functools import lru_cache
from datetime import datetime
from pathlib import Path
from typing import List, Optional, Dict, Any, Literal
import numpy as np
import pandas as pd
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field
from fastapi.staticfiles import StaticFiles
from PIL import Image, UnidentifiedImageError

from recommender import MultimodalRecommender
from visual_features import (
    VisualFeatureError,
    extract_image_embedding,
    load_catalog_visual_embeddings,
)
from evaluate import (
    _load_transactions,
    _normalize_article_id,
    _recommend_item_item_cf,
    evaluate_selected_item_cold_start,
    resolve_transactions_path,
)
from catalog_categories import FRONTEND_CATEGORIES, frontend_category_for

app = FastAPI(
    title="Fashion Cold-Start Recommendation API",
    description=(
        "Saved H&M TF-IDF recommendations, metadata fallback, and an optional "
        "ImageNet ResNet50 plus metadata late-fusion baseline."
    ),
    version="1.0.0"
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
DB_FILE = os.path.join(BASE_DIR, "fashion_capstone.sqlite")
ITEM_COLD_START_REPORT_PATH = (
    Path(BASE_DIR) / "fashion_model" / "item_cold_start_comparison.json"
)
# Real H&M product images
HM_IMAGE_DIR = os.getenv(
    "HM_IMAGE_DIR",
    r"F:\h-and-m-personalized-fashion-recommendations\images"
)

if os.path.isdir(HM_IMAGE_DIR):
    app.mount(
        "/hm-images",
        StaticFiles(directory=HM_IMAGE_DIR),
        name="hm-images"
    )
else:
    print(f"WARNING: H&M image directory not found: {HM_IMAGE_DIR}")

def get_db():
    if not os.path.exists(DB_FILE):
        raise RuntimeError(f"Database file not found at {DB_FILE}")
    conn = sqlite3.connect(DB_FILE)
    conn.row_factory = sqlite3.Row
    return conn

def resolve_backend_image_url(url, category=None, sub_category=None, name=None, product_id=None):
    if isinstance(url, str) and url.startswith("/hm-images/"):
        return url

    if (
        isinstance(url, str)
        and url.startswith(("http://", "https://"))
        and "via.placeholder.com" not in url
    ):
        return url
    return ""


@lru_cache(maxsize=4)
def _load_transaction_sales_counts(
    csv_path: str,
    modified_ns: int,
    file_size: int,
) -> Dict[str, int]:
    del modified_ns, file_size
    counts: Dict[str, int] = {}
    with open(csv_path, "r", encoding="utf-8-sig", newline="") as transaction_file:
        reader = csv.DictReader(transaction_file)
        if not reader.fieldnames or "article_id" not in reader.fieldnames:
            raise ValueError("Transaction CSV is missing the article_id column")
        for row in reader:
            article_id = _normalize_article_id(row.get("article_id"))
            if article_id:
                counts[article_id] = counts.get(article_id, 0) + 1
    return counts


def _transaction_sales_count(article_id: Any) -> int:
    transaction_path = Path(resolve_transactions_path())
    if not transaction_path.is_file():
        return 0
    stat = transaction_path.stat()
    counts = _load_transaction_sales_counts(
        str(transaction_path.resolve()),
        stat.st_mtime_ns,
        stat.st_size,
    )
    return counts.get(_normalize_article_id(article_id), 0)


def _image_histogram(image: Image.Image) -> np.ndarray:
    pixels = np.asarray(
        image.convert("HSV").resize((64, 64), Image.Resampling.BILINEAR),
        dtype=np.uint8,
    )
    histograms = [
        np.histogram(pixels[:, :, channel], bins=bins, range=(0, 256))[0].astype(np.float32)
        for channel, bins in ((0, 12), (1, 4), (2, 4))
    ]
    normalized = [
        histogram / max(float(histogram.sum()), 1.0)
        for histogram in histograms
    ]
    return np.concatenate(normalized)


@lru_cache(maxsize=4096)
def _cached_catalog_image_histogram(
    image_path: str,
    modified_ns: int,
    file_size: int,
) -> Optional[np.ndarray]:
    del modified_ns, file_size
    try:
        with Image.open(image_path) as image:
            image.load()
            return _image_histogram(image)
    except (OSError, UnidentifiedImageError):
        return None


def _catalog_image_path(image_url: str) -> Optional[Path]:
    if not image_url.startswith("/hm-images/"):
        return None
    image_root = Path(HM_IMAGE_DIR).resolve()
    image_path = (image_root / image_url.removeprefix("/hm-images/")).resolve()
    try:
        image_path.relative_to(image_root)
    except ValueError:
        return None
    return image_path if image_path.is_file() else None


def _demo_cold_start_ids(products: List[Dict[str, Any]]) -> set[str]:
    """Select a stable, configurable overlay of existing image-backed products."""
    try:
        selection_count = int(os.getenv("FASHION_DEMO_COLD_START_COUNT", "24"))
    except ValueError as error:
        raise RuntimeError("FASHION_DEMO_COLD_START_COUNT must be an integer from 0 to 100.") from error
    if not 0 <= selection_count <= 100:
        raise RuntimeError("FASHION_DEMO_COLD_START_COUNT must be between 0 and 100.")
    if selection_count == 0:
        return set()

    candidates = []
    for product in products:
        product_id = str(product.get("id") or "")
        required_metadata = (
            product.get("name"),
            product.get("category"),
            product.get("color"),
            product.get("fabric"),
            product.get("style"),
        )
        price = product.get("price")
        if (
            not product_id
            or not all(str(value or "").strip() for value in required_metadata)
            or not isinstance(price, (int, float))
            or not math.isfinite(price)
            or price <= 0
            or _catalog_image_path(str(product.get("imageUrl") or "")) is None
        ):
            continue
        stable_key = hashlib.sha256(
            f"fashion-demo-cold-start-v1:{product_id}".encode("utf-8")
        ).hexdigest()
        candidates.append((stable_key, product_id))
    candidates.sort()
    return {product_id for _, product_id in candidates[:selection_count]}


def _apply_demo_cold_start_overlay(
    products: List[Dict[str, Any]],
    selected_ids: set[str],
) -> List[Dict[str, Any]]:
    """Expose demo interaction state separately from the catalog's real history."""
    return [
        {
            **product,
            "demoColdStart": str(product.get("id")) in selected_ids,
            "demoInteractionCount": (
                0 if str(product.get("id")) in selected_ids else None
            ),
            "realSalesHistoryCount": (
                product.get("salesHistoryCount")
                if str(product.get("id")) in selected_ids
                else None
            ),
        }
        for product in products
    ]


def format_product_response(row: sqlite3.Row) -> Dict[str, Any]:
    """Map SQLite database columns to standard camelCase properties expected by the React frontend."""
    d = dict(row)

    # Safely handle JSON strings or lists for tags
    tags = d.get("tags")
    if isinstance(tags, str):
        try:
            tags = json.loads(tags)
        except Exception:
            tags = [t.strip() for t in tags.split(",") if t.strip()]
    if not isinstance(tags, list):
        tags = []

    # Safely handle JSON strings or lists for color_palette
    color_palette = d.get("color_palette")
    if isinstance(color_palette, str):
        try:
            color_palette = json.loads(color_palette)
        except Exception:
            color_palette = [d.get("color_hex", "#808080")]
    if not isinstance(color_palette, list) or len(color_palette) == 0:
        color_palette = [d.get("color_hex", "#808080")]

    raw_sales_history = d.get("sales_history_count")
    catalog_sales_history = (
        int(raw_sales_history)
        if raw_sales_history is not None
        else -1
    )
    transaction_sales_history = _transaction_sales_count(d.get("article_id"))
    sales_history = (
        max(catalog_sales_history, transaction_sales_history)
        if catalog_sales_history >= 0 or transaction_sales_history > 0
        else -1
    )
    in_stock_val = d.get("in_stock")
    stock_count_val = int(d.get("stock_count") or 0)
    in_stock_bool = (
        bool(in_stock_val) if in_stock_val is not None else True
    ) and stock_count_val > 0

    category_val = str(d.get("category", "Tops"))
    sub_category_val = str(d.get("sub_category") or "")
    name_val = str(d.get("name", "Untitled Product"))
    product_id_val = str(d.get("id", ""))
    image_url_val = resolve_backend_image_url(
        d.get("image_url"), category_val, sub_category_val, name_val, product_id_val
    )

    return {
        "id": product_id_val,
        "article_id": str(d.get("article_id")) if d.get("article_id") is not None else None,
        "name": name_val,
        "category": category_val,
        "frontendCategory": frontend_category_for(category_val, sub_category_val),
        "subCategory": sub_category_val,
        "price": float(d.get("price") or 0.0),
        "imageUrl": image_url_val,
        "color": str(d.get("color") or "Unknown"),
        "colorHex": str(d.get("color_hex") or "#808080"),
        "colorPalette": color_palette,
        "fabric": str(d.get("fabric") or "Unknown"),
        "style": str(d.get("style") or "Casual"),
        "season": str(d.get("season") or "All-Season"),
        "gender": str(d.get("gender") or "Unisex"),
        "salesHistoryCount": sales_history,
        "inStock": in_stock_bool,
        "stockCount": stock_count_val,
        "description": str(d.get("description") or ""),
        "createdAt": str(d.get("created_at") or ""),
        "isColdStart": sales_history == 0,
        "tags": tags
    }

def format_recommendation_response(result: Dict[str, Any]) -> Dict[str, Any]:
    """Return the camelCase recommendation contract used by the React client."""
    score = result.get("similarity_score", result.get("score"))
    if not isinstance(score, (int, float)) or not math.isfinite(score):
        raise ValueError("Recommendation result is missing a finite numeric score")
    method = result.get("method_used", result.get("method"))
    if not isinstance(method, str) or not method:
        raise ValueError("Recommendation result is missing its algorithm name")

    response = {
        "product": result["product"],
        "similarityScore": float(score),
        "recommendationMethod": method,
        "isColdStartBoosted": bool(
            result.get("is_cold_start_boosted", False)
        ),
        "matchReasons": result.get("match_reasons", []),
    }
    for source_key, response_key in (
        ("visual_similarity", "visualSimilarity"),
        ("metadata_similarity", "metadataSimilarity"),
    ):
        component_score = result.get(source_key)
        if isinstance(component_score, (int, float)) and math.isfinite(component_score):
            response[response_key] = float(component_score)
    return response

class ProductCreate(BaseModel):
    name: str
    category: str
    subCategory: Optional[str] = ""
    price: float
    imageUrl: str
    color: str
    colorHex: str
    fabric: str
    style: str
    season: str
    gender: str
    stockCount: int = Field(default=10, ge=0)
    description: str = ""
    tags: List[str] = []

class StockUpdate(BaseModel):
    inStock: bool
    stockCount: int = Field(ge=0)

class SalesResetPayload(BaseModel):
    salesHistoryCount: int = Field(default=0, ge=0)

class RecommendationRequest(BaseModel):
    seedProductId: str
    method: Literal[
        "multimodal_fusion",
        "content_metadata",
        "visual_metadata_late_fusion",
        "visual_only",
        "collaborative_filtering",
    ] = "multimodal_fusion"
    coldStartBoost: bool = True
    excludeOutOfStock: bool = True
    limit: int = 8
    demoMode: bool = False

class ColdStartComparisonRequest(BaseModel):
    seedProductId: str
    limit: int = 4

class VisualSearchPayload(BaseModel):
    colorHex: Optional[str] = "#263238"
    category: Optional[str] = "Outerwear"
    styleKeyword: Optional[str] = "Minimalist"
    excludeOutOfStock: Optional[bool] = True

class ImageVisualSearchPayload(BaseModel):
    imageBase64: str
    mimeType: Literal["image/jpeg", "image/png", "image/webp"]
    method: Literal["imagenet_resnet50", "hsv_color_histogram"] = "hsv_color_histogram"
    excludeOutOfStock: bool = True
    limit: int = Field(default=12, ge=1, le=48)

class GeminiExplainPayload(BaseModel):
    seedName: Optional[str] = "Fashion Item"
    seedAttrs: Optional[str] = "Casual"
    recName: Optional[str] = "Recommended Item"
    recAttrs: Optional[str] = "Style Match"
    isColdStart: Optional[bool] = False

@app.get("/")
def read_root():
    return {
        "project": "Fashion Recommendation Under Cold-Start and Rapid Inventory Turnover",
        "status": "active",
        "framework": "FastAPI + PyTorch + Scikit-Learn"
    }

@app.get("/api/products")
def get_products(
    category: Optional[str] = None,
    in_stock: Optional[bool] = None,
    cold_start_only: Optional[bool] = None,
    demo_mode: bool = False,
):
    conn = get_db()
    cursor = conn.cursor()
    query = "SELECT * FROM products WHERE 1=1"
    params = []

    if category and category.lower() != "all":
        if category not in FRONTEND_CATEGORIES:
            conn.close()
            raise HTTPException(status_code=400, detail="Unknown frontend category")
    if in_stock is not None:
        if in_stock:
            query += " AND in_stock = 1 AND stock_count > 0"
        else:
            query += " AND (in_stock = 0 OR stock_count <= 0)"
    query += " ORDER BY created_at DESC"
    cursor.execute(query, params)
    rows = cursor.fetchall()
    conn.close()

    products = [format_product_response(row) for row in rows]
    demo_ids = _demo_cold_start_ids(products) if demo_mode else set()
    if demo_mode:
        products = _apply_demo_cold_start_overlay(products, demo_ids)
    if category and category.lower() != "all":
        products = [product for product in products if product["frontendCategory"] == category]
    if cold_start_only is True:
        products = [
            product
            for product in products
            if product["salesHistoryCount"] == 0
            or (demo_mode and product["demoColdStart"])
        ]
    total_count = len(products)

    return {
        "products": products,
        "total": total_count,
        "count": total_count
    }

@app.get("/api/products/{product_id}")
def get_product(product_id: str):
    conn = get_db()
    cursor = conn.cursor()
    cursor.execute("SELECT * FROM products WHERE id = ?", (product_id,))
    row = cursor.fetchone()
    if not row:
        cursor.execute("SELECT * FROM products WHERE article_id = ?", (product_id,))
        row = cursor.fetchone()

    if not row:
        conn.close()
        raise HTTPException(status_code=404, detail="Product not found")

    formatted = format_product_response(row)

    cursor.execute("SELECT * FROM products")
    all_rows = cursor.fetchall()
    conn.close()

    all_products = [format_product_response(r) for r in all_rows]
    rec_engine = MultimodalRecommender(all_products)
    recommendations = rec_engine.recommend(seed_id=product_id, k=4)

    return {
        "product": formatted,
        "similarRecommendations": [
            format_recommendation_response(result)
            for result in recommendations
        ]
    }

@app.post("/api/products")
def create_product(payload: ProductCreate):
    conn = get_db()
    cursor = conn.cursor()
    import uuid
    product_id = f"fsh-{str(uuid.uuid4())[:8]}"
    created_at = datetime.now().isoformat()

    tags_json = json.dumps(payload.tags if payload.tags else ["new-arrival", "cold-start"])
    palette_json = json.dumps([payload.colorHex])

    cursor.execute("""
        INSERT INTO products (
            id, article_id, name, category, sub_category, price, image_url,
            color, color_hex, color_palette, fabric, style, season, gender,
            sales_history_count, in_stock, stock_count, description, created_at, tags
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    """, (
        product_id, None, payload.name, payload.category, payload.subCategory,
        payload.price, payload.imageUrl, payload.color, payload.colorHex,
        palette_json, payload.fabric, payload.style, payload.season, payload.gender,
        0, 1 if payload.stockCount > 0 else 0, payload.stockCount,
        payload.description, created_at, tags_json
    ))
    conn.commit()

    cursor.execute("SELECT * FROM products WHERE id = ?", (product_id,))
    row = cursor.fetchone()
    conn.close()

    formatted = format_product_response(row)
    return {"product": formatted, "success": True, "message": "Cold-start product created successfully"}

@app.patch("/api/products/{product_id}/stock")
@app.patch("/api/inventory/{product_id}")
def update_stock(product_id: str, payload: StockUpdate):
    conn = get_db()
    cursor = conn.cursor()
    in_stock = payload.inStock and payload.stockCount > 0
    cursor.execute(
        "UPDATE products SET in_stock = ?, stock_count = ? WHERE id = ? OR article_id = ?",
        (1 if in_stock else 0, payload.stockCount, product_id, product_id)
    )
    if cursor.rowcount == 0:
        conn.close()
        raise HTTPException(status_code=404, detail="Product not found")
    conn.commit()
    conn.close()
    return {
        "success": True,
        "message": "Stock updated successfully",
        "id": product_id,
        "inStock": in_stock,
        "stockCount": payload.stockCount
    }

@app.post("/api/products/{product_id}/sales")
def reset_sales(product_id: str, payload: SalesResetPayload):
    conn = get_db()
    cursor = conn.cursor()
    cursor.execute(
        "UPDATE products SET sales_history_count = ? WHERE id = ? OR article_id = ?",
        (payload.salesHistoryCount, product_id, product_id)
    )
    if cursor.rowcount == 0:
        conn.close()
        raise HTTPException(status_code=404, detail="Product not found")
    conn.commit()
    conn.close()
    return {
        "success": True,
        "message": "Sales count updated successfully",
        "id": product_id,
        "salesHistoryCount": payload.salesHistoryCount,
        "isColdStart": payload.salesHistoryCount == 0
    }

@app.post("/api/recommendations")
def get_recommendations(payload: RecommendationRequest):
    if payload.method == "visual_only" and not payload.demoMode:
        raise HTTPException(
            status_code=501,
            detail=(
                "Visual-only item recommendations are not enabled. Use "
                "visual_metadata_late_fusion for the implemented ImageNet ResNet50 "
                "plus metadata baseline."
            ),
        )

    conn = get_db()
    cursor = conn.cursor()
    cursor.execute("SELECT * FROM products")
    rows = cursor.fetchall()
    conn.close()

    if not rows:
        return {"recommendations": [], "count": 0, "message": "No products available"}

    products = [format_product_response(row) for row in rows]
    demo_ids = _demo_cold_start_ids(products) if payload.demoMode else set()
    seed = next(
        (
            product
            for product in products
            if str(product.get("id")) == payload.seedProductId
            or str(product.get("article_id")) == payload.seedProductId
        ),
        None,
    )
    demo_seed = seed is not None and str(seed.get("id")) in demo_ids
    if payload.method == "visual_only" and not demo_seed:
        raise HTTPException(
            status_code=501,
            detail=(
                "Visual-only item recommendations are not enabled. Use "
                "visual_metadata_late_fusion for the implemented ImageNet ResNet50 "
                "plus metadata baseline."
            ),
        )
    method_requested = (
        "visual_metadata_late_fusion"
        if demo_seed
        else payload.method
    )
    if method_requested == "collaborative_filtering":
        if seed is None:
            raise HTTPException(status_code=404, detail="Seed product not found")
        article_id = _normalize_article_id(seed.get("article_id"))
        if not article_id:
            return {
                "status": "insufficient_interaction_data",
                "methodUsed": "binary_item_item_cosine",
                "recommendations": [],
                "message": "The seed product has no article ID for collaborative-filtering interactions.",
            }
        transaction_path = resolve_transactions_path()
        if not transaction_path.is_file():
            return {
                "status": "insufficient_interaction_data",
                "methodUsed": "binary_item_item_cosine",
                "recommendations": [],
                "message": "Transaction data is unavailable; collaborative filtering cannot be computed.",
            }
        article_ids = {
            _normalize_article_id(product.get("article_id"))
            for product in products
            if _normalize_article_id(product.get("article_id"))
        }
        interactions = _load_transactions(transaction_path, article_ids=article_ids)
        baseline = _recommend_item_item_cf(
            article_id,
            interactions,
            products,
            payload.limit,
        )
        return {
            **baseline,
            "methodUsed": baseline["method"],
            "recommendations": [
                format_recommendation_response(entry)
                for entry in baseline["recommendations"]
            ],
        }

    recommendation_products = []
    for product in products:
        recommendation_product = dict(product)
        if demo_seed and str(product.get("id")) in demo_ids:
            recommendation_product["realSalesHistoryCount"] = product.get("salesHistoryCount")
            recommendation_product["demoColdStart"] = True
            recommendation_product["demoInteractionCount"] = 0
            recommendation_product["salesHistoryCount"] = 0
        recommendation_products.append(recommendation_product)

    visual_embeddings = None
    if method_requested == "visual_metadata_late_fusion":
        try:
            visual_embeddings = load_catalog_visual_embeddings(recommendation_products)
        except VisualFeatureError as error:
            raise HTTPException(status_code=503, detail=str(error)) from error

    recommender = MultimodalRecommender(
        recommendation_products,
        visual_embeddings=visual_embeddings,
    )

    recommendations = recommender.recommend(
        seed_id=payload.seedProductId,
        k=payload.limit,
        method=method_requested,
        cold_start_boost=payload.coldStartBoost,
        exclude_out_of_stock=payload.excludeOutOfStock
    )

    method_used = recommendations[0]["method_used"] if recommendations else None
    if method_requested == "visual_metadata_late_fusion":
        visual_seed = next(
            (
                product
                for product in recommendation_products
                if str(product.get("id")) == payload.seedProductId
                or str(product.get("article_id")) == payload.seedProductId
            ),
            None,
        )
        if recommendations and visual_seed is not None:
            method_used = (
                "imagenet_resnet50_metadata_late_fusion"
                if visual_embeddings is not None
                and visual_seed is not None
                and str(visual_seed.get("id")) in visual_embeddings
                else "content_metadata_fallback"
            )

    recommendations_response = []
    for result in recommendations:
        result_product = dict(result["product"])
        real_product = next(
            (product for product in products if str(product.get("id")) == str(result_product.get("id"))),
            None,
        )
        if real_product is not None:
            result_product["salesHistoryCount"] = real_product["salesHistoryCount"]
            result_product["isColdStart"] = real_product["salesHistoryCount"] == 0
            result_product["realSalesHistoryCount"] = real_product["salesHistoryCount"]
            result_product["demoColdStart"] = str(real_product.get("id")) in demo_ids
            result_product["demoInteractionCount"] = (
                0 if str(real_product.get("id")) in demo_ids else None
            )
        recommendations_response.append(
            format_recommendation_response({**result, "product": result_product})
        )

    response = {
        "methodRequested": method_requested,
        "methodUsed": method_used,
        "recommendations": recommendations_response,
        "count": len(recommendations)
    }
    if method_requested == "visual_metadata_late_fusion":
        response["status"] = (
            "evaluated"
            if response["methodUsed"] == "imagenet_resnet50_metadata_late_fusion"
            else "metadata_only_fallback" if recommendations else "no_recommendations"
        )
    if payload.demoMode:
        response["demoScenario"] = {
            "enabled": True,
            "seedIsDemoColdStart": demo_seed,
            "demoInteractionCount": 0 if demo_seed else None,
            "realSalesHistoryCount": (
                seed.get("salesHistoryCount") if demo_seed and seed is not None else None
            ),
            "selectionCount": len(demo_ids),
            "method": (
                method_used if demo_seed else response.get("methodUsed")
            ),
        }
    return response

@app.post("/api/cold-start/compare")
def compare_cold_start_methods(payload: ColdStartComparisonRequest):
    if payload.limit < 1 or payload.limit > 20:
        raise HTTPException(status_code=400, detail="limit must be between 1 and 20")

    conn = get_db()
    rows = conn.execute("SELECT * FROM products").fetchall()
    conn.close()
    products = [format_product_response(row) for row in rows]
    selected = next(
        (product for product in products if str(product.get("id")) == payload.seedProductId),
        None,
    )
    if selected is None:
        raise HTTPException(status_code=404, detail="Selected product not found")

    transaction_path = resolve_transactions_path()
    if not transaction_path.is_file():
        raise HTTPException(
            status_code=503,
            detail="Transaction data is unavailable; an interaction-level cold-start test cannot be formed.",
        )
    article_ids = {
        _normalize_article_id(product.get("article_id"))
        for product in products
        if _normalize_article_id(product.get("article_id"))
    }
    try:
        interactions = _load_transactions(transaction_path, article_ids=article_ids)
    except (OSError, ValueError, pd.errors.ParserError) as error:
        raise HTTPException(
            status_code=503,
            detail=f"Could not read transaction data for the cold-start test: {error}",
        ) from error

    return evaluate_selected_item_cold_start(
        products,
        interactions,
        payload.seedProductId,
        limit=payload.limit,
    )

@app.post("/api/visual-search")
def visual_search(payload: VisualSearchPayload):
    conn = get_db()
    cursor = conn.cursor()
    cursor.execute("SELECT * FROM products")
    rows = cursor.fetchall()
    conn.close()

    products = [format_product_response(r) for r in rows]
    matches = []
    target_cat = (payload.category or "").lower()
    target_hex = (payload.colorHex or "").lower()
    target_style = (payload.styleKeyword or "").lower()

    for p in products:
        if payload.excludeOutOfStock and not p["inStock"]:
            continue
        category_match = bool(target_cat) and (
            target_cat in p["category"].lower()
            or target_cat in p["subCategory"].lower()
        )
        color_match = bool(target_hex) and p["colorHex"].lower() == target_hex
        style_match = bool(target_style) and target_style in p["style"].lower()
        score = (
            0.5 * category_match
            + 0.35 * color_match
            + 0.15 * style_match
        )
        reasons = []
        if category_match:
            reasons.append("Category matches the supplied query")
        if color_match:
            reasons.append("Color code matches the supplied query")
        if style_match:
            reasons.append("Style text matches the supplied query")

        recommendation = format_recommendation_response({
            "product": p,
            "similarity_score": round(score, 4),
            "is_cold_start_boosted": False,
            "method_used": "attribute_match_heuristic",
        })
        recommendation["matchReasons"] = reasons
        matches.append(recommendation)

    matches.sort(
        key=lambda result: (
            -result["similarityScore"],
            str(result["product"]["id"]),
        )
    )
    matches = matches[:8]

    return {
        "queryAttributes": {
            "colorHex": payload.colorHex,
            "category": payload.category,
            "styleKeyword": payload.styleKeyword,
        },
        "matches": matches,
    }

@app.post("/api/visual-search/image")
def visual_image_search(payload: ImageVisualSearchPayload):
    if len(payload.imageBase64) > 7_000_000:
        raise HTTPException(status_code=413, detail="Image must be 5 MB or smaller.")
    try:
        image_bytes = base64.b64decode(payload.imageBase64, validate=True)
    except (binascii.Error, ValueError) as error:
        raise HTTPException(status_code=400, detail="The uploaded image is not valid base64 data.") from error
    if not image_bytes or len(image_bytes) > 5 * 1024 * 1024:
        raise HTTPException(status_code=413, detail="Image must be between 1 byte and 5 MB.")

    try:
        with Image.open(io.BytesIO(image_bytes)) as uploaded_image:
            expected_formats = {
                "image/jpeg": "JPEG",
                "image/png": "PNG",
                "image/webp": "WEBP",
            }
            if uploaded_image.format != expected_formats[payload.mimeType]:
                raise HTTPException(
                    status_code=415,
                    detail="Image content does not match its declared JPEG, PNG, or WebP format.",
                )
            if uploaded_image.width * uploaded_image.height > 20_000_000:
                raise HTTPException(status_code=413, detail="Image dimensions exceed the 20-megapixel limit.")
            uploaded_image.load()
            query_image = uploaded_image.copy()
            query_histogram = (
                _image_histogram(uploaded_image)
                if payload.method == "hsv_color_histogram"
                else None
            )
    except HTTPException:
        raise
    except (OSError, UnidentifiedImageError, Image.DecompressionBombError) as error:
        raise HTTPException(
            status_code=400,
            detail="The uploaded file could not be decoded as a supported image.",
        ) from error

    connection = get_db()
    try:
        rows = connection.execute("SELECT * FROM products").fetchall()
    finally:
        connection.close()
    products = [format_product_response(row) for row in rows]

    if payload.method == "imagenet_resnet50":
        try:
            visual_embeddings = load_catalog_visual_embeddings(products)
            query_embedding = extract_image_embedding(query_image)
        except VisualFeatureError as error:
            raise HTTPException(status_code=503, detail=str(error)) from error

        scored_products = []
        compared_image_count = 0
        for product in products:
            if payload.excludeOutOfStock and not product["inStock"]:
                continue
            catalog_embedding = visual_embeddings.get(str(product["id"]))
            if catalog_embedding is None:
                continue
            compared_image_count += 1
            score = float(np.dot(query_embedding, catalog_embedding))
            if math.isfinite(score):
                scored_products.append((score, product))
        scored_products.sort(key=lambda item: (-item[0], item[1]["id"]))
        matches = [
            {
                "product": product,
                "similarityScore": score,
                "visualSimilarity": score,
                "recommendationMethod": "imagenet_resnet50_cosine",
                "isColdStartBoosted": False,
                "matchReasons": ["Ranked by ImageNet ResNet50 image-feature cosine similarity"],
            }
            for score, product in scored_products[:payload.limit]
        ]
        return {
            "method": "imagenet_resnet50_cosine",
            "catalogImagesCompared": compared_image_count,
            "analysisNote": (
                "Uploaded pixels and catalog images use the same cached ImageNet-pretrained "
                "ResNet50 2048-dimensional image representation and cosine similarity. "
                "This is not fashion-fine-tuned and does not provide a calibrated confidence."
            ),
            "matches": matches,
        }

    if query_histogram is None:
        raise HTTPException(status_code=500, detail="HSV image features were not initialized.")

    scored_products = []
    compared_image_count = 0
    for product in products:
        if payload.excludeOutOfStock and not product["inStock"]:
            continue
        image_path = _catalog_image_path(product["imageUrl"])
        if image_path is None:
            continue
        image_stat = image_path.stat()
        catalog_histogram = _cached_catalog_image_histogram(
            str(image_path),
            image_stat.st_mtime_ns,
            image_stat.st_size,
        )
        if catalog_histogram is None:
            continue
        compared_image_count += 1
        denominator = float(np.linalg.norm(query_histogram) * np.linalg.norm(catalog_histogram))
        if denominator <= 0:
            continue
        score = float(np.dot(query_histogram, catalog_histogram) / denominator)
        scored_products.append((score, product))

    if compared_image_count == 0:
        raise HTTPException(
            status_code=503,
            detail="No readable catalog images are available for image search.",
        )

    scored_products.sort(key=lambda item: (-item[0], item[1]["id"]))
    matches = [
        {
            "product": product,
            "similarityScore": score,
            "visualSimilarity": score,
            "recommendationMethod": "global_hsv_histogram_cosine",
            "isColdStartBoosted": False,
            "matchReasons": ["Ranked by global HSV color-histogram similarity"],
        }
        for score, product in scored_products[:payload.limit]
    ]
    return {
        "method": "global_hsv_histogram_cosine",
        "catalogImagesCompared": compared_image_count,
        "analysisNote": (
            "Uploaded pixels are compared with catalog images using coarse global HSV color histograms. "
            "This does not identify garment type, shape, style, or semantic similarity."
        ),
        "matches": matches,
    }

@app.post("/api/gemini/explain")
def gemini_explain(payload: GeminiExplainPayload):
    seed_attributes = payload.seedAttrs or "not provided"
    recommendation_attributes = payload.recAttrs or "not provided"
    explanation = (
        f"The selected recommendation is '{payload.recName}' for the catalog item "
        f"'{payload.seedName}'. Supplied catalog attributes: {seed_attributes} "
        f"and {recommendation_attributes}. A visual-embedding or model-generated "
        "rationale is unavailable."
    )
    return {
        "explanation": explanation,
        "keyMatchFactors": [],
        "confidenceScore": None
    }

@app.get("/api/model/metrics")
def get_metrics():
    conn = get_db()
    cursor = conn.cursor()
    try:
        cursor.execute(
            "SELECT evaluated_at, test_set_size, precision_at_5, precision_at_10, recall_at_10, ndcg_at_10, mrr, cold_start_coverage, filter_compliance FROM evaluation_runs ORDER BY id DESC LIMIT 1"
        )
        latest_run = cursor.fetchone()
    except sqlite3.Error:
        latest_run = None

    try:
        cursor.execute(
            """
            SELECT results_json
            FROM item_cold_start_evaluation_runs
            ORDER BY id DESC
            LIMIT 1
            """
        )
        latest_item_cold_start_run = cursor.fetchone()
    except sqlite3.Error:
        latest_item_cold_start_run = None

    cursor.execute("SELECT COUNT(*) FROM products")
    total_count = cursor.fetchone()[0]
    conn.close()

    item_cold_start_evaluation = (
        json.loads(latest_item_cold_start_run[0])
        if latest_item_cold_start_run is not None
        else None
    )
    if ITEM_COLD_START_REPORT_PATH.is_file():
        try:
            report_evaluation = json.loads(
                ITEM_COLD_START_REPORT_PATH.read_text(encoding="utf-8")
            )
        except (OSError, json.JSONDecodeError) as error:
            raise HTTPException(
                status_code=500,
                detail=f"Could not read the item cold-start evaluation report: {error}",
            ) from error
        if not isinstance(report_evaluation, dict):
            raise HTTPException(
                status_code=500,
                detail="The item cold-start evaluation report must contain a JSON object.",
            )
        report_time = str(report_evaluation.get("evaluated_at") or "")
        database_time = str(
            (item_cold_start_evaluation or {}).get("evaluated_at") or ""
        )
        if report_time and report_time >= database_time:
            item_cold_start_evaluation = report_evaluation

    if latest_run is not None:
        metrics = {
            "evaluatedAt": latest_run[0],
            "testSetSize": int(latest_run[1]),
            "precisionAt5": float(latest_run[2]),
            "precisionAt10": float(latest_run[3]),
            "recallAt10": float(latest_run[4]),
            "ndcgAt10": float(latest_run[5]),
            "mrr": float(latest_run[6]),
            "coldStartCoverageRate": float(latest_run[7]),
            "outOfStockFilterCompliance": float(latest_run[8]),
            "averageInferenceLatencyMs": 0.0,
            "trainingEpochsCompleted": 0,
            "currentLoss": 0.0,
            "status": "evaluated",
            "evaluationNote": (
                "The latest offline evaluation was computed from a real held-out interaction split "
                "using the project’s live recommender and persisted in the SQLite database."
            ),
            "catalogProductCount": total_count,
        }
    else:
        metrics = {
            "evaluatedAt": datetime.now().strftime("%Y-%m-%d %H:%M"),
            "testSetSize": 0,
            "precisionAt5": 0.0,
            "precisionAt10": 0.0,
            "recallAt10": 0.0,
            "ndcgAt10": 0.0,
            "mrr": 0.0,
            "coldStartCoverageRate": 0.0,
            "outOfStockFilterCompliance": 0.0,
            "averageInferenceLatencyMs": 0.0,
            "trainingEpochsCompleted": 0,
            "currentLoss": 0.0,
            "status": "not_evaluated",
            "evaluationNote": (
                "No evaluation artifacts were found for this project, and the model has not yet been run "
                "on a benchmark dataset. Metrics are intentionally left at zero until an actual evaluation is completed."
            ),
            "catalogProductCount": total_count,
        }

    return {
        "metrics": metrics,
        "itemColdStartEvaluation": item_cold_start_evaluation,
        "lossTrajectory": [],
        "architecture": {
            "visualEncoder": "Not yet evaluated",
            "metadataEncoder": "Not yet evaluated",
            "fusionLayer": "Not yet evaluated",
            "lossFunction": "Not yet evaluated",
            "similarityMetric": "Not yet evaluated"
        }
    }

if __name__ == "__main__":
    import uvicorn
    uvicorn.run("main:app", host="127.0.0.1", port=8000, reload=True)
