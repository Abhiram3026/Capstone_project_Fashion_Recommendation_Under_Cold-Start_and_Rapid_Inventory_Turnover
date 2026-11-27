export interface Product {
  id: string;
  name: string;
  category: 'Outerwear' | 'Dresses' | 'Tops' | 'Bottoms' | 'Footwear' | 'Accessories';
  frontendCategory?: 'Outerwear' | 'Dresses' | 'Tops' | 'Bottoms' | 'Footwear' | 'Accessories' | null;
  subCategory: string;
  price: number;
  imageUrl: string;
  color: string;
  colorHex: string;
  colorPalette: string[];
  fabric: string;
  style: string;
  season: 'Spring' | 'Summer' | 'Autumn' | 'Winter' | 'All-Season';
  gender: 'Women' | 'Men' | 'Unisex';
  salesHistoryCount: number; // -1 means the API did not provide sales history.
  inStock: boolean;
  stockCount: number;
  description: string;
  createdAt: string;
  isColdStart: boolean; // True for genuine zero-history items; demo state is separate.
  demoColdStart?: boolean;
  demoInteractionCount?: number | null;
  realSalesHistoryCount?: number | null;
  tags: string[];
  
  // Optional legacy per-product vectors; current visual features are stored in the backend cache.
  visualVector?: number[];      // 64-dim visual feature vector
  metadataVector?: number[];    // 32-dim categorical & textual feature vector
  multimodalVector?: number[];  // 96-dim fused multimodal embedding
}

export interface RecommendationResult {
  product: Product;
  similarityScore: number;
  visualSimilarity?: number;
  metadataSimilarity?: number;
  recommendationMethod: string;
  isColdStartBoosted: boolean;
  matchReasons: string[];
}

export interface ModelMetrics {
  evaluatedAt: string;
  testSetSize: number;
  precisionAt5: number;
  precisionAt10: number;
  recallAt10: number;
  ndcgAt10: number;
  mrr: number; // Mean Reciprocal Rank
  coldStartCoverageRate: number; // % of 0-sales items successfully recommended
  outOfStockFilterCompliance: number; // 100% compliance
  averageInferenceLatencyMs: number;
  trainingEpochsCompleted: number;
  currentLoss: number;
  status: 'trained' | 'evaluating' | 'fallback_ready' | 'not_evaluated';
  evaluationNote?: string;
}

export interface TrainingLogEntry {
  epoch: number;
  loss: number;
  valLoss: number;
  ndcg: number;
  timestamp: string;
}

export interface VisualSearchResult {
  queryAttributes: {
    colorHex?: string;
    category?: string;
    styleKeyword?: string;
  };
  matches: RecommendationResult[];
}

export type ActiveScreen = 
  | 'home'
  | 'shop'
  | 'catalog' 
  | 'product_details'
  | 'product_detail'
  | 'visual_search' 
  | 'for_you'
  | 'recommendations' 
  | 'new_arrivals'
  | 'cold_start_demo' 
  | 'inventory' 
  | 'model_dashboard' 
  | 'methodology';
