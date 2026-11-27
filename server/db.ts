import initSqlJs, { Database } from 'sql.js';
import fs from 'fs';
import path from 'path';
import { Product } from '../src/types';
import { initialProducts } from './catalogData';

let db: Database | null = null;
const FASTAPI_DB_PATH = path.join(process.cwd(), 'backend_fastapi', 'fashion_capstone.sqlite');
const ROOT_DB_PATH = path.join(process.cwd(), 'fashion_capstone.sqlite');
const DB_PATH = fs.existsSync(FASTAPI_DB_PATH) ? FASTAPI_DB_PATH : ROOT_DB_PATH;

function readSalesHistoryCount(value: unknown): number {
  if (typeof value !== 'number' && typeof value !== 'string') return -1;
  if (typeof value === 'string' && value.trim() === '') return -1;
  const count = Number(value);
  return Number.isFinite(count) && count >= 0 ? count : -1;
}

export async function getDb(): Promise<Database> {
  if (db) return db;

  const SQL = await initSqlJs();

  if (fs.existsSync(DB_PATH)) {
    try {
      const fileBuffer = fs.readFileSync(DB_PATH);
      db = new SQL.Database(fileBuffer);
      return db;
    } catch (err) {
      console.error('Could not open the existing SQLite database; refusing to replace it.', err);
      throw err;
    }
  }

  db = new SQL.Database();
  initializeSchema(db);
  seedInitialData(db);
  persistDb();

  return db;
}

export function persistDb() {
  if (!db) return;
  const data = db.export();
  const buffer = Buffer.from(data);
  fs.writeFileSync(DB_PATH, buffer);
}

function initializeSchema(database: Database) {
  database.run(`
    CREATE TABLE IF NOT EXISTS products (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      category TEXT NOT NULL,
      subCategory TEXT,
      price REAL NOT NULL,
      imageUrl TEXT NOT NULL,
      color TEXT NOT NULL,
      colorHex TEXT NOT NULL,
      colorPalette TEXT,
      fabric TEXT NOT NULL,
      style TEXT NOT NULL,
      season TEXT NOT NULL,
      gender TEXT NOT NULL,
      salesHistoryCount INTEGER DEFAULT 0,
      inStock INTEGER DEFAULT 1,
      stockCount INTEGER DEFAULT 10,
      description TEXT,
      createdAt TEXT,
      tags TEXT,
      visualVector TEXT,
      metadataVector TEXT,
      multimodalVector TEXT
    );

    CREATE TABLE IF NOT EXISTS model_runs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      evaluatedAt TEXT NOT NULL,
      precisionAt5 REAL,
      precisionAt10 REAL,
      recallAt10 REAL,
      ndcgAt10 REAL,
      mrr REAL,
      coldStartCoverageRate REAL,
      outOfStockFilterCompliance REAL,
      averageInferenceLatencyMs REAL,
      trainingEpochsCompleted INTEGER,
      currentLoss REAL,
      status TEXT
    );

    CREATE TABLE IF NOT EXISTS visual_searches (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      queriedAt TEXT NOT NULL,
      dominantColor TEXT,
      detectedCategory TEXT,
      resultsCount INTEGER
    );
  `);
}

function seedInitialData(database: Database) {
  const insertStmt = database.prepare(`
    INSERT INTO products (
      id, name, category, subCategory, price, imageUrl, color, colorHex, colorPalette,
      fabric, style, season, gender, salesHistoryCount, inStock, stockCount,
      description, createdAt, tags, visualVector, metadataVector, multimodalVector
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  for (const p of initialProducts) {
    insertStmt.run([
      p.id,
      p.name,
      p.category,
      p.subCategory,
      p.price,
      p.imageUrl,
      p.color,
      p.colorHex,
      JSON.stringify(p.colorPalette),
      p.fabric,
      p.style,
      p.season,
      p.gender,
      p.salesHistoryCount,
      p.inStock ? 1 : 0,
      p.stockCount,
      p.description,
      p.createdAt,
      JSON.stringify(p.tags),
      null,
      null,
      null,
    ]);
  }
  insertStmt.free();
}

export function getAllProductsFromDb(): Product[] {
  if (!db) throw new Error('Database not initialized');
  const stmt = db.prepare('SELECT * FROM products');
  const products: Product[] = [];

  while (stmt.step()) {
    const row = stmt.getAsObject();
    const salesHistory = readSalesHistoryCount(row.salesHistoryCount ?? row.sales_history_count);
    const colorHex = String(row.colorHex ?? row.color_hex ?? '#808080');
    const stockCount = Number(row.stockCount ?? row.stock_count ?? 0);

    products.push({
      id: String(row.id ?? ''),
      name: String(row.name ?? 'Untitled'),
      category: (row.category as any) || 'Tops',
      subCategory: String(row.subCategory ?? row.sub_category ?? ''),
      price: Number(row.price ?? 0),
      imageUrl: String(row.imageUrl ?? row.image_url ?? 'https://via.placeholder.com/400?text=Fashion'),
      color: String(row.color ?? 'Unknown'),
      colorHex: colorHex,
      colorPalette: row.colorPalette ? JSON.parse(String(row.colorPalette)) : (row.color_palette ? JSON.parse(String(row.color_palette)) : [colorHex]),
      fabric: String(row.fabric ?? 'Unknown'),
      style: String(row.style ?? 'Casual'),
      season: (row.season as any) || 'All-Season',
      gender: (row.gender as any) || 'Unisex',
      salesHistoryCount: salesHistory,
      inStock: Boolean(row.inStock ?? row.in_stock ?? true) && stockCount > 0,
      stockCount,
      description: String(row.description ?? ''),
      createdAt: String(row.createdAt ?? row.created_at ?? ''),
      isColdStart: salesHistory === 0,
      tags: row.tags ? (typeof row.tags === 'string' ? JSON.parse(row.tags) : row.tags) : [],
    });
  }
  stmt.free();
  return products;
}

export function getProductByIdFromDb(id: string): Product | null {
  if (!db) throw new Error('Database not initialized');
  const stmt = db.prepare('SELECT * FROM products WHERE id = ? OR article_id = ?');
  stmt.bind([id, id]);
  if (stmt.step()) {
    const row = stmt.getAsObject();
    stmt.free();
    const salesHistory = readSalesHistoryCount(row.salesHistoryCount ?? row.sales_history_count);
    const colorHex = String(row.colorHex ?? row.color_hex ?? '#808080');
    const stockCount = Number(row.stockCount ?? row.stock_count ?? 0);
    return {
      id: String(row.id ?? ''),
      name: String(row.name ?? 'Untitled'),
      category: (row.category as any) || 'Tops',
      subCategory: String(row.subCategory ?? row.sub_category ?? ''),
      price: Number(row.price ?? 0),
      imageUrl: String(row.imageUrl ?? row.image_url ?? 'https://via.placeholder.com/400?text=Fashion'),
      color: String(row.color ?? 'Unknown'),
      colorHex: colorHex,
      colorPalette: row.colorPalette ? JSON.parse(String(row.colorPalette)) : (row.color_palette ? JSON.parse(String(row.color_palette)) : [colorHex]),
      fabric: String(row.fabric ?? 'Unknown'),
      style: String(row.style ?? 'Casual'),
      season: (row.season as any) || 'All-Season',
      gender: (row.gender as any) || 'Unisex',
      salesHistoryCount: salesHistory,
      inStock: Boolean(row.inStock ?? row.in_stock ?? true) && stockCount > 0,
      stockCount,
      description: String(row.description ?? ''),
      createdAt: String(row.createdAt ?? row.created_at ?? ''),
      isColdStart: salesHistory === 0,
      tags: row.tags ? (typeof row.tags === 'string' ? JSON.parse(row.tags) : row.tags) : [],
    };
  }
  stmt.free();
  return null;
}

export function insertProductToDb(product: Product) {
  if (!db) throw new Error('Database not initialized');

  db.run(`
    INSERT INTO products (
      id, name, category, subCategory, price, imageUrl, color, colorHex, colorPalette,
      fabric, style, season, gender, salesHistoryCount, inStock, stockCount,
      description, createdAt, tags, visualVector, metadataVector, multimodalVector
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `, [
    product.id,
    product.name,
    product.category,
    product.subCategory,
    product.price,
    product.imageUrl,
    product.color,
    product.colorHex,
    JSON.stringify(product.colorPalette || [product.colorHex]),
    product.fabric,
    product.style,
    product.season,
    product.gender,
    product.salesHistoryCount,
    product.inStock ? 1 : 0,
    product.stockCount,
    product.description,
    product.createdAt,
    JSON.stringify(product.tags || []),
    null,
    null,
    null,
  ]);

  persistDb();
  return product;
}

export function updateProductStockInDb(id: string, inStock: boolean, stockCount: number) {
  if (!db) throw new Error('Database not initialized');
  db.run(
    'UPDATE products SET inStock = ?, stockCount = ? WHERE id = ?',
    [inStock ? 1 : 0, stockCount, id]
  );
  persistDb();
}

export function updateProductSalesInDb(id: string, salesHistoryCount: number) {
  if (!db) throw new Error('Database not initialized');
  db.run(
    'UPDATE products SET salesHistoryCount = ? WHERE id = ?',
    [salesHistoryCount, id]
  );
  persistDb();
}
