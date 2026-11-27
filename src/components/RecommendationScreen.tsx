import React, { useState, useEffect } from 'react';
import { Product, RecommendationResult } from '../types';
import { SafeImage } from './SafeImage';
import { 
  Sparkles, 
  HelpCircle, 
  Heart, 
  ChevronRight, 
  RefreshCw, 
  Zap, 
  Check, 
  X,
  SlidersHorizontal,
  Flame,
  ArrowRight
} from 'lucide-react';

interface RecommendationScreenProps {
  products: Product[];
  initialSeed?: Product;
  demoModeEnabled: boolean;
  onSelectProduct: (p: Product) => void;
  wishlistIds: Set<string>;
  onToggleWishlist: (p: Product) => void;
}

interface RecommendationApiEntry {
  product?: Product;
  similarityScore?: number;
  similarity_score?: number;
  visualSimilarity?: number;
  metadataSimilarity?: number;
  recommendationMethod?: string;
  method_used?: string;
  isColdStartBoosted?: boolean;
  is_cold_start_boosted?: boolean;
  matchReasons?: string[];
}

interface RecommendationApiResponse {
  recommendations?: RecommendationApiEntry[];
  methodUsed?: string | null;
  status?: string;
  message?: string;
  reason?: string;
  detail?: string;
  error?: string;
}

export const RecommendationScreen: React.FC<RecommendationScreenProps> = ({
  products,
  initialSeed,
  demoModeEnabled,
  onSelectProduct,
  wishlistIds,
  onToggleWishlist,
}) => {
  const [seedProduct, setSeedProduct] = useState<Product>(initialSeed || products[0]);
  const [method, setMethod] = useState<
    | 'multimodal_fusion'
    | 'content_metadata'
    | 'visual_metadata_late_fusion'
    | 'visual_only'
    | 'collaborative_filtering'
  >('multimodal_fusion');
  const [coldStartBoost, setColdStartBoost] = useState<boolean>(true);
  const [excludeOutOfStock, setExcludeOutOfStock] = useState<boolean>(true);
  const [recommendations, setRecommendations] = useState<RecommendationResult[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [recommendationError, setRecommendationError] = useState<string | null>(null);
  const [methodUsed, setMethodUsed] = useState<string | null>(null);
  const [activeModalRec, setActiveModalRec] = useState<RecommendationResult | null>(null);
  const [geminiExplanation, setGeminiExplanation] = useState<string | null>(null);
  const [isExplaining, setIsExplaining] = useState<boolean>(false);

  useEffect(() => {
    if (initialSeed) {
      setSeedProduct(initialSeed);
    }
  }, [initialSeed]);

  useEffect(() => {
    if (seedProduct) {
      fetchRecommendations();
    }
  }, [seedProduct, method, coldStartBoost, excludeOutOfStock, demoModeEnabled]);

  const fetchRecommendations = async () => {
    if (!seedProduct) return;
    setIsLoading(true);
    setRecommendationError(null);
    setMethodUsed(null);
    try {
      const isDemoSeed = demoModeEnabled && Boolean(seedProduct.demoColdStart);
      const res = await fetch('/api/recommendations', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          seedProductId: seedProduct.id,
          method: isDemoSeed ? 'visual_metadata_late_fusion' : method,
          coldStartBoost,
          excludeOutOfStock,
          demoMode: demoModeEnabled,
          limit: 12,
        }),
      });
      const data: RecommendationApiResponse = await res.json();
      if (!res.ok) {
        throw new Error(data.detail || data.error || `Recommendation request failed (${res.status}).`);
      }

      const rawRecommendations = Array.isArray(data.recommendations)
        ? data.recommendations
        : [];
      const normalizedRecommendations = rawRecommendations.flatMap((entry) => {
        const score = entry.similarity_score ?? entry.similarityScore;
        if (!entry.product || typeof score !== 'number' || !Number.isFinite(score)) return [];

        return [{
          product: entry.product,
          similarityScore: score,
          visualSimilarity: entry.visualSimilarity,
          metadataSimilarity: entry.metadataSimilarity,
          recommendationMethod: String(
            entry.method_used ?? entry.recommendationMethod ?? data.methodUsed ?? method
          ),
          isColdStartBoosted: Boolean(
            entry.is_cold_start_boosted ?? entry.isColdStartBoosted
          ),
          matchReasons: Array.isArray(entry.matchReasons) ? entry.matchReasons : [],
        }];
      });

      setRecommendations(normalizedRecommendations);
      setMethodUsed(
        data.methodUsed ??
        normalizedRecommendations[0]?.recommendationMethod ??
        null
      );
      setRecommendationError(
        rawRecommendations.length > 0 && normalizedRecommendations.length === 0
          ? 'The recommendation service returned results without valid numeric scores.'
          : data.message ?? data.reason ?? null
      );
    } catch (err) {
      setRecommendations([]);
      setRecommendationError(
        err instanceof Error ? err.message : 'Failed to fetch recommendations.'
      );
    } finally {
      setIsLoading(false);
    }
  };

  const handleOpenWhyModal = async (rec: RecommendationResult) => {
    setActiveModalRec(rec);
    setGeminiExplanation(null);
    setIsExplaining(true);

    try {
      const res = await fetch('/api/gemini/explain', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          seedName: seedProduct.name,
          seedAttrs: `${seedProduct.color}, ${seedProduct.fabric}, ${seedProduct.category}`,
          recName: rec.product.name,
          recAttrs: `${rec.product.color}, ${rec.product.fabric}, ${rec.product.category}`,
          isColdStart: rec.product.salesHistoryCount === 0,
        }),
      });
      const data: { explanation?: string; detail?: string } = await res.json();
      if (!res.ok) {
        throw new Error(data.detail || `Explanation request failed (${res.status}).`);
      }
      setGeminiExplanation(
        data.explanation || 'A detailed model explanation is unavailable for this result.'
      );
    } catch (err) {
      setGeminiExplanation(
        err instanceof Error
          ? `${err.message} Catalog attributes are available on the product cards.`
          : 'A detailed recommendation explanation is unavailable.'
      );
    } finally {
      setIsExplaining(false);
    }
  };

  // Divide recommendations into the requested 3 sections
  const recommendedForYou = recommendations.slice(0, 12);
  const isDemoSeed = demoModeEnabled && Boolean(seedProduct?.demoColdStart);
  const similarStyles = recommendations.filter(r => r.product.category === seedProduct.category).slice(0, 4);
  const newArrivalRecs = recommendations.filter(r => r.product.salesHistoryCount === 0).slice(0, 4);

  return (
    <div className="space-y-16 max-w-7xl mx-auto pb-16">
      {/* Editorial Header & Style Seed Selector */}
      <div className="bg-[#141414] rounded-3xl p-6 sm:p-8 border border-[#303030] shadow-xs space-y-6">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          <div className="space-y-2 max-w-xl">
            <span className="text-[11px] uppercase tracking-[0.2em] font-sans text-[#C9AD82] font-semibold">
              Personalized Curation
            </span>
            <h1 className="font-editorial text-3xl sm:text-4xl font-bold text-[#F5F5F5] tracking-tight">
              Recommended For You
            </h1>
            <p className="text-xs sm:text-sm text-[#A3A3A3] font-sans leading-relaxed">
              The default path uses saved H&amp;M TF-IDF when available, with a catalog-metadata fallback. The ImageNet option is a pretrained visual baseline fused with metadata; it is not a fashion-trained model.
            </p>
            {isDemoSeed && (
              <div className="inline-flex items-start gap-2 rounded-xl border border-[#C9AD82]/30 bg-[#211D17] px-3 py-2.5 text-[11px] leading-5 text-[#E6C99A]">
                <Sparkles className="mt-0.5 h-4 w-4 shrink-0" />
                <span>
                  Simulated new arrival · demo interactions 0 · real history {seedProduct.realSalesHistoryCount ?? seedProduct.salesHistoryCount}. Running ImageNet ResNet50 + metadata late fusion.
                </span>
              </div>
            )}
          </div>

          {/* Active Style Anchor Seed Preview */}
          {seedProduct && (
            <div className="p-3.5 rounded-2xl bg-[#141414] border border-[#303030] flex items-center gap-4">
              <div className="w-14 h-18 rounded-xl overflow-hidden bg-[#1C1C1C] shrink-0">
                <SafeImage
                  src={seedProduct.imageUrl}
                  alt={seedProduct.name}
                  className="w-full h-full object-cover"
                />
              </div>
              <div className="space-y-1 text-left pr-2">
                <span className="text-[10px] uppercase font-mono tracking-wider text-[#8A8A8A] block">
                  Current Style Anchor:
                </span>
                <div className="font-editorial font-bold text-xs text-[#F5F5F5] line-clamp-1 max-w-[200px]">
                  {seedProduct.name}
                </div>
                <div className="text-[11px] font-mono text-[#C9AD82]">
                  ${seedProduct.price.toFixed(2)} &bull; {seedProduct.category}
                </div>
              </div>

              {/* Seed Switcher Dropdown */}
              <select
                value={seedProduct.id}
                onChange={(e) => {
                  const availableSeeds = demoModeEnabled
                    ? products.filter((product) => product.demoColdStart)
                    : products;
                  const found = availableSeeds.find(p => p.id === e.target.value);
                  if (found) setSeedProduct(found);
                }}
                className="text-xs p-2 rounded-xl bg-[#141414] border border-[#3A3A3A] text-[#E5E5E5] focus:outline-none focus:border-[#8C6D4F] cursor-pointer"
              >
                {(demoModeEnabled
                  ? products.filter((product) => product.demoColdStart)
                  : products
                ).map(p => (
                  <option key={p.id} value={p.id}>
                    Change: {p.name.substring(0, 22)}...
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>

        {/* Model Algorithm Switcher for Faculty Review */}
        <div className="pt-4 border-t border-[#303030] flex flex-wrap items-center justify-between gap-4 text-xs font-sans">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[#8A8A8A] font-medium mr-1">Algorithm:</span>
            <button
              onClick={() => setMethod('multimodal_fusion')}
              disabled={isDemoSeed}
              className={`px-3 py-1.5 rounded-full transition-colors cursor-pointer ${
                method === 'multimodal_fusion'
                  ? 'bg-[#0B0B0B] text-white font-semibold'
                  : 'bg-[#141414] text-[#A3A3A3] border border-[#303030] hover:bg-[#1C1C1C]'
              }`}
            >
              Saved H&amp;M TF-IDF / metadata
            </button>
            <button
              onClick={() => setMethod('visual_metadata_late_fusion')}
              disabled={isDemoSeed}
              className={`px-3 py-1.5 rounded-full transition-colors cursor-pointer ${
                method === 'visual_metadata_late_fusion'
                  ? 'bg-[#0B0B0B] text-white font-semibold'
                  : 'bg-[#141414] text-[#A3A3A3] border border-[#303030] hover:bg-[#1C1C1C]'
              }`}
              title="Equal-weighted late fusion of ImageNet ResNet50 visual features and metadata TF-IDF."
            >
              ImageNet vision + metadata
            </button>
            <button
              onClick={() => setMethod('content_metadata')}
              disabled={isDemoSeed}
              className={`px-3 py-1.5 rounded-full transition-colors cursor-pointer ${
                method === 'content_metadata'
                  ? 'bg-[#0B0B0B] text-white font-semibold'
                  : 'bg-[#141414] text-[#A3A3A3] border border-[#303030] hover:bg-[#1C1C1C]'
              }`}
            >
              Metadata Only
            </button>
            <button
              onClick={() => setMethod('visual_only')}
              disabled
              className={`px-3 py-1.5 rounded-full transition-colors cursor-pointer ${
                method === 'visual_only'
                  ? 'bg-[#0B0B0B] text-white font-semibold'
                  : 'bg-[#141414] text-[#A3A3A3] border border-[#303030] hover:bg-[#1C1C1C]'
              } disabled:cursor-not-allowed disabled:opacity-50`}
              title="Visual-only item recommendations are not enabled. Use the ImageNet vision + metadata baseline."
            >
              Visual Only (unavailable)
            </button>
            <button
              onClick={() => setMethod('collaborative_filtering')}
              disabled={isDemoSeed}
              className={`px-3 py-1.5 rounded-full transition-colors cursor-pointer ${
                method === 'collaborative_filtering'
                  ? 'bg-[#B71C1C] text-white font-semibold'
                  : 'bg-[#141414] text-[#B71C1C] border border-[#4A3030] hover:bg-[#1C1C1C]'
              }`}
              title="Demonstrates collaborative filtering baseline failing on cold-start products"
            >
              Collaborative Filtering
            </button>
          </div>

          <div className="flex items-center gap-4">
            <label className="flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={coldStartBoost}
                onChange={(e) => setColdStartBoost(e.target.checked)}
                className="w-3.5 h-3.5 accent-[#C9AD82] rounded"
              />
              <span className="text-[#E5E5E5]">Cold-Start &epsilon;-Boost</span>
            </label>

            <label className="flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={excludeOutOfStock}
                onChange={(e) => setExcludeOutOfStock(e.target.checked)}
                className="w-3.5 h-3.5 accent-[#C9AD82] rounded"
              />
              <span className="text-[#E5E5E5]">Exclude Depleted Stock</span>
            </label>
          </div>
        </div>
      </div>

      {isLoading ? (
        <div className="py-20 text-center space-y-3">
          <RefreshCw className="w-8 h-8 text-[#C9AD82] animate-spin mx-auto" />
          <p className="text-xs font-mono text-[#8A8A8A]">
            Loading recommendations from the current catalog...
          </p>
        </div>
      ) : recommendationError ? (
        <div role="alert" className="rounded-3xl border border-[#4A3030] bg-[#141414] px-6 py-10 text-center">
          <h2 className="font-editorial text-2xl font-semibold text-[#F5F5F5]">
            Recommendation method unavailable
          </h2>
          <p className="mx-auto mt-2 max-w-lg text-sm leading-6 text-[#FCA5A5]">
            {recommendationError}
          </p>
        </div>
      ) : recommendations.length === 0 ? (
        <div className="rounded-3xl border border-[#303030] bg-[#141414] px-6 py-16 text-center">
          <h2 className="font-editorial text-2xl font-semibold text-[#F5F5F5]">No recommendations returned</h2>
          <p className="mx-auto mt-2 max-w-md text-sm leading-6 text-[#A3A3A3]">
            Try another catalog piece or recommendation mode. Results depend on the current catalog and available saved artifacts.
          </p>
        </div>
      ) : (
        <>
          {/* SECTION 1: RECOMMENDED FOR YOU */}
          <section className="space-y-6">
            <div className="flex items-end justify-between border-b border-[#303030] pb-3">
              <div>
                <h2 className="font-editorial text-2xl sm:text-3xl font-bold text-[#F5F5F5]">
                  Recommended For You
                </h2>
                <p className="text-xs text-[#8A8A8A] mt-0.5">
                  Similar items returned for the selected piece.
                </p>
                {methodUsed && (
                  <p className="mt-1 text-xs text-[#C9AD82]">
                    Algorithm used: {methodUsed.replaceAll('_', ' ')}
                  </p>
                )}
              </div>
              <span className="text-xs font-mono text-[#C9AD82] font-semibold">
                Requested: {method.replaceAll('_', ' ')}
              </span>
            </div>

            <div className="fashion-scroll-row">
              {recommendedForYou.map((rec) => (
                <ProductRecCard
                  key={rec.product.id}
                  rec={rec}
                  onSelectProduct={onSelectProduct}
                  onWhyClick={() => handleOpenWhyModal(rec)}
                  isWishlisted={wishlistIds.has(rec.product.id)}
                  onToggleWishlist={() => onToggleWishlist(rec.product)}
                />
              ))}
            </div>
          </section>

          {/* SECTION 2: SIMILAR STYLES */}
          {similarStyles.length > 0 && (
            <section className="space-y-6">
              <div className="flex items-end justify-between border-b border-[#303030] pb-3">
                <div>
                  <h2 className="font-editorial text-2xl sm:text-3xl font-bold text-[#F5F5F5]">
                    Similar Styles
                  </h2>
                  <p className="text-xs text-[#8A8A8A] mt-0.5">
                    Complementary pieces matching the {seedProduct.category} category and tailored silhouette.
                  </p>
                </div>
                <span className="text-xs font-mono text-[#8A8A8A]">
                  Category: {seedProduct.category}
                </span>
              </div>

              <div className="fashion-scroll-row">
                {similarStyles.map((rec) => (
                  <ProductRecCard
                    key={rec.product.id}
                    rec={rec}
                    onSelectProduct={onSelectProduct}
                    onWhyClick={() => handleOpenWhyModal(rec)}
                    isWishlisted={wishlistIds.has(rec.product.id)}
                    onToggleWishlist={() => onToggleWishlist(rec.product)}
                  />
                ))}
              </div>
            </section>
          )}

          {/* SECTION 3: NEW ARRIVALS (COLD-START FOCUS) */}
          {newArrivalRecs.length > 0 && (
            <section className="space-y-6 bg-[#1C1C1C] -mx-4 sm:-mx-6 lg:-mx-8 px-4 sm:px-6 lg:px-8 py-12 rounded-3xl">
              <div className="max-w-7xl mx-auto space-y-6">
                <div className="flex items-end justify-between border-b border-[#303030] pb-3">
                  <div>
                    <div className="inline-flex items-center gap-1 text-[10px] font-mono uppercase tracking-wider text-[#C9AD82] font-bold">
                      <Zap className="w-3 h-3 text-[#C9AD82]" />
                      Items with No Transaction History
                    </div>
                    <h2 className="font-editorial text-2xl sm:text-3xl font-bold text-[#F5F5F5]">
                      Cold-Start Items in Recommendations
                    </h2>
                    <p className="text-xs text-[#A3A3A3] mt-0.5">
                      Catalog items with no recorded interactions in the configured data returned for this selection.
                    </p>
                  </div>
                </div>

                <div className="fashion-scroll-row">
                  {newArrivalRecs.map((rec) => (
                    <ProductRecCard
                      key={rec.product.id}
                      rec={rec}
                      onSelectProduct={onSelectProduct}
                      onWhyClick={() => handleOpenWhyModal(rec)}
                      isWishlisted={wishlistIds.has(rec.product.id)}
                      onToggleWishlist={() => onToggleWishlist(rec.product)}
                    />
                  ))}
                </div>
              </div>
            </section>
          )}
        </>
      )}

      {/* "Why this recommendation?" Modal / Drawer */}
      {activeModalRec && (
        <div className="fixed inset-0 z-50 bg-[#0B0B0B]/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-[#141414] rounded-3xl max-w-lg w-full p-6 sm:p-8 shadow-2xl border border-[#303030] space-y-5 animate-in fade-in zoom-in-95">
            <div className="flex items-center justify-between border-b border-[#303030] pb-3">
              <div className="flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-[#C9AD82]" />
                <h3 className="font-editorial text-lg font-bold text-[#F5F5F5]">
                  Why this recommendation?
                </h3>
              </div>
              <button
                onClick={() => setActiveModalRec(null)}
                className="p-1 rounded-full text-[#8A8A8A] hover:bg-[#1C1C1C] transition-colors cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-4 items-center bg-[#141414] p-3 rounded-2xl border border-[#303030]">
              <div className="flex items-center gap-2.5">
                <div className="w-10 h-12 rounded-lg overflow-hidden shrink-0 bg-[#1C1C1C]">
                  <SafeImage src={seedProduct.imageUrl} alt={seedProduct.name} />
                </div>
                <div className="text-[11px] leading-snug">
                  <span className="text-[9px] uppercase font-mono text-[#8A8A8A] block">Anchor:</span>
                  <span className="font-bold text-[#F5F5F5] line-clamp-1">{seedProduct.name}</span>
                </div>
              </div>

              <div className="flex items-center gap-2.5">
                <div className="w-10 h-12 rounded-lg overflow-hidden shrink-0 bg-[#1C1C1C]">
                  <SafeImage src={activeModalRec.product.imageUrl} alt={activeModalRec.product.name} />
                </div>
                <div className="text-[11px] leading-snug">
                  <span className="text-[9px] uppercase font-mono text-[#8A8A8A] block">Candidate:</span>
                  <span className="font-bold text-[#F5F5F5] line-clamp-1">{activeModalRec.product.name}</span>
                </div>
              </div>
            </div>

            {/* Ranking scores are similarities, not confidence estimates. */}
            <div className="grid grid-cols-3 gap-2 text-center text-xs font-mono">
              <div className="p-2.5 rounded-xl bg-[#1C1C1C] border border-[#303030]">
                <span className="text-[10px] text-[#8A8A8A] block">Ranking score</span>
                <span className="font-bold text-[#F5F5F5]">
                  {activeModalRec.similarityScore.toFixed(3)}
                </span>
              </div>
              <div className="p-2.5 rounded-xl bg-[#1C1C1C] border border-[#303030]">
                <span className="text-[10px] text-[#8A8A8A] block">Visual cosine</span>
                <span className="font-bold text-[#F5F5F5]">
                  {activeModalRec.visualSimilarity === undefined
                    ? 'Unavailable'
                    : activeModalRec.visualSimilarity.toFixed(3)}
                </span>
              </div>
              <div className="p-2.5 rounded-xl bg-[#1C1C1C] border border-[#303030]">
                <span className="text-[10px] text-[#8A8A8A] block">Metadata cosine</span>
                <span className="font-bold text-[#F5F5F5]">
                  {activeModalRec.metadataSimilarity === undefined
                    ? 'Unavailable'
                    : activeModalRec.metadataSimilarity.toFixed(3)}
                </span>
              </div>
            </div>

            {/* Grounded Explanation Text */}
            <div className="space-y-2">
              <span className="text-[11px] font-bold uppercase tracking-wider text-[#8A8A8A] block">
                Attribute & Semantic Explanation
              </span>
              <div className="p-4 rounded-2xl bg-[#141414] border border-[#303030] text-xs text-[#E5E5E5] leading-relaxed">
                {isExplaining ? (
                  <div className="flex items-center gap-2 text-[#C9AD82]">
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                    <span>Synthesizing aesthetic reasoning...</span>
                  </div>
                ) : (
                  <p>{geminiExplanation}</p>
                )}
              </div>
            </div>

            {/* Specific Match Drivers */}
            <div className="space-y-1 text-xs">
              <span className="text-[10px] font-mono uppercase text-[#8A8A8A]">Identified Affinity Drivers:</span>
              <ul className="list-disc pl-5 text-[11px] text-[#A3A3A3] space-y-0.5">
                {activeModalRec.matchReasons.map((reason, idx) => (
                  <li key={idx}>{reason}</li>
                ))}
                {activeModalRec.matchReasons.length === 0 && (
                  <li>Attribute-level explanation is unavailable for this recommendation response.</li>
                )}
                {activeModalRec.product.salesHistoryCount === 0 && (
                  <li className="text-[#C9AD82] font-semibold">
                    Surfaced for its zero recorded sales history.
                  </li>
                )}
              </ul>
            </div>

            <div className="pt-2 flex justify-end">
              <button
                onClick={() => {
                  onSelectProduct(activeModalRec.product);
                  setActiveModalRec(null);
                }}
                className="px-5 py-2.5 rounded-xl bg-[#0B0B0B] hover:bg-[#242424] text-white text-xs font-semibold transition-colors cursor-pointer"
              >
                Inspect Full Product
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

// Reusable Recommendation Product Card
interface ProductRecCardProps {
  rec: RecommendationResult;
  onSelectProduct: (p: Product) => void;
  onWhyClick: () => void;
  isWishlisted: boolean;
  onToggleWishlist: () => void;
}

const ProductRecCard: React.FC<ProductRecCardProps> = ({
  rec,
  onSelectProduct,
  onWhyClick,
  isWishlisted,
  onToggleWishlist,
}) => {
  const p = rec.product;
  const isColdStart = p.salesHistoryCount === 0;

  return (
    <article className="fashion-product-card group flex w-[72vw] max-w-[280px] shrink-0 flex-col justify-between overflow-hidden rounded-2xl">
      <div className="relative aspect-[4/5] overflow-hidden bg-[#1C1C1C]">
        <SafeImage
          src={p.imageUrl}
          alt={p.name}
          className="w-full h-full object-cover group-hover:scale-104 transition-transform duration-500"
        />

        {/* Badges */}
        <div className="absolute top-3 left-3 flex flex-col gap-1 items-start">
          <span className="px-2.5 py-1 rounded-full text-[10px] font-mono font-bold bg-[#0B0B0B] text-[#F5F5F5] shadow-xs flex items-center gap-1">
            <Sparkles className="w-3 h-3 text-[#C9AD82]" />
            Score {rec.similarityScore.toFixed(3)}
          </span>

          {isColdStart && (
            <span className="px-2 py-0.5 rounded-full text-[9px] font-mono font-bold bg-[#C9AD82] text-[#141414]">
              0 SALES
            </span>
          )}
        </div>

        {/* Wishlist Button */}
        <button
          onClick={onToggleWishlist}
          aria-label="Toggle Wishlist"
          className="absolute top-3 right-3 p-2 rounded-full bg-[#141414]/90 hover:bg-[#141414] text-[#E5E5E5] shadow-md transition-colors cursor-pointer"
        >
          <Heart
            className={`w-4 h-4 ${
              isWishlisted ? 'fill-[#8C6D4F] text-[#C9AD82]' : 'text-[#A3A3A3]'
            }`}
          />
        </button>

        <div
          className="absolute bottom-3 right-3 w-5 h-5 rounded-full border-2 border-white shadow-xs"
          style={{ backgroundColor: p.colorHex }}
          title={p.color}
        />
      </div>

      <div className="p-4 flex flex-col justify-between flex-1 space-y-3">
        <div>
          <div className="flex items-center justify-between text-[10px] font-mono text-[#8A8A8A]">
            <span>{p.category} &bull; {p.fabric}</span>
            <span>{p.color}</span>
          </div>

          <h3 className="font-editorial font-bold text-base text-[#F5F5F5] group-hover:text-[#C9AD82] transition-colors mt-0.5 line-clamp-1">
            {p.name}
          </h3>

          <div className="mt-1 flex items-baseline justify-between">
            <span className="font-mono text-base font-bold text-[#F5F5F5]">
              ${p.price.toFixed(2)}
            </span>
            <span className="text-[11px] font-mono text-[#2E7D32]">
              {p.inStock ? `In Stock (${p.stockCount})` : 'Sold Out'}
            </span>
          </div>
        </div>

        {/* Action Buttons */}
        <div className="pt-2 border-t border-[#303030] space-y-2">
          <button
            onClick={onWhyClick}
            className="w-full py-1.5 rounded-xl bg-[#141414] hover:bg-[#1C1C1C] border border-[#303030] text-[#C9AD82] text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
          >
            <HelpCircle className="w-3.5 h-3.5" />
            <span>Why this recommendation?</span>
          </button>

          <button
            onClick={() => onSelectProduct(p)}
            className="w-full py-2.5 rounded-xl bg-[#1C1C1C] hover:bg-[#0B0B0B] hover:text-white text-[#E5E5E5] text-xs font-semibold tracking-wide transition-colors cursor-pointer"
          >
            View Details
          </button>
        </div>
      </div>
    </article>
  );
};
