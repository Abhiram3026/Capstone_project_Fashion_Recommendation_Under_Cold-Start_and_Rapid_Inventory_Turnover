import React, { useState } from 'react';
import { Product, RecommendationResult } from '../types';
import { SafeImage } from './SafeImage';
import { 
  ArrowLeft, 
  Sparkles, 
  Cpu, 
  Layers, 
  CheckCircle2, 
  Heart, 
  ShoppingBag,
  Info,
  SlidersHorizontal,
  Zap,
  Check,
  Eye,
  RefreshCw,
  Share2
} from 'lucide-react';

interface ProductDetailScreenProps {
  product: Product;
  similarProducts: RecommendationResult[];
  onBack: () => void;
  onSelectProduct: (p: Product) => void;
  onUpdateStock: (id: string, inStock: boolean, count: number) => void;
  isWishlisted?: boolean;
  onToggleWishlist?: (p: Product) => void;
  onAddToCart?: (p: Product) => void;
}

export const ProductDetailScreen: React.FC<ProductDetailScreenProps> = ({
  product,
  similarProducts,
  onBack,
  onSelectProduct,
  onUpdateStock,
  isWishlisted = false,
  onToggleWishlist,
  onAddToCart,
}) => {
  const [activeVectorTab, setActiveVectorTab] = useState<'visual' | 'category_color' | 'multimodal'>('visual');
  const [isAddedToBag, setIsAddedToBag] = useState<boolean>(false);
  const [geminiExplanation, setGeminiExplanation] = useState<string | null>(null);
  const [isExplaining, setIsExplaining] = useState<boolean>(false);

  const isColdStart = product.salesHistoryCount === 0;
  const isDemoColdStart = Boolean(product.demoColdStart);
  const isOutOfStock = !product.inStock || product.stockCount <= 0;

  const handleAddBagClick = () => {
    if (isOutOfStock) return;
    if (onAddToCart) onAddToCart(product);
    setIsAddedToBag(true);
    setTimeout(() => setIsAddedToBag(false), 2500);
  };

  const handleAskGemini = async () => {
    setIsExplaining(true);
    try {
      const topSimilar = similarProducts[0];
      const res = await fetch('/api/gemini/explain', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          seedName: product.name,
          seedAttrs: `${product.color}, ${product.fabric}, ${product.category}`,
          recName: topSimilar ? topSimilar.product.name : 'Similar Tailored Piece',
          recAttrs: topSimilar ? `${topSimilar.product.color}, ${topSimilar.product.fabric}` : 'Complementary fabric',
          isColdStart: isColdStart,
        }),
      });
      const data = await res.json();
      setGeminiExplanation(data.explanation);
    } catch (err) {
      setGeminiExplanation(
        'The recommendation explanation is unavailable right now. You can still browse the similar pieces returned for this item.'
      );
    } finally {
      setIsExplaining(false);
    }
  };

  // Group recommendations into "Complete the Look" (different categories) and "Similar Styles" (same category)
  const completeTheLook = similarProducts
    .filter(r => r.product.category !== product.category)
    .slice(0, 3);
  const similarStyles = similarProducts
    .filter(r => r.product.category === product.category)
    .slice(0, 4);

  // Vector slices
  const visualVec = product.visualVector || [];
  const metadataVec = product.metadataVector || [];
  const fusedVec = product.multimodalVector || [];

  return (
    <div className="space-y-16 max-w-7xl mx-auto pb-16">
      {/* Top Breadcrumb & Actions */}
      <div className="flex items-center justify-between">
        <button
          onClick={onBack}
          className="inline-flex items-center gap-2 text-xs font-semibold text-[#A3A3A3] hover:text-[#F5F5F5] transition-colors cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Back to Collection</span>
        </button>

        <div className="flex items-center gap-3">
          {isDemoColdStart ? (
            <span className="px-3 py-1 rounded-full text-[10px] font-mono font-bold bg-[#211D17] text-[#E6C99A] flex items-center gap-1.5 shadow-2xs">
              <Sparkles className="w-3 h-3" />
              DEMO COLD-START · 0 SIMULATED INTERACTIONS
            </span>
          ) : isColdStart && (
            <span className="px-3 py-1 rounded-full text-[10px] font-mono font-bold bg-[#C9AD82] text-[#141414] flex items-center gap-1.5 shadow-2xs">
              <Sparkles className="w-3 h-3 text-[#F5F5F5]" />
              NO RECORDED TRANSACTION HISTORY
            </span>
          )}
          <span className={`px-3 py-1 rounded-full text-[10px] font-mono font-semibold ${
            isOutOfStock ? 'bg-[#1C1C1C] text-[#D32F2F]' : 'bg-[#1C1C1C] text-[#2E7D32]'
          }`}>
            {isOutOfStock ? 'OUT OF STOCK' : `IN STOCK (${product.stockCount} UNITS)`}
          </span>
        </div>
      </div>

      {/* Main Product Showcase (Editorial Split) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 items-start">
        {/* Left Column: High-Resolution Visual Gallery */}
        <div className="lg:col-span-6 space-y-4">
          <div className="relative aspect-[4/5] rounded-3xl overflow-hidden bg-[#1C1C1C] border border-[#303030] shadow-sm">
            <SafeImage
              src={product.imageUrl}
              alt={product.name}
              className="w-full h-full object-cover object-center"
            />
            <div className="absolute bottom-4 left-4 bg-[#141414]/90 backdrop-blur-xs text-[#E5E5E5] text-[10px] px-3 py-1 rounded-full font-mono border border-white/40 shadow-xs">
              SKU: {product.id}
            </div>
          </div>

          {/* Extracted Color Space & Harmonious Tones */}
          <div className="p-4 rounded-2xl bg-[#141414] border border-[#303030] shadow-2xs space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-[#F5F5F5]">Extracted Color Space</span>
              <span className="font-mono text-[#8A8A8A]">{product.color} &bull; {product.colorHex}</span>
            </div>
            <div className="flex items-center gap-2">
              <div
                className="w-8 h-8 rounded-xl border border-neutral-300 shadow-2xs shrink-0"
                style={{ backgroundColor: product.colorHex }}
                title={`Primary Hue: ${product.color}`}
              />
              <div className="flex items-center gap-1.5 flex-1">
                {(product.colorPalette || [product.colorHex, '#374151', '#D1D5DB']).map((hex, idx) => (
                  <div
                    key={idx}
                    className="h-8 flex-1 rounded-lg border border-[#303030] shadow-2xs"
                    style={{ backgroundColor: hex }}
                    title={`Harmonic latent tone: ${hex}`}
                  />
                ))}
              </div>
            </div>
          </div>
        </div>

        {/* Right Column: Garment Specs, Actions & Cold-Start Mechanics */}
        <div className="lg:col-span-6 space-y-8">
          <div>
            <span className="text-[11px] uppercase tracking-[0.2em] font-mono text-[#C9AD82] font-bold block">
              {product.category} &bull; {product.subCategory}
            </span>
            <h1 className="font-editorial text-3xl sm:text-5xl font-bold text-[#F5F5F5] mt-1 tracking-tight">
              {product.name}
            </h1>
            <div className="mt-3 flex items-baseline gap-4">
              <span className="font-mono text-2xl sm:text-3xl font-bold text-[#F5F5F5]">
                ${product.price.toFixed(2)}
              </span>
              <span className="text-xs font-mono text-[#8A8A8A]">
                Sales History: <strong className={isColdStart ? 'text-[#C9AD82]' : 'text-[#F5F5F5]'}>{product.salesHistoryCount < 0 ? 'Unavailable' : product.salesHistoryCount}</strong>
              </span>
            </div>
          </div>

          <p className="text-sm text-[#A3A3A3] leading-relaxed font-sans">
            {product.description}
          </p>

          {/* Primary Action Buttons */}
          <div className="flex flex-col sm:flex-row gap-3 pt-2">
            <button
              onClick={handleAddBagClick}
              disabled={isOutOfStock}
              className={`flex-1 py-4 px-6 rounded-2xl text-xs font-semibold uppercase tracking-wider transition-all flex items-center justify-center gap-2 cursor-pointer shadow-md ${
                isOutOfStock
                  ? 'bg-[#242424] text-[#737373] cursor-not-allowed'
                  : isAddedToBag
                  ? 'bg-[#2E7D32] text-white'
                  : 'bg-[#0B0B0B] hover:bg-[#242424] text-white'
              }`}
            >
              {isAddedToBag ? (
                <>
                  <Check className="w-4 h-4" />
                  <span>Added to Bag</span>
                </>
              ) : (
                <>
                  <ShoppingBag className="w-4 h-4" />
                  <span>{isOutOfStock ? 'Sold Out' : 'Add to Bag'}</span>
                </>
              )}
            </button>

            {onToggleWishlist && (
              <button
                onClick={() => onToggleWishlist(product)}
                className="py-4 px-6 rounded-2xl border border-[#303030] bg-[#141414] hover:bg-[#141414] text-xs font-semibold transition-all flex items-center justify-center gap-2 cursor-pointer"
              >
                <Heart
                  className={`w-4 h-4 ${
                    isWishlisted ? 'fill-[#8C6D4F] text-[#C9AD82]' : 'text-[#A3A3A3]'
                  }`}
                />
                <span>{isWishlisted ? 'Saved' : 'Save to Wishlist'}</span>
              </button>
            )}
          </div>

          {/* Garment Specifications Matrix */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 p-4 rounded-2xl bg-[#141414] border border-[#303030] text-xs">
            <div>
              <span className="text-[10px] font-mono uppercase text-[#8A8A8A] block">Fabric</span>
              <strong className="text-[#F5F5F5] font-semibold">{product.fabric}</strong>
            </div>
            <div>
              <span className="text-[10px] font-mono uppercase text-[#8A8A8A] block">Style</span>
              <strong className="text-[#F5F5F5] font-semibold">{product.style}</strong>
            </div>
            <div>
              <span className="text-[10px] font-mono uppercase text-[#8A8A8A] block">Season</span>
              <strong className="text-[#F5F5F5] font-semibold">{product.season}</strong>
            </div>
            <div>
              <span className="text-[10px] font-mono uppercase text-[#8A8A8A] block">Department</span>
              <strong className="text-[#F5F5F5] font-semibold">{product.gender}</strong>
            </div>
          </div>

          {/* Cold-Start Mechanics Explanation Box */}
          <div className="p-5 rounded-2xl bg-[#1C1C1C] border border-[#303030] space-y-2">
            <div className="flex items-center gap-2">
              <Info className="w-4 h-4 text-[#C9AD82]" />
              <span className="text-xs font-bold uppercase tracking-wider text-[#A3A3A3]">
                Cold-Start Discovery Mechanics
              </span>
            </div>
            <p className="text-xs text-[#A3A3A3] leading-relaxed">
              {product.salesHistoryCount < 0
                ? 'Sales history is unavailable for this item. The live recommendation path uses saved H&M TF-IDF and cosine-similarity artifacts with fallback logic.'
                : isColdStart
                ? `This item has no recorded sales in the catalog. The live recommendation path uses saved H&M TF-IDF and cosine-similarity artifacts with fallback logic; this does not imply that trained visual embeddings are available.`
                : `This item has ${product.salesHistoryCount} recorded sales in the catalog. Related items are returned by the active recommendation path and depend on the saved artifacts and fallback logic available.`}
            </p>
          </div>
        </div>
      </div>

      {/* INTERACTIVE FEATURE: MODEL FEATURE INSPECTOR */}
      <section className="bg-[#141414] rounded-3xl p-6 sm:p-10 border border-[#303030] shadow-xs space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-baseline justify-between gap-2 border-b border-[#303030] pb-4">
          <div>
            <div className="flex items-center gap-2">
              <Cpu className="w-4 h-4 text-[#C9AD82]" />
              <h2 className="font-editorial text-2xl sm:text-3xl font-bold text-[#F5F5F5]">
                Model Feature Inspector
              </h2>
            </div>
            <p className="text-xs text-[#8A8A8A] mt-1">
              Saved vector data is shown only when present in the product record. Catalog metadata remains available below.
            </p>
          </div>

          {/* Inspector Tabs */}
          <div className="flex items-center gap-1.5 p-1 bg-[#141414] rounded-xl border border-[#303030]">
            <button
              onClick={() => setActiveVectorTab('visual')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                activeVectorTab === 'visual'
                  ? 'bg-[#0B0B0B] text-white shadow-2xs'
                  : 'text-[#A3A3A3] hover:text-[#F5F5F5]'
              }`}
            >
              Saved Visual Features
            </button>
            <button
              onClick={() => setActiveVectorTab('category_color')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                activeVectorTab === 'category_color'
                  ? 'bg-[#0B0B0B] text-white shadow-2xs'
                  : 'text-[#A3A3A3] hover:text-[#F5F5F5]'
              }`}
            >
              Catalog Metadata
            </button>
            <button
              onClick={() => setActiveVectorTab('multimodal')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                activeVectorTab === 'multimodal'
                  ? 'bg-[#0B0B0B] text-white shadow-2xs'
                  : 'text-[#A3A3A3] hover:text-[#F5F5F5]'
              }`}
            >
              Saved Multimodal Features
            </button>
          </div>
        </div>

        {/* Tab 1: Visual Features */}
        {activeVectorTab === 'visual' && (
          <div className="space-y-4 animate-in fade-in">
            <div className="flex flex-wrap items-center justify-between text-xs font-mono text-[#8A8A8A] bg-[#141414] p-3 rounded-xl border border-[#303030]">
              <span>Saved visual features</span>
              <span>{visualVec.length ? `Dimensions: ${visualVec.length}` : 'No saved vector exposed'}</span>
            </div>

            {visualVec.length === 0 ? (
              <p className="rounded-xl border border-[#303030] bg-[#141414] px-4 py-5 text-sm text-[#A3A3A3]">
                No saved visual feature vector is available for this product.
              </p>
            ) : (
              <div className="grid grid-cols-8 sm:grid-cols-16 gap-1.5 font-mono text-[10px]">
                {visualVec.slice(0, 32).map((val, idx) => (
                  <div
                    key={idx}
                    className="p-1.5 rounded-lg text-center border transition-all"
                    style={{
                      backgroundColor: `rgba(140, 109, 79, ${Math.max(0.1, Math.min(0.9, Math.abs(val)))})`,
                      color: Math.abs(val) > 0.5 ? '#FFFFFF' : '#141210',
                      borderColor: '#303030'
                    }}
                    title={`Dim ${idx}: ${val.toFixed(4)}`}
                  >
                    <span className="block text-[8px] opacity-70">d{idx}</span>
                    <span>{val.toFixed(2)}</span>
                  </div>
                ))}
              </div>
            )}
            <p className="text-[11px] text-[#8A8A8A] italic">
              Showing saved visual feature values from the product record.
            </p>
          </div>
        )}

        {/* Tab 2: Category & Color Features */}
        {activeVectorTab === 'category_color' && (
          <div className="space-y-4 animate-in fade-in">
            <div className="flex flex-wrap items-center justify-between text-xs font-mono text-[#8A8A8A] bg-[#141414] p-3 rounded-xl border border-[#303030]">
              <span>Catalog attributes</span>
              <span>{metadataVec.length ? `Saved feature dimensions: ${metadataVec.length}` : 'No saved metadata vector exposed'}</span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs font-mono">
              <div className="p-3 rounded-xl bg-[#141414] border border-[#303030]">
                <span className="text-[10px] text-[#8A8A8A] block">Category</span>
                <span className="font-bold text-[#F5F5F5]">{product.category}</span>
              </div>
              <div className="p-3 rounded-xl bg-[#141414] border border-[#303030]">
                <span className="text-[10px] text-[#8A8A8A] block">Fabric</span>
                <span className="font-bold text-[#F5F5F5]">{product.fabric}</span>
              </div>
              <div className="p-3 rounded-xl bg-[#141414] border border-[#303030]">
                <span className="text-[10px] text-[#8A8A8A] block">Hue Coordinates</span>
                <span className="font-bold text-[#F5F5F5]">{product.colorHex}</span>
              </div>
              <div className="p-3 rounded-xl bg-[#141414] border border-[#303030]">
                <span className="text-[10px] text-[#8A8A8A] block">Style</span>
                <span className="font-bold text-[#F5F5F5]">{product.style}</span>
              </div>
            </div>
          </div>
        )}

        {/* Tab 3: Multimodal Latent Vector */}
        {activeVectorTab === 'multimodal' && (
          <div className="space-y-4 animate-in fade-in">
            <div className="flex flex-wrap items-center justify-between text-xs font-mono text-[#8A8A8A] bg-[#141414] p-3 rounded-xl border border-[#303030]">
              <span>Saved multimodal representation</span>
              <span>{fusedVec.length ? `Dimensions: ${fusedVec.length}` : 'Not available in this product record'}</span>
            </div>

            {fusedVec.length === 0 ? (
              <p className="rounded-xl border border-[#303030] bg-[#141414] px-4 py-5 text-sm text-[#A3A3A3]">
                No saved multimodal feature vector is available for this product.
              </p>
            ) : (
              <div className="grid grid-cols-6 sm:grid-cols-12 gap-1.5 font-mono text-[10px]">
                {fusedVec.slice(0, 24).map((val, idx) => (
                  <div
                    key={idx}
                    className="p-1.5 rounded-lg border border-[#303030] bg-[#141414] text-center text-[#F5F5F5]"
                    title={`Fused Dim ${idx}: ${val.toFixed(4)}`}
                  >
                    <span className="block text-[8px] text-[#8A8A8A]">f{idx}</span>
                    <span className="font-bold">{val.toFixed(2)}</span>
                  </div>
                ))}
              </div>
            )}

          </div>
        )}
      </section>

      {/* RECOMMENDATION SECTION 1: COMPLETE THE LOOK (COMPLEMENTARY PIECES) */}
      {completeTheLook.length > 0 && (
        <section className="space-y-6">
          <div className="flex items-end justify-between border-b border-[#303030] pb-3">
            <div>
              <span className="text-[10px] uppercase font-mono tracking-widest text-[#C9AD82] font-bold">
                Outfit Cohesion
              </span>
              <h2 className="font-editorial text-2xl sm:text-3xl font-bold text-[#F5F5F5]">
                Complete the Look
              </h2>
            </div>
            <span className="text-xs font-mono text-[#8A8A8A]">
              Cross-Category Latent Pairing
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-6">
            {completeTheLook.map((rec) => (
              <article
                key={rec.product.id}
                className="group bg-[#141414] rounded-2xl overflow-hidden border border-[#303030] shadow-xs hover:shadow-lg transition-all flex flex-col justify-between"
              >
                <div className="relative aspect-[4/5] bg-[#1C1C1C] overflow-hidden">
                  <SafeImage
                    src={rec.product.imageUrl}
                    alt={rec.product.name}
                    className="w-full h-full object-cover group-hover:scale-104 transition-transform duration-500"
                  />
                  <div className="absolute top-3 left-3">
                    <span className="px-2.5 py-1 rounded-full text-[10px] font-mono font-bold bg-[#0B0B0B] text-[#F5F5F5] shadow-xs">
                      {(rec.similarityScore * 100).toFixed(1)}% Match
                    </span>
                  </div>
                </div>

                <div className="p-4 space-y-2">
                  <span className="text-[10px] font-mono uppercase text-[#8A8A8A]">
                    {rec.product.category} &bull; {rec.product.fabric}
                  </span>
                  <h3 className="font-editorial font-bold text-sm text-[#F5F5F5] line-clamp-1 group-hover:text-[#C9AD82] transition-colors">
                    {rec.product.name}
                  </h3>
                  <div className="font-mono text-xs font-bold text-[#F5F5F5]">
                    ${rec.product.price.toFixed(2)}
                  </div>
                  <button
                    onClick={() => onSelectProduct(rec.product)}
                    className="w-full mt-2 py-2 rounded-xl bg-[#141414] hover:bg-[#0B0B0B] hover:text-white border border-[#303030] text-xs font-semibold transition-colors cursor-pointer"
                  >
                    View Piece
                  </button>
                </div>
              </article>
            ))}
          </div>
        </section>
      )}

      {/* RECOMMENDATION SECTION 2: SIMILAR STYLES */}
      {similarStyles.length > 0 && (
        <section className="space-y-6">
          <div className="flex items-end justify-between border-b border-[#303030] pb-3">
            <div>
              <span className="text-[10px] uppercase font-mono tracking-widest text-[#C9AD82] font-bold">
                Aesthetic Neighbors
              </span>
              <h2 className="font-editorial text-2xl sm:text-3xl font-bold text-[#F5F5F5]">
                Similar Styles
              </h2>
            </div>
            <span className="text-xs font-mono text-[#8A8A8A]">
              Category: {product.category}
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
            {similarStyles.map((rec) => (
              <article
                key={rec.product.id}
                className="group bg-[#141414] rounded-2xl overflow-hidden border border-[#303030] shadow-xs hover:shadow-lg transition-all flex flex-col justify-between"
              >
                <div className="relative aspect-[4/5] bg-[#1C1C1C] overflow-hidden">
                  <SafeImage
                    src={rec.product.imageUrl}
                    alt={rec.product.name}
                    className="w-full h-full object-cover group-hover:scale-104 transition-transform duration-500"
                  />
                  <div className="absolute top-3 left-3">
                    <span className="px-2.5 py-1 rounded-full text-[10px] font-mono font-bold bg-[#0B0B0B] text-[#F5F5F5] shadow-xs">
                      {(rec.similarityScore * 100).toFixed(1)}% Match
                    </span>
                  </div>
                </div>

                <div className="p-4 space-y-2">
                  <span className="text-[10px] font-mono uppercase text-[#8A8A8A]">
                    {rec.product.fabric} &bull; {rec.product.color}
                  </span>
                  <h3 className="font-editorial font-bold text-sm text-[#F5F5F5] line-clamp-1 group-hover:text-[#C9AD82] transition-colors">
                    {rec.product.name}
                  </h3>
                  <div className="font-mono text-xs font-bold text-[#F5F5F5]">
                    ${rec.product.price.toFixed(2)}
                  </div>
                  <button
                    onClick={() => onSelectProduct(rec.product)}
                    className="w-full mt-2 py-2 rounded-xl bg-[#141414] hover:bg-[#0B0B0B] hover:text-white border border-[#303030] text-xs font-semibold transition-colors cursor-pointer"
                  >
                    View Piece
                  </button>
                </div>
              </article>
            ))}
          </div>
        </section>
      )}
    </div>
  );
};
