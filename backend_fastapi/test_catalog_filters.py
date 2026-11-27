import base64
from io import BytesIO
import os
import sqlite3
import tempfile
import unittest
from unittest.mock import patch

import main
import numpy as np
from fastapi import HTTPException
from PIL import Image
from evaluate import _build_holdout_queries, _load_transactions, evaluate_offline_recommender
from recommender import MultimodalRecommender


class CatalogFilterTests(unittest.TestCase):
    def setUp(self):
        database_file = tempfile.NamedTemporaryFile(delete=False)
        self.database_path = database_file.name
        database_file.close()
        self._create_catalog()

    def tearDown(self):
        try:
            os.unlink(self.database_path)
        except FileNotFoundError:
            pass
        except PermissionError:
            pass

    def _create_catalog(self):
        with sqlite3.connect(self.database_path) as connection:
            connection.execute(
                """
                CREATE TABLE products (
                    id TEXT, article_id TEXT, name TEXT, category TEXT,
                    sub_category TEXT, price REAL, image_url TEXT, color TEXT,
                    color_hex TEXT, color_palette TEXT, fabric TEXT, style TEXT,
                    season TEXT, gender TEXT, sales_history_count INTEGER,
                    in_stock INTEGER, stock_count INTEGER, description TEXT,
                    created_at TEXT, tags TEXT
                )
                """
            )
            fixtures = [
                ("outerwear", "Garment Upper body", "Jacket", 1),
                ("dress", "Garment Full body", "Dress", 0),
                ("top", "Garment Upper body", "T-shirt", 2),
                ("bottom", "Garment Lower body", "Trousers", 3),
                ("shoe", "Shoes", "Sneakers", 4),
                ("accessory", "Accessories", "Bag", 5),
                ("unknown", "Unknown", "Unknown", 0),
            ]
            connection.executemany(
                """
                INSERT INTO products (
                    id, article_id, name, category, sub_category, price,
                    image_url, color, color_hex, color_palette, fabric, style,
                    season, gender, sales_history_count, in_stock, stock_count,
                    description, created_at, tags
                ) VALUES (?, ?, ?, ?, ?, 20, '', 'Black', '#000000', '[]',
                          'Cotton', 'Casual', 'All-Season', 'Unisex', ?, 1, 5,
                          '', '2026-01-01', '[]')
                """,
                [
                    (product_id, product_id, product_id, category, sub_category, sales_count)
                    for product_id, category, sub_category, sales_count in fixtures
                ],
            )
        connection.close()

    def _get_products(
        self,
        category=None,
        cold_start_only=None,
        in_stock=None,
        demo_mode=False,
    ):
        def connect_to_test_database():
            connection = sqlite3.connect(self.database_path, detect_types=0)
            connection.row_factory = sqlite3.Row
            return connection

        with patch.object(main, "get_db", connect_to_test_database):
            return main.get_products(
                category=category,
                in_stock=in_stock,
                cold_start_only=cold_start_only,
                demo_mode=demo_mode,
            )

    def test_all_tab_returns_every_catalog_item(self):
        result = self._get_products(category="All")
        self.assertEqual(result["total"], 7)

    def test_each_category_tab_returns_matching_products(self):
        expected_ids = {
            "Outerwear": {"outerwear"},
            "Dresses": {"dress"},
            "Tops": {"top"},
            "Bottoms": {"bottom"},
            "Footwear": {"shoe"},
            "Accessories": {"accessory"},
        }

        for category, expected in expected_ids.items():
            with self.subTest(category=category):
                result = self._get_products(category=category)
                self.assertEqual({product["id"] for product in result["products"]}, expected)

    def test_cold_start_filter_uses_zero_sales_history_count(self):
        result = self._get_products(cold_start_only=True)
        self.assertEqual({product["id"] for product in result["products"]}, {"dress", "unknown"})
        self.assertTrue(all(product["salesHistoryCount"] == 0 for product in result["products"]))

    def test_cold_start_filter_excludes_stale_zero_when_transactions_exist(self):
        with sqlite3.connect(self.database_path) as connection:
            connection.execute(
                "UPDATE products SET article_id = '1002' WHERE id = 'dress'"
            )
            connection.execute(
                "UPDATE products SET article_id = '9999' WHERE id = 'unknown'"
            )
        with tempfile.NamedTemporaryFile(
            mode="w",
            encoding="utf-8",
            newline="",
            suffix=".csv",
            delete=False,
        ) as transactions:
            transactions.write("t_dat,customer_id,article_id\n")
            transactions.write("2026-01-01,customer-a,001002\n")
            transaction_path = transactions.name
        try:
            main._load_transaction_sales_counts.cache_clear()
            with patch.object(main, "resolve_transactions_path", return_value=transaction_path):
                result = self._get_products(cold_start_only=True)
                products = self._get_products()["products"]
            self.assertEqual({product["id"] for product in result["products"]}, {"unknown"})
            self.assertEqual(
                next(product for product in products if product["id"] == "dress")["salesHistoryCount"],
                1,
            )
        finally:
            main._load_transaction_sales_counts.cache_clear()
            os.unlink(transaction_path)

    def test_missing_history_is_not_classified_as_zero_interactions(self):
        with sqlite3.connect(self.database_path) as connection:
            connection.execute(
                "UPDATE products SET article_id = NULL, sales_history_count = NULL WHERE id = 'unknown'"
            )

        product = next(
            product
            for product in self._get_products()["products"]
            if product["id"] == "unknown"
        )

        self.assertEqual(product["salesHistoryCount"], -1)
        self.assertFalse(product["isColdStart"])

    def test_demo_overlay_is_reproducible_and_keeps_real_history_separate(self):
        with tempfile.TemporaryDirectory() as image_directory:
            for product_id in ("outerwear", "dress"):
                Image.new("RGB", (16, 16), (120, 80, 40)).save(
                    os.path.join(image_directory, f"{product_id}.jpg")
                )
            with sqlite3.connect(self.database_path) as connection:
                connection.execute(
                    "UPDATE products SET image_url = '/hm-images/outerwear.jpg' WHERE id = 'outerwear'"
                )
                connection.execute(
                    "UPDATE products SET image_url = '/hm-images/dress.jpg' WHERE id = 'dress'"
                )

            with (
                patch.object(main, "HM_IMAGE_DIR", image_directory),
                patch.object(main, "_transaction_sales_count", return_value=12),
                patch.dict(os.environ, {"FASHION_DEMO_COLD_START_COUNT": "1"}),
            ):
                demo_response = self._get_products(
                    cold_start_only=True,
                    demo_mode=True,
                )
                repeated_response = self._get_products(
                    cold_start_only=True,
                    demo_mode=True,
                )
                real_cold_start_response = self._get_products(
                    cold_start_only=True,
                    demo_mode=False,
                )

        self.assertEqual(demo_response["total"], 1)
        demo_product = demo_response["products"][0]
        self.assertEqual(demo_product["id"], repeated_response["products"][0]["id"])
        self.assertTrue(demo_product["demoColdStart"])
        self.assertEqual(demo_product["demoInteractionCount"], 0)
        self.assertEqual(demo_product["salesHistoryCount"], 12)
        self.assertEqual(demo_product["realSalesHistoryCount"], 12)
        self.assertEqual(real_cold_start_response["total"], 0)

    def test_demo_recommendation_uses_imagenet_metadata_and_filters_stock(self):
        with sqlite3.connect(self.database_path) as connection:
            connection.execute(
                "UPDATE products SET in_stock = 0, stock_count = 0 WHERE id = 'dress'"
            )

        def connect_to_test_database():
            connection = sqlite3.connect(self.database_path)
            connection.row_factory = sqlite3.Row
            return connection

        real_recommender = MultimodalRecommender
        recommender_products = {}

        def create_recommender(products, visual_embeddings=None):
            recommender_products["products"] = products
            return real_recommender(
                products,
                visual_embeddings=visual_embeddings,
                load_saved_hm_model=False,
            )

        visual_embeddings = {
            product_id: np.array([1.0, 0.0], dtype=np.float32)
            for product_id in (
                "outerwear",
                "dress",
                "top",
                "bottom",
                "shoe",
                "accessory",
                "unknown",
            )
        }
        with (
            patch.object(main, "get_db", connect_to_test_database),
            patch.object(main, "_transaction_sales_count", return_value=12),
            patch.object(main, "_demo_cold_start_ids", return_value={"outerwear"}),
            patch.object(
                main,
                "load_catalog_visual_embeddings",
                return_value=visual_embeddings,
            ),
            patch.object(main, "MultimodalRecommender", side_effect=create_recommender),
        ):
            response = main.get_recommendations(
                main.RecommendationRequest(
                    seedProductId="outerwear",
                    method="multimodal_fusion",
                    demoMode=True,
                    excludeOutOfStock=True,
                    limit=12,
                )
            )

        seed_in_scorer = next(
            product
            for product in recommender_products["products"]
            if product["id"] == "outerwear"
        )
        self.assertEqual(seed_in_scorer["salesHistoryCount"], 0)
        self.assertEqual(seed_in_scorer["realSalesHistoryCount"], 12)
        self.assertEqual(response["methodUsed"], "imagenet_resnet50_metadata_late_fusion")
        self.assertTrue(response["demoScenario"]["seedIsDemoColdStart"])
        self.assertEqual(response["demoScenario"]["realSalesHistoryCount"], 12)
        self.assertNotIn(
            "dress",
            {entry["product"]["id"] for entry in response["recommendations"]},
        )

    def test_uploaded_image_pixels_rank_matching_catalog_image(self):
        with tempfile.TemporaryDirectory() as image_directory:
            image_path = os.path.join(image_directory, "outerwear.jpg")
            Image.new("RGB", (64, 64), (170, 25, 20)).save(image_path, format="JPEG")
            with sqlite3.connect(self.database_path) as connection:
                connection.execute(
                    "UPDATE products SET image_url = '/hm-images/outerwear.jpg' WHERE id = 'outerwear'"
                )
                connection.execute(
                    "UPDATE products SET image_url = '/hm-images/outerwear.jpg', in_stock = 0, stock_count = 0 WHERE id = 'top'"
                )

            def connect_to_test_database():
                connection = sqlite3.connect(self.database_path)
                connection.row_factory = sqlite3.Row
                return connection

            with (
                patch.object(main, "HM_IMAGE_DIR", image_directory),
                patch.object(main, "get_db", connect_to_test_database),
            ):
                for image_format, mime_type in (
                    ("JPEG", "image/jpeg"),
                    ("PNG", "image/png"),
                    ("WEBP", "image/webp"),
                ):
                    encoded = BytesIO()
                    Image.new("RGB", (64, 64), (170, 25, 20)).save(
                        encoded,
                        format=image_format,
                    )
                    response = main.visual_image_search(
                        main.ImageVisualSearchPayload(
                            imageBase64=base64.b64encode(encoded.getvalue()).decode("ascii"),
                            mimeType=mime_type,
                        )
                    )
                    self.assertEqual(response["method"], "global_hsv_histogram_cosine")
                    self.assertEqual(response["catalogImagesCompared"], 1)
                    self.assertEqual(response["matches"][0]["product"]["id"], "outerwear")
                    self.assertAlmostEqual(response["matches"][0]["visualSimilarity"], 1.0)
                    self.assertIn("global HSV color histograms", response["analysisNote"])

                include_unavailable = main.visual_image_search(
                    main.ImageVisualSearchPayload(
                        imageBase64=base64.b64encode(encoded.getvalue()).decode("ascii"),
                        mimeType="image/webp",
                        excludeOutOfStock=False,
                    )
                )

        self.assertEqual(
            {item["product"]["id"] for item in include_unavailable["matches"]},
            {"outerwear", "top"},
        )

    def test_uploaded_image_search_rejects_invalid_image_payload(self):
        with self.assertRaises(HTTPException) as error:
            main.visual_image_search(
                main.ImageVisualSearchPayload(
                    imageBase64="not-an-image",
                    mimeType="image/png",
                )
            )
        self.assertEqual(error.exception.status_code, 400)

    def test_in_stock_filter_excludes_products_with_zero_stock_count(self):
        with sqlite3.connect(self.database_path) as connection:
            connection.execute("UPDATE products SET stock_count = 0 WHERE id = 'outerwear'")

        result = self._get_products(in_stock=True)

        self.assertNotIn("outerwear", {product["id"] for product in result["products"]})
        self.assertTrue(
            all(product["inStock"] and product["stockCount"] > 0 for product in result["products"])
        )

    def test_stock_update_never_reports_zero_quantity_as_available(self):
        with patch.object(main, "get_db", self._connect_to_test_database):
            result = main.update_stock(
                "outerwear",
                main.StockUpdate(inStock=True, stockCount=0),
            )

        self.assertFalse(result["inStock"])
        self.assertEqual(result["stockCount"], 0)

    def test_model_metrics_are_not_fabricated(self):
        with patch.object(main, "get_db", lambda: sqlite3.connect(self.database_path)):
            result = main.get_metrics()
        metrics = result["metrics"]

        self.assertEqual(metrics["status"], "not_evaluated")
        self.assertEqual(metrics["trainingEpochsCompleted"], 0)
        self.assertEqual(metrics["currentLoss"], 0.0)
        self.assertEqual(metrics["precisionAt5"], 0)
        self.assertEqual(metrics["precisionAt10"], 0)
        self.assertIn("not yet been run", metrics["evaluationNote"].lower())

    def test_recommendation_uses_seed_article_mapping_and_excludes_seed_product(self):
        products = [
            {
                "id": "seed-1",
                "article_id": "A-100",
                "name": "Classic Denim Jacket",
                "category": "Outerwear",
                "fabric": "Cotton",
                "style": "Casual",
                "color": "Blue",
                "tags": ["jacket", "outerwear", "classic"],
                "inStock": True,
                "stockCount": 7,
                "salesHistoryCount": 12,
            },
            {
                "id": "match-2",
                "article_id": "A-200",
                "name": "Blue striped tee",
                "category": "Tops",
                "fabric": "Cotton",
                "style": "Casual",
                "color": "Blue",
                "tags": ["tee", "blue", "cotton"],
                "inStock": True,
                "stockCount": 10,
                "salesHistoryCount": 2,
            },
            {
                "id": "match-3",
                "article_id": "A-300",
                "name": "Dark navy blazer",
                "category": "Outerwear",
                "fabric": "Wool",
                "style": "Smart",
                "color": "Navy",
                "tags": ["blazer", "smart", "layering"],
                "inStock": True,
                "stockCount": 3,
                "salesHistoryCount": 4,
            },
        ]

        recommender = MultimodalRecommender(products)
        recommendations = recommender.recommend(seed_id="A-100", k=5, cold_start_boost=True, exclude_out_of_stock=True)

        self.assertTrue(recommendations)
        self.assertNotIn("seed-1", {item["product"]["id"] for item in recommendations})
        self.assertNotIn("A-100", {item["product"].get("article_id") for item in recommendations})

    def test_stock_filter_excludes_inactive_inventory_when_enabled(self):
        products = [
            {
                "id": "seed-1",
                "article_id": "A-100",
                "name": "Classic Denim Jacket",
                "category": "Outerwear",
                "fabric": "Cotton",
                "style": "Casual",
                "color": "Blue",
                "tags": ["jacket", "outerwear"],
                "inStock": True,
                "stockCount": 7,
                "salesHistoryCount": 12,
            },
            {
                "id": "sold-out",
                "article_id": "A-201",
                "name": "Soft wool coat",
                "category": "Outerwear",
                "fabric": "Wool",
                "style": "Smart",
                "color": "Gray",
                "tags": ["coat", "outerwear"],
                "inStock": False,
                "stockCount": 0,
                "salesHistoryCount": 5,
            },
            {
                "id": "zero-stock",
                "article_id": "A-202",
                "name": "Leather tote bag",
                "category": "Accessories",
                "fabric": "Leather",
                "style": "Classic",
                "color": "Black",
                "tags": ["bag", "accessory"],
                "inStock": True,
                "stockCount": 0,
                "salesHistoryCount": 2,
            },
            {
                "id": "available",
                "article_id": "A-203",
                "name": "Merino knit sweater",
                "category": "Tops",
                "fabric": "Wool",
                "style": "Casual",
                "color": "Cream",
                "tags": ["sweater", "knit"],
                "inStock": True,
                "stockCount": 4,
                "salesHistoryCount": 6,
            },
        ]

        recommender = MultimodalRecommender(products)
        recommendations = recommender.recommend(seed_id="A-100", k=10, cold_start_boost=True, exclude_out_of_stock=True)
        recommendation_ids = {item["product"]["id"] for item in recommendations}

        self.assertNotIn("sold-out", recommendation_ids)
        self.assertNotIn("zero-stock", recommendation_ids)
        self.assertIn("available", recommendation_ids)

    def test_recommendation_api_returns_the_frontend_camel_case_contract(self):
        with patch.object(main, "get_db", self._connect_to_test_database):
            result = main.get_recommendations(
                main.RecommendationRequest(
                    seedProductId="outerwear",
                    method="content_metadata",
                )
            )

        self.assertEqual(result["methodRequested"], "content_metadata")
        self.assertEqual(result["methodUsed"], "content_metadata_fallback")
        self.assertTrue(result["recommendations"])
        first = result["recommendations"][0]
        self.assertIn("similarityScore", first)
        self.assertIn("recommendationMethod", first)
        self.assertNotIn("similarity_score", first)

    def test_multimodal_api_reports_actual_late_fusion_method_and_component_scores(self):
        with (
            patch.object(main, "get_db", self._connect_to_test_database),
            patch.object(main, "_transaction_sales_count", return_value=3),
            patch.object(
                main,
                "load_catalog_visual_embeddings",
                return_value={
                    "outerwear": np.asarray([1.0, 0.0], dtype=np.float32),
                    "dress": np.asarray([0.6, 0.8], dtype=np.float32),
                },
            ),
        ):
            result = main.get_recommendations(
                main.RecommendationRequest(
                    seedProductId="outerwear",
                    method="visual_metadata_late_fusion",
                )
            )

        self.assertEqual(result["status"], "evaluated")
        self.assertEqual(result["methodUsed"], "imagenet_resnet50_metadata_late_fusion")
        self.assertTrue(result["recommendations"])
        fused_entry = next(
            entry
            for entry in result["recommendations"]
            if "visualSimilarity" in entry and "metadataSimilarity" in entry
        )
        self.assertEqual(fused_entry["recommendationMethod"], "imagenet_resnet50_metadata_late_fusion")

    def test_multimodal_api_surfaces_missing_catalog_embedding_cache(self):
        with (
            patch.object(main, "get_db", self._connect_to_test_database),
            patch.object(main, "_transaction_sales_count", return_value=3),
            patch.object(
                main,
                "load_catalog_visual_embeddings",
                side_effect=main.VisualFeatureError("catalog cache missing"),
            ),
        ):
            with self.assertRaises(HTTPException) as error:
                main.get_recommendations(
                    main.RecommendationRequest(
                        seedProductId="outerwear",
                        method="visual_metadata_late_fusion",
                    )
                )

        self.assertEqual(error.exception.status_code, 503)
        self.assertIn("catalog cache missing", error.exception.detail)

    def test_uploaded_image_search_uses_the_same_imagenet_embedding_path(self):
        encoded = BytesIO()
        Image.new("RGB", (8, 8), (170, 25, 20)).save(encoded, format="PNG")

        with (
            patch.object(main, "get_db", self._connect_to_test_database),
            patch.object(main, "_transaction_sales_count", return_value=0),
            patch.object(
                main,
                "load_catalog_visual_embeddings",
                return_value={
                    "outerwear": np.asarray([1.0, 0.0], dtype=np.float32),
                    "dress": np.asarray([0.0, 1.0], dtype=np.float32),
                },
            ),
            patch.object(
                main,
                "extract_image_embedding",
                return_value=np.asarray([1.0, 0.0], dtype=np.float32),
            ),
        ):
            result = main.visual_image_search(
                main.ImageVisualSearchPayload(
                    imageBase64=base64.b64encode(encoded.getvalue()).decode("ascii"),
                    mimeType="image/png",
                    method="imagenet_resnet50",
                    limit=2,
                )
            )

        self.assertEqual(result["method"], "imagenet_resnet50_cosine")
        self.assertGreater(result["catalogImagesCompared"], 0)
        self.assertEqual(result["matches"][0]["product"]["id"], "outerwear")
        self.assertAlmostEqual(result["matches"][0]["visualSimilarity"], 1.0)
        self.assertIn("not fashion-fine-tuned", result["analysisNote"])

    def test_resnet_image_search_returns_empty_results_when_stock_excludes_all_products(self):
        with sqlite3.connect(self.database_path) as connection:
            connection.execute("UPDATE products SET stock_count = 0")

        encoded = BytesIO()
        Image.new("RGB", (8, 8), (170, 25, 20)).save(encoded, format="PNG")
        product_ids = ("outerwear", "dress", "top", "bottom", "shoe", "accessory", "unknown")

        with (
            patch.object(main, "get_db", self._connect_to_test_database),
            patch.object(main, "_transaction_sales_count", return_value=0),
            patch.object(
                main,
                "load_catalog_visual_embeddings",
                return_value={
                    product_id: np.asarray([1.0, 0.0], dtype=np.float32)
                    for product_id in product_ids
                },
            ),
            patch.object(
                main,
                "extract_image_embedding",
                return_value=np.asarray([1.0, 0.0], dtype=np.float32),
            ),
        ):
            result = main.visual_image_search(
                main.ImageVisualSearchPayload(
                    imageBase64=base64.b64encode(encoded.getvalue()).decode("ascii"),
                    mimeType="image/png",
                    method="imagenet_resnet50",
                    excludeOutOfStock=True,
                )
            )

        self.assertEqual(result["catalogImagesCompared"], 0)
        self.assertEqual(result["matches"], [])

    def test_resnet_image_search_surfaces_missing_catalog_image_features(self):
        encoded = BytesIO()
        Image.new("RGB", (8, 8), (170, 25, 20)).save(encoded, format="PNG")

        with (
            patch.object(main, "get_db", self._connect_to_test_database),
            patch.object(main, "_transaction_sales_count", return_value=0),
        ):
            with self.assertRaises(HTTPException) as error:
                main.visual_image_search(
                    main.ImageVisualSearchPayload(
                        imageBase64=base64.b64encode(encoded.getvalue()).decode("ascii"),
                        mimeType="image/png",
                        method="imagenet_resnet50",
                    )
                )

        self.assertEqual(error.exception.status_code, 503)
        self.assertIn("Catalog image embeddings", error.exception.detail)

    def test_visual_only_method_is_explicitly_unavailable(self):
        with self.assertRaises(main.HTTPException) as exception:
            main.get_recommendations(
                main.RecommendationRequest(
                    seedProductId="outerwear",
                    method="visual_only",
                )
            )

        self.assertEqual(exception.exception.status_code, 501)
        self.assertIn("visual_metadata_late_fusion", exception.exception.detail)

    def test_visual_search_reports_attribute_heuristic_not_visual_embeddings(self):
        with patch.object(main, "get_db", self._connect_to_test_database):
            result = main.visual_search(
                main.VisualSearchPayload(
                    colorHex="#000000",
                    category="Outerwear",
                    styleKeyword="Casual",
                )
            )

        self.assertEqual(
            result["matches"][0]["recommendationMethod"],
            "attribute_match_heuristic",
        )
        self.assertIn("similarityScore", result["matches"][0])
        self.assertIn("queryAttributes", result)
        self.assertNotIn("queryVectorSample", result)
        self.assertNotIn("extractedAttributes", result)

    def _connect_to_test_database(self):
        connection = sqlite3.connect(self.database_path, detect_types=0)
        connection.row_factory = sqlite3.Row
        return connection

    def test_cold_start_uses_zero_sales_history_not_tag_text(self):
        products = [
            {
                "id": "seed-1",
                "article_id": "A-100",
                "name": "Classic Denim Jacket",
                "category": "Outerwear",
                "fabric": "Cotton",
                "style": "Casual",
                "color": "Blue",
                "tags": ["jacket", "outerwear"],
                "inStock": True,
                "stockCount": 7,
                "salesHistoryCount": 12,
            },
            {
                "id": "cold-by-sales",
                "article_id": "A-201",
                "name": "Best seller striped tee",
                "category": "Tops",
                "fabric": "Cotton",
                "style": "Casual",
                "color": "Blue",
                "tags": ["best seller", "trending"],
                "inStock": True,
                "stockCount": 8,
                "salesHistoryCount": 0,
            },
            {
                "id": "not-cold-tagged",
                "article_id": "A-202",
                "name": "New arrival wool coat",
                "category": "Outerwear",
                "fabric": "Wool",
                "style": "Classic",
                "color": "Gray",
                "tags": ["new arrival", "limited drop"],
                "inStock": True,
                "stockCount": 5,
                "salesHistoryCount": 1,
            },
            {
                "id": "normal-item",
                "article_id": "A-203",
                "name": "Soft knit cardigan",
                "category": "Outerwear",
                "fabric": "Wool",
                "style": "Casual",
                "color": "Black",
                "tags": ["cardigan", "layering"],
                "inStock": True,
                "stockCount": 4,
                "salesHistoryCount": 3,
            },
        ]

        recommender = MultimodalRecommender(products)
        recommendations = recommender.recommend(seed_id="A-100", k=10, cold_start_boost=True, exclude_out_of_stock=True)
        cold_result = next(item for item in recommendations if item["product"]["id"] == "cold-by-sales")
        not_cold_result = next(item for item in recommendations if item["product"]["id"] == "not-cold-tagged")

        self.assertTrue(cold_result["is_cold_start_boosted"])
        self.assertFalse(not_cold_result["is_cold_start_boosted"])

    def test_cold_start_boost_adds_only_a_small_ranking_nudge(self):
        products = [
            {
                "id": "seed-1",
                "article_id": "A-100",
                "name": "Classic Denim Jacket",
                "category": "Outerwear",
                "fabric": "Cotton",
                "style": "Casual",
                "color": "Blue",
                "tags": ["jacket", "outerwear"],
                "inStock": True,
                "stockCount": 7,
                "salesHistoryCount": 12,
            },
            {
                "id": "cold-item",
                "article_id": "A-201",
                "name": "Zero sales cotton tee",
                "category": "Tops",
                "fabric": "Cotton",
                "style": "Casual",
                "color": "Blue",
                "tags": ["basic", "core"],
                "inStock": True,
                "stockCount": 9,
                "salesHistoryCount": 0,
            },
            {
                "id": "steady-item",
                "article_id": "A-202",
                "name": "Popular knit polo",
                "category": "Tops",
                "fabric": "Cotton",
                "style": "Smart",
                "color": "Navy",
                "tags": ["polo", "smart"],
                "inStock": True,
                "stockCount": 6,
                "salesHistoryCount": 9,
            },
        ]

        recommender = MultimodalRecommender(products)
        with_boost = recommender.recommend(seed_id="A-100", k=5, cold_start_boost=True, exclude_out_of_stock=True)
        without_boost = recommender.recommend(seed_id="A-100", k=5, cold_start_boost=False, exclude_out_of_stock=True)

        with_item = next(item for item in with_boost if item["product"]["id"] == "cold-item")
        without_item = next(item for item in without_boost if item["product"]["id"] == "cold-item")

        self.assertAlmostEqual(with_item["similarity_score"] - without_item["similarity_score"], 0.08, places=4)
        self.assertLessEqual(with_item["similarity_score"], 1.0)
        self.assertGreaterEqual(with_item["similarity_score"], 0.0)

    def test_offline_evaluation_reports_unavailable_when_hm_data_is_missing(self):
        missing_csv = os.path.join(os.path.dirname(self.database_path), "missing_transactions.csv")

        result = evaluate_offline_recommender(
            db_path=self.database_path,
            transactions_path=missing_csv,
            max_queries=5,
        )

        self.assertIn(result["status"], {"unavailable", "insufficient_data"})
        self.assertIn("data", result["reason"].lower())

    def test_offline_evaluation_uses_real_holdout_queries(self):
        temp_db = os.path.join(os.path.dirname(self.database_path), "eval_fixture.sqlite")
        if os.path.exists(temp_db):
            os.unlink(temp_db)
        with sqlite3.connect(temp_db) as connection:
            connection.execute(
                """
                CREATE TABLE products (
                    id TEXT, article_id TEXT, name TEXT, category TEXT,
                    sub_category TEXT, price REAL, image_url TEXT, color TEXT,
                    color_hex TEXT, color_palette TEXT, fabric TEXT, style TEXT,
                    season TEXT, gender TEXT, sales_history_count INTEGER,
                    in_stock INTEGER, stock_count INTEGER, description TEXT,
                    created_at TEXT, tags TEXT
                )
                """
            )
            connection.executemany(
                """
                INSERT INTO products (
                    id, article_id, name, category, sub_category, price,
                    image_url, color, color_hex, color_palette, fabric, style,
                    season, gender, sales_history_count, in_stock, stock_count,
                    description, created_at, tags
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                [
                    ("seed-1", "100", "Seed jacket", "Outerwear", "Jackets", 40.0, "", "Blue", "#0000ff", "[]", "Cotton", "Casual", "All-Season", "Unisex", 10, 1, 10, "", "2026-01-01", "[]"),
                    ("target-1", "200", "Target blazer", "Outerwear", "Blazers", 55.0, "", "Navy", "#000080", "[]", "Wool", "Smart", "All-Season", "Unisex", 5, 1, 10, "", "2026-01-01", "[]"),
                    ("other-1", "300", "Plain tee", "Tops", "T-shirts", 25.0, "", "White", "#ffffff", "[]", "Cotton", "Casual", "All-Season", "Unisex", 3, 1, 9, "", "2026-01-01", "[]"),
                ],
            )

        transaction_csv = os.path.join(os.path.dirname(self.database_path), "fixture_transactions.csv")
        with open(transaction_csv, "w", encoding="utf-8") as handle:
            handle.write("customer_id,article_id,t_dat\n")
            handle.write("cust-1,100,2024-01-01\n")
            handle.write("cust-1,200,2024-01-02\n")
            handle.write("cust-1,300,2024-01-03\n")

        result = evaluate_offline_recommender(
            db_path=temp_db,
            transactions_path=transaction_csv,
            max_queries=10,
            holdout_days=1,
        )

        try:
            os.unlink(temp_db)
        except FileNotFoundError:
            pass
        except PermissionError:
            pass

        try:
            os.unlink(transaction_csv)
        except FileNotFoundError:
            pass
        except PermissionError:
            pass

        self.assertEqual(result["status"], "evaluated")
        self.assertGreaterEqual(result["query_count"], 1)
        self.assertGreaterEqual(result["hit_rate_at_10"], 0.0)
        self.assertLessEqual(result["hit_rate_at_10"], 1.0)
        self.assertGreaterEqual(result["precision_at_10"], 0.0)
        self.assertLessEqual(result["precision_at_10"], 1.0)
        self.assertEqual(result["split_method"], "global_temporal_holdout")
        self.assertEqual(result["train_interaction_count"], 2)
        self.assertEqual(result["test_interaction_count"], 1)

    def test_holdout_uses_only_pre_cutoff_events_for_seed_and_sales(self):
        temp_csv = os.path.join(os.path.dirname(self.database_path), "temporal_fixture.csv")
        with open(temp_csv, "w", encoding="utf-8") as handle:
            handle.write("customer_id,article_id,t_dat\n")
            handle.write("cust-1,100,2024-01-01\n")
            handle.write("cust-1,100,2024-01-02\n")
            handle.write("cust-1,200,2024-01-03\n")

        transactions = _load_transactions(temp_csv)
        products = [
            {"id": "seed", "article_id": "100"},
            {"id": "target", "article_id": "200"},
        ]
        queries, train_sales = _build_holdout_queries(
            products,
            transactions,
            holdout_start="2024-01-03",
        )
        os.unlink(temp_csv)

        self.assertEqual(len(queries), 1)
        self.assertEqual(queries[0]["seed_id"], "seed")
        self.assertEqual(queries[0]["target_id"], "target")
        self.assertEqual(train_sales["100"], 2)
        self.assertNotIn("200", train_sales)


if __name__ == "__main__":
    unittest.main()