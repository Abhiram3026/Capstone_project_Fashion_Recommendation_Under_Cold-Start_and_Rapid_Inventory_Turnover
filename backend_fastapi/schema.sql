-- SQLite Schema for Fashion Recommendation Under Cold-Start & Rapid Turnover
CREATE TABLE IF NOT EXISTS products (
    id TEXT PRIMARY KEY,
    article_id TEXT UNIQUE,
    name TEXT NOT NULL,
    category TEXT NOT NULL,
    sub_category TEXT,
    price REAL NOT NULL,
    image_url TEXT NOT NULL,
    color TEXT NOT NULL,
    color_hex TEXT NOT NULL,
    color_palette TEXT, -- JSON array of hex colors
    fabric TEXT NOT NULL,
    style TEXT NOT NULL,
    season TEXT NOT NULL,
    gender TEXT NOT NULL,
    sales_history_count INTEGER DEFAULT 0, -- 0 indicates Cold-Start item
    in_stock INTEGER DEFAULT 1, -- 1: available, 0: out of stock
    stock_count INTEGER DEFAULT 10,
    description TEXT,
    created_at TEXT NOT NULL,
    tags TEXT, -- JSON array
    visual_vector BLOB,
    metadata_vector BLOB,
    multimodal_vector BLOB
);

CREATE TABLE IF NOT EXISTS inventory_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    product_id TEXT NOT NULL,
    change_type TEXT NOT NULL, -- 'STOCK_DEPLETED', 'RESTOCKED', 'SALES_RECORDED'
    previous_count INTEGER,
    new_count INTEGER,
    logged_at TEXT NOT NULL,
    FOREIGN KEY(product_id) REFERENCES products(id)
);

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
);

CREATE TABLE IF NOT EXISTS item_cold_start_evaluation_runs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    evaluated_at TEXT NOT NULL,
    random_seed INTEGER NOT NULL,
    holdout_fraction REAL NOT NULL,
    query_count INTEGER NOT NULL,
    test_interaction_count INTEGER NOT NULL,
    results_json TEXT NOT NULL
);
