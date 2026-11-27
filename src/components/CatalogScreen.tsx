import React, { useEffect, useState, useMemo } from 'react';
import { Product } from '../types';
import { SafeImage } from './SafeImage';
import { Search, RotateCcw, Tag, Plus, X, Loader2 } from 'lucide-react';
import { ProductCard } from './ProductCard';

interface CatalogScreenProps {
  products: Product[];
  onProductCreated: (product: Product) => void;
  demoModeEnabled: boolean;
  isLoadingProducts: boolean;
  onSelectProduct: (product: Product) => void;
  onQuickRecommend: (product: Product) => void;
  onQuickView: (product: Product) => void;
  onNavigateColdStart?: () => void;
  wishlistIds: Set<string>;
  onToggleWishlist: (product: Product) => void;
  initialFilterColdStart?: boolean;
  initialFilterNewArrivals?: boolean;
  initialCategory?: string;
  searchQuery: string;
  onSearchQueryChange: (query: string) => void;
}

export const CatalogScreen: React.FC<CatalogScreenProps> = ({
  products,
  onProductCreated,
  demoModeEnabled,
  isLoadingProducts,
  onSelectProduct,
  onQuickRecommend,
  onQuickView,
  onNavigateColdStart,
  wishlistIds,
  onToggleWishlist,
  initialFilterColdStart = false,
  initialFilterNewArrivals = false,
  initialCategory = 'All',
  searchQuery,
  onSearchQueryChange,
}) => {
  const [selectedCategory, setSelectedCategory] = useState<string>(initialCategory);
  const [inStockOnly, setInStockOnly] = useState<boolean>(false);
  const [coldStartOnly, setColdStartOnly] = useState<boolean>(initialFilterColdStart);
  const [newArrivalsOnly, setNewArrivalsOnly] = useState<boolean>(initialFilterNewArrivals);
  const [selectedColor, setSelectedColor] = useState<string>('All');
  const [priceRange, setPriceRange] = useState<string>('All');
  const [sortBy, setSortBy] = useState<string>('featured');
  const [displayLimit, setDisplayLimit] = useState<number>(48);
  const [isAddProductOpen, setIsAddProductOpen] = useState(false);
const [isSavingProduct, setIsSavingProduct] = useState(false);
const [productFormError, setProductFormError] = useState('');

const [newProduct, setNewProduct] = useState({
  name: '',
  category: 'Tops',
  subCategory: '',
  price: '',
  imageUrl: '',
  color: 'Black',
  colorHex: '#000000',
  fabric: 'Cotton',
  style: 'Casual',
  season: 'All-Season',
  gender: 'Unisex',
  stockCount: '10',
  description: '',
});

  useEffect(() => {
    setSelectedCategory(initialCategory);
    setColdStartOnly(initialFilterColdStart);
    setNewArrivalsOnly(initialFilterNewArrivals);
    setDisplayLimit(48);
  }, [initialCategory, initialFilterColdStart, initialFilterNewArrivals]);

  const categories = ['All', 'Outerwear', 'Dresses', 'Tops', 'Bottoms', 'Footwear', 'Accessories'];
  
  // Extract distinct colors from products
  const availableColors = useMemo(() => {
    const colors = new Set<string>();
    products.forEach(p => {
      if (p.color) colors.add(p.color.split(' ')[0]); // General color family
    });
    return ['All', ...Array.from(colors)];
  }, [products]);

  const filteredProducts = useMemo(() => {
    return products.filter((p) => {
      // Category filter
      if (selectedCategory !== 'All' && p.frontendCategory !== selectedCategory) return false;

      // In-stock filter
      if (inStockOnly && (!p.inStock || p.stockCount <= 0)) return false;

      // Cold-start items have no transaction interactions in the configured data.
      if (
        coldStartOnly &&
        p.salesHistoryCount !== 0 &&
        !p.demoColdStart
      ) return false;

      // New arrivals are explicitly tagged or have no recorded transactions.
      if (
        newArrivalsOnly &&
        p.salesHistoryCount !== 0 &&
        !p.tags.includes('fresh') &&
        !p.demoColdStart
      ) return false;

      // Color filter
      if (selectedColor !== 'All' && !p.color.toLowerCase().includes(selectedColor.toLowerCase())) {
        return false;
      }

      // Price range filter
      if (priceRange === 'under100' && p.price >= 100) return false;
      if (priceRange === '100to200' && (p.price < 100 || p.price > 200)) return false;
      if (priceRange === 'over200' && p.price <= 200) return false;

      // Search Query
      if (searchQuery.trim() !== '') {
        const q = searchQuery.toLowerCase();
        const matches =
          p.name.toLowerCase().includes(q) ||
          p.fabric.toLowerCase().includes(q) ||
          p.style.toLowerCase().includes(q) ||
          p.color.toLowerCase().includes(q) ||
          p.tags.some(t => t.toLowerCase().includes(q));
        if (!matches) return false;
      }

      return true;
    }).sort((a, b) => {
      if (sortBy === 'price_asc') return a.price - b.price;
      if (sortBy === 'price_desc') return b.price - a.price;
      if (sortBy === 'newest') return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
      return 0; // Default featured order
    });
  }, [products, selectedCategory, inStockOnly, coldStartOnly, newArrivalsOnly, selectedColor, priceRange, searchQuery, sortBy]);

  const displayedProducts = useMemo(() => {
    return filteredProducts.slice(0, displayLimit);
  }, [filteredProducts, displayLimit]);


const handleCreateProduct = async (event: React.FormEvent<HTMLFormElement>) => {
  event.preventDefault();
  setProductFormError('');

  if (!newProduct.name.trim()) {
    setProductFormError('Please enter a product name.');
    return;
  }

  if (!newProduct.imageUrl.trim()) {
    setProductFormError('Please enter an image URL.');
    return;
  }

  const price = Number(newProduct.price);
  const stockCount = Number(newProduct.stockCount);

  if (!Number.isFinite(price) || price < 0) {
    setProductFormError('Enter a valid price.');
    return;
  }

  if (!Number.isInteger(stockCount) || stockCount < 0) {
    setProductFormError('Stock must be a whole number of 0 or more.');
    return;
  }

  setIsSavingProduct(true);

  try {
    const response = await fetch('/api/products', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ...newProduct,
        name: newProduct.name.trim(),
        price,
        stockCount,
        tags: ['new-arrival', 'cold-start', 'fresh'],
      }),
    });

    const data = await response.json();

    if (!response.ok || !data.product) {
      throw new Error(data.detail || data.message || 'Could not save the product.');
    }

    const p = data.product;

    const createdProduct: Product = {
      id: String(p.id),
      name: String(p.name),
      category: p.category,
      frontendCategory: p.frontendCategory ?? p.frontend_category ?? p.category,
      subCategory: p.subCategory ?? p.sub_category ?? '',
      price: Number(p.price),
      imageUrl: p.imageUrl ?? p.image_url ?? '',
      color: p.color ?? newProduct.color,
      colorHex: p.colorHex ?? p.color_hex ?? newProduct.colorHex,
      colorPalette: p.colorPalette ?? p.color_palette ?? [newProduct.colorHex],
      fabric: p.fabric ?? newProduct.fabric,
      style: p.style ?? newProduct.style,
      season: p.season ?? newProduct.season,
      gender: p.gender ?? newProduct.gender,
      salesHistoryCount: 0,
      inStock: Number(p.stockCount ?? p.stock_count ?? stockCount) > 0,
      stockCount: Number(p.stockCount ?? p.stock_count ?? stockCount),
      description: p.description ?? newProduct.description,
      createdAt: p.createdAt ?? p.created_at ?? new Date().toISOString(),
      isColdStart: true,
      tags: Array.isArray(p.tags) ? p.tags : ['new-arrival', 'cold-start', 'fresh'],
    };

    onProductCreated(createdProduct);
    setNewArrivalsOnly(true);
    setSortBy('newest');
    setSelectedCategory('All');
    setColdStartOnly(false);
    setInStockOnly(false);
    onSearchQueryChange('');
    setSelectedColor('All');
    setPriceRange('All');
    setDisplayLimit(48);

    setNewProduct({
      name: '',
      category: 'Tops',
      subCategory: '',
      price: '',
      imageUrl: '',
      color: 'Black',
      colorHex: '#000000',
      fabric: 'Cotton',
      style: 'Casual',
      season: 'All-Season',
      gender: 'Unisex',
      stockCount: '10',
      description: '',
    });

    setIsAddProductOpen(false);
  } catch (error) {
    setProductFormError(
      error instanceof Error ? error.message : 'Something went wrong while saving.',
    );
  } finally {
    setIsSavingProduct(false);
  }
};
  const resetAllFilters = () => {
    setSelectedCategory('All');
    setInStockOnly(false);
    setColdStartOnly(false);
    setNewArrivalsOnly(false);
    setSelectedColor('All');
    setPriceRange('All');
    onSearchQueryChange('');
    setSortBy('featured');
    setDisplayLimit(48);
  };

  const activeFiltersCount = 
    (selectedCategory !== 'All' ? 1 : 0) +
    (inStockOnly ? 1 : 0) +
    (coldStartOnly ? 1 : 0) +
    (newArrivalsOnly ? 1 : 0) +
    (selectedColor !== 'All' ? 1 : 0) +
    (priceRange !== 'All' ? 1 : 0) +
    (searchQuery.trim() !== '' ? 1 : 0);

  return (
    <div className="space-y-10">
      {/* Editorial Collection Header */}
      <div className="text-center max-w-2xl mx-auto space-y-3 pt-2">
        <span className="text-[11px] uppercase tracking-[0.2em] font-sans text-[#C9AD82] font-semibold">
          COLD-ATELIER
        </span>
        <h1 className="font-editorial text-4xl sm:text-5xl font-bold text-[#F5F5F5] tracking-tight">
          The Atelier Collection
        </h1>
        <p className="text-xs sm:text-sm text-[#A3A3A3] font-sans leading-relaxed">
          Browse the live catalog by category, color, price, availability, and style.
        </p>
      </div>

      {/* Filter & Controls Bar */}
      
{/* Add New Product Button */}
<div className="flex justify-end">
  <button
    type="button"
    onClick={() => {
      setProductFormError('');
      setIsAddProductOpen(true);
    }}
    className="inline-flex items-center gap-2 rounded-full bg-[#C9AD82] px-5 py-3 text-xs font-bold text-[#141414] transition hover:bg-[#E6C99A]"
  >
    <Plus className="h-4 w-4" />
    Add New Product
  </button>
</div>

      <div className="bg-[#141414] rounded-2xl p-4 sm:p-6 border border-[#303030] shadow-xs space-y-5">
        {/* Top Row: Search + Sort + Clear */}
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-4">
          <div className="relative flex-1 max-w-md">
            <Search className="w-4 h-4 text-[#8A8A8A] absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder="Search by garment, fabric (cashmere, silk), or style..."
              value={searchQuery}
              onChange={(e) => onSearchQueryChange(e.target.value)}
              className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-[#141414] border border-[#303030] text-xs font-sans text-[#F5F5F5] placeholder:text-[#9E9487] focus:outline-none focus:border-[#8C6D4F] transition-colors"
            />
          </div>

          <div className="flex items-center gap-3 justify-between sm:justify-end">
            <div className="flex items-center gap-2">
              <span className="text-xs text-[#8A8A8A] font-sans hidden sm:inline">Sort:</span>
              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value)}
                className="px-3 py-2 rounded-xl bg-[#141414] border border-[#303030] text-xs font-sans text-[#E5E5E5] focus:outline-none focus:border-[#8C6D4F] cursor-pointer"
              >
                <option value="featured">Featured Curations</option>
                <option value="newest">Newest Drops First</option>
                <option value="price_asc">Price: Low to High</option>
                <option value="price_desc">Price: High to Low</option>
              </select>
            </div>

            {activeFiltersCount > 0 && (
              <button
                onClick={resetAllFilters}
                className="px-3 py-2 rounded-xl text-xs font-sans text-[#C9AD82] hover:bg-[#1C1C1C] flex items-center gap-1.5 transition-colors cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Reset ({activeFiltersCount})</span>
              </button>
            )}
          </div>
        </div>

        {/* Category Pill Tabs */}
        <div className="flex items-center gap-2 overflow-x-auto pb-1 scrollbar-none">
          {categories.map((cat) => (
            <button
              key={cat}
              onClick={() => setSelectedCategory(cat)}
              className={`px-4 py-2 rounded-full text-xs font-sans whitespace-nowrap transition-all cursor-pointer ${
                selectedCategory === cat
                  ? 'bg-[#0B0B0B] text-white font-semibold shadow-xs'
                  : 'bg-[#141414] text-[#A3A3A3] hover:bg-[#1C1C1C] border border-[#303030]'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>

        {/* Filter Badges & Toggle Chips */}
        <div className="pt-4 border-t border-[#303030] flex flex-wrap items-center justify-between gap-4 text-xs font-sans">
          <div className="flex flex-wrap items-center gap-3">
            {/* In-Stock Toggle */}
            <label className="flex items-center gap-2 px-3 py-1.5 rounded-xl border border-[#303030] bg-[#141414] cursor-pointer hover:bg-[#1C1C1C] transition-colors">
              <input
                type="checkbox"
                checked={inStockOnly}
                onChange={(e) => setInStockOnly(e.target.checked)}
                className="w-3.5 h-3.5 accent-[#C9AD82] rounded"
              />
              <span className="text-[#E5E5E5] font-medium">In Stock Only</span>
            </label>

            {/* Cold-Start Only (Zero Sales) */}
            <label className="flex items-center gap-2 px-3 py-1.5 rounded-xl border border-[#C9AD82]/50 bg-[#141414] cursor-pointer hover:bg-[#1C1C1C] transition-colors">
              <input
                type="checkbox"
                checked={coldStartOnly}
                onChange={(e) => setColdStartOnly(e.target.checked)}
                className="w-3.5 h-3.5 accent-[#C9AD82] rounded"
              />
              <span className="text-[#F5F5F5] font-semibold flex items-center gap-1">
                <span>Cold-Start Only</span>
                <span className="text-[10px] font-mono text-[#C9AD82] bg-[#8C6D4F]/15 px-1.5 py-0.2 rounded-full">
                  {demoModeEnabled && isLoadingProducts
                    ? 'Loading demo…'
                    : `${products.filter((product) => product.salesHistoryCount === 0).length} real · ${products.filter((product) => product.demoColdStart).length} demo`}
                </span>
              </span>
            </label>

            {/* New Arrivals */}
            <label className="flex items-center gap-2 px-3 py-1.5 rounded-xl border border-[#303030] bg-[#141414] cursor-pointer hover:bg-[#1C1C1C] transition-colors">
              <input
                type="checkbox"
                checked={newArrivalsOnly}
                onChange={(e) => setNewArrivalsOnly(e.target.checked)}
                className="w-3.5 h-3.5 accent-[#C9AD82] rounded"
              />
              <span className="text-[#E5E5E5] font-medium">New Arrivals</span>
            </label>

            {/* Price Filter Dropdown */}
            <select
              value={priceRange}
              onChange={(e) => setPriceRange(e.target.value)}
              className="px-3 py-1.5 rounded-xl bg-[#141414] border border-[#303030] text-[#E5E5E5] font-medium focus:outline-none cursor-pointer"
            >
              <option value="All">All Prices</option>
              <option value="under100">Under $100</option>
              <option value="100to200">$100 – $200</option>
              <option value="over200">$200+</option>
            </select>

            {/* Colour Family Dropdown */}
            <select
              value={selectedColor}
              onChange={(e) => setSelectedColor(e.target.value)}
              className="px-3 py-1.5 rounded-xl bg-[#141414] border border-[#303030] text-[#E5E5E5] font-medium focus:outline-none cursor-pointer"
            >
              <option value="All">All Colours</option>
              {availableColors.filter(c => c !== 'All').map(color => (
                <option key={color} value={color}>{color}</option>
              ))}
            </select>
          </div>

          <div className="text-[#8A8A8A] font-mono text-[11px]">
            Showing <strong className="text-[#F5F5F5]">{filteredProducts.length}</strong> of {products.length} pieces
          </div>
        </div>
      </div>

      {/* Products Grid */}
      {demoModeEnabled && isLoadingProducts && coldStartOnly ? (
        <div className="rounded-3xl border border-[#C9AD82]/20 bg-[#141414] px-5 py-8 text-center text-sm text-[#E6C99A]" role="status">
          Loading simulated cold-start products…
        </div>
      ) : filteredProducts.length === 0 ? (
        <div className="py-20 text-center bg-[#141414] rounded-3xl border border-[#303030] space-y-4 max-w-md mx-auto p-8">
          <div className="w-12 h-12 rounded-full bg-[#1C1C1C] flex items-center justify-center text-[#C9AD82] mx-auto">
            <Search className="w-6 h-6" />
          </div>
          <h3 className="font-editorial text-xl font-bold text-[#F5F5F5]">No pieces match your filters</h3>
          <p className="text-xs text-[#8A8A8A] font-sans">
            Try adjusting your price range, stock availability, or search terms to view more collection items.
          </p>
          <button
            onClick={resetAllFilters}
            className="px-5 py-2.5 rounded-full bg-[#0B0B0B] text-white text-xs font-semibold hover:bg-[#242424] transition-colors"
          >
            Reset All Filters
          </button>
        </div>
      ) : (
        <div className="space-y-8">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6 sm:gap-8">
            {displayedProducts.map((product) => (
              <ProductCard
                key={product.id}
                product={product}
                isWishlisted={wishlistIds.has(product.id)}
                onSelectProduct={onSelectProduct}
                onToggleWishlist={onToggleWishlist}
                onQuickRecommend={onQuickRecommend}
                onQuickView={onQuickView}
              />
            ))}
          </div>

          {filteredProducts.length > displayedProducts.length && (
            <div className="text-center pt-8 pb-4 space-y-3">
              <p className="text-xs text-[#8A8A8A] font-mono">
                Showing {displayedProducts.length} of {filteredProducts.length} items
              </p>
              <div className="flex flex-wrap items-center justify-center gap-3">
                <button
                  onClick={() => setDisplayLimit((prev) => prev + 48)}
                  className="px-6 py-3 rounded-full bg-[#0B0B0B] hover:bg-[#242424] text-white text-xs font-semibold shadow-md transition-all cursor-pointer"
                >
                  Load More Products (+48)
                </button>
                <button
                  onClick={() => setDisplayLimit(filteredProducts.length)}
                  className="px-6 py-3 rounded-full bg-[#141414] hover:bg-[#1C1C1C] text-[#C9AD82] border border-[#303030] text-xs font-semibold transition-all cursor-pointer"
                >
                  Show All {filteredProducts.length} Products
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    
      {/* Add Product Modal */}
      {isAddProductOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-black/75 p-4">
          <div className="my-6 w-full max-w-2xl rounded-2xl border border-[#303030] bg-[#141414] p-6 shadow-2xl sm:p-8">
            <div className="mb-6 flex items-center justify-between">
              <div>
                <h2 className="text-xl font-bold text-[#F5F5F5]">
                  Add New Product
                </h2>
                <p className="mt-1 text-xs text-[#A3A3A3]">
                  New catalog item · Starts with zero sales history
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsAddProductOpen(false)}
                className="rounded-full p-2 text-[#A3A3A3] hover:bg-[#252525]"
                aria-label="Close form"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleCreateProduct} className="space-y-5">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <label className="space-y-2 text-xs text-[#C9AD82]">
                  Product name *
                  <input
                    required
                    value={newProduct.name}
                    onChange={(e) => setNewProduct({ ...newProduct, name: e.target.value })}
                    className="w-full rounded-lg border border-[#303030] bg-[#0B0B0B] p-3 text-sm text-white"
                    placeholder="e.g. Linen Summer Shirt"
                  />
                </label>

                <label className="space-y-2 text-xs text-[#C9AD82]">
                  Category *
                  <select
                    value={newProduct.category}
                    onChange={(e) => setNewProduct({ ...newProduct, category: e.target.value })}
                    className="w-full rounded-lg border border-[#303030] bg-[#0B0B0B] p-3 text-sm text-white"
                  >
                    {['Outerwear', 'Dresses', 'Tops', 'Bottoms', 'Footwear', 'Accessories'].map((category) => (
                      <option key={category} value={category}>{category}</option>
                    ))}
                  </select>
                </label>

                <label className="space-y-2 text-xs text-[#C9AD82]">
                  Subcategory
                  <input
                    value={newProduct.subCategory}
                    onChange={(e) => setNewProduct({ ...newProduct, subCategory: e.target.value })}
                    className="w-full rounded-lg border border-[#303030] bg-[#0B0B0B] p-3 text-sm text-white"
                    placeholder="e.g. Shirt"
                  />
                </label>

                <label className="space-y-2 text-xs text-[#C9AD82]">
                  Price *
                  <input
                    required
                    type="number"
                    min="0"
                    step="0.01"
                    value={newProduct.price}
                    onChange={(e) => setNewProduct({ ...newProduct, price: e.target.value })}
                    className="w-full rounded-lg border border-[#303030] bg-[#0B0B0B] p-3 text-sm text-white"
                    placeholder="e.g. 49.99"
                  />
                </label>

                <label className="space-y-2 text-xs text-[#C9AD82] sm:col-span-2">
                  Image URL *
                  <input
                    required
                    type="url"
                    value={newProduct.imageUrl}
                    onChange={(e) => setNewProduct({ ...newProduct, imageUrl: e.target.value })}
                    className="w-full rounded-lg border border-[#303030] bg-[#0B0B0B] p-3 text-sm text-white"
                    placeholder="https://example.com/product.jpg"
                  />
                </label>

                <label className="space-y-2 text-xs text-[#C9AD82]">
                  Color
                  <input
                    value={newProduct.color}
                    onChange={(e) => setNewProduct({ ...newProduct, color: e.target.value })}
                    className="w-full rounded-lg border border-[#303030] bg-[#0B0B0B] p-3 text-sm text-white"
                  />
                </label>

                <label className="space-y-2 text-xs text-[#C9AD82]">
                  Color hex
                  <input
                    type="color"
                    value={newProduct.colorHex}
                    onChange={(e) => setNewProduct({ ...newProduct, colorHex: e.target.value })}
                    className="h-11 w-full rounded-lg border border-[#303030] bg-[#0B0B0B] p-2"
                  />
                </label>

                <label className="space-y-2 text-xs text-[#C9AD82]">
                  Fabric
                  <input
                    value={newProduct.fabric}
                    onChange={(e) => setNewProduct({ ...newProduct, fabric: e.target.value })}
                    className="w-full rounded-lg border border-[#303030] bg-[#0B0B0B] p-3 text-sm text-white"
                  />
                </label>

                <label className="space-y-2 text-xs text-[#C9AD82]">
                  Style
                  <input
                    value={newProduct.style}
                    onChange={(e) => setNewProduct({ ...newProduct, style: e.target.value })}
                    className="w-full rounded-lg border border-[#303030] bg-[#0B0B0B] p-3 text-sm text-white"
                  />
                </label>

                <label className="space-y-2 text-xs text-[#C9AD82]">
                  Season
                  <select
                    value={newProduct.season}
                    onChange={(e) => setNewProduct({ ...newProduct, season: e.target.value })}
                    className="w-full rounded-lg border border-[#303030] bg-[#0B0B0B] p-3 text-sm text-white"
                  >
                    {['Spring', 'Summer', 'Autumn', 'Winter', 'All-Season'].map((season) => (
                      <option key={season} value={season}>{season}</option>
                    ))}
                  </select>
                </label>

                <label className="space-y-2 text-xs text-[#C9AD82]">
                  Gender
                  <select
                    value={newProduct.gender}
                    onChange={(e) => setNewProduct({ ...newProduct, gender: e.target.value })}
                    className="w-full rounded-lg border border-[#303030] bg-[#0B0B0B] p-3 text-sm text-white"
                  >
                    {['Women', 'Men', 'Unisex'].map((gender) => (
                      <option key={gender} value={gender}>{gender}</option>
                    ))}
                  </select>
                </label>

                <label className="space-y-2 text-xs text-[#C9AD82]">
                  Stock quantity
                  <input
                    type="number"
                    min="0"
                    step="1"
                    value={newProduct.stockCount}
                    onChange={(e) => setNewProduct({ ...newProduct, stockCount: e.target.value })}
                    className="w-full rounded-lg border border-[#303030] bg-[#0B0B0B] p-3 text-sm text-white"
                  />
                </label>

                <label className="space-y-2 text-xs text-[#C9AD82] sm:col-span-2">
                  Description
                  <textarea
                    rows={3}
                    value={newProduct.description}
                    onChange={(e) => setNewProduct({ ...newProduct, description: e.target.value })}
                    className="w-full rounded-lg border border-[#303030] bg-[#0B0B0B] p-3 text-sm text-white"
                    placeholder="Describe the product..."
                  />
                </label>
              </div>

              {productFormError && (
                <p role="alert" className="rounded-lg border border-red-900 bg-red-950/30 p-3 text-sm text-red-300">
                  {productFormError}
                </p>
              )}

              <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
                <button
                  type="button"
                  onClick={() => setIsAddProductOpen(false)}
                  className="rounded-full border border-[#303030] px-5 py-3 text-xs text-white hover:bg-[#252525]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSavingProduct}
                  className="inline-flex items-center justify-center gap-2 rounded-full bg-[#C9AD82] px-6 py-3 text-xs font-bold text-[#141414] disabled:opacity-60"
                >
                  {isSavingProduct && <Loader2 className="h-4 w-4 animate-spin" />}
                  {isSavingProduct ? 'Saving...' : 'Save Product'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

