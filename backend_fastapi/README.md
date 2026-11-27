# Fashion Recommendation Under Cold-Start and Rapid Inventory Turnover
**BTech Capstone Academic Project & Faculty Evaluation Manual**

---

## 1. Research Problem & Theoretical Motivation

Rapid item turnover can leave interaction-based recommenders without useful history for newly introduced items. This capstone studies whether catalog content can provide useful recommendations in a simulated item cold-start setting. The 3,377-item live catalog has historical sales; the evaluation below hides selected items' interactions only in an isolated experiment and does not relabel or change that history.

### Active Methods and Research Limitations
The default recommendation request uses the saved H&M TF-IDF item artifact when
available and otherwise uses catalog-metadata TF-IDF. An optional
`visual_metadata_late_fusion` method combines ImageNet ResNet50 image features
with metadata TF-IDF using the documented equal-weighted mean of their separate
cosine similarities. This is late fusion across two feature spaces, not a
learned shared space or a fashion-trained encoder.

`train.py` uses random synthetic visual/metadata tensors and random category
labels. Its prototype checkpoint is not valid fashion-recommendation evidence,
is not loaded by the live recommender, and is not used in evaluation. The
ResNet50 alternative uses a locally cached ImageNet1K V1 checkpoint; it is a
generic visual baseline, not a fine-tuned fashion model.

### Mathematical Formulation
For an item query $q$ and candidate $c$:
$$\text{Sim}(q, c) = \frac{z_q \cdot z_c}{\|z_q\|_2 \|z_c\|_2}$$

Turnover-Gated Scoring with $\epsilon$-Cold-Start Exploration:
$$\hat{S}(q, c) = \text{Sim}(q, c) \cdot \mathbb{I}(\text{Stock}_c > 0) \cdot \left[1 + \beta \cdot \exp\left(-\frac{\text{Sales}_c}{\tau}\right)\right]$$
For the optional late-fusion baseline, the live similarity is
$$S(q,c)=0.5\,\text{cos}(v_q,v_c)+0.5\,\text{cos}(m_q,m_c)$$
where `v` is an L2-normalized 2048-dimensional ImageNet ResNet50 feature and
`m` is catalog-metadata TF-IDF. If the seed image is unavailable, the method
explicitly falls back to metadata-only scoring. Unavailable candidates are
excluded when stock filtering is enabled. The turnover-gated equation above
remains a research proposal, not an active policy.

### Implemented Recommender
The default application recommender uses the saved H&M TF-IDF item artifact
when its required files are present and the seed article is represented.
Otherwise, it uses a catalog-metadata TF-IDF fallback built from product name,
category, fabric, style, color, and tags. The optional visual-metadata method
uses the cached ImageNet ResNet50 features and late-fuses their cosine scores
with metadata TF-IDF; it does not use the synthetic PyTorch projection model.

The saved TF-IDF matrix currently contains all 3,377 catalog article IDs and
can score catalog items without interaction history. Loading its serialized
vectorizer emits a scikit-learn version warning in the current environment
(artifact 1.6.1, runtime 1.9.1); item cold-start evaluation bypasses this
interaction-era matrix and refits metadata TF-IDF over catalog text.

The configured prepared transaction file contains interactions for all 3,377 catalog article IDs. Three SQLite rows had stale stored zero counts; the API reports the larger of each stored count and the observed configured-file count without modifying the database. Missing history remains unknown and is not treated as a zero-interaction item.

The storefront's image search at `POST /api/visual-search/image` validates and
decodes JPEG, PNG, and WebP uploads, then compares the query and catalog images
using the same ImageNet ResNet50 representation. It is not fashion-fine-tuned,
does not produce calibrated confidence, and does not guarantee garment
recognition. The API also retains its explicitly named HSV color-histogram
baseline (`method: "hsv_color_histogram"`) and the separate manual
`POST /api/visual-search` attribute heuristic.

The ResNet50 catalog cache is stored at
`backend_fastapi/fashion_model/resnet50_imagenet_v1_embeddings.npz`. Its
versioned metadata records the verified checkpoint, PyTorch/torchvision
versions, preprocessing configuration, feature format, catalog fingerprint,
and image/embedding counts. Image search validates this metadata and the
current catalog before use. A missing, stale, or damaged cache is rebuilt
automatically from the configured local H&M image directory; a cross-process
lock prevents concurrent API workers from doing the same rebuild. If automatic
rebuilding cannot complete, the API returns a diagnostic with the manual
command:

```powershell
python visual_features.py --build-catalog-cache --force
```

Only records with local `/hm-images/` files are embedded. The builder does not
download external images or replace the catalog.

---

## 2. Academic System Architecture

```
                      ┌───────────────────────────┐
                      │    User / Faculty Web UI  │
                      │  (React 19 + TypeScript)  │
                      └─────────────┬─────────────┘
                                    │ HTTP / REST
                      ┌─────────────▼─────────────┐
                      │   Full-Stack Server Node  │
                      │   (Port 3000 Ingress)     │
                      └──────┬─────────────┬──────┘
                             │             │
              ┌──────────────┴─────┐ ┌─────┴───────────────┐
              │ SQLite Database    │ │ Gemini AI Service   │
              │ (sql.js / schema)  │ │ (Attribute / Explain│
              └────────────────────┘ └─────────────────────┘
                             │
              ┌──────────────▼────────────────────────────┐
              │ Python FastAPI Recommender Service        │
              │ (H&M TF-IDF / metadata / ImageNet fusion) │
              └───────────────────────────────────────────┘
```

---

## 3. Local Setup & Execution Guide for Faculty

### Step 1: Navigate to the backend directory
```powershell
Set-Location backend_fastapi
```

The current project uses the virtual environment at the project root. Start FastAPI with:
```powershell
..\.venv\Scripts\python.exe -m uvicorn main:app --host 127.0.0.1 --port 8000 --reload
```

If you have created a separate environment, install `requirements.txt` into it and run:
```powershell
python -m uvicorn main:app --host 127.0.0.1 --port 8000 --reload
```
Interactive Swagger API documentation will be available at:
`http://127.0.0.1:8000/docs`

### Cold-start classroom demonstration
On the Cold-Start Demo screen, enable **Demo scenario** to apply a reversible,
deterministic overlay to up to 24 existing products with local images and
complete catalog metadata. The overlay only changes fields in the API response:
real interaction counts, product details, SQLite rows, and transaction files
remain unchanged. Demo interaction count (zero) and real history are shown
separately. Selecting one of these items routes recommendations through the
ImageNet ResNet50 plus metadata late-fusion baseline; stock filtering remains
enabled by default. This is not the synthetic PyTorch prototype or a
fashion-trained model.

Disable the toggle to remove the overlay and return to the original catalog
view; refreshing the page also starts with the demo disabled. To change the
default pool size, set `FASHION_DEMO_COLD_START_COUNT` to an integer from 0 to
100 in the backend environment before startup (default: 24). The selected IDs
are deterministic for a given catalog and scenario version. The selected-item
transaction holdout and saved multi-method evaluation remain separate real
evaluation views; enabling the classroom overlay does not change their metrics.

### Step 4: Run Model Training & Offline Evaluation
```bash
# Synthetic architecture smoke test only; not a fashion-model training run
python train.py

# Build the deterministic visual cache (local ImageNet weights; inference only)
python visual_features.py --build-catalog-cache

# Run a small reproducible comparison and write a new report without modifying SQLite
python evaluate.py --item-cold-start --max-queries 10 --output-json fashion_model\item_cold_start_comparison.json
```

The feature cache contains only derived vectors and source fingerprints; it
does not replace existing model artifacts. The completed 3,377-image CPU
inference run took about 35 minutes on the current host; allow for a lengthy
first run. Subsequent serving requests reuse that cache.
The extractor refuses to download weights and fails clearly if the verified
local checkpoint is absent.

The evaluator prefers `prepared_transactions.csv` in the adjacent
`h-and-m-personalized-fashion-recommendations` data directory, then falls back
to `transactions_train.csv`. To use a different genuine transaction CSV, set
`FASHION_TRANSACTIONS_CSV` to its path before running either evaluation.

The item cold-start run uses a seeded random 20% item-group holdout (seed 42):
every catalog-matched interaction for each selected item is test-only. Training
popularity counts and customer seed items are derived only from the remaining
training interactions. Test targets with no training seed customer or no stock
are excluded from ranking queries. Metadata TF-IDF, popularity, item-item
collaborative filtering, and ImageNet ResNet50 plus metadata late fusion are
ranked against the same sampled queries and in-stock candidate catalog. The
late-fusion method uses the feature cache created above. The cold-start score
boost is disabled for this comparison. The run bypasses the saved interaction
matrix. By default results are not written to SQLite; `--output-json` saves a
separate report that the dashboard can read. SQLite persistence requires the
explicit `--persist` option. Original product history and transaction CSV are
not updated.

Ranking metrics are macro-averaged over sampled eligible customers (up to 200,
deterministically ordered by SHA-256 of customer ID). Each customer's latest
training interaction is the seed; distinct in-stock held-out items purchased by
that customer are binary relevant targets. Precision@K divides hits by fixed
K; Recall@10 divides hits by the number of relevant targets for that customer;
NDCG@10 uses binary relevance and ideal DCG for that target count; MRR@10 is
the reciprocal rank of the first relevant result through position 10. Stock
filter compliance and cold-start recommendation coverage use all returned
recommendation slots as their denominator. The API dashboard exposes per-method metrics from the report; the item split,
held-out targets, available candidates, and random seed are recorded. The
evaluation returns an explicit unavailable/failed status instead of fabricating
results when required data or features are missing.

### Interactive Selected-Item Comparison
`POST /api/cold-start/compare` creates a read-only view for the selected
catalog item: every matching transaction interaction is removed from training,
and popularity for every catalog product is recomputed from the remaining
training interactions. The proposed panel uses the existing metadata
TF-IDF fallback only. The popularity baseline ranks catalog products by
training transaction counts. The collaborative-filtering baseline uses binary
item-item cosine co-occurrence between customers in those same training
interactions.
It does not call the content recommender as a fallback; a held-out seed returns
`unsupported_cold_start` because its training co-occurrence vector is empty.
Catalog stock filtering is applied to all three lists, and the selected item is
not returned as a recommendation.

This endpoint reports one selected-item case and the actual count of held-out
interactions. Ranking quality metrics are `not_applicable`: an item-to-item
comparison does not have an independent user/query target set, and the held-out
interactions only verify the item-history holdout. A score is a cosine value,
transaction count, or metadata similarity depending on the method; scores are
not directly comparable or calibrated match probabilities. The endpoint does
not modify product rows, sales history, or the transaction file.

---

## 4. API Endpoints Reference

| Method | Endpoint | Description |
|---|---|---|
| `GET` | `/api/products` | Retrieve catalog with stock and cold-start filters |
| `GET` | `/api/products/{id}` | Inspect item attributes and any stored representations |
| `POST` | `/api/recommendations` | Saved H&M TF-IDF, metadata fallback, ImageNet/metadata late fusion, or transaction-backed collaborative filtering |
| `POST` | `/api/cold-start/compare` | Read-only selected-item holdout comparing metadata, popularity, and item-item CF |
| `POST` | `/api/visual-search/image` | ImageNet ResNet50 visual search; HSV baseline remains selectable in the API |
| `POST` | `/api/visual-search` | Explicit manual color/category/style attribute heuristic |
| `PATCH` | `/api/inventory/{id}` | Update the catalog's demo inventory fields |
| `GET` | `/api/model/metrics` | Return persisted evaluation results or an explicit not-evaluated status |

---

## 5. Verification & Academic Integrity
- The simulated split does not alter the original transaction file, live product catalog, or stored sales-history values.
- Held-out item interactions do not contribute to popularity counts or customer seeds. Metadata and visual metadata scores use catalog content available at inference.
- The selected-item comparison displays algorithm-specific scores, not shared ranking metrics; its single selected item has no independent user-query target set.
- The H&M saved interaction-era matrix and synthetic PyTorch projection checkpoint are not used to produce item cold-start metrics. The optional visual method uses fixed pretrained ImageNet features, not fashion-trained weights.
- Ranking metrics compare methods on the same split and candidate pool; method-specific similarity scores are not presented as ranking metrics or calibrated confidence.
- Evaluation metrics appear only after a non-empty run passes the stock-filter and split integrity checks.
