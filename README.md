# Fashion Recommendation Under Cold-Start and Rapid Inventory Turnover

Existing capstone application with a React/Vite interface, an Express development server, and a FastAPI recommendation service. It uses the existing SQLite catalog and saved recommendation artifacts; running it does not require a dataset download or model retraining.

## Start locally (Windows)

Run each service in a separate PowerShell terminal.

**Terminal 1 — FastAPI** (start from `backend_fastapi` so its local modules resolve):

```powershell
Set-Location backend_fastapi
..\.venv\Scripts\python.exe -m uvicorn main:app --host 127.0.0.1 --port 8000 --reload
```

Swagger and OpenAPI are available at `http://127.0.0.1:8000/docs` and `http://127.0.0.1:8000/openapi.json`.

**Terminal 2 — web application and API proxy**, from the project root:

```powershell
npm run dev
```

Open the local URL printed by Vite/Express. Express listens on port 3000 and proxies `/api` requests to FastAPI on port 8000. If Node dependencies are not present, install them with `npm install`.

The backend uses `backend_fastapi\fashion_capstone.sqlite`. It looks for H&M transaction data in the adjacent `F:\h-and-m-personalized-fashion-recommendations` directory. To use another existing transaction CSV, set `FASHION_TRANSACTIONS_CSV` in Terminal 1 before starting FastAPI:

```powershell
$env:FASHION_TRANSACTIONS_CSV = 'F:\path\to\prepared_transactions.csv'
```

## Implemented recommendation behavior

- The default live recommendation path uses the saved H&M TF-IDF item matrix when the seed article is represented; otherwise it uses catalog-metadata TF-IDF.
- `content_metadata` explicitly uses the catalog-metadata TF-IDF fallback.
- Collaborative filtering uses transaction-backed binary item-item cosine and reports insufficient data when the seed cannot be scored.
- The cold-start comparison holds out all interactions for the selected item and shows metadata TF-IDF, training-interaction popularity, and item-item collaborative filtering. Scores are method-specific and are not comparative ranking metrics.
- Inventory filtering uses the catalog's `in_stock` and `stock_count` fields. The dataset does not provide live inventory.
- `/api/visual-search/image` analyzes uploaded JPEG, PNG, or WebP pixels and ranks catalog photos by a coarse global HSV color-histogram cosine score. It is a color-palette baseline, not a fashion encoder or semantic image model. `/api/visual-search` remains an explicitly separate manual attribute heuristic.
- Catalog history counts use the larger of the stored count and the observed count in the configured transaction file. This corrects stale zeroes without writing to SQLite; a missing history value remains unknown rather than being treated as zero.

## Known limitations

- The catalog's learned visual-feature columns are empty. Visual-only recommendation is reported as unavailable rather than reusing TF-IDF or synthetic vectors. Image search is limited to global color histograms; it does not recognize garment type, shape, or style.
- Three catalog rows were stored with zero history, but all three article IDs appear in the configured prepared transaction file (23, 132, and 100 rows respectively). The API now reports those items as interacted-with without changing the database. A simulated item holdout remains the defensible way to evaluate cold-start behavior with this catalog.
- `backend_fastapi\train.py` trains a PyTorch encoder on synthetic triplets. That checkpoint is not loaded by the live recommender and is not a trained multimodal result.
- Selected-item comparison and offline evaluation require the real transaction CSV. No ranking score is fabricated when transaction data is unavailable.
- Loading the saved scikit-learn vectorizer currently emits a version warning (artifact created with scikit-learn 1.6.1; current environment uses 1.9.1). It loads in the current environment, but should be regenerated in a pinned compatible environment before relying on it for a final research submission.
- If FastAPI is offline, Express can serve its catalog fallback, but recommendation and catalog-write operations report unavailable rather than use synthetic scores or write through an incompatible SQLite schema.

## Checks

From the project root:

```powershell
Set-Location backend_fastapi
..\.venv\Scripts\python.exe -m unittest test_catalog_filters test_item_cold_start_evaluation -v
Set-Location ..
npm run lint
npm run build
```
