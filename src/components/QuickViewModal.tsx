import React, { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { ArrowRight, Heart, ShoppingBag, X } from 'lucide-react';
import { Product } from '../types';
import { SafeImage } from './SafeImage';

interface QuickViewModalProps {
  product: Product;
  isWishlisted: boolean;
  onClose: () => void;
  onSelectProduct: (product: Product) => void;
  onToggleWishlist: (product: Product) => void;
  onAddToCart: (product: Product) => void;
}

export const QuickViewModal: React.FC<QuickViewModalProps> = ({
  product,
  isWishlisted,
  onClose,
  onSelectProduct,
  onToggleWishlist,
  onAddToCart,
}) => {
  const dialogRef = useRef<HTMLDivElement>(null);
  const closeButtonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    const previouslyFocused = document.activeElement instanceof HTMLElement
      ? document.activeElement
      : null;
    document.body.style.overflow = 'hidden';
    closeButtonRef.current?.focus();

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
        return;
      }
      if (event.key !== 'Tab' || !dialogRef.current) return;

      const focusable = dialogRef.current.querySelectorAll<HTMLElement>(
        'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
      );
      if (focusable.length === 0) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener('keydown', handleKeyDown);
      previouslyFocused?.focus();
    };
  }, [onClose]);

  const isOutOfStock = !product.inStock || product.stockCount <= 0;
  const openDetails = () => {
    onClose();
    onSelectProduct(product);
  };

  return createPortal(
    <div
      className="lux-modal-backdrop fixed inset-0 z-[70] flex items-center justify-center overflow-y-auto bg-black/75 p-3 backdrop-blur-sm sm:p-6"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <section
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={`quick-view-title-${product.id}`}
        className="lux-modal relative grid w-full max-w-4xl overflow-hidden rounded-3xl border border-[#3A3A3A] bg-[#141414] shadow-2xl md:grid-cols-2"
      >
        <button
          ref={closeButtonRef}
          type="button"
          onClick={onClose}
          aria-label="Close quick view"
          className="absolute right-3 top-3 z-10 rounded-full border border-white/15 bg-black/65 p-2.5 text-white transition-colors hover:bg-black"
        >
          <X className="h-4 w-4" />
        </button>

        <div className="max-h-[48vh] min-h-64 bg-[#1C1C1C] md:max-h-[75vh] md:min-h-[520px]">
          <SafeImage
            src={product.imageUrl}
            alt={product.name}
            className="h-full w-full object-cover"
          />
        </div>

        <div className="flex flex-col justify-center gap-5 p-5 sm:p-8 lg:p-10">
          {product.demoColdStart ? (
            <div className="inline-flex w-fit rounded-full border border-[#C9AD82]/35 bg-[#211D17] px-3 py-1.5 text-[10px] font-semibold uppercase tracking-widest text-[#E6C99A]">
              Demo Cold-Start · Simulated interactions 0
            </div>
          ) : product.salesHistoryCount === 0 ? (
            <div className="inline-flex w-fit rounded-full border border-[#C9AD82]/35 bg-[#211D17] px-3 py-1.5 text-[10px] font-semibold uppercase tracking-widest text-[#E6C99A]">
              No recorded interactions
            </div>
          ) : null}

          <div>
            <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-[#C9AD82]">
              {product.category} · {product.subCategory}
            </p>
            <h2
              id={`quick-view-title-${product.id}`}
              className="mt-2 font-editorial text-3xl font-semibold text-[#F5F5F5] sm:text-4xl"
            >
              {product.name}
            </h2>
            <p className="mt-3 font-mono text-xl font-semibold text-[#F5F5F5]">
              ${product.price.toFixed(2)}
            </p>
          </div>

          <p className="text-sm leading-6 text-[#A3A3A3]">
            {product.description || `${product.color} · ${product.fabric} · ${product.style}`}
          </p>

          <dl className="grid grid-cols-2 gap-3 rounded-2xl border border-[#303030] bg-[#101010] p-4 text-xs">
            <div>
              <dt className="text-[#8A8A8A]">Colour</dt>
              <dd className="mt-1 text-[#E5E5E5]">{product.color}</dd>
            </div>
            <div>
              <dt className="text-[#8A8A8A]">Fabric</dt>
              <dd className="mt-1 text-[#E5E5E5]">{product.fabric}</dd>
            </div>
            <div>
              <dt className="text-[#8A8A8A]">Availability</dt>
              <dd className={isOutOfStock ? 'mt-1 text-[#D32F2F]' : 'mt-1 text-[#6CCB79]'}>
                {isOutOfStock ? 'Out of stock' : `${product.stockCount} in stock`}
              </dd>
            </div>
            <div>
              <dt className="text-[#8A8A8A]">Real interaction history</dt>
              <dd className="mt-1 text-[#E5E5E5]">
                {product.salesHistoryCount < 0 ? 'Unavailable' : product.salesHistoryCount}
              </dd>
            </div>
          </dl>

          {product.demoColdStart && (
            <p className="text-[11px] leading-5 text-[#B9AB96]">
              This is a simulated new arrival based on an existing catalog item; real history is unchanged.
              Real interactions: {product.realSalesHistoryCount ?? product.salesHistoryCount}.
            </p>
          )}

          <div className="grid gap-2 sm:grid-cols-[1fr_auto_auto]">
            <button
              type="button"
              onClick={openDetails}
              className="inline-flex items-center justify-center gap-2 rounded-full bg-[#E6C99A] px-5 py-3 text-xs font-semibold uppercase tracking-wider text-[#141414] transition-colors hover:bg-[#F0D9B5]"
            >
              View full details
              <ArrowRight className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => onToggleWishlist(product)}
              aria-pressed={isWishlisted}
              aria-label={isWishlisted ? 'Remove from wishlist' : 'Save to wishlist'}
              className="inline-flex items-center justify-center gap-2 rounded-full border border-[#3A3A3A] px-4 py-3 text-xs text-[#E5E5E5] transition-colors hover:border-[#C9AD82] hover:text-[#E6C99A]"
            >
              <Heart className={`h-4 w-4 ${isWishlisted ? 'fill-[#C9AD82] text-[#C9AD82]' : ''}`} />
              <span className="sm:hidden">{isWishlisted ? 'Saved' : 'Save'}</span>
            </button>
            <button
              type="button"
              disabled={isOutOfStock}
              onClick={() => {
                onAddToCart(product);
                onClose();
              }}
              aria-label={isOutOfStock ? 'Out of stock' : 'Add to bag'}
              className="inline-flex items-center justify-center gap-2 rounded-full border border-[#3A3A3A] px-4 py-3 text-xs text-[#E5E5E5] transition-colors hover:border-[#C9AD82] hover:text-[#E6C99A] disabled:cursor-not-allowed disabled:opacity-40"
            >
              <ShoppingBag className="h-4 w-4" />
              <span className="sm:hidden">Add</span>
            </button>
          </div>
        </div>
      </section>
    </div>,
    document.body,
  );
};
