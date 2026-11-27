import unittest
from math import log2
from pathlib import Path
from unittest.mock import patch

import joblib
import numpy as np
import pandas as pd

from evaluate import (
    _build_item_cold_start_products,
    _build_item_cold_start_queries,
    _calculate_item_cold_start_metrics,
    _recommend_item_item_cf,
    _recommend_popularity_baseline,
    _split_item_cold_start_interactions,
    _unique_available_recommendations,
    _valid_recommendation_score,
    _validate_item_cold_start_integrity,
    evaluate_selected_item_cold_start,
)
from recommender import MultimodalRecommender


def _product(product_id, article_id, name, *, in_stock=True, stock_count=5):
    return {
        "id": product_id,
        "article_id": article_id,
        "name": name,
        "category": "Tops",
        "sub_category": "Shirts",
        "price": 40.0,
        "image_url": f"/images/{product_id}.jpg",
        "color": "Blue",
        "color_hex": "#0000ff",
        "fabric": "Cotton",
        "style": "Casual",
        "season": "Summer",
        "gender": "Women",
        "description": name,
        "tags": ["blue", "cotton"],
        "salesHistoryCount": 99,
        "inStock": in_stock,
        "stockCount": stock_count,
    }


def _transactions():
    return pd.DataFrame(
        [
            ("2018-01-01", "customer-a", "101"),
            ("2018-01-02", "customer-a", "102"),
            ("2018-01-03", "customer-b", "101"),
            ("2018-01-04", "customer-b", "103"),
            ("2018-01-05", "customer-c", "104"),
            ("2018-01-06", "customer-c", "105"),
            ("2018-01-07", "customer-d", "104"),
            ("2018-01-08", "customer-d", "106"),
        ],
        columns=["t_dat", "customer_id", "article_id_norm"],
    ).assign(t_dat=lambda frame: pd.to_datetime(frame["t_dat"]))


class ItemColdStartEvaluationTests(unittest.TestCase):
    def test_item_holdout_is_reproducible_and_holds_out_all_item_interactions(self):
        interactions = _transactions()

        train_a, test_a, heldout_a = _split_item_cold_start_interactions(
            interactions, holdout_fraction=0.34, random_seed=17
        )
        train_b, test_b, heldout_b = _split_item_cold_start_interactions(
            interactions.sample(frac=1, random_state=9),
            holdout_fraction=0.34,
            random_seed=17,
        )

        self.assertEqual(heldout_a, heldout_b)
        self.assertEqual(set(test_a["article_id_norm"]), heldout_a)
        self.assertEqual(set(test_b["article_id_norm"]), heldout_a)
        self.assertTrue(set(train_a["article_id_norm"]).isdisjoint(heldout_a))
        self.assertTrue(set(train_b["article_id_norm"]).isdisjoint(heldout_b))
        self.assertEqual(len(train_a) + len(test_a), len(interactions))
        self.assertEqual(len(test_a), sum(interactions["article_id_norm"].isin(heldout_a)))

    def test_train_features_hide_test_popularity_and_preserve_metadata(self):
        original = [
            _product("p101", "101", "blue cotton shirt"),
            _product("p102", "102", "blue cotton blouse"),
            _product("p103", "103", "winter wool coat"),
        ]
        train = pd.DataFrame({"article_id_norm": ["101", "101", "102"]})
        test = pd.DataFrame({"article_id_norm": ["103", "103"]})
        evaluation_products = _build_item_cold_start_products(original, train)

        self.assertEqual(
            [product["salesHistoryCount"] for product in evaluation_products],
            [2, 1, 0],
        )
        self.assertEqual(original[2]["salesHistoryCount"], 99)
        self.assertEqual(evaluation_products[2]["image_url"], original[2]["image_url"])
        self.assertEqual(evaluation_products[2]["description"], original[2]["description"])
        _validate_item_cold_start_integrity(
            train,
            test,
            {"103"},
            original,
            evaluation_products,
        )

    def test_query_seeds_come_from_training_and_unavailable_targets_are_excluded(self):
        products = [
            _product("seed", "101", "blue cotton shirt"),
            _product("target", "102", "blue cotton blouse"),
            _product("unavailable", "103", "red wool coat", in_stock=False, stock_count=0),
        ]
        training = pd.DataFrame(
            {
                "t_dat": pd.to_datetime(["2018-01-01"]),
                "customer_id": ["customer-a"],
                "article_id_norm": ["101"],
            }
        )
        testing = pd.DataFrame(
            {
                "t_dat": pd.to_datetime(["2018-01-02", "2018-01-03"]),
                "customer_id": ["customer-a", "customer-a"],
                "article_id_norm": ["102", "103"],
            }
        )

        queries, exclusions = _build_item_cold_start_queries(products, training, testing)

        self.assertEqual(len(queries), 1)
        self.assertEqual(queries[0]["seed_article_id"], "101")
        self.assertEqual(queries[0]["target_ids"], ["target"])
        self.assertEqual(exclusions["out_of_stock_test_interactions"], 1)
        self.assertEqual(exclusions["test_users_without_training_seed"], 0)

    def test_metadata_fallback_recommends_an_unseen_item_and_filters_stock(self):
        products = [
            _product("seed", "101", "blue cotton shirt"),
            _product("unseen", "202", "blue cotton blouse"),
            _product("unavailable", "303", "blue cotton tee", in_stock=False, stock_count=0),
            _product("irrelevant", "404", "winter wool hiking boot"),
        ]
        products[1]["salesHistoryCount"] = 0
        recommender = MultimodalRecommender(products, load_saved_hm_model=False)

        recommendations = recommender.recommend(
            seed_id="seed",
            k=10,
            cold_start_boost=False,
            exclude_out_of_stock=True,
        )
        recommended_ids = [item["product"]["id"] for item in recommendations]

        self.assertFalse(recommender.hm_model_loaded)
        self.assertIn("unseen", recommended_ids)
        self.assertNotIn("unavailable", recommended_ids)
        self.assertTrue(
            all(item["method_used"] == "content_metadata_fallback" for item in recommendations)
        )

    def test_visual_metadata_late_fusion_uses_both_cosine_scores_and_filters_stock(self):
        products = [
            _product("seed", "101", "blue cotton shirt"),
            _product("match", "202", "blue cotton shirt"),
            _product("out", "303", "blue cotton shirt", in_stock=True, stock_count=0),
        ]
        recommender = MultimodalRecommender(
            products,
            load_saved_hm_model=False,
            visual_embeddings={
                "seed": np.asarray([1.0, 0.0], dtype=np.float32),
                "match": np.asarray([0.6, 0.8], dtype=np.float32),
                "out": np.asarray([1.0, 0.0], dtype=np.float32),
            },
        )

        recommendations = recommender.recommend(
            seed_id="seed",
            k=10,
            method="visual_metadata_late_fusion",
            cold_start_boost=False,
            exclude_out_of_stock=True,
        )

        self.assertEqual([item["product"]["id"] for item in recommendations], ["match"])
        result = recommendations[0]
        self.assertEqual(
            result["method_used"],
            "imagenet_resnet50_metadata_late_fusion",
        )
        self.assertAlmostEqual(result["visual_similarity"], 0.6, places=6)
        self.assertAlmostEqual(result["metadata_similarity"], 1.0, places=6)
        self.assertAlmostEqual(result["similarity_score"], 0.8, places=4)

    def test_visual_metadata_late_fusion_reports_metadata_fallback_for_missing_seed_image(self):
        products = [
            _product("seed", "101", "blue cotton shirt"),
            _product("candidate", "202", "blue cotton blouse"),
        ]
        recommender = MultimodalRecommender(
            products,
            load_saved_hm_model=False,
            visual_embeddings={"candidate": np.asarray([1.0, 0.0], dtype=np.float32)},
        )

        recommendations = recommender.recommend(
            seed_id="seed",
            method="visual_metadata_late_fusion",
            cold_start_boost=False,
        )

        self.assertEqual(
            recommendations[0]["method_used"],
            "content_metadata_fallback",
        )
        self.assertIsNone(recommendations[0]["visual_similarity"])
        self.assertIn("Metadata TF-IDF", recommendations[0]["match_reasons"][0])

    def test_saved_tfidf_artifact_can_score_catalog_items_without_interactions(self):
        model_dir = Path(__file__).resolve().parent / "fashion_model"
        article_ids_path = model_dir / "article_ids.pkl"
        if not article_ids_path.is_file():
            self.skipTest("Saved H&M TF-IDF artifacts are not present")
        article_ids = [str(int(value)) for value in joblib.load(article_ids_path)[:4]]
        products = [
            _product(article_id, article_id, f"catalog metadata item {index}")
            for index, article_id in enumerate(article_ids)
        ]
        products[1]["salesHistoryCount"] = 0
        recommender = MultimodalRecommender(products)

        recommendations = recommender.recommend(
            seed_id=article_ids[0],
            k=10,
            cold_start_boost=False,
            exclude_out_of_stock=True,
        )

        self.assertTrue(recommender.hm_model_loaded)
        self.assertIn(
            article_ids[1],
            [item["product"]["article_id"] for item in recommendations],
        )

    def test_comparison_uses_distinct_metadata_and_cf_paths_with_no_item_leakage(self):
        products = [
            _product("p101", "101", "blue cotton shirt"),
            _product("p102", "102", "blue cotton blouse"),
            _product("p103", "103", "blue cotton overshirt"),
            _product("p104", "104", "winter wool coat"),
        ]
        products[1]["salesHistoryCount"] = 0
        original_sales = [product["salesHistoryCount"] for product in products]

        comparison = evaluate_selected_item_cold_start(
            products,
            _transactions(),
            selected_product_id="p102",
            limit=4,
        )
        repeated_comparison = evaluate_selected_item_cold_start(
            products,
            _transactions(),
            selected_product_id="p102",
            limit=4,
        )

        self.assertEqual(comparison["status"], "evaluated")
        self.assertEqual(comparison["evaluation_case_count"], 1)
        self.assertEqual(comparison["heldout_interaction_count"], 1)
        self.assertEqual(comparison["selected_item_training_interaction_count"], 0)
        self.assertEqual(comparison["proposed"]["method"], "content_metadata_fallback")
        self.assertEqual(
            comparison["popularity"]["method"],
            "training_transaction_popularity",
        )
        self.assertEqual(comparison["baseline"]["method"], "binary_item_item_cosine")
        self.assertEqual(comparison["baseline"]["status"], "unsupported_cold_start")
        self.assertEqual(comparison["baseline"]["recommendations"], [])
        self.assertEqual(
            [
                (item["product"]["id"], item["score"])
                for item in comparison["popularity"]["recommendations"]
            ],
            [
                (item["product"]["id"], item["score"])
                for item in repeated_comparison["popularity"]["recommendations"]
            ],
        )
        self.assertTrue(
            all(
                item["method"] == "content_metadata_fallback"
                for item in comparison["proposed"]["recommendations"]
            )
        )
        self.assertTrue(
            all(
                item["method"] == "training_transaction_popularity"
                for item in comparison["popularity"]["recommendations"]
            )
        )
        self.assertTrue(
            all(item["product"]["id"] != "p102" for item in comparison["proposed"]["recommendations"])
        )
        self.assertEqual(
            [
                (item["product"]["id"], item["score"])
                for item in comparison["proposed"]["recommendations"]
            ],
            [
                (item["product"]["id"], item["score"])
                for item in repeated_comparison["proposed"]["recommendations"]
            ],
        )
        self.assertEqual([product["salesHistoryCount"] for product in products], original_sales)

    def test_popularity_baseline_uses_training_counts_and_filters_unavailable_items(self):
        products = [
            _product("seed", "101", "seed"),
            _product("most-popular", "104", "two training interactions"),
            _product("less-popular", "102", "one training interaction"),
            _product("unavailable", "106", "out of stock", in_stock=False, stock_count=0),
            _product("unseen", "999", "no training interactions"),
        ]
        training = _transactions().loc[lambda frame: frame["article_id_norm"] != "103"]

        result = _recommend_popularity_baseline(training, products, "seed", limit=10)

        self.assertEqual(result["status"], "evaluated")
        self.assertEqual(result["method"], "training_transaction_popularity")
        self.assertEqual(result["recommendations"][0]["product"]["id"], "most-popular")
        self.assertEqual(result["recommendations"][0]["score"], 2)
        self.assertNotIn(
            "unavailable",
            {entry["product"]["id"] for entry in result["recommendations"]},
        )
        self.assertNotIn(
            "seed",
            {entry["product"]["id"] for entry in result["recommendations"]},
        )

    def test_item_item_cf_uses_cooccurrence_and_respects_stock_and_unique_ids(self):
        products = [
            _product("seed", "101", "seed"),
            _product("shared", "102", "available candidate"),
            _product("shared", "103", "duplicate id candidate"),
            _product("unavailable", "104", "out of stock", in_stock=False, stock_count=0),
        ]

        result = _recommend_item_item_cf("101", _transactions(), products, limit=10)

        self.assertEqual(result["status"], "evaluated")
        self.assertEqual(result["method"], "binary_item_item_cosine")
        self.assertEqual([entry["product"]["id"] for entry in result["recommendations"]], ["shared"])
        self.assertTrue(all(entry["score"] > 0 for entry in result["recommendations"]))

    def test_baseline_returns_explicit_insufficient_data_without_fallback(self):
        result = _recommend_item_item_cf(
            "999",
            _transactions(),
            [_product("seed", "999", "unseen")],
            limit=4,
        )

        self.assertEqual(result["status"], "unsupported_cold_start")
        self.assertEqual(result["recommendations"], [])
        self.assertIn("no interactions", result["reason"])
        self.assertEqual(result["method"], "binary_item_item_cosine")

    def test_recommender_does_not_silently_fallback_for_collaborative_method(self):
        recommender = MultimodalRecommender(
            [_product("seed", "101", "blue cotton shirt")],
            load_saved_hm_model=False,
        )
        with patch.object(recommender, "_recommend_using_hm_model") as saved_path:
            with self.assertRaisesRegex(ValueError, "requires a training interaction matrix"):
                recommender.recommend("seed", method="collaborative_filtering")
        saved_path.assert_not_called()

    def test_missing_invalid_scores_and_repeated_cards_are_not_formatted_as_matches(self):
        self.assertFalse(_valid_recommendation_score(None))
        self.assertFalse(_valid_recommendation_score(float("nan")))
        self.assertFalse(_valid_recommendation_score(float("inf")))
        self.assertTrue(_valid_recommendation_score(0.4))

        products = [
            _product("seed", "101", "seed"),
            _product("repeated", "102", "valid"),
            _product("unavailable", "103", "out", in_stock=False, stock_count=0),
        ]
        cards = [
            {"product": products[1], "score": 0.8},
            {"product": products[1], "score": 0.7},
            {"product": products[2], "score": 0.9},
            {"product": _product("missing", "104", "missing"), "score": None},
            {"product": _product("nan", "105", "nan"), "score": float("nan")},
            {"product": products[0], "score": 1.0},
        ]

        cleaned = _unique_available_recommendations(cards, "seed", 10)

        self.assertEqual([card["product"]["id"] for card in cleaned], ["repeated"])
        self.assertEqual(cleaned[0]["score"], 0.8)

    def test_metric_calculations_use_documented_fixed_precision_denominators(self):
        metrics = _calculate_item_cold_start_metrics(
            ["unrelated", "relevant-a", "relevant-b"],
            {"relevant-a", "relevant-b"},
        )

        self.assertEqual(metrics["hit_rate_at_10"], 1.0)
        self.assertAlmostEqual(metrics["precision_at_5"], 2 / 5)
        self.assertAlmostEqual(metrics["precision_at_10"], 2 / 10)
        self.assertEqual(metrics["recall_at_10"], 1.0)
        self.assertAlmostEqual(metrics["mrr_at_10"], 1 / 2)
        expected_dcg = 1 / log2(3) + 1 / log2(4)
        expected_idcg = 1 + 1 / log2(3)
        self.assertAlmostEqual(metrics["ndcg_at_10"], expected_dcg / expected_idcg)
