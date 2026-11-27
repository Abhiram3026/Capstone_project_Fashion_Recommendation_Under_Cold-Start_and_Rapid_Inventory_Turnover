
"""
Recommendation Engine:
H&M TF-IDF Model + Metadata Fallback + Cold-Start Support
"""

from pathlib import Path
from typing import List, Dict, Any, Optional

import joblib
import numpy as np
import pandas as pd
from scipy.sparse import load_npz
from sklearn.metrics.pairwise import cosine_similarity
from sklearn.feature_extraction.text import TfidfVectorizer


class MultimodalRecommender:
    @staticmethod
    def _normalize_tags(tags: Any) -> str:
        """Convert tags from a list or JSON string into plain text."""

        if isinstance(tags, list):
            return " ".join(str(tag) for tag in tags)

        if isinstance(tags, str):
            try:
                parsed_tags = pd.json_normalize([tags])
                return tags
            except Exception:
                return tags

        return ""

    def __init__(
            self,
            products: List[Dict[str, Any]],
            model_embeddings: Optional[np.ndarray] = None,
            load_saved_hm_model: bool = True,
            visual_embeddings: Optional[Dict[str, np.ndarray]] = None,
    ):
        self.products = products

        # Allow searching by both database ID and H&M article ID
        self.product_map = {}

        for product in products:
            if product.get("id") is not None:
                self.product_map[str(product["id"])] = product

            if product.get("article_id") is not None:
                self.product_map[str(product["article_id"])] = product

        self.embeddings = model_embeddings
        self.visual_embeddings = visual_embeddings or {}

        # Load the saved H&M model
        self.hm_model_loaded = (
            self._load_hm_model() if load_saved_hm_model else False
        )

        # Initialize metadata fallback
        self._init_fallback_engine()

    def _load_hm_model(self) -> bool:
        """Load the model saved from Google Colab."""

        model_folder = Path(__file__).resolve().parent / "fashion_model"

        try:
            vectorizer_path = model_folder / "tfidf_vectorizer.pkl"
            matrix_path = model_folder / "item_matrix.npz"
            catalog_path = model_folder / "product_catalog.csv"
            article_ids_path = model_folder / "article_ids.pkl"

            if not all(
                path.exists()
                for path in [
                    vectorizer_path,
                    matrix_path,
                    catalog_path,
                    article_ids_path
                ]
            ):
                print("H&M model files were not found.")
                return False

            self.hm_vectorizer = joblib.load(vectorizer_path)
            self.hm_matrix = load_npz(matrix_path)
            self.hm_catalog = pd.read_csv(catalog_path)
            self.hm_article_ids = joblib.load(article_ids_path)

            self.hm_article_to_index = {
                int(article_id): index
                for index, article_id in enumerate(self.hm_article_ids)
            }

            print("Real H&M recommendation model loaded successfully.")
            print("H&M products:", len(self.hm_article_ids))

            return True

        except Exception as error:
            print("Could not load H&M model:", error)
            return False

    def _init_fallback_engine(self):
        """Create a metadata-based TF-IDF fallback."""

        corpus = [
            (
                f"{p.get('name', '')} "
                f"{p.get('category', '')} "
                f"{p.get('fabric', '')} "
                f"{p.get('style', '')} "
                f"{p.get('color', '')} "
                f"{self._normalize_tags(p.get('tags', []))}"
            )
            for p in self.products
        ]

        self.tfidf_vectorizer = TfidfVectorizer(
            stop_words="english"
        )

        # Avoid errors when the product list is empty
        if corpus and any(text.strip() for text in corpus):
            self.tfidf_matrix = self.tfidf_vectorizer.fit_transform(corpus)
        else:
            self.tfidf_matrix = None

    @staticmethod
    def _get_article_id(product: Dict[str, Any]) -> Optional[int]:
        """Read an H&M article ID from an app product."""

        possible_ids = [
            product.get("article_id"),
            product.get("articleId"),
            product.get("id")
        ]

        for value in possible_ids:
            try:
                if value is not None:
                    return int(value)
            except (ValueError, TypeError):
                continue

        return None

    def _recommend_using_hm_model(
        self,
        seed_product: Dict[str, Any],
        k: int
    ) -> Optional[Dict[int, float]]:
        """Calculate similarity using the saved H&M feature matrix."""

        if not self.hm_model_loaded:
            return None

        seed_article_id = self._get_article_id(seed_product)

        if seed_article_id not in self.hm_article_to_index:
            return None

        seed_index = self.hm_article_to_index[seed_article_id]

        seed_vector = self.hm_matrix[seed_index]
        scores = cosine_similarity(
            seed_vector,
            self.hm_matrix
        ).flatten()

        score_map = {
            int(article_id): float(score)
            for article_id, score in zip(
                self.hm_article_ids,
                scores
            )
        }

        return score_map

    def recommend(
        self,
        seed_id: str,
        k: int = 8,
        method: str = "multimodal_fusion",
        cold_start_boost: bool = True,
        exclude_out_of_stock: bool = True
    ) -> List[Dict[str, Any]]:
        """
        Generate recommendations using the H&M model when the product
        has a matching H&M article ID. Otherwise, use the metadata fallback.
        """

        seed_id = str(seed_id)

        if method == "collaborative_filtering":
            raise ValueError(
                "Collaborative filtering requires a training interaction matrix; "
                "use the transaction-backed item-item baseline instead."
            )

        if seed_id not in self.product_map:
            return []

        seed_product = self.product_map[seed_id]
        seed_article_id = self._get_article_id(seed_product)

        seed_index = next(
            (
                index
                for index, product in enumerate(self.products)
                if product is seed_product
            ),
            None
        )

        if seed_index is None:
            return []

        if method == "visual_metadata_late_fusion":
            return self._recommend_visual_metadata_late_fusion(
                seed_product,
                seed_index,
                seed_identity_values={
                    str(seed_product.get("id")),
                    str(seed_product.get("article_id")),
                    str(seed_product.get("articleId")),
                    str(seed_id),
                },
                k=k,
                cold_start_boost=cold_start_boost,
                exclude_out_of_stock=exclude_out_of_stock,
            )

        hm_scores = (
            None
            if method == "content_metadata"
            else self._recommend_using_hm_model(seed_product, k)
        )

        seed_identity_values = {
            str(seed_product.get("id")),
            str(seed_product.get("article_id")),
            str(seed_product.get("articleId")),
            str(seed_id),
        }

        results = []

        # Use the real H&M model when a matching article exists
        if hm_scores is not None:
            method_used = "hm_tfidf_model"

            for product in self.products:
                product_id = str(product.get("id"))
                product_article_id = self._get_article_id(product)

                if product_id in seed_identity_values:
                    continue

                if (
                    product_article_id is not None
                    and seed_article_id is not None
                    and product_article_id == seed_article_id
                ):
                    continue

                if (
                    exclude_out_of_stock
                    and (
                        not product.get("inStock", True)
                        or product.get("stockCount", 0) <= 0
                    )
                ):
                    continue

                article_id = self._get_article_id(product)

                if article_id not in hm_scores:
                    continue

                sim_score = hm_scores[article_id]
                if not np.isfinite(sim_score):
                    continue

                is_cold_start = (
                    product.get("salesHistoryCount", 0) == 0
                )

                is_boosted = False

                if cold_start_boost and is_cold_start:
                    sim_score += 0.08
                    is_boosted = True

                results.append({
                    "product": product,
                    "similarity_score": round(
                        min(1.0, max(0.0, sim_score)),
                        4
                    ),
                    "is_cold_start_boosted": is_boosted,
                    "method_used": method_used
                })

        # Otherwise use the original metadata fallback
        else:
            method_used = "content_metadata_fallback"

            if self.tfidf_matrix is None:
                return []

            seed_vector = self.tfidf_matrix[seed_index]

            raw_scores = cosine_similarity(
                seed_vector,
                self.tfidf_matrix
            )[0]

            for index, product in enumerate(self.products):
                product_id = str(product.get("id"))
                product_article_id = self._get_article_id(product)

                if product_id in seed_identity_values:
                    continue

                if (
                    product_article_id is not None
                    and seed_article_id is not None
                    and product_article_id == seed_article_id
                ):
                    continue

                if (
                    exclude_out_of_stock
                    and (
                        not product.get("inStock", True)
                        or product.get("stockCount", 0) <= 0
                    )
                ):
                    continue

                sim_score = float(raw_scores[index])
                if not np.isfinite(sim_score):
                    continue

                is_cold_start = (
                    product.get("salesHistoryCount", 0) == 0
                )

                is_boosted = False

                if cold_start_boost and is_cold_start:
                    sim_score += 0.08
                    is_boosted = True

                results.append({
                    "product": product,
                    "similarity_score": round(
                        min(1.0, max(0.0, sim_score)),
                        4
                    ),
                    "is_cold_start_boosted": is_boosted,
                    "method_used": method_used
                })

        results.sort(
            key=lambda item: (
                -item["similarity_score"],
                str(item["product"].get("id")),
            )
        )

        unique_results = []
        seen_product_ids = set()
        for result in results:
            product_id = str(result["product"].get("id"))
            if product_id in seen_product_ids:
                continue
            seen_product_ids.add(product_id)
            unique_results.append(result)
            if len(unique_results) == k:
                break
        return unique_results

    def _recommend_visual_metadata_late_fusion(
        self,
        seed_product: Dict[str, Any],
        seed_index: int,
        seed_identity_values: set[str],
        k: int,
        cold_start_boost: bool,
        exclude_out_of_stock: bool,
    ) -> List[Dict[str, Any]]:
        if self.tfidf_matrix is None:
            return []

        metadata_scores = cosine_similarity(
            self.tfidf_matrix[seed_index],
            self.tfidf_matrix,
        )[0]
        seed_visual = self.visual_embeddings.get(str(seed_product.get("id")))
        visual_method_available = seed_visual is not None
        results = []

        for index, product in enumerate(self.products):
            product_id = str(product.get("id"))
            product_article_id = self._get_article_id(product)
            seed_article_id = self._get_article_id(seed_product)
            if product_id in seed_identity_values:
                continue
            if (
                product_article_id is not None
                and seed_article_id is not None
                and product_article_id == seed_article_id
            ):
                continue
            if exclude_out_of_stock and (
                not product.get("inStock", True)
                or product.get("stockCount", 0) <= 0
            ):
                continue

            metadata_similarity = float(metadata_scores[index])
            candidate_visual = self.visual_embeddings.get(product_id)
            visual_similarity = None
            if visual_method_available and candidate_visual is not None:
                visual_similarity = float(np.dot(seed_visual, candidate_visual))
                score = 0.5 * metadata_similarity + 0.5 * visual_similarity
                method_used = "imagenet_resnet50_metadata_late_fusion"
                match_reasons = [
                    "Equal-weighted mean of ImageNet ResNet50 and metadata TF-IDF cosine similarities"
                ]
            else:
                score = metadata_similarity
                method_used = (
                    "content_metadata_fallback"
                    if not visual_method_available
                    else "imagenet_resnet50_metadata_late_fusion"
                )
                match_reasons = [
                    "Metadata TF-IDF cosine similarity; visual features unavailable for this item"
                ]

            if not np.isfinite(score):
                continue
            is_cold_start = product.get("salesHistoryCount", 0) == 0
            is_boosted = bool(cold_start_boost and is_cold_start)
            if is_boosted:
                score += 0.08

            results.append(
                {
                    "product": product,
                    "similarity_score": round(min(1.0, max(0.0, score)), 4),
                    "visual_similarity": visual_similarity,
                    "metadata_similarity": metadata_similarity,
                    "is_cold_start_boosted": is_boosted,
                    "method_used": method_used,
                    "match_reasons": match_reasons,
                }
            )

        results.sort(
            key=lambda item: (
                -item["similarity_score"],
                str(item["product"].get("id")),
            )
        )
        return results[:k]