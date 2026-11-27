import express from 'express';
import path from 'path';
import { createServer as createViteServer } from 'vite';
import dotenv from 'dotenv';
import {
  getDb,
  getAllProductsFromDb,
  getProductByIdFromDb,
  insertProductToDb,
  updateProductStockInDb,
  updateProductSalesInDb
} from './server/db';
import {
  explainRecommendationWithGemini,
  extractFashionAttributesFromGemini
} from './server/geminiService';
import { Product } from './src/types';

dotenv.config();

async function startServer() {
  const app = express();
  const PORT = 3000;

  app.use(express.json({ limit: '10mb' }));

  // Initialize SQLite database
  await getDb();

  // Proxy API requests to FastAPI backend (127.0.0.1:8000)
  app.use('/api', async (req, res, next) => {
    if (req.path === '/health') return next();

    try {
      const fastApiUrl = `http://127.0.0.1:8000/api${req.url}`;
      const options: RequestInit = {
        method: req.method,
        headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
        body: ['POST', 'PUT', 'PATCH'].includes(req.method) ? JSON.stringify(req.body) : undefined
      };
      const response = await fetch(fastApiUrl, options);
      const data = await response.json();
      return res.status(response.status).json(data);
    } catch (error) {
      console.warn('FastAPI request failed; trying the local Express fallback.', error);
      res.locals.fastApiUnavailable = true;
    }
    next();
  });

  const requireFastApiForWrite: express.RequestHandler = (_req, res, next) => {
    if (res.locals.fastApiUnavailable) {
      return res.status(503).json({
        status: 'unavailable',
        error: 'FastAPI is unavailable; catalog changes were not applied.'
      });
    }
    next();
  };

  app.get('/api/health', (req, res) => {
    res.json({
      status: 'ok',
      service: 'Fashion Cold-Start Recommendation API',
      database: 'SQLite (sql.js persistent)',
      port: PORT,
      timestamp: new Date().toISOString()
    });
  });

  // 1. Products Catalog API
  app.get('/api/products', (req, res) => {
    try {
      const allProducts = getAllProductsFromDb();
      const { category, inStock, coldStartOnly, search } = req.query;

      let filtered = allProducts;
      if (category && category !== 'All') {
        filtered = filtered.filter(p => p.category === category);
      }
      if (inStock === 'true') {
        filtered = filtered.filter(p => p.inStock && p.stockCount > 0);
      }
      if (coldStartOnly === 'true') {
        filtered = filtered.filter(p => p.salesHistoryCount === 0);
      }
      if (search && typeof search === 'string') {
        const q = search.toLowerCase();
        filtered = filtered.filter(p =>
          p.name.toLowerCase().includes(q) ||
          p.fabric.toLowerCase().includes(q) ||
          p.style.toLowerCase().includes(q) ||
          p.color.toLowerCase().includes(q) ||
          p.tags.some(t => t.toLowerCase().includes(q))
        );
      }

      res.json({ products: filtered, total: filtered.length });
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  // 2. Product Details with Similar Items
  app.get('/api/products/:id', (req, res) => {
    try {
      const product = getProductByIdFromDb(req.params.id);
      if (!product) {
        return res.status(404).json({ error: 'Product not found' });
      }

      res.json({
        product,
        similarRecommendations: [],
        recommendationStatus: 'unavailable',
        message: 'FastAPI is offline; no local recommendation model is available.'
      });
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  // 3. Add New Product (0 Sales History = Cold-Start Test Item)
  app.post('/api/products', requireFastApiForWrite, (req, res) => {
    try {
      const body = req.body;
      const id = `fsh-${Date.now().toString().slice(-4)}`;
      const newProduct: Product = {
        id,
        name: body.name || 'Untitled Fashion Item',
        category: body.category || 'Tops',
        subCategory: body.subCategory || 'Casual',
        price: Number(body.price) || 99,
        imageUrl: body.imageUrl || 'https://images.unsplash.com/photo-1434389677669-e08b4cac3105?q=80&w=800&auto=format&fit=crop',
        color: body.color || 'Onyx Black',
        colorHex: body.colorHex || '#1E1E1E',
        colorPalette: body.colorPalette || [body.colorHex || '#1E1E1E'],
        fabric: body.fabric || 'Organic Cotton',
        style: body.style || 'Contemporary Minimalist',
        season: body.season || 'All-Season',
        gender: body.gender || 'Unisex',
        salesHistoryCount: 0, // COLD START ITEM: explicitly 0 sales
        inStock: true,
        stockCount: Number(body.stockCount) || 12,
        description: body.description || 'Newly added fashion product with zero historical purchase records.',
        createdAt: new Date().toISOString(),
        isColdStart: true,
        tags: Array.isArray(body.tags) ? body.tags : ['new-arrival', 'cold-start']
      };

      const created = insertProductToDb(newProduct);
      res.status(201).json({ product: created, message: 'Cold-start product created and indexed successfully' });
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  // 4. Update Inventory Stock (Rapid Inventory Turnover)
  app.patch('/api/products/:id/stock', requireFastApiForWrite, (req, res) => {
    try {
      const { inStock, stockCount } = req.body;
      const current = getProductByIdFromDb(req.params.id);
      if (!current) {
        return res.status(404).json({ error: 'Product not found' });
      }

      const updatedCount = stockCount !== undefined
        ? Number(stockCount)
        : inStock === false
          ? 0
          : current.stockCount;
      const updatedInStock = (inStock !== undefined ? Boolean(inStock) : updatedCount > 0) && updatedCount > 0;

      updateProductStockInDb(req.params.id, updatedInStock, updatedCount);
      res.json({ success: true, id: req.params.id, inStock: updatedInStock, stockCount: updatedCount });
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  // 5. Update/Reset Sales Count (Simulate Sales or Reset to 0 for Cold-Start)
  app.post('/api/products/:id/sales', requireFastApiForWrite, (req, res) => {
    try {
      const { salesHistoryCount } = req.body;
      const count = Number(salesHistoryCount) || 0;
      updateProductSalesInDb(req.params.id, count);
      res.json({ success: true, id: req.params.id, salesHistoryCount: count, isColdStart: count === 0 });
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  app.post('/api/cold-start/compare', (_req, res) => {
    res.status(503).json({
      status: 'unavailable',
      detail: 'A transaction-backed item holdout requires the FastAPI evaluation service; local fallback does not contain interaction data.'
    });
  });

  // 6. Recommendation Endpoint
  app.post('/api/recommendations', (req, res) => {
    if (req.body.method === 'collaborative_filtering') {
      return res.status(503).json({
        status: 'insufficient_interaction_data',
        methodUsed: 'binary_item_item_cosine',
        recommendations: [],
        message: 'The local Express fallback has no transaction matrix; start FastAPI to use transaction-backed recommendations.'
      });
    }
    return res.status(503).json({
      status: 'unavailable',
      error: 'FastAPI is unavailable; no local recommendation model is active.'
    });
  });

  // 7. Attribute-based search fallback
  app.post('/api/visual-search', (req, res) => {
    try {
      const { colorHex = '#263238', category = 'Outerwear', styleKeyword = 'Minimalist', excludeOutOfStock = true } = req.body;
      const allProducts = getAllProductsFromDb();
      const targetCategory = String(category).toLowerCase();
      const targetColor = String(colorHex).toLowerCase();
      const targetStyle = String(styleKeyword).toLowerCase();
      const results = allProducts
        .filter(product => !excludeOutOfStock || (product.inStock && product.stockCount > 0))
        .map(product => {
          const categoryMatch = Boolean(targetCategory) && (
            product.category.toLowerCase().includes(targetCategory) ||
            product.subCategory.toLowerCase().includes(targetCategory)
          );
          const colorMatch = Boolean(targetColor) && product.colorHex.toLowerCase() === targetColor;
          const styleMatch = Boolean(targetStyle) && product.style.toLowerCase().includes(targetStyle);
          const matchReasons = [];
          if (categoryMatch) matchReasons.push('Category matches the supplied query');
          if (colorMatch) matchReasons.push('Color code matches the supplied query');
          if (styleMatch) matchReasons.push('Style text matches the supplied query');
          const similarityScore =
            (categoryMatch ? 0.5 : 0) +
            (colorMatch ? 0.35 : 0) +
            (styleMatch ? 0.15 : 0);

          return {
            product,
            similarityScore,
            recommendationMethod: 'attribute_match_heuristic',
            isColdStartBoosted: false,
            matchReasons
          };
        })
        .sort((a, b) => b.similarityScore - a.similarityScore || a.product.id.localeCompare(b.product.id))
        .slice(0, 8);

      res.json({
        queryAttributes: {
          colorHex,
          category,
          styleKeyword
        },
        matches: results
      });
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  // 8. Gemini Attribute Extraction & Recommendation Explanation
  app.post('/api/gemini/explain', async (req, res) => {
    try {
      const { seedName, seedAttrs, recName, recAttrs, isColdStart } = req.body;
      const result = await explainRecommendationWithGemini(
        seedName || 'Trench Coat',
        seedAttrs || 'Camel Tan, Wool',
        recName || 'Pleated Trousers',
        recAttrs || 'Charcoal Slate, Wool',
        Boolean(isColdStart)
      );
      res.json(result);
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  app.post('/api/gemini/extract-attributes', async (req, res) => {
    try {
      const { description, imageBase64 } = req.body;
      const result = await extractFashionAttributesFromGemini(description || '', imageBase64);
      res.json(result);
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  // 9. Model Training & Evaluation Dashboard APIs
  app.get('/api/model/metrics', (req, res) => {
    try {
      res.json({
        metrics: {
          evaluatedAt: new Date().toISOString(),
          testSetSize: 0,
          precisionAt5: 0,
          precisionAt10: 0,
          recallAt10: 0,
          ndcgAt10: 0,
          mrr: 0,
          coldStartCoverageRate: 0,
          outOfStockFilterCompliance: 0,
          averageInferenceLatencyMs: 0,
          trainingEpochsCompleted: 0,
          currentLoss: 0,
          status: 'not_evaluated',
          evaluationNote: 'FastAPI evaluation results are unavailable. This local fallback does not compute or persist research metrics.'
        },
        itemColdStartEvaluation: null,
        lossTrajectory: [],
        architecture: {
          visualEncoder: 'Not evaluated',
          metadataEncoder: 'Not evaluated',
          fusionLayer: 'Not evaluated',
          lossFunction: 'Not evaluated',
          similarityMetric: 'Not evaluated'
        }
      });
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  app.post('/api/model/train-step', (_req, res) => {
    res.status(501).json({
      status: 'unavailable',
      error: 'Interactive training is not implemented. Use the documented offline training script.'
    });
  });

  // ----------------------------------------------------
  // Vite Middleware Integration
  // ----------------------------------------------------
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
