import React, { useEffect, useState } from 'react';
import { ActiveScreen, Product } from '../types';
import { SafeImage } from './SafeImage';
import { 
  ArrowRight, 
  Camera, 
  Sparkles, 
  Heart, 
  Eye,
} from 'lucide-react';

interface HomeScreenProps {
  products: Product[];
  onNavigate: (screen: ActiveScreen) => void;
  onSelectCategory: (category: string) => void;
  onSelectProduct: (p: Product) => void;
  wishlistIds: Set<string>;
  onToggleWishlist: (p: Product) => void;
  onQuickView: (p: Product) => void;
  demoModeEnabled: boolean;
  isLoadingProducts: boolean;
  onToggleDemoMode: (enabled: boolean) => void;
}

export const HomeScreen: React.FC<HomeScreenProps> = ({
  products,
  onNavigate,
  onSelectCategory,
  onSelectProduct,
  wishlistIds,
  onToggleWishlist,
  onQuickView,
  demoModeEnabled,
  isLoadingProducts,
  onToggleDemoMode,
}) => {
  const [recommendedProducts, setRecommendedProducts] = useState<Product[]>([]);
  const [recommendationMethod, setRecommendationMethod] = useState<string | null>(null);
  const [recommendationError, setRecommendationError] = useState<string | null>(null);
  const [isLoadingRecommendations, setIsLoadingRecommendations] = useState(false);
  const newArrivals = products
    .filter((product) => demoModeEnabled
      ? Boolean(product.demoColdStart)
      : product.salesHistoryCount === 0)
    .slice(0, 12);
  const recommendationSeed = products.find(
    (product) =>
      product.inStock &&
      product.stockCount > 0 &&
      !product.demoColdStart,
  ) ?? products.find((product) => product.inStock && product.stockCount > 0);
  const heroProduct =
    products.find((product) => product.inStock && !product.demoColdStart) ??
    products.find((product) => product.inStock) ??
    products[0];

  useEffect(() => {
    if (!recommendationSeed) {
      setRecommendedProducts([]);
      setRecommendationMethod(null);
      setRecommendationError(null);
      return;
    }

    let isCurrentRequest = true;
    setIsLoadingRecommendations(true);
    setRecommendationError(null);

    const fetchRecommendations = async () => {
      try {
        const response = await fetch('/api/recommendations', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            seedProductId: recommendationSeed.id,
            method: 'multimodal_fusion',
            coldStartBoost: true,
            excludeOutOfStock: true,
            demoMode: demoModeEnabled,
            limit: 4,
          }),
        });
        const data = await response.json() as {
          recommendations?: Array<{ product?: Product }>;
          methodUsed?: string | null;
          detail?: string;
          message?: string;
        };
        if (!response.ok) {
          throw new Error(data.detail || data.message || `Recommendations unavailable (${response.status}).`);
        }

        const recommendationItems = Array.isArray(data.recommendations)
          ? data.recommendations.flatMap((entry) => entry.product ? [entry.product] : [])
          : [];
        if (isCurrentRequest) {
          setRecommendedProducts(recommendationItems);
          setRecommendationMethod(data.methodUsed ?? null);
          setRecommendationError(
            recommendationItems.length === 0
              ? data.message || 'The recommendation API returned no eligible in-stock items.'
              : null,
          );
        }
      } catch (error) {
        if (isCurrentRequest) {
          setRecommendedProducts([]);
          setRecommendationMethod(null);
          setRecommendationError(
            error instanceof Error ? error.message : 'Recommendations are unavailable.',
          );
        }
      } finally {
        if (isCurrentRequest) setIsLoadingRecommendations(false);
      }
    };

    void fetchRecommendations();
    return () => {
      isCurrentRequest = false;
    };
  }, [recommendationSeed?.id, demoModeEnabled]);

  const categories = [
    'Outerwear',
    'Dresses',
    'Tops',
    'Bottoms',
    'Footwear',
    'Accessories',
  ].map((name) => ({
    name,
    product: products.find(
      (product) => product.frontendCategory === name && product.imageUrl,
    ),
    count: products.filter((product) => product.frontendCategory === name).length,
  }));

  return (
    <div className="space-y-20 pb-16 sm:space-y-28">
      <section className="relative isolate min-h-[560px] overflow-hidden rounded-3xl border border-[#303030] bg-[#141414] sm:min-h-[640px]">
        {heroProduct && (
          <SafeImage
            src={heroProduct.imageUrl}
            alt={heroProduct.name}
            className="absolute inset-0 h-full w-full object-cover object-center opacity-75"
            containerClassName="absolute inset-0"
          />
        )}
        <div className="absolute inset-0 bg-gradient-to-r from-[#0B0B0B]/95 via-[#0B0B0B]/65 to-[#0B0B0B]/10" />
        <div className="absolute inset-0 bg-gradient-to-t from-[#0B0B0B]/80 via-transparent to-[#0B0B0B]/15" />
        <div className="relative flex min-h-[560px] max-w-3xl flex-col justify-end px-6 py-12 sm:min-h-[640px] sm:px-12 sm:py-16 lg:px-16">
          <div className="mb-5 inline-flex w-fit items-center gap-2 rounded-full border border-white/15 bg-black/30 px-3 py-1.5 text-[10px] font-semibold uppercase tracking-[0.2em] text-[#C9AD82] backdrop-blur-sm">
            <Sparkles className="h-3.5 w-3.5" />
            The MODAL edit
          </div>
          <h1 className="font-editorial max-w-2xl text-5xl font-semibold leading-[1.02] tracking-tight text-white sm:text-6xl lg:text-7xl">
            A new point of view.
          </h1>
          <p className="mt-5 max-w-lg text-sm leading-7 text-white/75 sm:text-base">
            Considered pieces, quietly discovered. Explore the collection or compare color palettes from an image.
          </p>
          <div className="mt-8 flex flex-wrap items-center gap-3">
            <button
              onClick={() => onNavigate('shop')}
              className="flex items-center gap-2 rounded-full bg-white px-6 py-3.5 text-xs font-semibold uppercase tracking-[0.12em] text-[#0B0B0B] transition-colors hover:bg-[#C9AD82]"
            >
              <span>Shop Collection</span>
              <ArrowRight className="h-4 w-4" />
            </button>
            <button
              onClick={() => onNavigate('visual_search')}
              className="flex items-center gap-2 rounded-full border border-white/30 bg-black/20 px-6 py-3.5 text-xs font-semibold uppercase tracking-[0.12em] text-white backdrop-blur-sm transition-colors hover:border-[#C9AD82] hover:text-[#C9AD82]"
            >
              <Camera className="h-4 w-4" />
              <span>Visual Search</span>
            </button>
          </div>
          {heroProduct && (
            <div className="mt-10 border-t border-white/20 pt-4 text-xs text-white/70">
              <span className="font-medium text-white">{heroProduct.name}</span>
              <span className="mx-2 text-white/40">/</span>
              {heroProduct.category} · ${heroProduct.price.toFixed(2)}
            </div>
          )}
        </div>
      </section>

      {/* 2. ITEMS WITHOUT TRANSACTION HISTORY */}
      <section className="space-y-8">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-[#303030] pb-4">
          <div>
            <span className="text-[11px] uppercase tracking-widest font-mono text-[#C9AD82] font-bold">
              From the live catalog
            </span>
            <h2 className="font-editorial text-3xl font-bold text-[#F5F5F5] mt-1">
              {demoModeEnabled ? 'Simulated new arrivals' : 'No-history items'}
            </h2>
            <p className="text-xs sm:text-sm text-[#A3A3A3] mt-1">
              {demoModeEnabled
                ? 'These existing products are labeled as simulated new arrivals; their real interaction history remains unchanged.'
                : 'Explore catalog items with no matching interactions in the available transaction data.'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-4">
            {demoModeEnabled ? (
              <button
                type="button"
                onClick={() => onToggleDemoMode(false)}
                className="rounded-full border border-[#C9AD82]/40 px-4 py-2 text-xs font-semibold text-[#E6C99A] transition-colors hover:bg-[#211D17]"
              >
                {isLoadingProducts
                  ? 'Loading demo arrivals…'
                  : `Disable demo · ${newArrivals.length} shown`}
              </button>
            ) : (
              <button
                type="button"
                onClick={() => onToggleDemoMode(true)}
                className="rounded-full border border-[#C9AD82]/40 px-4 py-2 text-xs font-semibold text-[#E6C99A] transition-colors hover:bg-[#211D17]"
              >
                Show 24 simulated arrivals
              </button>
            )}
            <button
              onClick={() => onNavigate(demoModeEnabled ? 'cold_start_demo' : 'new_arrivals')}
              className="text-xs font-semibold text-[#C9AD82] hover:text-[#C9AD82] flex items-center gap-1 group"
            >
              <span>{demoModeEnabled ? 'Open Demo Lab' : 'View Real Zero-History Items'}</span>
              <ArrowRight className="w-3.5 h-3.5 group-hover:translate-x-1 transition-transform" />
            </button>
          </div>
        </div>

        {newArrivals.length === 0 && isLoadingProducts && demoModeEnabled && (
          <p className="rounded-2xl border border-[#C9AD82]/20 bg-[#141414] px-5 py-6 text-sm text-[#E6C99A]" role="status">
            Loading the 24-item simulated cold-start catalog…
          </p>
        )}
        {newArrivals.length === 0 && !isLoadingProducts && (
          <p className="rounded-2xl border border-[#303030] bg-[#141414] px-5 py-6 text-sm text-[#A3A3A3]">
            {demoModeEnabled
              ? 'The demo catalog has not loaded any simulated products. Check the backend catalog response and retry.'
              : 'No products currently have zero recorded interactions in the configured transaction data.'}
          </p>
        )}
        <div className="fashion-scroll-row -mx-4 px-4 sm:-mx-6 sm:px-6 lg:-mx-8 lg:px-8">
          {newArrivals.map((product) => {
            const isWishlisted = wishlistIds.has(product.id);
            return (
              <article
                key={product.id}
                className="fashion-product-card group flex w-[72vw] max-w-[270px] shrink-0 flex-col justify-between overflow-hidden rounded-2xl sm:w-[260px]"
              >
                <div className="relative aspect-[4/5] overflow-hidden bg-[#1C1C1C]">
                  <SafeImage
                    src={product.imageUrl}
                    alt={product.name}
                    className="w-full h-full object-cover group-hover:scale-103 transition-transform duration-500"
                  />

                  {/* Badges */}
                  <div className="absolute top-3 left-3 flex flex-col gap-1.5 items-start">
                    <span className="px-2.5 py-1 rounded-full text-[10px] font-mono font-bold bg-[#0B0B0B] text-[#F5F5F5] shadow-xs">
                      CATALOG PIECE
                    </span>
                    {product.demoColdStart ? (
                      <span className="px-2.5 py-0.5 rounded-full text-[10px] font-mono font-bold bg-[#211D17] text-[#E6C99A] shadow-xs">
                        DEMO COLD-START
                      </span>
                    ) : product.salesHistoryCount === 0 && (
                      <span className="px-2.5 py-0.5 rounded-full text-[10px] font-mono font-bold bg-[#C9AD82] text-[#141414] shadow-xs">
                        NO TRANSACTION HISTORY
                      </span>
                    )}
                  </div>

                  {/* Wishlist Button */}
                  <button
                    onClick={() => onToggleWishlist(product)}
                    aria-label="Toggle Wishlist"
                    className="absolute top-3 right-3 p-2 rounded-full bg-[#141414]/90 hover:bg-[#1C1C1C] text-[#E5E5E5] shadow-md transition-colors"
                  >
                    <Heart
                      className={`w-4 h-4 ${
                        isWishlisted ? 'fill-[#8C6D4F] text-[#C9AD82]' : 'text-[#A3A3A3]'
                      }`}
                    />
                  </button>
                  <button
                    type="button"
                    onClick={() => onQuickView(product)}
                    aria-label={`Quick view ${product.name}`}
                    className="absolute bottom-3 left-3 rounded-full border border-white/20 bg-black/65 p-2.5 text-white transition-colors hover:border-[#C9AD82] hover:text-[#E6C99A]"
                  >
                    <Eye className="h-4 w-4" />
                  </button>

                  {/* Color Swatch Dot */}
                  <div
                    className="absolute bottom-3 right-3 w-5 h-5 rounded-full border-2 border-white shadow-xs"
                    style={{ backgroundColor: product.colorHex }}
                    title={`Color: ${product.color}`}
                  />
                </div>

                <div className="p-4 flex flex-col justify-between flex-1 space-y-3">
                  <div>
                    <div className="text-[11px] font-mono text-[#8A8A8A] uppercase tracking-wider">
                      {product.category} &bull; {product.fabric}
                    </div>
                    <h3 className="font-editorial font-bold text-base text-[#F5F5F5] group-hover:text-[#C9AD82] transition-colors mt-0.5 line-clamp-1">
                      {product.name}
                    </h3>
                    <div className="mt-2 flex items-baseline justify-between">
                      <span className="font-mono text-base font-bold text-[#F5F5F5]">
                        ${product.price.toFixed(2)}
                      </span>
                      <span className="text-[11px] text-[#2E7D32] font-mono">
                        {product.inStock ? `In Stock (${product.stockCount})` : 'Sold Out'}
                      </span>
                    </div>
                  </div>

                  <button
                    onClick={() => onSelectProduct(product)}
                    className="w-full py-2.5 rounded-xl bg-[#1C1C1C] hover:bg-[#0B0B0B] hover:text-white text-[#E5E5E5] text-xs font-semibold tracking-wide transition-colors"
                  >
                    View Details
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      </section>

      {/* 3. SHOP BY CATEGORY */}
      <section className="space-y-8">
        <div className="text-center max-w-xl mx-auto space-y-2">
          <span className="text-[11px] uppercase tracking-widest font-mono text-[#C9AD82] font-bold">
            Curated Wardrobe
          </span>
          <h2 className="font-editorial text-3xl sm:text-4xl font-bold text-[#F5F5F5]">
            Shop by Category
          </h2>
          <p className="text-xs sm:text-sm text-[#A3A3A3]">
            Explore tailored silhouettes, seasonal knitwear, and architectural leather goods.
          </p>
        </div>

        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-4">
          {categories.map((cat, idx) => (
            <button
              key={idx}
              onClick={() => onSelectCategory(cat.name)}
              className="group text-left space-y-2.5 focus:outline-none"
            >
              <div className="aspect-[3/4] rounded-2xl overflow-hidden bg-[#1C1C1C] border border-[#303030] relative shadow-2xs group-hover:shadow-md transition-all">
                {cat.product ? (
                  <SafeImage
                    src={cat.product.imageUrl}
                    alt={cat.product.name}
                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                  />
                ) : (
                  <div className="flex h-full items-center justify-center text-xs text-[#8A8A8A]">
                    No catalog image
                  </div>
                )}
                <div className="absolute inset-0 bg-gradient-to-t from-[#0B0B0B]/85 via-transparent to-transparent" />
                <div className="absolute bottom-3 left-3 right-3 text-white">
                  <span className="font-editorial text-sm font-bold block">{cat.name}</span>
                  <span className="text-[10px] text-white/80 font-mono block truncate">
                    {cat.count} catalog items
                  </span>
                </div>
              </div>
            </button>
          ))}
        </div>
      </section>

      {/* 4. RECOMMENDED STYLES */}
      <section className="space-y-8 bg-[#141414] -mx-4 sm:-mx-6 lg:-mx-8 px-4 sm:px-6 lg:px-8 py-12 rounded-3xl border-y border-[#303030]">
        <div className="max-w-7xl mx-auto space-y-8">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
            <div>
              <span className="text-[11px] uppercase tracking-widest font-mono text-[#C9AD82] font-bold">
                Recommendations from the live API
              </span>
              <h2 className="font-editorial text-3xl font-bold text-[#F5F5F5] mt-1">
                For You
              </h2>
              <p className="text-xs sm:text-sm text-[#A3A3A3] mt-1">
                {recommendationMethod
                  ? `Returned by ${recommendationMethod.replaceAll('_', ' ')} for an in-stock catalog seed.`
                  : 'Recommendations are requested from the active backend method; this row does not substitute catalog highlights for API results.'}
              </p>
            </div>

            <button
              onClick={() => onNavigate('for_you')}
              className="px-5 py-2.5 rounded-full bg-[#0B0B0B] text-[#F5F5F5] text-xs font-medium hover:bg-[#242424] transition-colors"
            >
              Explore For You
            </button>
          </div>

          <div className="fashion-scroll-row">
            {recommendedProducts.map((product) => {
              const isWishlisted = wishlistIds.has(product.id);
              return (
                <article
                  key={product.id}
                  className="fashion-product-card group flex w-[72vw] max-w-[270px] shrink-0 flex-col justify-between overflow-hidden rounded-2xl sm:w-[260px]"
                >
                  <div className="relative aspect-[4/5] overflow-hidden bg-[#1C1C1C]">
                    <SafeImage
                      src={product.imageUrl}
                      alt={product.name}
                      className="w-full h-full object-cover group-hover:scale-103 transition-transform duration-500"
                    />

                    <div className="absolute top-3 left-3">
                      <span className="px-2.5 py-0.5 rounded-full text-[10px] font-mono font-medium bg-[#0B0B0B]/80 backdrop-blur-xs text-white">
                        {product.category}
                      </span>
                      {product.demoColdStart && (
                        <span className="ml-1 rounded-full border border-[#E6C99A]/40 bg-[#211D17]/90 px-2 py-0.5 text-[9px] font-semibold uppercase text-[#E6C99A]">
                          Demo Cold-Start
                        </span>
                      )}
                    </div>

                    <button
                      onClick={() => onToggleWishlist(product)}
                      aria-label={`Toggle wishlist for ${product.name}`}
                      className="absolute top-3 right-3 p-2 rounded-full bg-[#141414]/90 hover:bg-[#141414] text-[#E5E5E5] shadow-md transition-colors"
                    >
                      <Heart
                        className={`w-4 h-4 ${
                          isWishlisted ? 'fill-[#8C6D4F] text-[#C9AD82]' : 'text-[#A3A3A3]'
                        }`}
                      />
                    </button>
                    <button
                      type="button"
                      onClick={() => onQuickView(product)}
                      aria-label={`Quick view ${product.name}`}
                      className="absolute bottom-3 left-3 rounded-full border border-white/20 bg-black/65 p-2.5 text-white transition-colors hover:border-[#C9AD82] hover:text-[#E6C99A]"
                    >
                      <Eye className="h-4 w-4" />
                    </button>
                  </div>

                  <div className="p-4 flex flex-col justify-between flex-1 space-y-3">
                    <div>
                      <span className="text-[11px] font-mono text-[#8A8A8A]">
                        {product.style}
                      </span>
                      <h3 className="font-editorial font-bold text-base text-[#F5F5F5] group-hover:text-[#C9AD82] transition-colors mt-0.5 line-clamp-1">
                        {product.name}
                      </h3>
                      <div className="mt-2 font-mono text-base font-bold text-[#F5F5F5]">
                        ${product.price.toFixed(2)}
                      </div>
                    </div>

                    <button
                      onClick={() => onSelectProduct(product)}
                      className="w-full py-2.5 rounded-xl bg-[#141414] hover:bg-[#0B0B0B] hover:text-white border border-[#303030] text-[#E5E5E5] text-xs font-semibold tracking-wide transition-colors"
                    >
                      View Details
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
          {isLoadingRecommendations && (
            <p className="text-xs text-[#A3A3A3]" role="status">Loading live recommendations…</p>
          )}
          {!isLoadingRecommendations && recommendationError && (
            <p className="rounded-xl border border-[#303030] bg-[#101010] px-4 py-3 text-xs text-[#A3A3A3]" role="status">
              {recommendationError}
            </p>
          )}
        </div>
      </section>

      <section className="space-y-8 rounded-3xl border border-[#303030] bg-[#141414] p-6 sm:p-10">
        <div className="max-w-2xl space-y-3">
          <span className="text-[10px] font-mono font-bold uppercase tracking-[0.2em] text-[#C9AD82]">
            Behind the discovery
          </span>
          <h2 className="font-editorial text-3xl font-semibold text-[#F5F5F5] sm:text-4xl">
            Made to make browsing feel effortless.
          </h2>
          <p className="text-sm leading-6 text-[#A3A3A3]">
            Explore the live catalog, start with a piece you love, or browse by image. The research lab keeps proposed methods and available evaluation results distinct from the live recommendation path.
          </p>
        </div>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-2xl border border-[#303030] bg-[#0B0B0B] p-5">
            <span className="font-editorial text-3xl text-[#C9AD82]">{products.length}</span>
            <p className="mt-2 text-xs uppercase tracking-wider text-[#A3A3A3]">Catalog pieces loaded</p>
          </div>
          <div className="rounded-2xl border border-[#303030] bg-[#0B0B0B] p-5">
            <span className="font-editorial text-3xl text-[#C9AD82]">
              {demoModeEnabled
                ? products.filter((product) => product.demoColdStart).length
                : products.filter((product) => product.salesHistoryCount === 0).length}
            </span>
            <p className="mt-2 text-xs uppercase tracking-wider text-[#A3A3A3]">
              {demoModeEnabled ? 'Simulated new arrivals' : 'Pieces with zero recorded sales'}
            </p>
          </div>
          <div className="rounded-2xl border border-[#303030] bg-[#0B0B0B] p-5">
            <span className="font-editorial text-3xl text-[#C9AD82]">{products.filter(p => p.inStock && p.stockCount > 0).length}</span>
            <p className="mt-2 text-xs uppercase tracking-wider text-[#A3A3A3]">Pieces currently in stock</p>
          </div>
          <div className="rounded-2xl border border-[#303030] bg-[#0B0B0B] p-5">
            <span className="font-editorial text-xl text-[#F5F5F5]">Saved artifacts</span>
            <p className="mt-2 text-xs leading-5 text-[#A3A3A3]">H&amp;M TF-IDF and cosine similarity, with fallback logic.</p>
          </div>
        </div>
        <div className="flex flex-wrap gap-3 pt-2">
          <button
            onClick={() => onNavigate('model_dashboard')}
            className="rounded-full border border-[#C9AD82]/50 px-5 py-2.5 text-xs font-semibold text-[#C9AD82] transition-colors hover:bg-[#C9AD82] hover:text-[#0B0B0B]"
          >
            View evaluation dashboard
          </button>
          <button
            onClick={() => onNavigate('methodology')}
            className="rounded-full border border-[#303030] px-5 py-2.5 text-xs font-semibold text-[#E5E5E5] transition-colors hover:bg-[#1C1C1C]"
          >
            Explore research methodology
          </button>
        </div>
      </section>
    </div>
  );
};
