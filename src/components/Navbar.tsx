import React, { useState, useRef, useEffect } from 'react';
import { ActiveScreen } from '../types';
import { 
  ShoppingBag, 
  Camera, 
  Sparkles, 
  Flame, 
  FlaskConical, 
  ChevronDown, 
  SlidersHorizontal, 
  BarChart3, 
  BookOpen, 
  Heart,
  Menu,
  X,
  Zap,
  Search,
  UserRound,
} from 'lucide-react';

interface NavbarProps {
  activeScreen: ActiveScreen;
  setActiveScreen: (screen: ActiveScreen) => void;
  coldStartCount: number;
  demoColdStartCount: number;
  wishlistCount: number;
  onOpenWishlist?: () => void;
  cartCount?: number;
  onOpenCart?: () => void;
  searchQuery: string;
  onSearchQueryChange: (query: string) => void;
}

export const Navbar: React.FC<NavbarProps> = ({
  activeScreen,
  setActiveScreen,
  coldStartCount,
  demoColdStartCount,
  wishlistCount,
  onOpenWishlist,
  cartCount = 0,
  onOpenCart,
  searchQuery,
  onSearchQueryChange,
}) => {
  const [isResearchDropdownOpen, setIsResearchDropdownOpen] = useState<boolean>(false);
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState<boolean>(false);
  const dropdownRef = useRef<HTMLDivElement>(null);

  // Close dropdown on outside click
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setIsResearchDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const isResearchActive = [
    'cold_start_demo',
    'model_dashboard',
    'inventory',
    'methodology',
  ].includes(activeScreen);

  const handleNavClick = (screen: ActiveScreen) => {
    setActiveScreen(screen);
    setIsMobileMenuOpen(false);
    setIsResearchDropdownOpen(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSearch = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    handleNavClick('shop');
  };

  return (
    <header className="sticky top-0 z-50 bg-[#141414]/95 backdrop-blur-md border-b border-[#303030] transition-all">
      {/* Editorial Announcement Ribbon */}
      <div className="bg-[#0B0B0B] text-[#F5F5F5] text-[10px] py-2 px-4 text-center font-sans tracking-wide flex items-center justify-between sm:justify-center gap-4 border-b border-[#242424]">
        <span className="hidden sm:inline text-[#8A8A8A] uppercase tracking-widest text-[9px]">
          COLD-ATELIER
        </span>
        <div className="flex items-center gap-2 font-medium">
          <span className="w-1.5 h-1.5 rounded-full bg-[#C9AD82] animate-pulse"></span>
          <span>An editorial lens on the pieces worth finding</span>
        </div>
        <span className="hidden sm:inline text-[9px] font-mono text-[#C9AD82]">
          {coldStartCount} real zero-history · {demoColdStartCount} simulated arrivals
        </span>
      </div>

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="relative flex min-h-20 flex-wrap items-center justify-between gap-y-2 py-3 xl:h-20 xl:flex-nowrap xl:py-0">
          {/* Brand Logo */}
          <button
            onClick={() => handleNavClick('home')}
            className="text-left group focus:outline-none transition-transform active:scale-98"
          >
            <div className="font-editorial text-xl sm:text-3xl font-semibold tracking-tight text-[#F5F5F5] group-hover:text-[#C9AD82] transition-colors">
              COLD <span className="font-normal text-[#C9AD82]">/</span> ATELIER
            </div>
            <div className="text-[9px] uppercase tracking-[0.25em] text-[#8A8A8A] font-sans font-medium -mt-0.5">
              Fashion Discovery
            </div>
          </button>

          {/* Desktop Navigation */}
          <nav className="hidden xl:flex items-center space-x-1 font-sans text-[13px] tracking-wide">
            <button
              onClick={() => handleNavClick('home')}
              className={`px-3.5 py-2 rounded-full transition-all font-medium ${
                activeScreen === 'home'
                  ? 'text-[#F5F5F5] bg-[#1C1C1C] shadow-2xs font-semibold'
                  : 'text-[#A3A3A3] hover:text-[#F5F5F5] hover:bg-[#1C1C1C]'
              }`}
            >
              Home
            </button>

            <button
              onClick={() => handleNavClick('shop')}
              className={`px-3.5 py-2 rounded-full transition-all font-medium ${
                activeScreen === 'shop' || activeScreen === 'catalog'
                  ? 'text-[#F5F5F5] bg-[#1C1C1C] shadow-2xs font-semibold'
                  : 'text-[#A3A3A3] hover:text-[#F5F5F5] hover:bg-[#1C1C1C]'
              }`}
            >
              Shop
            </button>

            <button
              onClick={() => handleNavClick('visual_search')}
              className={`px-3.5 py-2 rounded-full transition-all font-medium flex items-center gap-1.5 ${
                activeScreen === 'visual_search'
                  ? 'text-[#F5F5F5] bg-[#1C1C1C] shadow-2xs font-semibold'
                  : 'text-[#A3A3A3] hover:text-[#F5F5F5] hover:bg-[#1C1C1C]'
              }`}
            >
              <Camera className="w-3.5 h-3.5 text-[#C9AD82]" />
              <span>Visual Search</span>
            </button>

            <button
              onClick={() => handleNavClick('for_you')}
              className={`px-3.5 py-2 rounded-full transition-all font-medium flex items-center gap-1.5 ${
                activeScreen === 'for_you' || activeScreen === 'recommendations'
                  ? 'text-[#F5F5F5] bg-[#1C1C1C] shadow-2xs font-semibold'
                  : 'text-[#A3A3A3] hover:text-[#F5F5F5] hover:bg-[#1C1C1C]'
              }`}
            >
              <Sparkles className="w-3.5 h-3.5 text-[#C9AD82]" />
              <span>For You</span>
            </button>

            <button
              onClick={() => handleNavClick('new_arrivals')}
              className={`px-3.5 py-2 rounded-full transition-all font-medium flex items-center gap-1.5 ${
                activeScreen === 'new_arrivals'
                  ? 'text-[#F5F5F5] bg-[#1C1C1C] shadow-2xs font-semibold'
                  : 'text-[#A3A3A3] hover:text-[#F5F5F5] hover:bg-[#1C1C1C]'
              }`}
            >
              <span>New Arrivals</span>
              <span className="text-[10px] font-mono px-1.5 py-0.2 rounded-full bg-[#8C6D4F]/15 text-[#C9AD82] font-bold">
                {coldStartCount}
              </span>
            </button>

            {/* Research Lab Dropdown */}
            <div className="relative" ref={dropdownRef}>
              <button
                onClick={() => setIsResearchDropdownOpen(!isResearchDropdownOpen)}
                className={`px-3.5 py-2 rounded-full transition-all font-medium flex items-center gap-1.5 ${
                  isResearchActive
                    ? 'text-[#F5F5F5] bg-[#1C1C1C] shadow-2xs font-semibold border border-[#303030]'
                    : 'text-[#A3A3A3] hover:text-[#F5F5F5] hover:bg-[#1C1C1C] border border-transparent'
                }`}
              >
                <FlaskConical className="w-3.5 h-3.5 text-[#C9AD82]" />
                <span>Research Lab</span>
                <ChevronDown
                  className={`w-3.5 h-3.5 transition-transform duration-200 ${
                    isResearchDropdownOpen ? 'rotate-180 text-[#C9AD82]' : 'text-[#8A8175]'
                  }`}
                />
              </button>

              {isResearchDropdownOpen && (
                <div className="absolute right-0 mt-2 w-72 bg-[#141414] border border-[#303030] rounded-2xl shadow-xl py-2 z-50 animate-in fade-in slide-in-from-top-2">
                  <div className="px-4 py-2 border-b border-[#303030] text-[10px] uppercase font-mono tracking-wider text-[#8A8A8A]">
                    Academic Research & Model Tools
                  </div>

                  <button
                    onClick={() => handleNavClick('cold_start_demo')}
                    className={`w-full px-4 py-2.5 text-left text-xs flex items-center gap-3 transition-colors ${
                      activeScreen === 'cold_start_demo'
                        ? 'bg-[#1C1C1C] text-[#C9AD82] font-semibold'
                        : 'text-[#E5E5E5] hover:bg-[#141414]'
                    }`}
                  >
                    <div className="w-7 h-7 rounded-lg bg-[#1C1C1C] flex items-center justify-center text-[#C9AD82]">
                      <Zap className="w-3.5 h-3.5" />
                    </div>
                    <div>
                      <div className="font-medium">Cold-Start Experiment</div>
                      <div className="text-[10px] text-[#8A8A8A]">Test 0-sales product discovery</div>
                    </div>
                  </button>

                  <button
                    onClick={() => handleNavClick('model_dashboard')}
                    className={`w-full px-4 py-2.5 text-left text-xs flex items-center gap-3 transition-colors ${
                      activeScreen === 'model_dashboard'
                        ? 'bg-[#1C1C1C] text-[#C9AD82] font-semibold'
                        : 'text-[#E5E5E5] hover:bg-[#141414]'
                    }`}
                  >
                    <div className="w-7 h-7 rounded-lg bg-[#1C1C1C] flex items-center justify-center text-[#C9AD82]">
                      <BarChart3 className="w-3.5 h-3.5" />
                    </div>
                    <div>
                      <div className="font-medium">Model Evaluation</div>
                      <div className="text-[10px] text-[#8A8A8A]">Saved evaluation results when available</div>
                    </div>
                  </button>

                  <button
                    onClick={() => handleNavClick('inventory')}
                    className={`w-full px-4 py-2.5 text-left text-xs flex items-center gap-3 transition-colors ${
                      activeScreen === 'inventory'
                        ? 'bg-[#1C1C1C] text-[#C9AD82] font-semibold'
                        : 'text-[#E5E5E5] hover:bg-[#141414]'
                    }`}
                  >
                    <div className="w-7 h-7 rounded-lg bg-[#1C1C1C] flex items-center justify-center text-[#C9AD82]">
                      <SlidersHorizontal className="w-3.5 h-3.5" />
                    </div>
                    <div>
                      <div className="font-medium">Inventory Turnover</div>
                      <div className="text-[10px] text-[#8A8A8A]">Availability-aware result filtering</div>
                    </div>
                  </button>

                  <button
                    onClick={() => handleNavClick('methodology')}
                    className={`w-full px-4 py-2.5 text-left text-xs flex items-center gap-3 transition-colors ${
                      activeScreen === 'methodology'
                        ? 'bg-[#1C1C1C] text-[#C9AD82] font-semibold'
                        : 'text-[#E5E5E5] hover:bg-[#141414]'
                    }`}
                  >
                    <div className="w-7 h-7 rounded-lg bg-[#1C1C1C] flex items-center justify-center text-[#C9AD82]">
                      <BookOpen className="w-3.5 h-3.5" />
                    </div>
                    <div>
                      <div className="font-medium">Research & Methodology</div>
                      <div className="text-[10px] text-[#8A8A8A]">Capstone thesis & architecture</div>
                    </div>
                  </button>
                </div>
              )}
            </div>
          </nav>

          <form
            onSubmit={handleSearch}
            className="hidden min-w-36 flex-1 xl:flex xl:max-w-56"
            role="search"
          >
            <label className="flex w-full items-center gap-2 rounded-full border border-[#303030] bg-[#101010] px-3 py-2">
              <Search className="h-4 w-4 shrink-0 text-[#8A8A8A]" />
              <input
                type="search"
                value={searchQuery}
                onChange={(event) => onSearchQueryChange(event.target.value)}
                placeholder="Search the collection"
                aria-label="Search the collection"
                className="w-full min-w-0 bg-transparent text-xs text-[#F5F5F5] outline-none placeholder:text-[#8A8A8A]"
              />
            </label>
          </form>

          {/* Right Action Icons */}
          <div className="flex items-center space-x-2">
            <div className="hidden items-center gap-1.5 px-2 text-xs text-[#A3A3A3] xl:flex" aria-label="Guest account">
              <UserRound className="h-4 w-4" />
              <span>Guest</span>
            </div>
            <button
              onClick={() => onOpenWishlist && onOpenWishlist()}
              aria-label="View Saved Wishlist"
              className="relative p-2.5 rounded-full text-[#E5E5E5] hover:text-[#C9AD82] hover:bg-[#1C1C1C] transition-colors cursor-pointer"
            >
              <Heart className="w-5 h-5" />
              {wishlistCount > 0 && (
                <span className="absolute top-1 right-1 w-4 h-4 rounded-full bg-[#8C6D4F] text-white text-[9px] font-mono font-bold flex items-center justify-center shadow-xs">
                  {wishlistCount}
                </span>
              )}
            </button>

            <button
              onClick={() => onOpenCart && onOpenCart()}
              aria-label="View Shopping Bag"
              className="relative p-2.5 rounded-full text-[#E5E5E5] hover:text-[#C9AD82] hover:bg-[#1C1C1C] transition-colors cursor-pointer"
            >
              <ShoppingBag className="w-5 h-5" />
              {cartCount > 0 && (
                <span className="absolute top-1 right-1 w-4 h-4 rounded-full bg-[#0B0B0B] text-white text-[9px] font-mono font-bold flex items-center justify-center shadow-xs">
                  {cartCount}
                </span>
              )}
            </button>

            {/* Mobile Hamburger Button */}
            <button
              onClick={() => setIsMobileMenuOpen(!isMobileMenuOpen)}
              aria-expanded={isMobileMenuOpen}
              className="xl:hidden p-2 rounded-full text-[#E5E5E5] hover:bg-[#1C1C1C] transition-colors"
              aria-label="Toggle navigation menu"
            >
              {isMobileMenuOpen ? <X className="w-6 h-6" /> : <Menu className="w-6 h-6" />}
            </button>
          </div>

          <form onSubmit={handleSearch} className="order-last basis-full pb-0 xl:hidden" role="search">
            <label className="flex items-center gap-2 rounded-full border border-[#303030] bg-[#101010] px-3 py-2.5">
              <Search className="h-4 w-4 shrink-0 text-[#8A8A8A]" />
              <input
                type="search"
                value={searchQuery}
                onChange={(event) => onSearchQueryChange(event.target.value)}
                placeholder="Search the collection"
                aria-label="Search the collection"
                className="w-full min-w-0 bg-transparent text-sm text-[#F5F5F5] outline-none placeholder:text-[#8A8A8A]"
              />
            </label>
          </form>
        </div>
      </div>

      {/* Mobile Drawer Menu */}
      {isMobileMenuOpen && (
        <div className="xl:hidden bg-[#141414] border-b border-[#303030] px-5 py-4 space-y-3 font-sans text-sm animate-in fade-in slide-in-from-top-2">
          <div className="flex flex-col space-y-1">
            <button
              onClick={() => handleNavClick('home')}
              className={`px-3 py-2 rounded-lg text-left font-medium ${
                activeScreen === 'home' ? 'bg-[#1C1C1C] text-[#F5F5F5] font-semibold' : 'text-[#A3A3A3]'
              }`}
            >
              Home
            </button>

            <button
              onClick={() => handleNavClick('shop')}
              className={`px-3 py-2 rounded-lg text-left font-medium ${
                activeScreen === 'shop' || activeScreen === 'catalog'
                  ? 'bg-[#1C1C1C] text-[#F5F5F5] font-semibold'
                  : 'text-[#A3A3A3]'
              }`}
            >
              Shop Collection
            </button>

            <button
              onClick={() => handleNavClick('visual_search')}
              className={`px-3 py-2 rounded-lg text-left font-medium flex items-center gap-2 ${
                activeScreen === 'visual_search'
                  ? 'bg-[#1C1C1C] text-[#F5F5F5] font-semibold'
                  : 'text-[#A3A3A3]'
              }`}
            >
              <Camera className="w-4 h-4 text-[#C9AD82]" />
              <span>Visual Search</span>
            </button>

            <button
              onClick={() => handleNavClick('for_you')}
              className={`px-3 py-2 rounded-lg text-left font-medium flex items-center gap-2 ${
                activeScreen === 'for_you' || activeScreen === 'recommendations'
                  ? 'bg-[#1C1C1C] text-[#F5F5F5] font-semibold'
                  : 'text-[#A3A3A3]'
              }`}
            >
              <Sparkles className="w-4 h-4 text-[#C9AD82]" />
              <span>For You (Personalized)</span>
            </button>

            <button
              onClick={() => handleNavClick('new_arrivals')}
              className={`px-3 py-2 rounded-lg text-left font-medium flex items-center justify-between ${
                activeScreen === 'new_arrivals'
                  ? 'bg-[#1C1C1C] text-[#F5F5F5] font-semibold'
                  : 'text-[#A3A3A3]'
              }`}
            >
              <span>{demoColdStartCount > 0 ? 'Simulated new arrivals' : 'Zero-history items'}</span>
              <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-[#8C6D4F] text-white">
                {demoColdStartCount > 0 ? demoColdStartCount : coldStartCount}
              </span>
            </button>
          </div>

          <div className="pt-3 border-t border-[#303030]">
            <div className="text-[10px] uppercase font-mono tracking-wider text-[#8A8A8A] mb-2 px-3">
              Research Lab
            </div>
            <div className="grid grid-cols-2 gap-2">
              <button
                onClick={() => handleNavClick('cold_start_demo')}
                className="px-3 py-2 rounded-lg text-left text-xs bg-[#1C1C1C] text-[#E5E5E5] hover:bg-[#242424]"
              >
                Cold-Start Lab
              </button>
              <button
                onClick={() => handleNavClick('model_dashboard')}
                className="px-3 py-2 rounded-lg text-left text-xs bg-[#1C1C1C] text-[#E5E5E5] hover:bg-[#242424]"
              >
                Model Metrics
              </button>
              <button
                onClick={() => handleNavClick('inventory')}
                className="px-3 py-2 rounded-lg text-left text-xs bg-[#1C1C1C] text-[#E5E5E5] hover:bg-[#242424]"
              >
                Inventory Turnover
              </button>
              <button
                onClick={() => handleNavClick('methodology')}
                className="px-3 py-2 rounded-lg text-left text-xs bg-[#1C1C1C] text-[#E5E5E5] hover:bg-[#242424]"
              >
                Thesis Paper
              </button>
            </div>
          </div>
        </div>
      )}
    </header>
  );
};
