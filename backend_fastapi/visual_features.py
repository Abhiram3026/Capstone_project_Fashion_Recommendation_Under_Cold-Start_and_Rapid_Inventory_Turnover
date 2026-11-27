"""Offline ImageNet ResNet50 feature extraction for catalog image retrieval."""

from __future__ import annotations

import hashlib
import json
import os
import sqlite3
import tempfile
import time
import zipfile
from contextlib import contextmanager
from functools import lru_cache
from pathlib import Path
from typing import Any, Dict, Iterator, List, Sequence, Tuple

import numpy as np
from PIL import Image, UnidentifiedImageError

BASE_DIR = Path(__file__).resolve().parent
DEFAULT_IMAGE_ROOT = Path(
    os.getenv(
        "HM_IMAGE_DIR",
        r"F:\h-and-m-personalized-fashion-recommendations\images",
    )
)
DEFAULT_CACHE_PATH = BASE_DIR / "fashion_model" / "resnet50_imagenet_v1_embeddings.npz"
DEFAULT_DB_PATH = BASE_DIR / "fashion_capstone.sqlite"
WEIGHTS_PATH = Path.home() / ".cache" / "torch" / "hub" / "checkpoints" / "resnet50-0676ba61.pth"
WEIGHTS_SHA256 = "0676ba61b6795bbe1773cffd859882e5e297624d384b6993f7c9e683e722fb8a"
ENCODER_ID = "torchvision_resnet50_imagenet1k_v1"
ENCODER_VERSION = "ResNet50_Weights.IMAGENET1K_V1"
PREPROCESSING_ID = "resize_256_center_crop_224_imagenet_normalization_v1"
PREPROCESSING_CONFIG = {
    "color_mode": "RGB",
    "resize_shorter_side": 256,
    "center_crop": [224, 224],
    "interpolation": "bilinear",
    "antialias": True,
    "to_tensor": "float32_0_to_1",
    "normalization_mean": [0.485, 0.456, 0.406],
    "normalization_std": [0.229, 0.224, 0.225],
    "feature_layer": "resnet50_avgpool_before_fc",
    "output": "l2_normalized_float32",
}
FEATURE_DIMENSION = 2048
CACHE_FORMAT_VERSION = 2


class VisualFeatureError(RuntimeError):
    """Raised when the local pretrained encoder or catalog feature cache is unavailable."""


def _runtime_versions() -> Dict[str, str]:
    import torch
    import torchvision

    return {
        "torch_version": str(torch.__version__),
        "torchvision_version": str(torchvision.__version__),
    }


def _cache_metadata(
    fingerprint: str,
    image_root: Path,
    catalog_product_count: int,
    catalog_image_count: int,
    embedding_count: int,
    unreadable_image_count: int,
) -> Dict[str, Any]:
    return {
        "cache_format_version": CACHE_FORMAT_VERSION,
        "encoder_id": ENCODER_ID,
        "encoder_version": ENCODER_VERSION,
        "weights_sha256": WEIGHTS_SHA256,
        "preprocessing_id": PREPROCESSING_ID,
        "preprocessing_config": PREPROCESSING_CONFIG,
        "embedding_dimension": FEATURE_DIMENSION,
        "feature_dtype": "float32",
        "catalog_fingerprint": fingerprint,
        "image_root": str(image_root.resolve()),
        "catalog_product_count": catalog_product_count,
        "catalog_image_count": catalog_image_count,
        "embedding_count": embedding_count,
        "unreadable_image_count": unreadable_image_count,
        **_runtime_versions(),
    }


@contextmanager
def _catalog_cache_lock(cache_path: Path) -> Iterator[None]:
    """Serialize cache validation and replacement across API workers and CLI runs."""
    cache_path.parent.mkdir(parents=True, exist_ok=True)
    lock_path = cache_path.with_suffix(cache_path.suffix + ".lock")
    with lock_path.open("a+b") as lock_file:
        if os.name == "nt":
            import msvcrt

            lock_file.seek(0, os.SEEK_END)
            if lock_file.tell() == 0:
                lock_file.write(b"\0")
                lock_file.flush()
            while True:
                lock_file.seek(0)
                try:
                    msvcrt.locking(lock_file.fileno(), msvcrt.LK_NBLCK, 1)
                    break
                except OSError:
                    time.sleep(0.1)
            try:
                yield
            finally:
                lock_file.seek(0)
                msvcrt.locking(lock_file.fileno(), msvcrt.LK_UNLCK, 1)
        else:
            import fcntl

            fcntl.flock(lock_file.fileno(), fcntl.LOCK_EX)
            try:
                yield
            finally:
                fcntl.flock(lock_file.fileno(), fcntl.LOCK_UN)


@lru_cache(maxsize=1)
def _load_encoder():
    import torch
    from torchvision import transforms
    from torchvision.transforms import InterpolationMode
    from torchvision.models import resnet50

    torch.set_num_threads(min(torch.get_num_threads(), 4))
    if not WEIGHTS_PATH.is_file():
        raise VisualFeatureError(
            f"Cached ImageNet ResNet50 weights are missing at {WEIGHTS_PATH}; "
            "the encoder will not download weights."
        )
    digest = hashlib.sha256(WEIGHTS_PATH.read_bytes()).hexdigest()
    if digest != WEIGHTS_SHA256:
        raise VisualFeatureError(
            "The cached ResNet50 weights do not match the verified ImageNet1K V1 checkpoint."
        )

    model = resnet50(weights=None)
    state = torch.load(WEIGHTS_PATH, map_location="cpu", weights_only=True)
    model.load_state_dict(state, strict=True)
    model.fc = torch.nn.Identity()
    model.eval()

    preprocess = transforms.Compose(
        [
            transforms.Resize(
                256,
                interpolation=InterpolationMode.BILINEAR,
                antialias=True,
            ),
            transforms.CenterCrop(224),
            transforms.ToTensor(),
            transforms.Normalize(
                mean=(0.485, 0.456, 0.406),
                std=(0.229, 0.224, 0.225),
            ),
        ]
    )
    return torch, model, preprocess


def extract_image_embeddings(images: Sequence[Image.Image]) -> np.ndarray:
    """Return L2-normalized 2048-d ImageNet ResNet50 pooled features."""
    if not images:
        return np.empty((0, FEATURE_DIMENSION), dtype=np.float32)

    torch, model, preprocess = _load_encoder()
    batch = torch.stack([preprocess(image.convert("RGB")) for image in images])
    with torch.inference_mode():
        features = model(batch).cpu().numpy().astype(np.float32, copy=False)

    norms = np.linalg.norm(features, axis=1, keepdims=True)
    if not np.isfinite(features).all() or np.any(norms <= 0):
        raise VisualFeatureError("The ResNet50 encoder returned invalid image features.")
    return features / norms


def extract_image_embedding(image: Image.Image) -> np.ndarray:
    """Encode one uploaded image with the same preprocessing used for catalog images."""
    return extract_image_embeddings([image])[0]


def _resolve_product_image(image_url: Any, image_root: Path) -> Path | None:
    if not isinstance(image_url, str) or not image_url.startswith("/hm-images/"):
        return None
    root = image_root.resolve()
    image_path = (root / image_url.removeprefix("/hm-images/")).resolve()
    try:
        image_path.relative_to(root)
    except ValueError:
        return None
    return image_path


def _catalog_image_entries(
    products: List[Dict[str, Any]],
    image_root: Path,
) -> Tuple[List[Dict[str, Any]], str]:
    entries = []
    fingerprint_rows = []
    for product in sorted(products, key=lambda item: str(item.get("id") or "")):
        product_id = str(product.get("id") or "")
        image_url = product.get("imageUrl", product.get("image_url", ""))
        image_path = _resolve_product_image(image_url, image_root)
        modified_ns = None
        file_size = None
        if image_path is not None:
            try:
                stat = image_path.stat()
                if image_path.is_file():
                    modified_ns = stat.st_mtime_ns
                    file_size = stat.st_size
                else:
                    image_path = None
            except OSError:
                image_path = None

        entry = {
            "product_id": product_id,
            "image_url": (
                image_url
                if image_path is not None and isinstance(image_url, str)
                else ""
            ),
            "image_path": image_path,
            "modified_ns": modified_ns,
            "file_size": file_size,
        }
        entries.append(entry)
        fingerprint_rows.append(
            {
                "product_id": entry["product_id"],
                "image_url": entry["image_url"],
                "modified_ns": modified_ns,
                "file_size": file_size,
            }
        )

    fingerprint_payload = {
        "image_root": str(image_root.resolve()),
        "cache_format_version": CACHE_FORMAT_VERSION,
        "encoder": ENCODER_ID,
        "encoder_version": ENCODER_VERSION,
        "weights_sha256": WEIGHTS_SHA256,
        "preprocessing": PREPROCESSING_ID,
        "preprocessing_config": PREPROCESSING_CONFIG,
        "embedding_dimension": FEATURE_DIMENSION,
        **_runtime_versions(),
        "products": fingerprint_rows,
    }
    fingerprint = hashlib.sha256(
        json.dumps(fingerprint_payload, sort_keys=True, separators=(",", ":")).encode("utf-8")
    ).hexdigest()
    return entries, fingerprint


def load_catalog_visual_embeddings(
    products: List[Dict[str, Any]],
    image_root: Path = DEFAULT_IMAGE_ROOT,
    cache_path: Path = DEFAULT_CACHE_PATH,
    db_path: Path = DEFAULT_DB_PATH,
) -> Dict[str, np.ndarray]:
    """Load a verified cache, rebuilding it once when the catalog or encoder has changed."""
    entries, fingerprint = _catalog_image_entries(products, image_root)
    with _catalog_cache_lock(cache_path):
        try:
            return _read_validated_catalog_cache(
                entries,
                fingerprint,
                image_root,
                cache_path,
            )
        except VisualFeatureError as cache_error:
            try:
                _build_catalog_visual_cache_unlocked(
                    db_path=db_path,
                    image_root=image_root,
                    cache_path=cache_path,
                    force=True,
                )
                return _read_validated_catalog_cache(
                    entries,
                    fingerprint,
                    image_root,
                    cache_path,
                )
            except (
                ImportError,
                OSError,
                RuntimeError,
                ValueError,
                sqlite3.Error,
                zipfile.BadZipFile,
            ) as rebuild_error:
                raise VisualFeatureError(
                    f"Catalog image embeddings are invalid ({cache_error}); "
                    f"automatic rebuild failed ({rebuild_error}). From backend_fastapi, "
                    "run `python visual_features.py --build-catalog-cache --force` "
                    "after checking the database, H&M image directory, and verified "
                    "ResNet50 weights."
                ) from rebuild_error


def _read_validated_catalog_cache(
    entries: List[Dict[str, Any]],
    fingerprint: str,
    image_root: Path,
    cache_path: Path,
) -> Dict[str, np.ndarray]:
    if not cache_path.is_file():
        raise VisualFeatureError(f"Catalog image embeddings are not built at {cache_path}.")

    try:
        with np.load(cache_path, allow_pickle=False) as cached:
            metadata = {
                key: str(cached[key].item())
                for key in (
                    "encoder_id",
                    "encoder_version",
                    "weights_sha256",
                    "preprocessing_id",
                    "preprocessing_config",
                    "torch_version",
                    "torchvision_version",
                    "feature_dtype",
                    "catalog_fingerprint",
                    "image_root",
                )
            }
            integer_metadata = {
                key: int(cached[key].item())
                for key in (
                    "cache_format_version",
                    "embedding_dimension",
                    "catalog_product_count",
                    "catalog_image_count",
                    "embedding_count",
                    "unreadable_image_count",
                )
            }
            product_ids = cached["product_ids"].astype(str)
            stored_features = cached["features"]
            feature_matrix = stored_features.astype(np.float32, copy=False)
    except (EOFError, OSError, ValueError, KeyError, zipfile.BadZipFile) as error:
        raise VisualFeatureError(f"Could not read catalog image embeddings: {error}") from error

    expected = {
        "encoder_id": ENCODER_ID,
        "encoder_version": ENCODER_VERSION,
        "weights_sha256": WEIGHTS_SHA256,
        "preprocessing_id": PREPROCESSING_ID,
        "preprocessing_config": json.dumps(
            PREPROCESSING_CONFIG, sort_keys=True, separators=(",", ":")
        ),
        "torch_version": _runtime_versions()["torch_version"],
        "torchvision_version": _runtime_versions()["torchvision_version"],
        "feature_dtype": "float32",
        "catalog_fingerprint": fingerprint,
        "image_root": str(image_root.resolve()),
    }
    if metadata != expected:
        raise VisualFeatureError(
            "Catalog image embeddings are stale or use a different encoder or configuration."
        )
    expected_integer_metadata = {
        "cache_format_version": CACHE_FORMAT_VERSION,
        "embedding_dimension": FEATURE_DIMENSION,
        "catalog_product_count": len(entries),
        "catalog_image_count": sum(entry["image_path"] is not None for entry in entries),
        "embedding_count": len(product_ids),
    }
    if any(
        integer_metadata[key] != value
        for key, value in expected_integer_metadata.items()
    ):
        raise VisualFeatureError("Catalog image embeddings have incomplete or inconsistent metadata.")
    if (
        stored_features.dtype != np.float32
        or feature_matrix.ndim != 2
        or feature_matrix.shape != (len(product_ids), FEATURE_DIMENSION)
        or len(set(product_ids.tolist())) != len(product_ids)
        or integer_metadata["unreadable_image_count"]
        != integer_metadata["catalog_image_count"] - len(product_ids)
        or integer_metadata["unreadable_image_count"] < 0
        or not set(product_ids).issubset(
            {
                entry["product_id"]
                for entry in entries
                if entry["image_path"] is not None
            }
        )
        or not np.isfinite(feature_matrix).all()
    ):
        raise VisualFeatureError("Catalog image embeddings have an invalid shape or values.")
    norms = np.linalg.norm(feature_matrix, axis=1)
    if not np.allclose(norms, 1.0, rtol=1e-4, atol=1e-4):
        raise VisualFeatureError("Catalog image embeddings are not L2-normalized.")

    return {
        str(product_id): feature_matrix[index]
        for index, product_id in enumerate(product_ids)
    }


def build_catalog_visual_cache(
    db_path: Path = DEFAULT_DB_PATH,
    image_root: Path = DEFAULT_IMAGE_ROOT,
    cache_path: Path = DEFAULT_CACHE_PATH,
    batch_size: int = 32,
    force: bool = False,
) -> Dict[str, int]:
    """Precompute image features once; this performs inference only and never trains a model."""
    with _catalog_cache_lock(cache_path):
        return _build_catalog_visual_cache_unlocked(
            db_path=db_path,
            image_root=image_root,
            cache_path=cache_path,
            batch_size=batch_size,
            force=force,
        )


def _build_catalog_visual_cache_unlocked(
    db_path: Path = DEFAULT_DB_PATH,
    image_root: Path = DEFAULT_IMAGE_ROOT,
    cache_path: Path = DEFAULT_CACHE_PATH,
    batch_size: int = 32,
    force: bool = False,
) -> Dict[str, int]:
    """Build and atomically replace the cache while the caller holds its lock."""
    if batch_size < 1:
        raise ValueError("batch_size must be positive")
    if cache_path.exists() and not force:
        raise FileExistsError(
            f"{cache_path} already exists; use --force only when intentionally rebuilding it."
        )

    with sqlite3.connect(str(db_path)) as connection:
        connection.row_factory = sqlite3.Row
        products = [dict(row) for row in connection.execute(
            "SELECT id, image_url FROM products"
        ).fetchall()]

    entries, fingerprint = _catalog_image_entries(products, image_root)
    images_seen = sum(entry["image_path"] is not None for entry in entries)
    if images_seen == 0:
        raise VisualFeatureError("No readable catalog image paths were found.")

    torch, model, preprocess = _load_encoder()
    product_ids: List[str] = []
    feature_batches: List[np.ndarray] = []
    pending_images: List[Image.Image] = []
    pending_ids: List[str] = []
    unreadable_images = 0

    def flush_batch() -> None:
        if not pending_images:
            return
        batch = torch.stack([preprocess(image) for image in pending_images])
        with torch.inference_mode():
            features = model(batch).cpu().numpy().astype(np.float32, copy=False)
        norms = np.linalg.norm(features, axis=1, keepdims=True)
        if not np.isfinite(features).all() or np.any(norms <= 0):
            raise VisualFeatureError("The ResNet50 encoder returned invalid catalog features.")
        feature_batches.append(features / norms)
        product_ids.extend(pending_ids)
        pending_images.clear()
        pending_ids.clear()

    for entry in entries:
        image_path = entry["image_path"]
        if image_path is None:
            continue
        try:
            with Image.open(image_path) as image:
                image.load()
                pending_images.append(image.convert("RGB"))
            pending_ids.append(entry["product_id"])
        except (OSError, UnidentifiedImageError):
            unreadable_images += 1
            continue
        if len(pending_images) >= batch_size:
            flush_batch()
    flush_batch()

    if not feature_batches:
        raise VisualFeatureError("No catalog image could be decoded by Pillow.")
    features = np.concatenate(feature_batches, axis=0)
    cache_path.parent.mkdir(parents=True, exist_ok=True)
    temporary_path: Path | None = None
    try:
        with tempfile.NamedTemporaryFile(
            mode="wb",
            dir=cache_path.parent,
            prefix=f"{cache_path.name}.",
            suffix=".tmp",
            delete=False,
        ) as temporary_file:
            temporary_path = Path(temporary_file.name)
            np.savez(
                temporary_file,
                **{
                    key: np.asarray(
                        json.dumps(value, sort_keys=True, separators=(",", ":"))
                        if isinstance(value, dict)
                        else value
                    )
                    for key, value in _cache_metadata(
                        fingerprint=fingerprint,
                        image_root=image_root,
                        catalog_product_count=len(products),
                        catalog_image_count=images_seen,
                        embedding_count=len(product_ids),
                        unreadable_image_count=unreadable_images,
                    ).items()
                },
                product_ids=np.asarray(product_ids, dtype=str),
                features=features,
            )
        if cache_path.exists() and not force:
            raise FileExistsError(
                f"{cache_path} was created concurrently; refusing to overwrite it."
            )
        os.replace(temporary_path, cache_path)
    finally:
        if temporary_path is not None and temporary_path.exists():
            temporary_path.unlink()

    return {
        "catalog_products": len(products),
        "images_found": images_seen,
        "embeddings_written": len(product_ids),
        "unreadable_images": unreadable_images,
        "feature_dimension": FEATURE_DIMENSION,
    }


if __name__ == "__main__":
    import argparse

    parser = argparse.ArgumentParser(
        description="Build a local ResNet50 ImageNet catalog feature cache (inference only)."
    )
    parser.add_argument(
        "--build-catalog-cache",
        action="store_true",
        help="Extract image embeddings from current catalog images.",
    )
    parser.add_argument(
        "--force",
        action="store_true",
        help="Replace only the generated ResNet50 catalog feature cache.",
    )
    parser.add_argument("--batch-size", type=int, default=32)
    args = parser.parse_args()
    if not args.build_catalog_cache:
        parser.error("Select --build-catalog-cache to run the offline feature extraction.")
    print(
        json.dumps(
            build_catalog_visual_cache(batch_size=args.batch_size, force=args.force),
            indent=2,
        )
    )
