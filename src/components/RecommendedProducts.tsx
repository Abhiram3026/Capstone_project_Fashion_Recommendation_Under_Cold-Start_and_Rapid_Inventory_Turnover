
import { useState } from "react";
import { SafeImage } from "./SafeImage";

type Product = {
  id: string;
  article_id?: string;
  name: string;
  category?: string;
  subCategory?: string;
  price?: number;
  imageUrl?: string;
  color?: string;
  fabric?: string;
  style?: string;
  tags?: string[];
  inStock?: boolean;
  stockCount?: number;
  salesHistoryCount?: number;
};

type Recommendation = {
  product: Product;
  similarityScore: number;
  isColdStartBoosted: boolean;
  recommendationMethod: string;
};

type RecommendationResponse = {
  recommendations: Recommendation[];
  count: number;
};

export default function RecommendedProducts() {
  const [seedProductId, setSeedProductId] = useState("377277001");
  const [recommendations, setRecommendations] = useState<Recommendation[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const getRecommendations = async () => {
    if (!seedProductId.trim()) {
      setError("Please enter a product ID.");
      return;
    }

    setLoading(true);
    setError("");
    setRecommendations([]);

    try {
      const response = await fetch(
        "/api/recommendations",
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Accept: "application/json",
          },
          body: JSON.stringify({
            seedProductId: seedProductId,
            method: "multimodal_fusion",
            coldStartBoost: true,
            excludeOutOfStock: true,
            limit: 8,
          }),
        }
      );

      if (!response.ok) {
        throw new Error("Failed to fetch recommendations.");
      }

      const data: RecommendationResponse = await response.json();
      setRecommendations(data.recommendations || []);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Something went wrong."
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <section className="mx-auto max-w-7xl space-y-8 pb-16">
      <header className="flex flex-col gap-5 border-b border-[#303030] pb-6 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <span className="text-[10px] font-mono font-semibold uppercase tracking-[0.2em] text-[#C9AD82]">
            Style discovery
          </span>
          <h2 className="mt-2 font-editorial text-3xl font-semibold text-[#F5F5F5]">
            Recommended Pieces
          </h2>
        </div>
        <form
          className="flex w-full max-w-xl flex-col gap-2 sm:flex-row"
          onSubmit={(event) => {
            event.preventDefault();
            void getRecommendations();
          }}
        >
          <input
            type="text"
            value={seedProductId}
            onChange={(event) => setSeedProductId(event.target.value)}
            placeholder="Enter product ID"
            aria-label="Seed product ID"
            className="min-w-0 flex-1 rounded-xl border border-[#303030] bg-[#141414] px-4 py-3 text-sm text-[#F5F5F5] placeholder:text-[#858585]"
          />
          <button
            type="submit"
            disabled={loading}
            className="rounded-full bg-[#C9AD82] px-5 py-3 text-xs font-semibold uppercase tracking-wider text-[#0B0B0B] transition-colors hover:bg-[#D8BD93] disabled:cursor-wait disabled:opacity-60"
          >
            {loading ? "Loading..." : "Find similar"}
          </button>
        </form>
      </header>

      {error && (
        <p role="alert" className="rounded-xl border border-[#5B3434] bg-[#1C1C1C] px-4 py-3 text-sm text-[#F0A6A6]">
          {error}
        </p>
      )}

      {loading ? (
        <p className="py-12 text-center text-sm text-[#A3A3A3]">Loading recommendations…</p>
      ) : recommendations.length === 0 && !error ? (
        <p className="rounded-2xl border border-[#303030] bg-[#141414] px-5 py-8 text-sm text-[#A3A3A3]">
          Enter a product ID to explore related items from the catalog.
        </p>
      ) : (
        <div className="fashion-scroll-row">
          {recommendations.map((item) => {
            const product = item.product;

            return (
              <article key={product.id} className="fashion-product-card w-[72vw] max-w-[280px] shrink-0 overflow-hidden rounded-2xl">
                <div className="aspect-[4/5] overflow-hidden bg-[#1C1C1C]">
                  <SafeImage
                    src={product.imageUrl || ""}
                    alt={product.name}
                    className="h-full w-full object-cover"
                  />
                </div>
                <div className="space-y-2.5 p-4">
                  <div className="text-[10px] font-mono uppercase tracking-wider text-[#8A8A8A]">
                    {product.category || "Fashion"}{product.color ? ` · ${product.color}` : ""}
                  </div>
                  <h3 className="line-clamp-1 font-editorial text-base font-semibold text-[#F5F5F5]">
                    {product.name}
                  </h3>
                  <p className="font-mono text-sm font-semibold text-[#F5F5F5]">
                    {product.price === undefined ? "Price unavailable" : `₹${product.price.toFixed(2)}`}
                  </p>
                  <div className="flex items-center justify-between border-t border-[#303030] pt-3 text-xs">
                    <span className="text-[#A3A3A3]">Similarity</span>
                    <span className="font-mono text-[#C9AD82]">
                      {(item.similarityScore * 100).toFixed(1)}%
                    </span>
                  </div>
                  {item.isColdStartBoosted && (
                    <span className="inline-flex rounded-full border border-[#C9AD82]/30 bg-[#1C1C1C] px-2.5 py-1 text-[10px] font-medium text-[#C9AD82]">
                      Cold-start boosted
                    </span>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}