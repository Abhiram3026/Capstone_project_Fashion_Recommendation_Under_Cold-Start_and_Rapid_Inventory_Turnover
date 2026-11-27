import React from 'react';
import { Product } from '../types';
import { SafeImage } from './SafeImage';
import { Eye, Heart, Sparkles } from 'lucide-react';

interface ProductCardProps {
  product: Product;
  isWishlisted: boolean;
  onSelectProduct: (product: Product) => void;
  onToggleWishlist: (product: Product) => void;
  onQuickRecommend: (product: Product) => void;
  onQuickView: (product: Product) => void;
}

/**
 * Reusable product card matching the premium dark‑charcoal & gold theme.
 * Handles wishlist, quick‑recommend, and displays stock / cold‑start badges.
 */
export const ProductCard: React.FC<ProductCardProps> = ({
  product,
  isWishlisted,
  onSelectProduct,
  onToggleWishlist,
  onQuickRecommend,
  onQuickView,
}) => {
  const isDemoColdStart = Boolean(product.demoColdStart);
  const isColdStart = product.salesHistoryCount === 0 || isDemoColdStart;

  return (
    <article
      className="lux-card group flex flex-col justify-between bg-[#141414] rounded-2xl overflow-hidden shadow-xs hover:shadow-xl transition-all duration-300"
    >
      {/* Image */}
      <div className="lux-card-media relative aspect-[4/5] overflow-hidden bg-[#1C1C1C]">
        <SafeImage
          src={product.imageUrl}
          alt={product.name}
          className="w-full h-full object-cover group-hover:scale-104 transition-transform duration-500"
        />
        {/* Badges */}
        <div className="absolute top-3 left-3 flex flex-col gap-1.5 items-start">
          {isDemoColdStart ? (
            <span className="rounded-full border border-[#E6C99A]/60 bg-[#171411]/90 px-2.5 py-1 text-[9px] font-semibold uppercase tracking-[0.12em] text-[#F0D9B5] shadow-sm backdrop-blur-sm">
              Demo Cold-Start
            </span>
          ) : isColdStart ? (
            <span className="px-2.5 py-1 rounded-full text-[10px] font-mono font-bold bg-[#C9AD82] text-[#141414] shadow-sm">
              NO TRANSACTION HISTORY
            </span>
          ) : (
            <span className="px-2.5 py-0.5 rounded-full text-[10px] font-mono font-medium bg-[#0B0B0B]/80 backdrop-blur-xs text-white">
              {product.category}
            </span>
          )}
          {product.inStock && product.stockCount <= 5 && product.stockCount > 0 && (
            <span className="px-2 py-0.5 rounded-full text-[9px] font-mono font-bold bg-[#B71C1C] text-white">
              LOW STOCK ({product.stockCount} LEFT)
            </span>
          )}
        </div>
        {/* Wishlist */}
        <button
          onClick={(e) => {
            e.stopPropagation();
            onToggleWishlist(product);
          }}
          aria-label="Save to Wishlist"
          className="absolute top-3 right-3 p-2 rounded-full bg-[#141414]/90 hover:bg-[#141414] text-[#E5E5E5] shadow-md transition-colors cursor-pointer"
        >
          <Heart
            className={`w-4 h-4 transition-colors ${
              isWishlisted ? 'fill-[#8C6D4F] text-[#C9AD82]' : 'text-[#A3A3A3]'
            }`}
          />
        </button>
        {/* Color swatch */}
        <div
          className="absolute bottom-3 right-3 w-5 h-5 rounded-full border-2 border-white shadow-xs"
          style={{ backgroundColor: product.colorHex }}
          title={`Color: ${product.color}`}
        />
      </div>

      {/* Details */}
      <div className="p-4 flex flex-col justify-between flex-1 space-y-3">
        <div>
          <div className="flex items-center justify-between text-[11px] font-mono text-[#8A8A8A]">
            <span>{product.category} &bull; {product.fabric}</span>
            <span className="truncate max-w-[100px]">{product.color}</span>
          </div>
          <h3 className="font-editorial font-bold text-base text-[#F5F5F5] group-hover:text-[#C9AD82] transition-colors mt-1 line-clamp-1">
            {product.name}
          </h3>
          <div className="mt-2 flex items-baseline justify-between">
            <span className="font-mono text-base font-bold text-[#F5F5F5]">
              ${product.price.toFixed(2)}
            </span>
            {product.inStock ? (
              <span className="text-[11px] font-mono font-medium text-[#2E7D32]">
                In Stock ({product.stockCount})
              </span>
            ) : (
              <span className="text-[11px] font-mono font-medium text-[#D32F2F]">
                Out of Stock
              </span>
            )}
          </div>
        </div>
        {/* Actions */}
        <div className="lux-card-actions pt-2 border-t border-[#303030]">
          <button
            onClick={() => onSelectProduct(product)}
            className="flex-1 py-2.5 rounded-xl bg-[#1C0C0C] hover:bg-[#0B0B0B] hover:text-white text-[#E5E5E5] text-xs font-semibold tracking-wide transition-colors cursor-pointer"
          >
            View Details
          </button>
          <button
            onClick={() => onQuickView(product)}
            title="Quick view"
            aria-label={`Quick view ${product.name}`}
            className="p-2.5 rounded-xl bg-[#141414] hover:bg-[#1C1C1C] text-[#E5E5E5] border border-[#303030] transition-colors cursor-pointer"
          >
            <Eye className="w-4 h-4" />
          </button>
          <button
            onClick={() => onQuickRecommend(product)}
            title="Explore similar catalog items"
            className="p-2.5 rounded-xl bg-[#141414] hover:bg-[#1C1C1C] text-[#C9AD82] border border-[#303030] transition-colors cursor-pointer"
          >
            <Sparkles className="w-4 h-4" />
          </button>
        </div>
      </div>
    </article>
  );
};
