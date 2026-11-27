"""Reproducible offline evaluation using real H&M customer/article interactions."""

from __future__ import annotations

import hashlib
import json
import os
import sqlite3
import tempfile
from datetime import datetime, timedelta
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

import numpy as np
import pandas as pd

from recommender import MultimodalRecommender
from visual_features import VisualFeatureError, load_catalog_visual_embeddings

BASE_DIR = Path(__file__).resolve().parent
DEFAULT_DB_PATH = BASE_DIR / "fashion_capstone.sqlite"
HM_DATA_DIR = BASE_DIR.parent.parent / "h-and-m-personalized-fashion-recommendations"
TRANSACTION_CANDIDATES = (
    HM_DATA_DIR / "prepared_transactions.csv",
    HM_DATA_DIR / "transactions_train.csv",
    BASE_DIR.parent / "prepared_transactions.csv",
    BASE_DIR.parent / "transactions_train.csv",
)


def resolve_transactions_path(transactions_path: Optional[str | Path] = None) -> Path:
    """Resolve an explicit path, environment override, or adjacent H&M dataset."""
    configured_path = transactions_path or os.getenv("FASHION_TRANSACTIONS_CSV")
    if configured_path:
        return Path(configured_path).expanduser()

    for candidate in TRANSACTION_CANDIDATES:
        if candidate.is_file():
            return candidate
    return TRANSACTION_CANDIDATES[0]


def _normalize_article_id(value: Any) -> str:
    if value is None:
        return ""

    text = str(value).strip()
    if text.lower() in {"", "none", "nan"}:
        return ""
    if text.endswith(".0"):
        text = text[:-2]
    return text.lstrip("0") or "0"


def _load_products(db_path: str | Path = DEFAULT_DB_PATH) -> List[Dict[str, Any]]:
    db_path = Path(db_path)
    if not db_path.exists():
        return []

    with sqlite3.connect(str(db_path)) as connection:
        connection.row_factory = sqlite3.Row
        rows = connection.execute("SELECT * FROM products").fetchall()

    products = []
    for row in rows:
        product = dict(row)
        product["article_id"] = str(product.get("article_id") or "")
        product["subCategory"] = product.get("sub_category") or ""
        product["salesHistoryCount"] = int(product.get("sales_history_count") or 0)
        product["inStock"] = bool(product.get("in_stock", 1))
        product["stockCount"] = int(product.get("stock_count") or 0)
        tags = product.get("tags")
        if isinstance(tags, str):
            try:
                product["tags"] = json.loads(tags)
            except (TypeError, ValueError):
                product["tags"] = [part.strip() for part in tags.split(",") if part.strip()]
        products.append(product)
    return products


def _load_transactions(
    transactions_path: str | Path,
    article_ids: Optional[set[str]] = None,
    chunksize: int = 250_000,
) -> pd.DataFrame:
    """Read only required columns and filter to catalog items during chunked IO."""
    csv_path = Path(transactions_path)
    if not csv_path.is_file():
        return pd.DataFrame()

    chunks = []
    for chunk in pd.read_csv(
        csv_path,
        usecols=["t_dat", "customer_id", "article_id"],
        dtype={"t_dat": "string", "customer_id": "string", "article_id": "string"},
        chunksize=chunksize,
    ):
        chunk["t_dat"] = pd.to_datetime(chunk["t_dat"], errors="coerce")
        chunk["article_id_norm"] = chunk["article_id"].map(_normalize_article_id)
        chunk = chunk.dropna(subset=["t_dat", "customer_id"])
        if article_ids is not None:
            chunk = chunk[chunk["article_id_norm"].isin(article_ids)]
        if not chunk.empty:
            chunks.append(chunk[["t_dat", "customer_id", "article_id_norm"]])

    if not chunks:
        return pd.DataFrame(columns=["t_dat", "customer_id", "article_id_norm"])
    return pd.concat(chunks, ignore_index=True)


def _split_item_cold_start_interactions(
    transactions: pd.DataFrame,
    holdout_fraction: float = 0.2,
    random_seed: int = 42,
) -> Tuple[pd.DataFrame, pd.DataFrame, set[str]]:
    """Hold out every interaction for a reproducible random subset of items."""
    if not 0 < holdout_fraction < 1:
        raise ValueError("holdout_fraction must be between 0 and 1")

    article_ids = sorted(
        str(article_id)
        for article_id in transactions["article_id_norm"].dropna().unique()
        if str(article_id)
    )
    if len(article_ids) < 2:
        raise ValueError("At least two interacted catalog items are required")

    holdout_count = min(
        len(article_ids) - 1,
        max(1, int(np.ceil(len(article_ids) * holdout_fraction))),
    )
    selected = np.random.default_rng(random_seed).choice(
        np.asarray(article_ids, dtype=object),
        size=holdout_count,
        replace=False,
    )
    heldout_article_ids = {str(article_id) for article_id in selected}
    is_test = transactions["article_id_norm"].astype(str).isin(heldout_article_ids)

    return (
        transactions.loc[~is_test].copy().reset_index(drop=True),
        transactions.loc[is_test].copy().reset_index(drop=True),
        heldout_article_ids,
    )


def _build_item_cold_start_products(
    products: List[Dict[str, Any]],
    training_interactions: pd.DataFrame,
) -> List[Dict[str, Any]]:
    """Copy catalog metadata and attach popularity derived only from training."""
    train_sales = {
        str(article_id): int(count)
        for article_id, count in training_interactions["article_id_norm"].value_counts().items()
    }
    evaluation_products = []
    for product in products:
        candidate = dict(product)
        article_id = _normalize_article_id(candidate.get("article_id"))
        candidate["salesHistoryCount"] = train_sales.get(article_id, 0)
        evaluation_products.append(candidate)
    return evaluation_products


def _build_item_cold_start_queries(
    products: List[Dict[str, Any]],
    training_interactions: pd.DataFrame,
    test_interactions: pd.DataFrame,
    max_queries: int = 200,
) -> Tuple[List[Dict[str, Any]], Dict[str, int]]:
    """Create user queries from train-only seeds and held-out in-stock targets."""
    product_map = {
        _normalize_article_id(product.get("article_id")): product
        for product in products
        if _normalize_article_id(product.get("article_id"))
    }
    train_customers = set(training_interactions["customer_id"].astype(str))
    if not product_map or test_interactions.empty:
        return [], {
            "eligible_query_count": 0,
            "test_users_without_training_seed": int(test_interactions["customer_id"].nunique()),
            "out_of_stock_test_interactions": 0,
        }

    last_train = (
        training_interactions.assign(
            customer_id=training_interactions["customer_id"].astype(str),
            article_id_norm=training_interactions["article_id_norm"].astype(str),
        )
        .sort_values(["customer_id", "t_dat", "article_id_norm"], kind="mergesort")
        .drop_duplicates("customer_id", keep="last")
        .set_index("customer_id")
    )
    queries = []
    users_without_seed = 0
    out_of_stock_interactions = 0

    for customer_id, group in test_interactions.groupby("customer_id", sort=True):
        customer_id = str(customer_id)
        if customer_id not in train_customers or customer_id not in last_train.index:
            users_without_seed += 1
            continue

        seed_article_id = str(last_train.loc[customer_id, "article_id_norm"])
        seed_product = product_map.get(seed_article_id)
        if seed_product is None:
            users_without_seed += 1
            continue

        target_article_ids = set(group["article_id_norm"].astype(str))
        available_targets = []
        for target_article_id in sorted(target_article_ids):
            target_product = product_map.get(target_article_id)
            if target_product is None:
                continue
            if not _product_is_available(target_product):
                out_of_stock_interactions += int(
                    (group["article_id_norm"].astype(str) == target_article_id).sum()
                )
                continue
            available_targets.append(target_article_id)

        if available_targets:
            queries.append({
                "customer_id": customer_id,
                "seed_id": str(seed_product.get("id")),
                "seed_article_id": seed_article_id,
                "target_ids": [
                    str(product_map[article_id].get("id"))
                    for article_id in available_targets
                ],
                "target_article_ids": available_targets,
            })

    queries.sort(
        key=lambda query: (
            hashlib.sha256(query["customer_id"].encode("utf-8")).hexdigest(),
            query["customer_id"],
        )
    )
    eligible_query_count = len(queries)
    return queries[:max_queries], {
        "eligible_query_count": eligible_query_count,
        "test_users_without_training_seed": users_without_seed,
        "out_of_stock_test_interactions": out_of_stock_interactions,
    }


def _product_is_available(product: Dict[str, Any]) -> bool:
    return bool(product.get("inStock", True)) and int(product.get("stockCount") or 0) > 0


def _valid_recommendation_score(score: Any) -> bool:
    return isinstance(score, (int, float, np.number)) and bool(np.isfinite(score))


def _unique_available_recommendations(
    recommendations: List[Dict[str, Any]],
    seed_product_id: str,
    limit: int,
) -> List[Dict[str, Any]]:
    """Drop invalid, unavailable, seed, and duplicate cards without inventing scores."""
    valid = []
    for result in recommendations:
        product = result.get("product") or {}
        product_id = str(product.get("id"))
        score = result.get("score")
        if (
            not product_id
            or product_id == str(seed_product_id)
            or not _product_is_available(product)
            or not _valid_recommendation_score(score)
        ):
            continue
        valid.append({**result, "score": float(score)})

    valid.sort(key=lambda result: (-result["score"], str(result["product"].get("id"))))
    unique = []
    seen_ids = set()
    for result in valid:
        product_id = str(result["product"]["id"])
        if product_id in seen_ids:
            continue
        seen_ids.add(product_id)
        unique.append(result)
        if len(unique) == limit:
            break
    return unique


def _recommend_item_item_cf(
    seed_article_id: str,
    training_interactions: pd.DataFrame,
    products: List[Dict[str, Any]],
    limit: int,
) -> Dict[str, Any]:
    """Recommend by binary customer co-occurrence; never substitute content scores."""
    training = training_interactions[
        training_interactions["article_id_norm"].astype(str) == seed_article_id
    ]
    if training.empty:
        return {
            "status": "unsupported_cold_start",
            "reason": (
                "The selected item has no interactions in this experiment's training split, "
                "so item-item collaborative filtering has no seed-item co-occurrences to score."
            ),
            "method": "binary_item_item_cosine",
            "recommendations": [],
        }

    user_items = (
        training_interactions.groupby("customer_id")["article_id_norm"]
        .apply(lambda article_ids: set(article_ids.astype(str)))
        .to_dict()
    )
    seed_customers = {
        str(customer_id)
        for customer_id, article_ids in user_items.items()
        if seed_article_id in article_ids
    }
    if not seed_customers:
        return {
            "status": "insufficient_interaction_data",
            "reason": "No training customers interacted with the seed item.",
            "method": "binary_item_item_cosine",
            "recommendations": [],
        }

    article_customers: Dict[str, set[str]] = {}
    for customer_id, article_ids in user_items.items():
        for article_id in article_ids:
            article_customers.setdefault(article_id, set()).add(str(customer_id))
    seed_degree = len(article_customers.get(seed_article_id, set()))
    if seed_degree == 0:
        return {
            "status": "insufficient_interaction_data",
            "reason": "The seed item has no usable training customer interactions.",
            "method": "binary_item_item_cosine",
            "recommendations": [],
        }

    product_by_article = {
        _normalize_article_id(product.get("article_id")): product
        for product in products
        if _normalize_article_id(product.get("article_id"))
    }
    scored = []
    for article_id, customers in article_customers.items():
        if article_id == seed_article_id:
            continue
        candidate = product_by_article.get(article_id)
        if candidate is None or not _product_is_available(candidate):
            continue
        shared_customer_count = len(seed_customers & customers)
        if shared_customer_count == 0:
            continue
        score = shared_customer_count / np.sqrt(seed_degree * len(customers))
        if not np.isfinite(score):
            continue
        scored.append({
            "product": candidate,
            "score": float(score),
            "method": "binary_item_item_cosine",
        })

    unique = _unique_available_recommendations(scored, seed_article_id, limit)
    return {
        "status": "evaluated" if unique else "insufficient_interaction_data",
        "reason": None if unique else "No in-stock co-occurring catalog items were found.",
        "method": "binary_item_item_cosine",
        "recommendations": unique,
    }


def _recommend_popularity_baseline(
    training_interactions: pd.DataFrame,
    products: List[Dict[str, Any]],
    seed_product_id: str,
    limit: int,
) -> Dict[str, Any]:
    """Rank the shared available catalog by transaction counts from training only."""
    if training_interactions.empty:
        return {
            "status": "insufficient_interaction_data",
            "reason": "No training interactions are available to calculate item popularity.",
            "method": "training_transaction_popularity",
            "recommendations": [],
        }

    transaction_counts = training_interactions["article_id_norm"].value_counts().to_dict()
    scored = []
    for product in products:
        article_id = _normalize_article_id(product.get("article_id"))
        scored.append({
            "product": product,
            "score": int(transaction_counts.get(article_id, 0)) if article_id else 0,
            "method": "training_transaction_popularity",
        })

    unique = _unique_available_recommendations(scored, seed_product_id, limit)
    return {
        "status": "evaluated" if unique else "no_recommendations",
        "reason": None if unique else "No in-stock catalog products are available.",
        "method": "training_transaction_popularity",
        "recommendations": unique,
    }


def evaluate_selected_item_cold_start(
    products: List[Dict[str, Any]],
    interactions: pd.DataFrame,
    selected_product_id: str,
    limit: int = 4,
) -> Dict[str, Any]:
    """Compare metadata, popularity, and item-item CF after holding out one item."""
    if limit < 1:
        raise ValueError("limit must be positive")

    selected = next(
        (product for product in products if str(product.get("id")) == str(selected_product_id)),
        None,
    )
    if selected is None:
        return {
            "status": "product_not_found",
            "evaluation_case_count": 0,
            "message": "The selected product is not in the catalog.",
        }

    selected_article_id = _normalize_article_id(selected.get("article_id"))
    if not selected_article_id:
        return {
            "status": "insufficient_interaction_data",
            "evaluation_case_count": 0,
            "selected_product": selected,
            "heldout_interaction_count": 0,
            "message": "The selected product has no article ID to match against transaction history.",
        }

    item_interactions = interactions[
        interactions["article_id_norm"].astype(str) == selected_article_id
    ].copy()
    if item_interactions.empty:
        return {
            "status": "insufficient_interaction_data",
            "evaluation_case_count": 0,
            "selected_product": selected,
            "selected_article_id": selected_article_id,
            "heldout_interaction_count": 0,
            "message": "No matching interactions exist in the configured transaction data; no offline cold-start case can be evaluated.",
        }

    training_interactions = interactions[
        interactions["article_id_norm"].astype(str) != selected_article_id
    ].copy()
    if (training_interactions["article_id_norm"].astype(str) == selected_article_id).any():
        raise RuntimeError("Selected-item interactions leaked into comparison training data")

    training_products = _build_item_cold_start_products(products, training_interactions)
    training_products_by_id = {
        str(product.get("id")): product for product in training_products
    }
    training_selected = training_products_by_id[str(selected_product_id)]
    if int(training_selected.get("salesHistoryCount") or 0) != 0:
        raise RuntimeError("Selected item popularity leaked into experiment product features")

    proposed_engine = MultimodalRecommender(
        training_products,
        load_saved_hm_model=False,
    )
    proposed_raw = proposed_engine.recommend(
        seed_id=str(selected_product_id),
        k=len(training_products),
        method="content_metadata",
        cold_start_boost=True,
        exclude_out_of_stock=True,
    )
    proposed_recommendations = []
    for entry in proposed_raw:
        product = entry.get("product", {})
        score = entry.get("similarity_score")
        proposed_recommendations.append({
            "product": product,
            "score": score,
            "method": "content_metadata_fallback",
        })
    proposed_recommendations = _unique_available_recommendations(
        proposed_recommendations,
        str(selected_product_id),
        limit,
    )

    baseline = _recommend_item_item_cf(
        selected_article_id,
        training_interactions,
        training_products,
        limit,
    )
    popularity = _recommend_popularity_baseline(
        training_interactions,
        training_products,
        str(selected_product_id),
        limit,
    )
    if baseline["status"] == "evaluated":
        baseline["recommendations"] = [
            result
            for result in baseline["recommendations"]
            if str(result["product"].get("id")) != str(selected_product_id)
        ]

    return {
        "status": "evaluated",
        "evaluation_case_count": 1,
        "selected_product": selected,
        "selected_article_id": selected_article_id,
        "heldout_interaction_count": len(item_interactions),
        "training_interaction_count": len(training_interactions),
        "heldout_interactions_excluded_from_training": True,
        "selected_item_training_interaction_count": 0,
        "split_method": "all_selected_article_interactions_held_out",
        "recommendation_limit": limit,
        "metric_status": "not_applicable",
        "metric_note": (
            "This is one item-to-item comparison, not a user-query ranking benchmark. "
            "Held-out interactions are used only to verify the selected item's recorded history and count; "
            "there is no independent user target set from which to calculate ranking metrics."
        ),
        "proposed": {
            "status": "evaluated" if proposed_recommendations else "no_recommendations",
            "method": "content_metadata_fallback",
            "reason": None if proposed_recommendations else "No valid in-stock metadata matches were returned.",
            "recommendations": proposed_recommendations,
        },
        "popularity": popularity,
        "baseline": baseline,
    }


def _calculate_item_cold_start_metrics(
    ranked_ids: List[str],
    relevant_ids: set[str],
) -> Dict[str, float]:
    """Calculate binary-relevance ranking metrics with fixed cutoff denominators."""
    if not relevant_ids:
        raise ValueError("At least one relevant item is required per evaluation query")

    first_relevant_rank = None
    relevant_ranks = []
    for rank, product_id in enumerate(ranked_ids, start=1):
        if product_id in relevant_ids:
            relevant_ranks.append(rank)
            if first_relevant_rank is None:
                first_relevant_rank = rank

    hits_at_5 = sum(rank <= 5 for rank in relevant_ranks)
    hits_at_10 = sum(rank <= 10 for rank in relevant_ranks)
    dcg = sum(1.0 / np.log2(rank + 1) for rank in relevant_ranks if rank <= 10)
    ideal_relevant_count = min(10, len(relevant_ids))
    ideal_dcg = sum(1.0 / np.log2(rank + 1) for rank in range(1, ideal_relevant_count + 1))

    return {
        "hit_rate_at_10": 1.0 if hits_at_10 else 0.0,
        "precision_at_5": hits_at_5 / 5.0,
        "precision_at_10": hits_at_10 / 10.0,
        "recall_at_10": hits_at_10 / len(relevant_ids),
        "ndcg_at_10": float(dcg / ideal_dcg) if ideal_dcg else 0.0,
        "mrr_at_10": 1.0 / first_relevant_rank if first_relevant_rank and first_relevant_rank <= 10 else 0.0,
    }


def _validate_item_cold_start_integrity(
    training_interactions: pd.DataFrame,
    test_interactions: pd.DataFrame,
    heldout_article_ids: set[str],
    products: List[Dict[str, Any]],
    evaluation_products: List[Dict[str, Any]],
) -> None:
    train_articles = set(training_interactions["article_id_norm"].astype(str))
    test_articles = set(test_interactions["article_id_norm"].astype(str))
    if train_articles & heldout_article_ids:
        raise RuntimeError("Held-out item interactions leaked into the training split")
    if not test_articles.issubset(heldout_article_ids):
        raise RuntimeError("Test interactions contain an item outside the held-out item set")
    if not heldout_article_ids.issubset(test_articles):
        raise RuntimeError("A selected held-out item has no test interactions")

    original_by_article = {
        _normalize_article_id(product.get("article_id")): product
        for product in products
        if _normalize_article_id(product.get("article_id"))
    }
    evaluation_by_article = {
        _normalize_article_id(product.get("article_id")): product
        for product in evaluation_products
        if _normalize_article_id(product.get("article_id"))
    }
    train_sales = training_interactions["article_id_norm"].value_counts().to_dict()

    for article_id in heldout_article_ids:
        original = original_by_article.get(article_id)
        evaluation = evaluation_by_article.get(article_id)
        if original is None or evaluation is None:
            raise RuntimeError(f"Held-out catalog item {article_id} is missing")
        for field in ("name", "description", "image_url", "category", "fabric", "style", "color", "tags"):
            if evaluation.get(field) != original.get(field):
                raise RuntimeError(f"Catalog metadata changed for held-out item {article_id}")
        if int(evaluation.get("salesHistoryCount") or 0) != 0:
            raise RuntimeError(f"Training popularity leaked for held-out item {article_id}")

    for article_id, evaluation in evaluation_by_article.items():
        if int(evaluation.get("salesHistoryCount") or 0) != int(train_sales.get(article_id, 0)):
            raise RuntimeError(f"Training popularity is inconsistent for item {article_id}")


def _build_holdout_queries(
    products: List[Dict[str, Any]],
    transactions: pd.DataFrame,
    max_queries: int = 200,
    holdout_start: Optional[str | pd.Timestamp] = None,
) -> Tuple[List[Dict[str, Any]], Dict[str, int]]:
    """Use a global date split; seeds and sales counts come only from train events."""
    if transactions.empty:
        return [], {}

    product_map = {
        _normalize_article_id(product.get("article_id")): product
        for product in products
        if _normalize_article_id(product.get("article_id"))
    }
    if not product_map:
        return [], {}

    events = transactions[transactions["article_id_norm"].isin(product_map)].copy()
    if events.empty:
        return [], {}
    events = events.sort_values(["t_dat", "customer_id"], kind="mergesort")

    cutoff = pd.Timestamp(holdout_start) if holdout_start is not None else None
    if cutoff is None:
        return [], {}

    training = events[events["t_dat"] < cutoff]
    testing = events[events["t_dat"] >= cutoff]
    train_sales = {
        str(article_id): int(count)
        for article_id, count in training["article_id_norm"].value_counts().items()
    }
    if training.empty or testing.empty:
        return [], train_sales

    last_train_by_customer = (
        training.sort_values(["t_dat", "customer_id"], kind="mergesort")
        .drop_duplicates("customer_id", keep="last")
        .set_index("customer_id")
    )

    queries = []
    for customer_id, group in testing.groupby("customer_id", sort=True):
        if customer_id not in last_train_by_customer.index:
            continue
        seed_article = str(last_train_by_customer.loc[customer_id, "article_id_norm"])
        seed_product = product_map.get(seed_article)
        if seed_product is None:
            continue

        ordered_test = group.sort_values("t_dat", kind="mergesort")
        target_row = next(
            (row for row in ordered_test.itertuples(index=False) if str(row.article_id_norm) != seed_article),
            None,
        )
        if target_row is None:
            continue
        target_product = product_map.get(str(target_row.article_id_norm))
        if target_product is None:
            continue

        queries.append({
            "customer_id": str(customer_id),
            "seed_id": str(seed_product.get("id")),
            "target_id": str(target_product.get("id")),
            "seed_article_id": seed_article,
            "target_article_id": str(target_row.article_id_norm),
        })

    queries.sort(key=lambda query: hashlib.sha256(query["customer_id"].encode("utf-8")).hexdigest())
    return queries[:max_queries], train_sales


def _score_query(
    recommender: MultimodalRecommender,
    query: Dict[str, Any],
    top_k: int = 10,
) -> Tuple[Dict[str, float], List[Dict[str, Any]]]:
    recommendations = recommender.recommend(
        seed_id=query["seed_id"],
        k=top_k,
        method="multimodal_fusion",
        cold_start_boost=True,
        exclude_out_of_stock=True,
    )
    ranked_ids = [str(item["product"].get("id")) for item in recommendations]
    target_id = str(query["target_id"])
    hit = 1.0 if target_id in ranked_ids else 0.0
    rank = ranked_ids.index(target_id) + 1 if hit else None

    metrics = {
        "hit_rate_at_10": hit,
        "precision_at_5": (1.0 / 5.0) if rank is not None and rank <= 5 else 0.0,
        "precision_at_10": (1.0 / 10.0) if rank is not None else 0.0,
        "recall_at_10": hit,
        "ndcg_at_10": (1.0 / np.log2(rank + 1)) if rank is not None else 0.0,
        "mrr": (1.0 / rank) if rank is not None else 0.0,
    }
    return metrics, recommendations


def evaluate_offline_recommender(
    db_path: str | Path = DEFAULT_DB_PATH,
    transactions_path: Optional[str | Path] = None,
    top_k: int = 10,
    max_queries: int = 200,
    holdout_days: int = 7,
) -> Dict[str, Any]:
    """Evaluate the unchanged live recommender on a deterministic temporal holdout."""
    resolved_transactions_path = resolve_transactions_path(transactions_path)
    evaluated_at = datetime.now().isoformat(timespec="seconds")
    products = _load_products(db_path)
    if not products:
        return {
            "status": "unavailable",
            "reason": "No product catalog was found in the SQLite database.",
            "source": str(resolved_transactions_path),
            "query_count": 0,
            "evaluated_at": evaluated_at,
        }
    if holdout_days < 1 or top_k < 10 or max_queries < 1:
        raise ValueError("holdout_days and max_queries must be positive, and top_k must be at least 10")

    article_ids = {
        _normalize_article_id(product.get("article_id"))
        for product in products
        if _normalize_article_id(product.get("article_id"))
    }
    if not resolved_transactions_path.is_file():
        return {
            "status": "unavailable",
            "reason": "Transaction data CSV does not exist at the resolved path; set FASHION_TRANSACTIONS_CSV to a genuine interaction file.",
            "source": str(resolved_transactions_path),
            "query_count": 0,
            "evaluated_at": evaluated_at,
        }

    try:
        transactions = _load_transactions(resolved_transactions_path, article_ids=article_ids)
    except (OSError, ValueError, pd.errors.ParserError) as error:
        return {
            "status": "unavailable",
            "reason": f"Could not read required transaction columns from the configured CSV: {error}",
            "source": str(resolved_transactions_path.resolve()),
            "query_count": 0,
            "evaluated_at": evaluated_at,
        }

    if transactions.empty:
        return {
            "status": "insufficient_data",
            "reason": "The transaction file contained no valid interactions for products in the catalog.",
            "source": str(resolved_transactions_path.resolve()),
            "query_count": 0,
            "evaluated_at": evaluated_at,
        }

    max_event_date = transactions["t_dat"].max().normalize()
    cutoff = max_event_date - pd.Timedelta(days=holdout_days - 1)
    queries, train_sales = _build_holdout_queries(
        products,
        transactions,
        max_queries=max_queries,
        holdout_start=cutoff,
    )
    train_event_count = int((transactions["t_dat"] < cutoff).sum())
    test_event_count = int((transactions["t_dat"] >= cutoff).sum())
    if not queries:
        return {
            "status": "insufficient_data",
            "reason": "No customer had both a pre-cutoff seed interaction and a distinct in-catalog interaction in the holdout window.",
            "source": str(resolved_transactions_path.resolve()),
            "query_count": 0,
            "split_method": "global_temporal_holdout",
            "split_cutoff": cutoff.date().isoformat(),
            "train_interaction_count": train_event_count,
            "test_interaction_count": test_event_count,
            "evaluated_at": evaluated_at,
        }

    eval_products = []
    for product in products:
        candidate = dict(product)
        candidate["salesHistoryCount"] = train_sales.get(
            _normalize_article_id(candidate.get("article_id")), 0
        )
        eval_products.append(candidate)

    recommender = MultimodalRecommender(eval_products)
    metric_values = {
        "hit_rate_at_10": [],
        "precision_at_5": [],
        "precision_at_10": [],
        "recall_at_10": [],
        "ndcg_at_10": [],
        "mrr": [],
    }
    cold_start_recommendations = 0
    total_recommendations = 0
    stock_compliant_recommendations = 0

    for query in queries:
        query_metrics, recommendations = _score_query(recommender, query, top_k=top_k)
        for metric_name, value in query_metrics.items():
            metric_values[metric_name].append(value)
        for recommendation in recommendations:
            product = recommendation["product"]
            total_recommendations += 1
            if int(product.get("salesHistoryCount") or 0) == 0:
                cold_start_recommendations += 1
            if product.get("inStock", True) and int(product.get("stockCount") or 0) > 0:
                stock_compliant_recommendations += 1

    filter_compliance = (
        stock_compliant_recommendations / total_recommendations
        if total_recommendations
        else 1.0
    )
    cold_start_coverage = (
        cold_start_recommendations / total_recommendations
        if total_recommendations
        else 0.0
    )
    summary = {
        "status": "evaluated",
        "source": str(resolved_transactions_path.resolve()),
        "query_count": len(queries),
        "split_method": "global_temporal_holdout",
        "split_cutoff": cutoff.date().isoformat(),
        "holdout_days": holdout_days,
        "train_interaction_count": train_event_count,
        "test_interaction_count": test_event_count,
        "sampling": "up to max_queries customers selected by stable SHA-256 ordering",
        "hit_rate_at_10": round(float(np.mean(metric_values["hit_rate_at_10"])), 4),
        "precision_at_5": round(float(np.mean(metric_values["precision_at_5"])), 4),
        "precision_at_10": round(float(np.mean(metric_values["precision_at_10"])), 4),
        "recall_at_10": round(float(np.mean(metric_values["recall_at_10"])), 4),
        "ndcg_at_10": round(float(np.mean(metric_values["ndcg_at_10"])), 4),
        "mrr": round(float(np.mean(metric_values["mrr"])), 4),
        "cold_start_coverage": round(float(cold_start_coverage), 4),
        "turnover_filter_compliance": round(float(filter_compliance), 4),
        "evaluated_at": evaluated_at,
        "reason": "Metrics use real post-cutoff customer/article interactions as targets; seed history and cold-start counts use only pre-cutoff interactions.",
    }

    with sqlite3.connect(str(db_path)) as connection:
        connection.execute(
            """
            CREATE TABLE IF NOT EXISTS evaluation_runs (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                evaluated_at TEXT NOT NULL,
                test_set_size INTEGER NOT NULL,
                precision_at_5 REAL NOT NULL,
                precision_at_10 REAL NOT NULL,
                recall_at_10 REAL NOT NULL,
                ndcg_at_10 REAL NOT NULL,
                mrr REAL NOT NULL,
                cold_start_coverage REAL NOT NULL,
                filter_compliance REAL NOT NULL
            )
            """
        )
        connection.execute(
            """
            INSERT INTO evaluation_runs (
                evaluated_at, test_set_size, precision_at_5, precision_at_10,
                recall_at_10, ndcg_at_10, mrr, cold_start_coverage, filter_compliance
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                summary["evaluated_at"],
                summary["query_count"],
                summary["precision_at_5"],
                summary["precision_at_10"],
                summary["recall_at_10"],
                summary["ndcg_at_10"],
                summary["mrr"],
                summary["cold_start_coverage"],
                summary["turnover_filter_compliance"],
            ),
        )
        connection.commit()
    return summary


def evaluate_simulated_item_cold_start(
    db_path: str | Path = DEFAULT_DB_PATH,
    transactions_path: Optional[str | Path] = None,
    top_k: int = 10,
    max_queries: int = 200,
    holdout_fraction: float = 0.2,
    random_seed: int = 42,
    persist: bool = False,
    output_path: Optional[str | Path] = None,
    force_output: bool = False,
) -> Dict[str, Any]:
    """Evaluate metadata recommendations against interactions for unseen items."""
    evaluated_at = datetime.now().isoformat(timespec="seconds")
    resolved_transactions_path = resolve_transactions_path(transactions_path)
    if top_k < 10 or max_queries < 1:
        raise ValueError("top_k must be at least 10 and max_queries must be positive")
    if not 0 < holdout_fraction < 1:
        raise ValueError("holdout_fraction must be between 0 and 1")

    products = _load_products(db_path)
    if not products:
        return {
            "status": "unavailable",
            "reason": "No product catalog was found in the SQLite database.",
            "query_count": 0,
            "evaluated_at": evaluated_at,
        }
    if not resolved_transactions_path.is_file():
        return {
            "status": "unavailable",
            "reason": "Transaction data CSV does not exist at the resolved path.",
            "query_count": 0,
            "evaluated_at": evaluated_at,
        }

    article_ids = {
        _normalize_article_id(product.get("article_id"))
        for product in products
        if _normalize_article_id(product.get("article_id"))
    }
    try:
        interactions = _load_transactions(resolved_transactions_path, article_ids=article_ids)
    except (OSError, ValueError, pd.errors.ParserError) as error:
        return {
            "status": "unavailable",
            "reason": f"Could not read required transaction columns: {error}",
            "query_count": 0,
            "evaluated_at": evaluated_at,
        }

    if interactions.empty:
        return {
            "status": "insufficient_data",
            "reason": "No valid catalog interactions were found in the transaction data.",
            "query_count": 0,
            "evaluated_at": evaluated_at,
        }

    try:
        training_interactions, test_interactions, heldout_article_ids = (
            _split_item_cold_start_interactions(
                interactions,
                holdout_fraction=holdout_fraction,
                random_seed=random_seed,
            )
        )
    except ValueError as error:
        return {
            "status": "insufficient_data",
            "reason": str(error),
            "query_count": 0,
            "evaluated_at": evaluated_at,
        }

    evaluation_products = _build_item_cold_start_products(products, training_interactions)
    evaluation_products.sort(
        key=lambda product: (
            _normalize_article_id(product.get("article_id")),
            str(product.get("id")),
        )
    )
    _validate_item_cold_start_integrity(
        training_interactions,
        test_interactions,
        heldout_article_ids,
        products,
        evaluation_products,
    )
    queries, query_exclusions = _build_item_cold_start_queries(
        products,
        training_interactions,
        test_interactions,
        max_queries=max_queries,
    )
    if not queries:
        return {
            "status": "insufficient_data",
            "reason": "No customer has both a training interaction and an in-stock held-out target.",
            "heldout_item_count": len(heldout_article_ids),
            "train_interaction_count": len(training_interactions),
            "test_interaction_count": len(test_interactions),
            "query_count": 0,
            "evaluated_at": evaluated_at,
        }

    try:
        visual_embeddings = load_catalog_visual_embeddings(evaluation_products)
    except VisualFeatureError as error:
        return {
            "status": "unavailable",
            "reason": str(error),
            "heldout_item_count": len(heldout_article_ids),
            "train_interaction_count": len(training_interactions),
            "test_interaction_count": len(test_interactions),
            "query_count": 0,
            "evaluated_at": evaluated_at,
        }

    # Do not use interaction-era item matrices in an item-level cold-start split.
    recommender = MultimodalRecommender(
        evaluation_products,
        load_saved_hm_model=False,
        visual_embeddings=visual_embeddings,
    )
    if recommender.hm_model_loaded:
        raise RuntimeError("Saved interaction-era item artifacts must not be used in this evaluation")

    method_specs = {
        "metadata_tfidf": "content_metadata_fallback",
        "training_transaction_popularity": "training_transaction_popularity",
        "binary_item_item_cosine": "binary_item_item_cosine",
        "imagenet_resnet50_metadata_late_fusion": "imagenet_resnet50_metadata_late_fusion",
    }
    metric_values = {method: [] for method in method_specs}
    recommendation_counts = {method: 0 for method in method_specs}
    unavailable_query_counts = {method: 0 for method in method_specs}
    visual_seed_query_count = 0
    visual_cold_start_recommendation_count = 0
    sampled_target_count = 0

    for query in queries:
        metadata_recommendations = recommender.recommend(
            seed_id=query["seed_id"],
            k=top_k,
            method="content_metadata",
            cold_start_boost=False,
            exclude_out_of_stock=True,
        )
        popularity = _recommend_popularity_baseline(
            training_interactions,
            evaluation_products,
            query["seed_id"],
            top_k,
        )
        collaborative = _recommend_item_item_cf(
            query["seed_article_id"],
            training_interactions,
            evaluation_products,
            top_k,
        )
        multimodal_recommendations = recommender.recommend(
            seed_id=query["seed_id"],
            k=top_k,
            method="visual_metadata_late_fusion",
            cold_start_boost=False,
            exclude_out_of_stock=True,
        )
        visual_seed_query_count += int(
            query["seed_id"] in visual_embeddings
        )
        visual_cold_start_recommendation_count += sum(
            int(entry["product"].get("salesHistoryCount") or 0) == 0
            for entry in multimodal_recommendations
        )

        ranked_results = {
            "metadata_tfidf": metadata_recommendations,
            "training_transaction_popularity": popularity["recommendations"],
            "binary_item_item_cosine": collaborative["recommendations"],
            "imagenet_resnet50_metadata_late_fusion": multimodal_recommendations,
        }
        for method_name, recommendations in ranked_results.items():
            recommended_products = [entry["product"] for entry in recommendations]
            if any(not _product_is_available(product) for product in recommended_products):
                return {
                    "status": "failed",
                    "reason": f"{method_name} returned an unavailable product.",
                    "query_count": len(queries),
                    "evaluated_at": evaluated_at,
                }
            query_metrics = _calculate_item_cold_start_metrics(
                [str(product.get("id")) for product in recommended_products],
                set(query["target_ids"]),
            )
            metric_values[method_name].append(query_metrics)
            recommendation_counts[method_name] += len(recommendations)
            if not recommendations:
                unavailable_query_counts[method_name] += 1
        sampled_target_count += len(query["target_ids"])

    if not recommendation_counts["imagenet_resnet50_metadata_late_fusion"]:
        return {
            "status": "insufficient_data",
            "reason": "The multimodal baseline returned no candidates for the sampled queries.",
            "query_count": len(queries),
            "evaluated_at": evaluated_at,
        }

    def summarize_method(method_name: str) -> Dict[str, Any]:
        if not recommendation_counts[method_name]:
            return {
                "status": "unsupported",
                "method": method_specs[method_name],
                "query_count": 0,
                "reason": "No valid in-stock recommendations were produced for this method.",
                "metrics": None,
            }
        names = metric_values[method_name][0].keys()
        means = {
            name: round(
                float(np.mean([row[name] for row in metric_values[method_name]])),
                4,
            )
            for name in names
        }
        return {
            "status": "evaluated",
            "method": method_specs[method_name],
            "query_count": len(metric_values[method_name]),
            "recommendation_count": recommendation_counts[method_name],
            "queries_without_recommendations": unavailable_query_counts[method_name],
            "metrics": means,
        }

    method_results = {
        method_name: summarize_method(method_name)
        for method_name in method_specs
    }
    primary_metrics = method_results["imagenet_resnet50_metadata_late_fusion"]["metrics"]
    if primary_metrics is None:
        return {
            "status": "insufficient_data",
            "reason": "The multimodal baseline produced no ranking metrics.",
            "query_count": len(queries),
            "evaluated_at": evaluated_at,
        }

    summary: Dict[str, Any] = {
        "status": "evaluated",
        "evaluated_at": evaluated_at,
        "source_file": resolved_transactions_path.name,
        "recommendation_method": "imagenet_resnet50_metadata_late_fusion",
        "method_results": method_results,
        "split_method": "seeded_random_item_grouped_interaction_holdout",
        "random_seed": random_seed,
        "holdout_fraction": holdout_fraction,
        "heldout_item_count": len(heldout_article_ids),
        "training_item_count": int(training_interactions["article_id_norm"].nunique()),
        "train_interaction_count": len(training_interactions),
        "test_interaction_count": len(test_interactions),
        "eligible_query_count": query_exclusions["eligible_query_count"],
        "sampled_query_count": len(queries),
        "sampled_relevant_target_count": sampled_target_count,
        "max_queries": max_queries,
        "query_sampling": "eligible customers ordered by SHA-256 of customer ID",
        "cold_start_boost_applied": 0.0,
        "test_users_without_training_seed": query_exclusions["test_users_without_training_seed"],
        "out_of_stock_test_interactions_excluded": query_exclusions["out_of_stock_test_interactions"],
        "candidate_pool": "All in-stock catalog items except the query seed",
        "recommendation_count": recommendation_counts["imagenet_resnet50_metadata_late_fusion"],
        "visual_seed_query_count": visual_seed_query_count,
        "hit_rate_at_10": primary_metrics["hit_rate_at_10"],
        "precision_at_5": primary_metrics["precision_at_5"],
        "precision_at_10": primary_metrics["precision_at_10"],
        "recall_at_10": primary_metrics["recall_at_10"],
        "ndcg_at_10": primary_metrics["ndcg_at_10"],
        "mrr_at_10": primary_metrics["mrr_at_10"],
        "cold_start_recommendation_coverage": round(
            visual_cold_start_recommendation_count
            / recommendation_counts["imagenet_resnet50_metadata_late_fusion"],
            4,
        ),
        "stock_filter_compliance": 1.0,
        "metric_definitions": {
            "query_unit": "One query per sampled customer: the latest training interaction is the seed; all distinct in-stock held-out items interacted with by that customer are binary relevant targets.",
            "precision_at_k": "Relevant returned items in the first k positions divided by fixed k, averaged across sampled queries.",
            "recall_at_10": "Relevant returned items in the first 10 divided by that query's distinct in-stock held-out relevant items; averaged across sampled queries.",
            "ndcg_at_10": "Binary-relevance DCG through rank 10 divided by ideal DCG for the query's relevant-item count, averaged across sampled queries.",
            "mrr_at_10": "Reciprocal rank of the first relevant item through rank 10, or zero if none; averaged across sampled queries.",
            "hit_rate_at_10": "Fraction of sampled queries with at least one relevant item in the first 10.",
            "cold_start_boost": "Disabled in this comparison so each method is ranked without an unmatched score adjustment.",
            "stock_filter_compliance": "Available returned products divided by all returned recommendation slots; unavailable means out of stock or stock_count <= 0.",
            "cold_start_recommendation_coverage": "Returned products with zero training-split interactions divided by all returned recommendation slots.",
            "denominators": "Ranking metrics are macro-averaged over sampled_query_count; item relevance is distinct per customer. Precision uses fixed k even if fewer than k products are returned. Coverage/compliance divide by recommendation_count.",
        },
        "integrity_checks": {
            "heldout_items_absent_from_training": True,
            "training_popularity_recomputed_without_test_interactions": True,
            "catalog_metadata_and_images_preserved": True,
            "saved_item_matrix_bypassed": True,
            "stock_filter_passed": True,
        },
        "evaluation_note": (
            "Simulated item cold-start: all interactions for the seeded held-out item subset are excluded from training. "
            "Metadata TF-IDF, training-only popularity, transaction-backed item-item cosine, and a fixed ImageNet "
            "ResNet50 plus metadata late-fusion baseline use the same customer queries and in-stock candidate catalog. "
            "ResNet50 weights are pretrained on ImageNet, not fashion data; the multimodal projection/triplet model "
            "was not used. The original transaction file and product sales history are read-only."
        ),
    }

    if output_path is not None:
        report_path = Path(output_path).expanduser()
        if report_path.exists() and not force_output:
            raise FileExistsError(
                f"{report_path} already exists; pass force_output=True only to replace it."
            )
        report_path.parent.mkdir(parents=True, exist_ok=True)
        temporary_path: Path | None = None
        try:
            with tempfile.NamedTemporaryFile(
                mode="w",
                encoding="utf-8",
                dir=report_path.parent,
                prefix=f"{report_path.name}.",
                suffix=".tmp",
                delete=False,
            ) as temporary_file:
                temporary_path = Path(temporary_file.name)
                json.dump(summary, temporary_file, indent=2, sort_keys=True)
                temporary_file.write("\n")
            if force_output:
                os.replace(temporary_path, report_path)
            else:
                os.rename(temporary_path, report_path)
        finally:
            if temporary_path is not None and temporary_path.exists():
                temporary_path.unlink()

    if persist:
        with sqlite3.connect(str(db_path)) as connection:
            connection.execute(
                """
                CREATE TABLE IF NOT EXISTS item_cold_start_evaluation_runs (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    evaluated_at TEXT NOT NULL,
                    random_seed INTEGER NOT NULL,
                    holdout_fraction REAL NOT NULL,
                    query_count INTEGER NOT NULL,
                    test_interaction_count INTEGER NOT NULL,
                    results_json TEXT NOT NULL
                )
                """
            )
            connection.execute(
                """
                INSERT INTO item_cold_start_evaluation_runs (
                    evaluated_at, random_seed, holdout_fraction, query_count,
                    test_interaction_count, results_json
                ) VALUES (?, ?, ?, ?, ?, ?)
                """,
                (
                    evaluated_at,
                    random_seed,
                    holdout_fraction,
                    len(queries),
                    len(test_interactions),
                    json.dumps(summary, sort_keys=True),
                ),
            )
            connection.commit()
    return summary


if __name__ == "__main__":
    import argparse

    parser = argparse.ArgumentParser(description="Run offline fashion recommender evaluations.")
    parser.add_argument(
        "--item-cold-start",
        action="store_true",
        help="Run the separate simulated item cold-start evaluation.",
    )
    parser.add_argument(
        "--persist",
        action="store_true",
        help="Explicitly write item cold-start results to the SQLite database.",
    )
    parser.add_argument(
        "--output-json",
        type=Path,
        help="Write item cold-start results to a new JSON report without changing SQLite.",
    )
    parser.add_argument(
        "--force-output",
        action="store_true",
        help="Replace an existing JSON report only when --output-json is supplied.",
    )
    parser.add_argument("--max-queries", type=int, default=200)
    parser.add_argument("--random-seed", type=int, default=42)
    arguments = parser.parse_args()
    evaluation = (
        evaluate_simulated_item_cold_start(
            max_queries=arguments.max_queries,
            random_seed=arguments.random_seed,
            persist=arguments.persist,
            output_path=arguments.output_json,
            force_output=arguments.force_output,
        )
        if arguments.item_cold_start
        else evaluate_offline_recommender()
    )
    print(json.dumps(evaluation, indent=2))
