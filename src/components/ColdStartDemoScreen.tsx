import React, { useEffect, useState } from 'react';
import { Product } from '../types';
import { SafeImage } from './SafeImage';
import { AlertOctagon, ArrowRight, Info, Sparkles } from 'lucide-react';

interface ComparisonRecommendation {
  product: Product & { article_id?: string | null };
  score: number | null;
  method: string;
}

interface ColdStartComparison {
  status: string;
  evaluation_case_count: number;
  selected_product: Product & { article_id?: string | null };
  selected_article_id?: string;
  heldout_interaction_count?: number;
  training_interaction_count?: number;
  selected_item_training_interaction_count?: number;
  split_method?: string;
  metric_status?: string;
  metric_note?: string;
  message?: string;
  proposed?: {
    status: string;
    method: string;
    reason?: string | null;
    recommendations: ComparisonRecommendation[];
  };
  popularity?: {
    status: string;
    method: string;
    reason?: string | null;
    recommendations: ComparisonRecommendation[];
  };
  baseline?: {
    status: string;
    method: string;
    reason?: string | null;
    recommendations: ComparisonRecommendation[];
  };
}

interface ColdStartDemoScreenProps {
  products: Product[];
  demoModeEnabled: boolean;
  onToggleDemoMode: (enabled: boolean) => void;
  onRequestDemoRecommendations: (product: Product) => void;
  onSelectProduct: (p: Product) => void;
}

export const ColdStartDemoScreen: React.FC<ColdStartDemoScreenProps> = ({
  products,
  demoModeEnabled,
  onToggleDemoMode,
  onRequestDemoRecommendations,
  onSelectProduct,
}) => {
  const demoProducts = products.filter((product) => product.demoColdStart);
  const zeroSalesProducts = products.filter(p => p.salesHistoryCount === 0);
  const [selectedExisting, setSelectedExisting] = useState<Product>(
    zeroSalesProducts[0] || products[0]
  );
  const [activeTestProduct, setActiveTestProduct] = useState<Product | null>(selectedExisting);
  const selectableProducts = demoModeEnabled && demoProducts.length > 0
    ? demoProducts
    : products;

  useEffect(() => {
    const nextProduct = demoModeEnabled
      ? demoProducts[0]
      : products.find((product) => product.id === selectedExisting.id) || products[0];
    if (nextProduct) setSelectedExisting(nextProduct);
  }, [products, demoModeEnabled]);

  // Comparison uses a transaction-held-out evaluation view and distinct scorers.
  const [comparison, setComparison] = useState<ColdStartComparison | null>(null);
  const [comparisonError, setComparisonError] = useState<string | null>(null);
  const [isEvaluating, setIsEvaluating] = useState<boolean>(false);
  const [hasEvaluated, setHasEvaluated] = useState<boolean>(false);

  // Quick evaluation runner for any item
  const runColdStartComparison = async (productToTest: Product) => {
    setIsEvaluating(true);
    setHasEvaluated(true);
    setActiveTestProduct(productToTest);

    try {
      setComparison(null);
      setComparisonError(null);
      const response = await fetch('/api/cold-start/compare', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          seedProductId: productToTest.id,
          limit: 4,
        }),
      });
      if (!response.ok) {
        const error = await response.json();
        throw new Error(error.detail || `Cold-start comparison failed (${response.status}).`);
      }
      setComparison(await response.json());
    } catch (err) {
      console.error('Comparative evaluation error:', err);
      setComparisonError(
        err instanceof Error ? err.message : 'Could not run the cold-start comparison.',
      );
    } finally {
      setIsEvaluating(false);
    }
  };

  const renderRecommendations = (items: ComparisonRecommendation[], seedId: string) => {
    const uniqueItems = items.filter((item, index, recommendations) => (
      item.product.id !== seedId &&
      recommendations.findIndex((candidate) => candidate.product.id === item.product.id) === index
    ));
    if (uniqueItems.length === 0) return null;

    return (
      <div className="grid grid-cols-2 gap-4 pt-2">
        {uniqueItems.map((item) => (
          <article key={item.product.id} className="flex flex-col justify-between space-y-2 rounded-2xl border border-[#303030] bg-[#141414] p-3">
            <div className="aspect-[4/5] overflow-hidden rounded-xl bg-[#1C1C1C]">
              <SafeImage src={item.product.imageUrl} alt={item.product.name} />
            </div>
            <div>
              <div className="text-[10px] font-mono text-[#8A8A8A]">
                {typeof item.score === 'number' && Number.isFinite(item.score)
                  ? `Algorithm score ${item.score.toFixed(3)}`
                  : 'Score unavailable'}
              </div>
              <div className="line-clamp-1 font-editorial text-xs font-bold text-[#F5F5F5]">
                {item.product.name}
              </div>
              <div className="text-[10px] font-mono text-[#A3A3A3]">
                Article ID: {item.product.article_id || 'Unavailable'}
              </div>
              <div className="text-[11px] font-mono text-[#C9AD82]">
                {item.method.replaceAll('_', ' ')}
              </div>
              <div className="text-[11px] font-mono text-[#C9AD82]">
                ${item.product.price.toFixed(2)}
              </div>
            </div>
            <button
              onClick={() => onSelectProduct(item.product)}
              className="w-full rounded-lg border border-[#303030] bg-[#141414] py-1.5 text-[11px] font-medium transition-colors hover:bg-[#0B0B0B] hover:text-white"
            >
              View Details
            </button>
          </article>
        ))}
      </div>
    );
  };

  return (
    <div className="space-y-12 max-w-7xl mx-auto pb-16">
      {/* Research Context & Academic Disclaimer */}
      <div className="bg-[#141414] rounded-3xl p-6 sm:p-8 border border-[#303030] shadow-xs space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className="px-2.5 py-0.5 rounded-full text-[10px] font-mono font-bold bg-[#C9AD82] text-[#141414]">
            BTech Capstone Research Lab
          </span>
          <span className="text-xs font-mono text-[#8A8A8A]">
            Experiment Protocol: Zero-Sales Ingestion vs. Collaborative Filtering Sparsity
          </span>
        </div>

        <h1 className="font-editorial text-3xl sm:text-4xl font-bold text-[#F5F5F5]">
          Cold-Start Experimentation Laboratory
        </h1>

        <p className="text-xs sm:text-sm text-[#A3A3A3] leading-relaxed max-w-3xl font-sans">
          This selected-item comparison hides all of that article's transactions from training and compares metadata TF-IDF, training popularity, and transaction-backed item-item filtering. It does not report ranking metrics. The separate multi-query evaluation also includes an ImageNet ResNet50 plus metadata baseline; that encoder is pretrained on general images, not fashion data.
        </p>

        <div className="p-3.5 rounded-xl bg-[#1C1C1C] border border-[#303030] text-xs text-[#A3A3A3] flex items-center gap-2">
          <Info className="w-4 h-4 text-[#C9AD82] shrink-0" />
          <span>
            <strong>Experiment Setup:</strong> The catalog and transaction source remain unchanged; recommendations are generated from a read-only training view.
          </span>
        </div>
      </div>

      <section className="overflow-hidden rounded-3xl border border-[#C9AD82]/30 bg-[radial-gradient(ellipse_at_top_right,_rgba(201,173,130,0.15),_transparent_52%),#141414] p-6 sm:p-8">
        <div className="flex flex-col gap-6 lg:flex-row lg:items-start lg:justify-between">
          <div className="max-w-2xl space-y-3">
            <span className="inline-flex items-center gap-2 rounded-full border border-[#C9AD82]/30 bg-black/20 px-3 py-1.5 text-[10px] font-semibold uppercase tracking-[0.16em] text-[#E6C99A]">
              <Sparkles className="h-3.5 w-3.5" />
              Reversible catalog overlay
            </span>
            <h2 className="font-editorial text-2xl font-semibold text-[#F5F5F5] sm:text-3xl">
              Demonstrate a brand-new arrival
            </h2>
            <p className="text-sm leading-6 text-[#B8B1A8]">
              A cold-start product has no purchase interactions available to learn from yet. New arrivals naturally begin this way. Turn on this demo to temporarily mark 24 existing, image-backed catalog items as new without changing their real interaction history or product details.
            </p>
            <p className="text-xs leading-5 text-[#8A8A8A]">
              ImageNet ResNet50 visual features and catalog metadata power recommendations for the selected item. This is a general-image late-fusion baseline, not a fashion-trained or custom multimodal model.
            </p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={demoModeEnabled}
            onClick={() => onToggleDemoMode(!demoModeEnabled)}
            className={`inline-flex min-h-12 shrink-0 items-center justify-center gap-3 rounded-full border px-5 py-3 text-sm font-semibold transition-colors ${
              demoModeEnabled
                ? 'border-[#E6C99A] bg-[#E6C99A] text-[#171411] hover:bg-[#F0D9B5]'
                : 'border-[#6A5C49] bg-black/20 text-[#E6C99A] hover:bg-[#24211D]'
            }`}
          >
            <span>{demoModeEnabled ? 'Demo scenario on' : 'Enable demo scenario'}</span>
            <span className={`h-2.5 w-2.5 rounded-full ${demoModeEnabled ? 'bg-[#2E7D32]' : 'bg-[#8A8A8A]'}`} />
          </button>
        </div>

        {demoModeEnabled && (
          <div className="mt-7 grid gap-5 border-t border-[#C9AD82]/20 pt-6 lg:grid-cols-[minmax(0,1fr)_minmax(280px,0.8fr)]">
            <div className="flex items-start gap-3 rounded-2xl border border-[#C9AD82]/20 bg-black/20 p-4">
              <Info className="mt-0.5 h-4 w-4 shrink-0 text-[#E6C99A]" />
              <div className="space-y-1 text-xs leading-5 text-[#C9C1B6]">
                <p className="font-semibold text-[#F5F5F5]">
                  {demoProducts.length
                    ? `${demoProducts.length} reproducible simulated new arrivals`
                    : 'Loading the reproducible demo selection…'}
                </p>
                <p>
                  The simulated count is zero; real transaction counts are retained and shown separately. Turning this off removes the overlay immediately.
                </p>
              </div>
            </div>
            <div className="space-y-3">
              <label htmlFor="demo-cold-start-product" className="block text-[10px] font-semibold uppercase tracking-[0.14em] text-[#B8B1A8]">
                Choose a simulated new arrival
              </label>
              <select
                id="demo-cold-start-product"
                value={selectedExisting?.id || ''}
                onChange={(event) => {
                  const found = selectableProducts.find((product) => product.id === event.target.value);
                  if (found) setSelectedExisting(found);
                }}
                className="w-full rounded-xl border border-[#4A4034] bg-[#11100E] px-3.5 py-3 text-sm text-[#F5F5F5]"
              >
                {selectableProducts.map((product) => (
                  <option key={product.id} value={product.id}>
                    {product.name} · {product.color} · real history {product.salesHistoryCount}
                  </option>
                ))}
              </select>
              <button
                type="button"
                disabled={!demoModeEnabled || !selectedExisting?.demoColdStart}
                onClick={() => onRequestDemoRecommendations(selectedExisting)}
                className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#E6C99A] px-4 py-3 text-sm font-semibold text-[#171411] transition-colors hover:bg-[#F0D9B5] disabled:cursor-not-allowed disabled:opacity-50"
              >
                Explore with image + metadata
                <ArrowRight className="h-4 w-4" />
              </button>
              {selectedExisting?.demoColdStart && (
                <p className="text-[11px] leading-5 text-[#9C9387]">
                  Demo interactions: 0 · Real historical interactions: {selectedExisting.realSalesHistoryCount ?? selectedExisting.salesHistoryCount}
                </p>
              )}
            </div>
          </div>
        )}
      </section>

      {/* Reproducible comparison on an existing catalog item */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
        {/* Left Column: Select Existing Piece */}
        <div className="lg:col-span-6 bg-[#141414] rounded-3xl p-6 sm:p-8 border border-[#303030] shadow-xs space-y-6">
          <div>
            <span className="text-[10px] font-mono uppercase tracking-widest text-[#C9AD82] font-bold">
              Protocol A
            </span>
            <h2 className="font-editorial text-2xl font-bold text-[#F5F5F5] mt-0.5">
              Select Catalog Piece to Test
            </h2>
            <p className="text-xs text-[#8A8A8A] mt-1 font-sans">
              Choose an existing piece. The comparison creates a read-only interaction holdout; catalog sales history is never reset.
            </p>
          </div>

          <div className="space-y-4">
            {selectedExisting?.demoColdStart && (
              <p className="rounded-xl border border-[#C9AD82]/20 bg-[#211D17] px-3 py-2.5 text-[11px] leading-5 text-[#D1C4B2]">
                This comparison uses a separate transaction holdout over the product's real history ({selectedExisting.realSalesHistoryCount ?? selectedExisting.salesHistoryCount}); the simulated zero count above is not used to alter evaluation data.
              </p>
            )}
            <select
              value={selectedExisting.id}
              onChange={(e) => {
                const found = products.find(p => p.id === e.target.value);
                if (found) setSelectedExisting(found);
              }}
              className="w-full p-3 rounded-xl bg-[#141414] border border-[#303030] text-xs font-sans text-[#F5F5F5] focus:outline-none focus:border-[#8C6D4F] cursor-pointer"
            >
              {selectableProducts.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} (${p.price}) &bull; {p.salesHistoryCount < 0 ? 'Interaction history unavailable' : `${p.salesHistoryCount} recorded interactions`}
                </option>
              ))}
            </select>

            {/* Selected Garment Preview Card */}
            <div className="p-4 rounded-2xl bg-[#141414] border border-[#303030] flex items-center gap-4">
              <div className="w-16 h-20 rounded-xl overflow-hidden bg-[#1C1C1C] shrink-0">
                <SafeImage src={selectedExisting.imageUrl} alt={selectedExisting.name} />
              </div>
              <div className="space-y-1 flex-1">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-mono uppercase text-[#8A8A8A]">
                    {selectedExisting.category} &bull; {selectedExisting.fabric}
                  </span>
                  <span className={`text-[10px] font-mono font-bold px-2 py-0.5 rounded-full ${
                    selectedExisting.salesHistoryCount === 0
                      ? 'bg-[#C9AD82] text-[#141414]'
                      : 'bg-[#242424] text-[#A3A3A3]'
                  }`}>
                    {selectedExisting.salesHistoryCount < 0 ? 'History unavailable' : `${selectedExisting.salesHistoryCount} interactions`}
                  </span>
                </div>
                <h3 className="font-editorial font-bold text-sm text-[#F5F5F5] line-clamp-1">
                  {selectedExisting.name}
                </h3>
                <div className="text-xs font-mono text-[#C9AD82]">
                  ${selectedExisting.price.toFixed(2)} &bull; {selectedExisting.inStock ? `${selectedExisting.stockCount} in stock` : 'Out of stock'}
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <button
                onClick={() => runColdStartComparison(selectedExisting)}
                disabled={isEvaluating}
                className="flex-1 py-3 rounded-xl bg-[#0B0B0B] hover:bg-[#242424] text-white text-xs font-semibold tracking-wide transition-colors cursor-pointer disabled:opacity-50"
              >
                {isEvaluating ? 'Evaluating Models...' : 'Run Comparative Test'}
              </button>

            </div>
          </div>
        </div>

        {/* Explain the item-level holdout used by this experiment. */}
        <div className="lg:col-span-6 bg-[#141414] rounded-3xl p-6 sm:p-8 border border-[#303030] shadow-xs space-y-6">
          <div>
            <span className="text-[10px] font-mono uppercase tracking-widest text-[#C9AD82] font-bold">
              Protocol B
            </span>
            <h2 className="font-editorial text-2xl font-bold text-[#F5F5F5] mt-0.5">
              Simulate a genuinely unseen item
            </h2>
            <p className="text-xs text-[#8A8A8A] mt-1 font-sans">
              Move every transaction for the selected article out of training, then inspect three recommendation methods. Inventory filtering excludes unavailable candidates.
            </p>
          </div>
          <ul className="space-y-3 text-xs leading-5 text-[#A3A3A3]">
            <li className="rounded-xl border border-[#303030] bg-[#101010] p-4">
              <strong className="text-[#F5F5F5]">Metadata TF-IDF</strong> uses catalog names, categories, colors, fabrics, styles, and tags to score unseen items.
            </li>
            <li className="rounded-xl border border-[#303030] bg-[#101010] p-4">
              <strong className="text-[#F5F5F5]">Popularity</strong> ranks by training-split interaction counts only.
            </li>
            <li className="rounded-xl border border-[#303030] bg-[#101010] p-4">
              <strong className="text-[#F5F5F5]">Item-item collaborative filtering</strong> needs co-occurrence evidence and may be unsupported for a held-out item.
            </li>
          </ul>
          <p className="text-xs leading-5 text-[#8A8A8A]">
            New items have no interaction evidence: popularity assigns them no learned demand, and item-item collaborative filtering has no item co-occurrence. Metadata can still match catalog attributes. The separate visual baseline adds generic ImageNet image features through equal-weighted late fusion; it is not a trained fashion model. This experiment reads the catalog and transaction source without resetting history or adding synthetic product records.
          </p>
        </div>
      </div>

      {/* Cold-start comparison results */}
      {hasEvaluated && activeTestProduct && (
        <section className="space-y-6 pt-4">
          <div className="border-b border-[#303030] pb-3 flex items-end justify-between">
            <div>
              <span className="text-[10px] uppercase font-mono tracking-widest text-[#C9AD82] font-bold">
                Interaction-level cold-start test
              </span>
              <h2 className="font-editorial text-2xl sm:text-3xl font-bold text-[#F5F5F5]">
                Three-method cold-start comparison
              </h2>
              <p className="text-xs text-[#8A8A8A] mt-0.5">
                Selected item: <strong>{activeTestProduct.name}</strong> · Catalog history: {activeTestProduct.salesHistoryCount < 0 ? 'unavailable' : activeTestProduct.salesHistoryCount} interactions
              </p>
            </div>
          </div>

          {isEvaluating ? (
            <div className="rounded-2xl border border-[#303030] bg-[#141414] p-8 text-center text-sm text-[#A3A3A3]">
              Loading transaction history and building the isolated comparison view…
            </div>
          ) : comparisonError ? (
            <div className="rounded-2xl border border-[#4A3030] bg-[#141414] p-6 text-sm text-[#FCA5A5]">
              {comparisonError}
            </div>
          ) : comparison ? (
            <>
              <div className="rounded-2xl border border-[#303030] bg-[#141414] p-5 text-xs leading-5 text-[#A3A3A3]">
                <p>
                  Experiment status: <strong className="text-[#F5F5F5]">{comparison.status}</strong> · Cases: {comparison.evaluation_case_count} · Held-out interactions: {comparison.heldout_interaction_count ?? 0} · Training interactions: {comparison.training_interaction_count ?? 0}
                </p>
                {comparison.selected_article_id && (
                  <p>Article ID: {comparison.selected_article_id} · Training interactions for this item: {comparison.selected_item_training_interaction_count ?? 'Unavailable'} · Split: {comparison.split_method || 'Unavailable'}</p>
                )}
                <p className="mt-2">{comparison.metric_note || comparison.message}</p>
                <p className="mt-2">
                  Scores are method-specific (metadata cosine, transaction count, or item-item cosine) and are not directly comparable. This selected-item run does not calculate ranking metrics.
                </p>
              </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
            {/* Proposed metadata method */}
            <div className="bg-[#141414] rounded-3xl p-6 border-2 border-[#8C6D4F]/40 space-y-4 shadow-xs">
              <div className="flex items-center justify-between border-b border-[#303030] pb-3">
                <div className="flex items-center gap-2">
                  <span className="w-2.5 h-2.5 rounded-full bg-[#2E7D32]"></span>
                  <h3 className="font-editorial text-lg font-bold text-[#F5F5F5]">
                    Content baseline: metadata TF-IDF
                  </h3>
                </div>
                <span className="text-[10px] font-mono text-[#2E7D32] bg-[#1C1C1C] px-2 py-0.5 rounded-full font-bold">
                  {comparison.proposed?.status || 'unavailable'}
                </span>
              </div>
              <p className="text-xs text-[#A3A3A3] leading-relaxed">
                Existing content-based TF-IDF fallback over catalog name, category, fabric, style, color, and tags. No visual embedding is used.
              </p>
              {comparison.proposed?.reason && <p className="text-xs text-[#A3A3A3]">{comparison.proposed.reason}</p>}
              {renderRecommendations(comparison.proposed?.recommendations || [], activeTestProduct.id) || (
                <p className="rounded-xl border border-[#303030] bg-[#0B0B0B] px-4 py-6 text-center text-xs text-[#A3A3A3]">
                  {comparison.proposed?.reason || 'No valid recommendations are available for this item.'}
                </p>
              )}
            </div>

            {/* Transaction popularity baseline */}
            <div className="bg-[#141414] rounded-3xl p-6 border-2 border-[#C9AD82]/30 space-y-4 shadow-xs">
              <div className="flex items-center justify-between border-b border-[#303030] pb-3">
                <div className="flex items-center gap-2">
                  <span className="w-2.5 h-2.5 rounded-full bg-[#C9AD82]"></span>
                  <h3 className="font-editorial text-lg font-bold text-[#F5F5F5]">
                    Baseline: training popularity
                  </h3>
                </div>
                <span className="text-[10px] font-mono text-[#C9AD82] bg-[#1C1C1C] px-2 py-0.5 rounded-full font-bold">
                  {comparison.popularity?.status || 'unavailable'}
                </span>
              </div>
              <p className="text-xs text-[#A3A3A3] leading-relaxed">
                Catalog products ranked by transaction counts from the same training interactions. The selected item’s held-out transactions are excluded.
              </p>
              {comparison.popularity?.reason && (
                <p className="text-xs text-[#A3A3A3]">{comparison.popularity.reason}</p>
              )}
              {renderRecommendations(comparison.popularity?.recommendations || [], activeTestProduct.id) || (
                <p className="rounded-xl border border-[#303030] bg-[#0B0B0B] px-4 py-6 text-center text-xs text-[#A3A3A3]">
                  {comparison.popularity?.reason || 'No popularity recommendations are available.'}
                </p>
              )}
            </div>

            {/* Conventional interaction-only item-item CF baseline */}
            <div className="bg-[#1C1C1C] rounded-3xl p-6 border-2 border-[#D32F2F]/30 space-y-4 shadow-xs">
              <div className="flex items-center justify-between border-b border-[#FFEBEE] pb-3">
                <div className="flex items-center gap-2">
                  <span className="w-2.5 h-2.5 rounded-full bg-[#D32F2F]"></span>
                  <h3 className="font-editorial text-lg font-bold text-[#F5F5F5]">
                    Baseline: item-item collaborative filtering
                  </h3>
                </div>
                <span className="text-[10px] font-mono text-[#D32F2F] bg-[#1C1C1C] px-2 py-0.5 rounded-full font-bold">
                  {comparison.baseline?.status || 'unavailable'}
                </span>
              </div>

              <p className="text-xs text-[#A3A3A3] leading-relaxed">
                Binary customer-item interactions ranked by item-item cosine co-occurrence. It receives only training interactions; no content fallback is used.
              </p>
              {comparison.baseline?.reason && (
                <div className="py-12 px-6 text-center space-y-3 bg-[#141414]/60 rounded-2xl border border-[#4A3030]">
                  <AlertOctagon className="w-10 h-10 text-[#D32F2F] mx-auto" />
                  <div className="font-editorial text-base font-bold text-[#B71C1C]">
                    {comparison.baseline.status.replaceAll('_', ' ')}
                  </div>
                  <p className="text-xs text-[#C62828] leading-relaxed max-w-sm mx-auto">
                    {comparison.baseline.reason}
                  </p>
                </div>
              )}
              {renderRecommendations(comparison.baseline?.recommendations || [], activeTestProduct.id) || (
                !comparison.baseline?.reason && (
                  <p className="rounded-xl border border-[#303030] bg-[#141414] px-4 py-6 text-center text-xs text-[#A3A3A3]">
                    No baseline result is available because a transaction-backed training case was not formed.
                  </p>
                )
              )}
            </div>
          </div>
            </>
          ) : null}
        </section>
      )}
    </div>
  );
};
