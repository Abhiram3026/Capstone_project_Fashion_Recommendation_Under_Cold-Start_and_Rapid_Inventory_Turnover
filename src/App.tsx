import React, { useEffect, useState } from 'react';

import {
  ActiveScreen,
  Product,
  RecommendationResult,
} from './types';

import { Navbar } from './components/Navbar';
import { HomeScreen } from './components/HomeScreen';
import { CatalogScreen } from './components/CatalogScreen';
import { ProductDetailScreen } from './components/ProductDetailScreen';
import { QuickViewModal } from './components/QuickViewModal';
import { VisualSearchScreen } from './components/VisualSearchScreen';
import { RecommendationScreen } from './components/RecommendationScreen';
import { ColdStartDemoScreen } from './components/ColdStartDemoScreen';
import { InventoryScreen } from './components/InventoryScreen';
import { ModelDashboardScreen } from './components/ModelDashboardScreen';
import { MethodologyScreen } from './components/MethodologyScreen';
import { SafeImage } from './components/SafeImage';

import {
  RefreshCw,
  ShoppingBag,
  X,
  Trash2,
  Heart,
  AlertCircle,
} from 'lucide-react';

interface CartItem {
  product: Product;
  quantity: number;
}

const readSalesHistoryCount = (value: unknown): number => {
  if (typeof value !== 'number' && typeof value !== 'string') return -1;
  if (typeof value === 'string' && value.trim() === '') return -1;
  const count = Number(value);
  return Number.isFinite(count) && count >= 0 ? count : -1;
};

export default function App() {
  const [activeScreen, setActiveScreen] =
    useState<ActiveScreen>('home');
  const [catalogSearchQuery, setCatalogSearchQuery] = useState('');
  const [catalogCategory, setCatalogCategory] = useState('All');
  const [demoModeEnabled, setDemoModeEnabled] = useState(false);

  const [products, setProducts] = useState<Product[]>([]);

  const [selectedProduct, setSelectedProduct] =
    useState<Product | null>(null);
  const [quickViewProduct, setQuickViewProduct] = useState<Product | null>(null);

  const [similarProducts, setSimilarProducts] =
    useState<RecommendationResult[]>([]);

  const [recSeed, setRecSeed] =
    useState<Product | undefined>(undefined);

  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const [toastMessage, setToastMessage] =
    useState<string | null>(null);

  // Shopping cart
  const [cart, setCart] = useState<CartItem[]>([]);
  const [isCartOpen, setIsCartOpen] = useState<boolean>(false);

  // Wishlist
  const [wishlistIds, setWishlistIds] =
    useState<Set<string>>(new Set());

  const [isWishlistOpen, setIsWishlistOpen] =
    useState<boolean>(false);

  // Load products when the app starts
  useEffect(() => {
    fetchProducts();
  }, [demoModeEnabled]);

  // Display a temporary notification
  const showToast = (message: string) => {
    setToastMessage(message);

    window.setTimeout(() => {
      setToastMessage(null);
    }, 4000);
  };

  const fetchProducts = async () => {
    setIsLoading(true);
    setErrorMessage(null);

    const demoQuery = demoModeEnabled ? '?demo_mode=true' : '';
    let apiUrl = `http://127.0.0.1:8000/api/products${demoQuery}`;

    try {
      let response: Response;
      try {
        response = await fetch(apiUrl);
      } catch {
        apiUrl = `/api/products${demoQuery}`;
        response = await fetch(apiUrl);
      }

      if (!response.ok) {
        throw new Error(`HTTP ${response.status}: Failed to load catalog from backend.`);
      }

      const data = await response.json();
      console.log("Raw API response:", data);

      const rawProducts: any[] = Array.isArray(data) ? data : (data.products || []);
      console.log("API product count:", rawProducts.length);

      const mappedProducts: Product[] = rawProducts.map((p: any) => {
        const rawSalesCount = p.salesHistoryCount ?? p.sales_history_count;
        const salesHistoryCount = readSalesHistoryCount(rawSalesCount);

        return ({
        id: String(p.id ?? ''),
        name: String(p.name ?? 'Untitled Product'),
        category: p.category ?? 'Tops',
        frontendCategory: p.frontendCategory ?? p.frontend_category ?? null,
        subCategory: String(p.subCategory ?? p.sub_category ?? ''),
        price: Number(p.price ?? 0),
        imageUrl: String(p.imageUrl ?? p.image_url ?? ''),
        color: String(p.color ?? 'Unknown'),
        colorHex: String(p.colorHex ?? p.color_hex ?? '#808080'),
        colorPalette: Array.isArray(p.colorPalette) ? p.colorPalette : (Array.isArray(p.color_palette) ? p.color_palette : [p.colorHex ?? '#808080']),
        fabric: String(p.fabric ?? 'Unknown'),
        style: String(p.style ?? 'Casual'),
        season: p.season ?? 'All-Season',
        gender: p.gender ?? 'Unisex',
        salesHistoryCount,
        inStock: Boolean(p.inStock ?? p.in_stock ?? true),
        stockCount: Number(p.stockCount ?? p.stock_count ?? 0),
        description: String(p.description ?? ''),
        createdAt: String(p.createdAt ?? p.created_at ?? ''),
        isColdStart: salesHistoryCount === 0 || Boolean(p.demoColdStart),
        demoColdStart: Boolean(p.demoColdStart),
        demoInteractionCount: p.demoInteractionCount ?? null,
        realSalesHistoryCount:
          typeof p.realSalesHistoryCount === 'number'
            ? p.realSalesHistoryCount
            : null,
        tags: Array.isArray(p.tags) ? p.tags : []
        });
      });

      console.log("Final products passed to UI:", mappedProducts.length);
      console.log("FINAL DATABASE PRODUCTS DISPLAYED:", mappedProducts.length);

      setProducts(mappedProducts);
    } catch (error: any) {
      console.error('Error loading products from FastAPI backend:', error);
      setErrorMessage(error.message || 'Could not connect to FastAPI backend (http://127.0.0.1:8000).');
      setProducts([]);
    } finally {
      setIsLoading(false);
    }
  };

  // Open product details
  const handleSelectProduct = async (product: Product) => {
    setSelectedProduct(product);
    setSimilarProducts([]);

    try {
      const response = await fetch(
        `/api/products/${encodeURIComponent(String(product.id))}`
      );

      if (!response.ok) {
        throw new Error('Product details request failed');
      }

      const data = await response.json();

      if (data.product) {
        setSelectedProduct({
          ...product,
          ...data.product,
          id: String(data.product.id ?? product.id),
          salesHistoryCount: readSalesHistoryCount(
            data.product.salesHistoryCount ??
            data.product.sales_history_count ??
            product.salesHistoryCount
          ),
          isColdStart: product.salesHistoryCount === 0,
          demoColdStart: product.demoColdStart,
          demoInteractionCount: product.demoInteractionCount,
          realSalesHistoryCount: product.realSalesHistoryCount,
        });
      }

      if (Array.isArray(data.similarRecommendations)) {
        setSimilarProducts(data.similarRecommendations);
      }
    } catch (error) {
      console.warn(
        'Could not load product details from FastAPI.',
        error
      );

      // Keep the selected local product if the backend is unavailable
      setSelectedProduct(product);
      setSimilarProducts([]);
    }

    setActiveScreen('product_detail');

    window.scrollTo({
      top: 0,
      behavior: 'smooth',
    });
  };

  // Open recommendations for a product
  const handleQuickRecommend = (product: Product) => {
    setRecSeed(product);
    setActiveScreen('for_you');

    window.scrollTo({
      top: 0,
      behavior: 'smooth',
    });
  };

  const handleQuickView = (product: Product) => {
    setQuickViewProduct(product);
  };

  const handleDemoRecommendation = (product: Product) => {
    setRecSeed(product);
    setActiveScreen('for_you');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleToggleDemoMode = (enabled: boolean) => {
    setIsLoading(true);
    setDemoModeEnabled(enabled);
    if (!enabled) {
      setRecSeed((currentSeed) => currentSeed?.demoColdStart ? undefined : currentSeed);
    }
  };

  // Add or remove a product from the wishlist
  const handleToggleWishlist = (product: Product) => {
    setWishlistIds((previousIds) => {
      const nextIds = new Set(previousIds);

      if (nextIds.has(String(product.id))) {
        nextIds.delete(String(product.id));

        showToast(
          `Removed "${product.name}" from your wishlist.`
        );
      } else {
        nextIds.add(String(product.id));

        showToast(
          `Saved "${product.name}" to your wishlist.`
        );
      }

      return nextIds;
    });
  };

  // Add a product to the cart
  const handleAddToCart = (product: Product) => {
    setCart((previousCart) => {
      const existingItem = previousCart.find(
        (item) => String(item.product.id) === String(product.id)
      );

      if (existingItem) {
        return previousCart.map((item) =>
          String(item.product.id) === String(product.id)
            ? {
                ...item,
                quantity: item.quantity + 1,
              }
            : item
        );
      }

      return [
        ...previousCart,
        {
          product,
          quantity: 1,
        },
      ];
    });

    showToast(`Added "${product.name}" to your bag.`);
  };

  // Remove a product from the cart
  const handleRemoveFromCart = (productId: string) => {
    setCart((previousCart) =>
      previousCart.filter(
        (item) => String(item.product.id) !== String(productId)
      )
    );
  };

  // Update product stock
  const handleUpdateStock = async (
    id: string,
    inStock: boolean,
    count: number
  ) => {
    try {
      const response = await fetch(
        `/api/products/${encodeURIComponent(String(id))}/stock`,
        {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            inStock,
            stockCount: count,
          }),
        }
      );

      if (!response.ok) {
        throw new Error('Stock update failed');
      }

      const data = await response.json();

      if (data.success) {
        setProducts((previousProducts) =>
          previousProducts.map((product) =>
            String(product.id) === String(id)
              ? {
                  ...product,
                  inStock: data.inStock,
                  stockCount: data.stockCount,
                }
              : product
          )
        );

        setSelectedProduct((previousProduct) =>
          previousProduct &&
          String(previousProduct.id) === String(id)
            ? {
                ...previousProduct,
                inStock: data.inStock,
                stockCount: data.stockCount,
              }
            : previousProduct
        );

        showToast(
          data.inStock
            ? `Stock updated: IN STOCK (${data.stockCount} units)`
            : 'Stock updated: OUT OF STOCK'
        );
      }
    } catch (error) {
      console.error('Failed to update stock:', error);

      showToast(
        'Stock update failed. Please check the backend.'
      );
    }
  };

  // Reset sales history for a product
  const handleResetSales = async (id: string) => {
    try {
      const response = await fetch(
        `/api/products/${encodeURIComponent(String(id))}/sales`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            salesHistoryCount: 0,
          }),
        }
      );

      if (!response.ok) {
        throw new Error('Sales reset failed');
      }

      const data = await response.json();

      if (data.success) {
        setProducts((previousProducts) =>
          previousProducts.map((product) =>
            String(product.id) === String(id)
              ? {
                  ...product,
                  salesHistoryCount: 0,
                  isColdStart: true,
                }
              : product
          )
        );

        setSelectedProduct((previousProduct) =>
          previousProduct &&
          String(previousProduct.id) === String(id)
            ? {
                ...previousProduct,
                salesHistoryCount: 0,
                isColdStart: true,
              }
            : previousProduct
        );

        showToast(
          'Sales reset to 0. Product is now in Cold-Start status.'
        );
      }
    } catch (error) {
      console.error(
        'Failed to reset sales history:',
        error
      );

      showToast(
        'Sales reset failed. Please check the backend.'
      );
    }
  };

  // Calculated values
  const coldStartCount = products.filter(
    (product) => product.salesHistoryCount === 0,
  ).length;
  const demoColdStartCount = products.filter(
    (product) => Boolean(product.demoColdStart),
  ).length;

  const cartTotalCount = cart.reduce(
    (total, item) => total + item.quantity,
    0
  );

  const cartSubtotal = cart.reduce(
    (total, item) =>
      total + item.product.price * item.quantity,
    0
  );

  const wishlistedProducts = products.filter((product) =>
    wishlistIds.has(String(product.id))
  );

  return (
    <div className="min-h-screen bg-[#141414] text-[#F5F5F5] flex flex-col font-sans antialiased selection:bg-[#8C6D4F] selection:text-white">
      {/* Navigation */}
      <Navbar
        activeScreen={activeScreen}
        setActiveScreen={setActiveScreen}
        coldStartCount={coldStartCount}
        demoColdStartCount={demoColdStartCount}
        wishlistCount={wishlistIds.size}
        onOpenWishlist={() => setIsWishlistOpen(true)}
        cartCount={cartTotalCount}
        onOpenCart={() => setIsCartOpen(true)}
        searchQuery={catalogSearchQuery}
        onSearchQueryChange={setCatalogSearchQuery}
      />

      {/* Toast notification */}
      {toastMessage && (
        <div className="fixed bottom-6 right-6 z-50 bg-[#0B0B0B] text-[#F5F5F5] text-xs px-5 py-3.5 rounded-2xl shadow-xl border border-[#332F2A] flex items-center gap-2.5">
          <span className="w-2 h-2 rounded-full bg-[#C9AD82]" />
          <span>{toastMessage}</span>
        </div>
      )}

      {/* Main content */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-12">
        {isLoading && products.length === 0 ? (
          <div className="min-h-[60vh] flex flex-col items-center justify-center space-y-3">
            <RefreshCw className="w-8 h-8 text-[#C9AD82] animate-spin" />

            <p className="font-mono text-xs text-[#8A8A8A]">
              Loading fashion catalog from database (http://127.0.0.1:8000)...
            </p>
          </div>
        ) : errorMessage && products.length === 0 ? (
          <div className="min-h-[60vh] flex flex-col items-center justify-center space-y-4 text-center px-4">
            <div className="w-12 h-12 rounded-full bg-[#2B1818] flex items-center justify-center text-[#F0A6A6]">
              <AlertCircle className="w-6 h-6" />
            </div>

            <div className="space-y-1 max-w-md">
              <h3 className="text-lg font-bold text-[#F5F5F5]">FastAPI Backend Unavailable</h3>
              <p className="text-xs text-[#8A8A8A]">{errorMessage}</p>
            </div>

            <button
              onClick={fetchProducts}
              className="px-5 py-2.5 rounded-full bg-[#0B0B0B] hover:bg-[#242424] text-white text-xs font-semibold flex items-center gap-2"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Retry Connection</span>
            </button>
          </div>
        ) : !isLoading && products.length === 0 ? (
          <div className="min-h-[60vh] flex flex-col items-center justify-center space-y-3 text-center px-4">
            <p className="text-sm font-medium text-[#8A8A8A]">
              No products found in the database catalog.
            </p>

            <button
              onClick={fetchProducts}
              className="px-4 py-2 rounded-full border border-[#C9AD82] text-xs font-semibold text-[#C9AD82]"
            >
              Reload Catalog
            </button>
          </div>
        ) : (
          <>
            {activeScreen === 'home' && (
              <HomeScreen
                products={products}
                demoModeEnabled={demoModeEnabled}
                isLoadingProducts={isLoading}
                onToggleDemoMode={handleToggleDemoMode}
                onNavigate={setActiveScreen}
                onSelectCategory={(category) => {
                  setCatalogCategory(category);
                  setActiveScreen('shop');
                }}
                onSelectProduct={handleSelectProduct}
                wishlistIds={wishlistIds}
                onToggleWishlist={handleToggleWishlist}
                onQuickView={handleQuickView}
              />
            )}

            {(activeScreen === 'shop' ||
              activeScreen === 'catalog') && (
              <CatalogScreen
                products={products}
                onProductCreated={(product) => {
                  setProducts((previousProducts) => [
                    product,
                    ...previousProducts.filter((p) => p.id !== product.id),
                  ]);
                  setActiveScreen('new_arrivals');
                  showToast(`"${product.name}" added successfully with 0 sales.`);
                }}
                demoModeEnabled={demoModeEnabled}
                isLoadingProducts={isLoading}
                onSelectProduct={handleSelectProduct}
                onQuickRecommend={handleQuickRecommend}
                onQuickView={handleQuickView}
                onNavigateColdStart={() =>
                  setActiveScreen('cold_start_demo')
                }
                wishlistIds={wishlistIds}
                onToggleWishlist={handleToggleWishlist}
                initialCategory={catalogCategory}
                searchQuery={catalogSearchQuery}
                onSearchQueryChange={setCatalogSearchQuery}
              />
            )}

            {activeScreen === 'new_arrivals' && (
              <CatalogScreen
                products={products}
                onProductCreated={(product) => {
                  setProducts((previousProducts) => [
                    product,
                    ...previousProducts.filter((p) => p.id !== product.id),
                  ]);
                  setActiveScreen('new_arrivals');
                  showToast(`"${product.name}" added successfully with 0 sales.`);
                }}
                demoModeEnabled={demoModeEnabled}
                isLoadingProducts={isLoading}
                onSelectProduct={handleSelectProduct}
                onQuickRecommend={handleQuickRecommend}
                onQuickView={handleQuickView}
                onNavigateColdStart={() =>
                  setActiveScreen('cold_start_demo')
                }
                wishlistIds={wishlistIds}
                onToggleWishlist={handleToggleWishlist}
                initialFilterNewArrivals={true}
                searchQuery={catalogSearchQuery}
                onSearchQueryChange={setCatalogSearchQuery}
              />
            )}

            {(activeScreen === 'product_detail' ||
              activeScreen === 'product_details') &&
              selectedProduct && (
                <ProductDetailScreen
                  product={selectedProduct}
                  similarProducts={similarProducts}
                  onBack={() => setActiveScreen('shop')}
                  onSelectProduct={handleSelectProduct}
                  onUpdateStock={handleUpdateStock}
                  isWishlisted={wishlistIds.has(
                    String(selectedProduct.id)
                  )}
                  onToggleWishlist={handleToggleWishlist}
                  onAddToCart={handleAddToCart}
                />
              )}

            {activeScreen === 'visual_search' && (
              <VisualSearchScreen
                onSelectProduct={handleSelectProduct}
              />
            )}

            {(activeScreen === 'for_you' ||
              activeScreen === 'recommendations') && (
              <RecommendationScreen
                products={products}
                initialSeed={recSeed}
                demoModeEnabled={demoModeEnabled}
                onSelectProduct={handleSelectProduct}
                wishlistIds={wishlistIds}
                onToggleWishlist={handleToggleWishlist}
              />
            )}

            {activeScreen === 'cold_start_demo' && (
              <ColdStartDemoScreen
                products={products}
                demoModeEnabled={demoModeEnabled}
                onToggleDemoMode={handleToggleDemoMode}
                onRequestDemoRecommendations={handleDemoRecommendation}
                onSelectProduct={handleSelectProduct}
              />
            )}

            {activeScreen === 'inventory' && (
              <InventoryScreen
                products={products}
                onUpdateStock={handleUpdateStock}
                onResetSales={handleResetSales}
                onSelectProduct={handleSelectProduct}
              />
            )}

            {activeScreen === 'model_dashboard' && (
              <ModelDashboardScreen />
            )}

            {activeScreen === 'methodology' && (
              <MethodologyScreen />
            )}
          </>
        )}
      </main>

      {quickViewProduct && (
        <QuickViewModal
          product={quickViewProduct}
          isWishlisted={wishlistIds.has(quickViewProduct.id)}
          onClose={() => setQuickViewProduct(null)}
          onSelectProduct={(product) => {
            setQuickViewProduct(null);
            void handleSelectProduct(product);
          }}
          onToggleWishlist={handleToggleWishlist}
          onAddToCart={handleAddToCart}
        />
      )}

      {/* Shopping cart drawer */}
      {isCartOpen && (
        <div className="fixed inset-0 z-50 bg-[#0B0B0B]/60 backdrop-blur-sm flex justify-end">
          <div className="bg-[#141414] w-full max-w-md h-full flex flex-col justify-between p-6 sm:p-8 shadow-2xl">
            <div className="space-y-6">
              <div className="flex items-center justify-between border-b border-[#303030] pb-4">
                <div className="flex items-center gap-2">
                  <ShoppingBag className="w-5 h-5 text-[#C9AD82]" />

                  <h3 className="text-xl font-bold text-[#F5F5F5]">
                    Shopping Bag ({cartTotalCount})
                  </h3>
                </div>

                <button
                  onClick={() => setIsCartOpen(false)}
                  className="p-1 rounded-full text-[#8A8A8A] hover:bg-[#1C1C1C]"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {cart.length === 0 ? (
                <div className="py-20 text-center space-y-3">
                  <ShoppingBag className="w-10 h-10 text-[#8A8A8A] mx-auto opacity-50" />

                  <p className="text-sm font-medium">
                    Your shopping bag is empty
                  </p>

                  <p className="text-xs text-[#8A8A8A]">
                    Explore our collection and add your favorite pieces.
                  </p>

                  <button
                    onClick={() => {
                      setIsCartOpen(false);
                      setActiveScreen('shop');
                    }}
                    className="mt-2 px-5 py-2.5 rounded-full bg-[#0B0B0B] text-white text-xs font-semibold"
                  >
                    Browse Shop
                  </button>
                </div>
              ) : (
                <div className="space-y-4 max-h-[60vh] overflow-y-auto pr-1">
                  {cart.map((item, index) => (
                    <div
                      key={`${item.product.id}-${index}`}
                      className="pt-3 flex gap-4 items-center border-b border-[#303030] pb-3"
                    >
                      <div className="w-14 h-18 rounded-xl overflow-hidden bg-[#1C1C1C] shrink-0">
                        <SafeImage
                          src={item.product.imageUrl}
                          alt={item.product.name}
                        />
                      </div>

                      <div className="flex-1 text-xs space-y-1">
                        <h4 className="font-bold text-sm text-[#F5F5F5]">
                          {item.product.name}
                        </h4>

                        <div className="text-[#8A8A8A] text-[11px]">
                          Quantity: {item.quantity}
                        </div>

                        <div className="font-mono font-bold text-[#F5F5F5]">
                          $
                          {(
                            item.product.price * item.quantity
                          ).toFixed(2)}
                        </div>
                      </div>

                      <button
                        onClick={() =>
                          handleRemoveFromCart(
                            String(item.product.id)
                          )
                        }
                        className="p-2 text-[#8A8A8A] hover:text-[#D32F2F]"
                        title="Remove item"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {cart.length > 0 && (
              <div className="pt-6 border-t border-[#303030] space-y-4">
                <div className="flex items-baseline justify-between text-sm">
                  <span className="text-[#8A8A8A]">
                    Subtotal
                  </span>

                  <span className="font-mono text-xl font-bold">
                    ${cartSubtotal.toFixed(2)}
                  </span>
                </div>

                <p className="rounded-xl border border-[#303030] px-4 py-3 text-xs leading-5 text-[#8A8A8A]">
                  Checkout and payment are not available in this research prototype.
                  Your bag remains a local shopping demo.
                </p>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Wishlist drawer */}
      {isWishlistOpen && (
        <div className="fixed inset-0 z-50 bg-[#0B0B0B]/60 backdrop-blur-sm flex justify-end">
          <div className="bg-[#141414] w-full max-w-md h-full flex flex-col p-6 sm:p-8 shadow-2xl">
            <div className="space-y-6">
              <div className="flex items-center justify-between border-b border-[#303030] pb-4">
                <div className="flex items-center gap-2">
                  <Heart className="w-5 h-5 text-[#C9AD82] fill-[#8C6D4F]" />

                  <h3 className="text-xl font-bold text-[#F5F5F5]">
                    Wishlist ({wishlistIds.size})
                  </h3>
                </div>

                <button
                  onClick={() => setIsWishlistOpen(false)}
                  className="p-1 rounded-full text-[#8A8A8A] hover:bg-[#1C1C1C]"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {wishlistedProducts.length === 0 ? (
                <div className="py-20 text-center space-y-3">
                  <Heart className="w-10 h-10 text-[#8A8A8A] mx-auto opacity-50" />

                  <p className="text-sm font-medium">
                    Your wishlist is empty
                  </p>

                  <p className="text-xs text-[#8A8A8A]">
                    Click the heart icon on a product to save it here.
                  </p>
                </div>
              ) : (
                <div className="space-y-4 max-h-[70vh] overflow-y-auto">
                  {wishlistedProducts.map((product) => (
                    <div
                      key={String(product.id)}
                      className="pt-3 flex gap-4 items-center border-b border-[#303030] pb-3"
                    >
                      <div className="w-14 h-18 rounded-xl overflow-hidden bg-[#1C1C1C] shrink-0">
                        <SafeImage
                          src={product.imageUrl}
                          alt={product.name}
                        />
                      </div>

                      <div className="flex-1 text-xs space-y-1">
                        <h4 className="font-bold text-sm text-[#F5F5F5]">
                          {product.name}
                        </h4>

                        <div className="font-mono text-[#C9AD82]">
                          ${product.price.toFixed(2)} • {product.category}
                        </div>

                        <button
                          onClick={() => {
                            handleSelectProduct(product);
                            setIsWishlistOpen(false);
                          }}
                          className="text-[11px] text-[#F5F5F5] font-semibold underline"
                        >
                          Inspect Product
                        </button>
                      </div>

                      <button
                        onClick={() =>
                          handleToggleWishlist(product)
                        }
                        className="p-2 text-[#8A8A8A] hover:text-[#D32F2F]"
                        title="Remove from wishlist"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Footer */}
      <footer className="border-t border-[#303030] bg-[#141414] text-xs text-[#A3A3A3] mt-16">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 space-y-8">
          <div className="grid grid-cols-1 md:grid-cols-4 gap-8">
            <div className="space-y-2 md:col-span-2">
              <div className="text-2xl font-bold text-[#F5F5F5]">
                MODAL{' '}
                <span className="font-normal text-[#C9AD82]">
                  /
                </span>{' '}
                ATELIER
              </div>

              <p className="text-xs text-[#8A8A8A] max-w-md leading-relaxed">
                BTech Capstone Project: Fashion Recommendation Under
                  Cold-Start and Rapid Inventory Turnover. An item-discovery
                  study using catalog metadata, transaction baselines, and
                  availability-aware filtering.
              </p>
            </div>

            <div className="space-y-2">
              <span className="text-[10px] uppercase tracking-widest text-[#C9AD82] font-bold">
                Catalog Experience
              </span>

              <ul className="space-y-1.5 text-xs text-[#A3A3A3]">
                <li>
                  <button onClick={() => setActiveScreen('home')}>
                    Editorial Homepage
                  </button>
                </li>

                <li>
                  <button onClick={() => setActiveScreen('shop')}>
                    Collection Catalog
                  </button>
                </li>

                <li>
                  <button
                    onClick={() => setActiveScreen('visual_search')}
                  >
                    Visual Image Search
                  </button>
                </li>

                <li>
                  <button onClick={() => setActiveScreen('for_you')}>
                    Personalized For You
                  </button>
                </li>

                <li>
                  <button
                    onClick={() => setActiveScreen('new_arrivals')}
                  >
                    Zero-Sales Drops
                  </button>
                </li>
              </ul>
            </div>

            <div className="space-y-2">
              <span className="text-[10px] uppercase tracking-widest text-[#C9AD82] font-bold">
                Research Lab
              </span>

              <ul className="space-y-1.5 text-xs text-[#A3A3A3]">
                <li>
                  <button
                    onClick={() =>
                      setActiveScreen('cold_start_demo')
                    }
                  >
                    Cold-Start Experiment
                  </button>
                </li>

                <li>
                  <button
                    onClick={() =>
                      setActiveScreen('model_dashboard')
                    }
                  >
                    Model Evaluation & Metrics
                  </button>
                </li>

                <li>
                  <button
                    onClick={() => setActiveScreen('inventory')}
                  >
                    Inventory Turnover Manager
                  </button>
                </li>

                <li>
                  <button
                    onClick={() => setActiveScreen('methodology')}
                  >
                    Thesis & Mathematical Docs
                  </button>
                </li>
              </ul>
            </div>
          </div>

          <div className="pt-6 border-t border-[#303030] flex flex-col sm:flex-row items-center justify-between gap-4 text-[11px]">
            <div>
              © 2026 BTech Computer Science & Engineering Capstone.
            </div>

            <div className="flex items-center gap-2">
              <span className="w-2 h-2 rounded-full bg-[#2E7D32]" />

              <span className="text-[#2E7D32] font-semibold">
                FastAPI Recommendation Server Active
              </span>
            </div>
          </div>
        </div>
      </footer>
    </div>
  );
}