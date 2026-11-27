import json
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

import numpy as np
from PIL import Image

import visual_features


def _write_cache(
    products: list[dict[str, str]],
    image_root: Path,
    cache_path: Path,
) -> None:
    entries, fingerprint = visual_features._catalog_image_entries(products, image_root)
    image_count = sum(entry["image_path"] is not None for entry in entries)
    feature = np.zeros((1, visual_features.FEATURE_DIMENSION), dtype=np.float32)
    feature[0, 0] = 1.0
    metadata = visual_features._cache_metadata(
        fingerprint=fingerprint,
        image_root=image_root,
        catalog_product_count=len(products),
        catalog_image_count=image_count,
        embedding_count=1,
        unreadable_image_count=image_count - 1,
    )
    np.savez(
        cache_path,
        **{
            key: np.asarray(
                json.dumps(value, sort_keys=True, separators=(",", ":"))
                if isinstance(value, dict)
                else value
            )
            for key, value in metadata.items()
        },
        product_ids=np.asarray(["item-1"]),
        features=feature,
    )


class VisualFeatureTests(unittest.TestCase):
    def test_nonlocal_image_urls_do_not_change_embedding_fingerprint(self):
        with tempfile.TemporaryDirectory() as temporary_directory:
            image_root = Path(temporary_directory)
            raw_products = [
                {"id": "item-1", "image_url": r"D:\Downloads\download.jpg"}
            ]
            api_products = [{"id": "item-1", "imageUrl": ""}]

            _, raw_fingerprint = visual_features._catalog_image_entries(
                raw_products,
                image_root,
            )
            _, api_fingerprint = visual_features._catalog_image_entries(
                api_products,
                image_root,
            )

            self.assertEqual(raw_fingerprint, api_fingerprint)

    def test_catalog_cache_rebuilds_after_image_changes(self):
        with tempfile.TemporaryDirectory() as temporary_directory:
            root = Path(temporary_directory)
            image_root = root / "images"
            image_root.mkdir()
            image_path = image_root / "item.jpg"
            Image.new("RGB", (12, 12), (50, 120, 200)).save(image_path, format="JPEG")
            products = [{"id": "item-1", "imageUrl": "/hm-images/item.jpg"}]
            cache_path = root / "features.npz"
            _write_cache(products, image_root, cache_path)

            with patch.object(
                visual_features,
                "_build_catalog_visual_cache_unlocked",
                side_effect=AssertionError("valid cache must not be rebuilt"),
            ) as rebuild_cache:
                loaded = visual_features.load_catalog_visual_embeddings(
                    products,
                    image_root=image_root,
                    cache_path=cache_path,
                )

            rebuild_cache.assert_not_called()
            self.assertEqual(loaded["item-1"].shape, (visual_features.FEATURE_DIMENSION,))
            self.assertEqual(loaded["item-1"][0], 1.0)
            image_path.write_bytes(image_path.read_bytes() + b"changed")

            def rebuild(**kwargs):
                _write_cache(products, image_root, cache_path)
                return {"embeddings_written": 1}

            with patch.object(
                visual_features,
                "_build_catalog_visual_cache_unlocked",
                side_effect=rebuild,
            ) as rebuild_cache:
                loaded = visual_features.load_catalog_visual_embeddings(
                    products,
                    image_root=image_root,
                    cache_path=cache_path,
                )

            rebuild_cache.assert_called_once()
            self.assertEqual(loaded["item-1"][0], 1.0)

    def test_missing_cache_is_rebuilt_and_versioned_metadata_is_written(self):
        with tempfile.TemporaryDirectory() as temporary_directory:
            root = Path(temporary_directory)
            image_root = root / "images"
            image_root.mkdir()
            Image.new("RGB", (12, 12), (50, 120, 200)).save(
                image_root / "item.jpg",
                format="JPEG",
            )
            products = [{"id": "item-1", "imageUrl": "/hm-images/item.jpg"}]
            cache_path = root / "features.npz"

            def rebuild(**kwargs):
                _write_cache(products, image_root, cache_path)
                return {"embeddings_written": 1}

            with patch.object(
                visual_features,
                "_build_catalog_visual_cache_unlocked",
                side_effect=rebuild,
            ) as rebuild_cache:
                loaded = visual_features.load_catalog_visual_embeddings(
                    products,
                    image_root=image_root,
                    cache_path=cache_path,
                )

            rebuild_cache.assert_called_once()
            self.assertIn("item-1", loaded)
            with np.load(cache_path, allow_pickle=False) as cache:
                self.assertEqual(
                    int(cache["cache_format_version"].item()),
                    visual_features.CACHE_FORMAT_VERSION,
                )
                self.assertEqual(
                    int(cache["embedding_dimension"].item()),
                    visual_features.FEATURE_DIMENSION,
                )
                self.assertIn("preprocessing_config", cache.files)
                self.assertIn("catalog_fingerprint", cache.files)

    def test_corrupted_cache_is_rebuilt(self):
        with tempfile.TemporaryDirectory() as temporary_directory:
                root = Path(temporary_directory)
                image_root = root / "images"
                image_root.mkdir()
                Image.new("RGB", (12, 12), (50, 120, 200)).save(
                    image_root / "item.jpg",
                    format="JPEG",
                )
                products = [{"id": "item-1", "imageUrl": "/hm-images/item.jpg"}]
                cache_path = root / "features.npz"
                cache_path.write_bytes(b"not an npz archive")

                def rebuild(**kwargs):
                    _write_cache(products, image_root, cache_path)
                    return {"embeddings_written": 1}

                with patch.object(
                    visual_features,
                    "_build_catalog_visual_cache_unlocked",
                    side_effect=rebuild,
                ) as rebuild_cache:
                    loaded = visual_features.load_catalog_visual_embeddings(
                        products,
                        image_root=image_root,
                        cache_path=cache_path,
                    )

                rebuild_cache.assert_called_once()
                self.assertIn("item-1", loaded)

    def test_encoder_requires_cached_weights_and_never_downloads(self):
        visual_features._load_encoder.cache_clear()
        with patch.object(visual_features, "WEIGHTS_PATH", Path("missing-resnet-weights.pth")):
            with self.assertRaisesRegex(visual_features.VisualFeatureError, "will not download"):
                visual_features.extract_image_embedding(Image.new("RGB", (8, 8)))
        visual_features._load_encoder.cache_clear()

    def test_cached_imagenet_encoder_returns_normalized_image_features(self):
        if not visual_features.WEIGHTS_PATH.is_file():
            self.skipTest("Verified cached ImageNet ResNet50 weights are unavailable")
        feature = visual_features.extract_image_embedding(
            Image.new("RGB", (32, 32), (180, 90, 40))
        )

        self.assertEqual(feature.shape, (visual_features.FEATURE_DIMENSION,))
        self.assertTrue(np.isfinite(feature).all())
        self.assertAlmostEqual(float(np.linalg.norm(feature)), 1.0, places=5)


if __name__ == "__main__":
    unittest.main()
