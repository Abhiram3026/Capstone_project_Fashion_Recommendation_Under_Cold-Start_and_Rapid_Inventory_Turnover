import React, { useState } from 'react';
import { Product } from '../types';
import { SafeImage } from './SafeImage';
import { 
  CheckCircle2, 
  XCircle, 
  RotateCcw, 
  Flame, 
  Sparkles, 
  Search,
  Package,
  Plus,
  RefreshCw,
  AlertCircle
} from 'lucide-react';

interface InventoryScreenProps {
  products: Product[];
  onUpdateStock: (id: string, inStock: boolean, count: number) => void;
  onResetSales: (id: string) => void;
  onSelectProduct: (p: Product) => void;
}

export const InventoryScreen: React.FC<InventoryScreenProps> = ({
  products,
  onUpdateStock,
  onResetSales,
  onSelectProduct,
}) => {
  const [searchTerm, setSearchTerm] = useState<string>('');
  const [filterMode, setFilterMode] = useState<'all' | 'in_stock' | 'out_of_stock' | 'cold_start'>('all');
  const [isStressTesting, setIsStressTesting] = useState<boolean>(false);
  const [isRestockingAll, setIsRestockingAll] = useState<boolean>(false);

  const inStockItems = products.filter(p => p.inStock && p.stockCount > 0);
  const outOfStockItems = products.filter(p => !p.inStock || p.stockCount <= 0);
  const coldStartItems = products.filter(p => p.salesHistoryCount === 0);
  const turnoverRate = ((outOfStockItems.length / Math.max(1, products.length)) * 100).toFixed(1);

  const filtered = products.filter(p => {
    if (filterMode === 'in_stock' && (!p.inStock || p.stockCount <= 0)) return false;
    if (filterMode === 'out_of_stock' && (p.inStock && p.stockCount > 0)) return false;
    if (filterMode === 'cold_start' && p.salesHistoryCount !== 0) return false;
    if (searchTerm.trim() !== '') {
      const q = searchTerm.toLowerCase();
      return (
        p.name.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q) ||
        p.fabric.toLowerCase().includes(q)
      );
    }
    return true;
  });

  // Rapid Turnover Stress Test: Automatically decommissions top 3 selling items to demonstrate stock gating
  const handleRunTurnoverStressTest = async () => {
    setIsStressTesting(true);
    const topSellers = [...products]
      .sort((a, b) => (b.salesHistoryCount ?? -1) - (a.salesHistoryCount ?? -1))
      .slice(0, 3);

    for (const item of topSellers) {
      await onUpdateStock(item.id, false, 0);
    }
    setTimeout(() => {
      setIsStressTesting(false);
    }, 600);
  };

  const handleRestockAll = async () => {
    setIsRestockingAll(true);
    for (const item of outOfStockItems) {
      await onUpdateStock(item.id, true, 15);
    }
    setTimeout(() => {
      setIsRestockingAll(false);
    }, 600);
  };

  return (
    <div className="space-y-12 max-w-7xl mx-auto pb-16">
      {/* Header */}
      <div className="bg-[#141414] rounded-3xl p-6 sm:p-8 border border-[#303030] shadow-xs space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <span className="px-2.5 py-0.5 rounded-full text-[10px] font-mono font-bold bg-[#C9AD82] text-[#141414]">
              Catalog Supply Chain Dynamics
            </span>
            <span className="text-xs font-mono text-[#8A8A8A]">
              Rapid Inventory Turnover & Stock Gating
            </span>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={handleRestockAll}
              disabled={isRestockingAll || outOfStockItems.length === 0}
              className="px-4 py-2 rounded-full bg-[#0B0B0B] hover:bg-[#242424] text-white text-xs font-semibold tracking-wide transition-colors cursor-pointer disabled:opacity-50 flex items-center gap-1.5"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isRestockingAll ? 'animate-spin' : ''}`} />
              <span>Restock All ({outOfStockItems.length})</span>
            </button>

            <button
              onClick={handleRunTurnoverStressTest}
              disabled={isStressTesting}
              className="px-4 py-2 rounded-full border border-[#D32F2F] bg-[#1C1C1C] text-[#D32F2F] hover:bg-[#FFCDD2] text-xs font-semibold tracking-wide transition-colors cursor-pointer flex items-center gap-1.5"
              title="Simulates top sellers selling out instantaneously"
            >
              <Flame className="w-3.5 h-3.5" />
              <span>Simulate Turnover Depletion</span>
            </button>
          </div>
        </div>

        <h1 className="font-editorial text-3xl sm:text-4xl font-bold text-[#F5F5F5]">
          Inventory Turnover Management
        </h1>

        <p className="text-xs sm:text-sm text-[#A3A3A3] leading-relaxed max-w-3xl font-sans">
          Fast-fashion retail cycles suffer from abrupt product turnover: best-sellers sell out in days and
          new batches arrive continuously. Our recommendation pipeline dynamically excludes depleted stock
          items, preventing customer frustration and bounce rates.
        </p>
      </div>

      {/* Metrics Summary Cards */}
      <div className="grid grid-cols-2 md:grid-cols-5 gap-4">
        {/* Total Catalog */}
        <div className="bg-[#141414] border border-[#303030] rounded-2xl p-5 shadow-2xs space-y-1">
          <span className="text-[10px] font-mono uppercase tracking-wider text-[#8A8A8A] block">
            Total Catalog
          </span>
          <span className="text-2xl sm:text-3xl font-mono font-bold text-[#F5F5F5]">
            {products.length}
          </span>
          <span className="text-[10px] text-[#8A8A8A] block">
            Managed inventory SKUs
          </span>
        </div>

        {/* Available In Stock */}
        <div className="bg-[#141414] border border-[#2E7D32]/40 bg-[#1C1C1C] rounded-2xl p-5 shadow-2xs space-y-1">
          <span className="text-[10px] font-mono uppercase tracking-wider text-[#2E7D32] font-bold block">
            Available Stock
          </span>
          <span className="text-2xl sm:text-3xl font-mono font-bold text-[#1B5E20]">
            {inStockItems.length}
          </span>
          <span className="text-[10px] text-[#2E7D32] block">
            Eligible for recommendation
          </span>
        </div>

        {/* Out of Stock */}
        <div className="bg-[#141414] border border-[#D32F2F]/40 bg-[#1C1C1C] rounded-2xl p-5 shadow-2xs space-y-1">
          <span className="text-[10px] font-mono uppercase tracking-wider text-[#D32F2F] font-bold block">
            Out of Stock
          </span>
          <span className="text-2xl sm:text-3xl font-mono font-bold text-[#B71C1C]">
            {outOfStockItems.length}
          </span>
          <span className="text-[10px] text-[#D32F2F] block">
            Depleted (gated from UI)
          </span>
        </div>

        {/* Cold Start Items */}
        <div className="bg-[#141414] border border-[#C9AD82]/50 bg-[#141414] rounded-2xl p-5 shadow-2xs space-y-1">
          <span className="text-[10px] font-mono uppercase tracking-wider text-[#C9AD82] font-bold block">
            Cold-Start Items
          </span>
          <span className="text-2xl sm:text-3xl font-mono font-bold text-[#C9AD82]">
            {coldStartItems.length}
          </span>
          <span className="text-[10px] text-[#C9AD82] block">
            0 recorded interactions
          </span>
        </div>

        {/* Turnover Rate */}
        <div className="bg-[#141414] border border-[#303030] rounded-2xl p-5 shadow-2xs space-y-1">
          <span className="text-[10px] font-mono uppercase tracking-wider text-[#8A8A8A] block">
            Turnover Rate
          </span>
          <span className="text-2xl sm:text-3xl font-mono font-bold text-[#F5F5F5]">
            {turnoverRate}%
          </span>
          <span className="text-[10px] text-[#8A8A8A] block">
            Catalog churn ratio
          </span>
        </div>
      </div>

      {/* Filter Tabs & Search Bar */}
      <div className="bg-[#141414] rounded-3xl p-6 border border-[#303030] shadow-xs space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={() => setFilterMode('all')}
              className={`px-4 py-2 rounded-full text-xs font-semibold transition-colors cursor-pointer ${
                filterMode === 'all'
                  ? 'bg-[#0B0B0B] text-white'
                  : 'bg-[#141414] text-[#A3A3A3] border border-[#303030] hover:bg-[#1C1C1C]'
              }`}
            >
              All Items ({products.length})
            </button>
            <button
              onClick={() => setFilterMode('in_stock')}
              className={`px-4 py-2 rounded-full text-xs font-semibold transition-colors cursor-pointer ${
                filterMode === 'in_stock'
                  ? 'bg-[#2E7D32] text-white'
                  : 'bg-[#141414] text-[#2E7D32] border border-[#C8E6C9] hover:bg-[#1C1C1C]'
              }`}
            >
              In Stock ({inStockItems.length})
            </button>
            <button
              onClick={() => setFilterMode('out_of_stock')}
              className={`px-4 py-2 rounded-full text-xs font-semibold transition-colors cursor-pointer ${
                filterMode === 'out_of_stock'
                  ? 'bg-[#D32F2F] text-white'
                  : 'bg-[#141414] text-[#D32F2F] border border-[#4A3030] hover:bg-[#1C1C1C]'
              }`}
            >
              Out of Stock ({outOfStockItems.length})
            </button>
            <button
              onClick={() => setFilterMode('cold_start')}
              className={`px-4 py-2 rounded-full text-xs font-semibold transition-colors cursor-pointer ${
                filterMode === 'cold_start'
                  ? 'bg-[#8C6D4F] text-white'
                  : 'bg-[#141414] text-[#C9AD82] border border-[#303030] hover:bg-[#1C1C1C]'
              }`}
            >
              Cold-Start Only ({coldStartItems.length})
            </button>
          </div>

          <div className="relative min-w-[240px]">
            <Search className="w-4 h-4 text-[#8A8A8A] absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder="Filter by product name, fabric..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full pl-9 pr-4 py-2 rounded-xl bg-[#141414] border border-[#303030] text-xs text-[#F5F5F5] focus:outline-none focus:border-[#8C6D4F]"
            />
          </div>
        </div>

        {/* Inventory Table */}
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs font-sans">
            <thead className="bg-[#141414] text-[#8A8A8A] uppercase text-[10px] font-mono border-y border-[#303030]">
              <tr>
                <th className="py-3 px-4">Garment</th>
                <th className="py-3 px-4">Category</th>
                <th className="py-3 px-4">Price</th>
                <th className="py-3 px-4">Sales Records</th>
                <th className="py-3 px-4">Current Stock</th>
                <th className="py-3 px-4">Recommendation Status</th>
                <th className="py-3 px-4 text-right">Restock Controls</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#303030]">
              {filtered.map((p) => {
                const isColdStart = p.salesHistoryCount === 0;

                return (
                  <tr key={p.id} className="hover:bg-[#141414] transition-colors">
                    <td className="py-3 px-4">
                      <div className="flex items-center gap-3">
                        <div className="w-10 h-12 rounded-lg overflow-hidden bg-[#1C1C1C] shrink-0">
                          <SafeImage src={p.imageUrl} alt={p.name} />
                        </div>
                        <div>
                          <span className="font-editorial font-bold text-xs text-[#F5F5F5] block line-clamp-1">
                            {p.name}
                          </span>
                          <span className="text-[10px] text-[#8A8A8A]">
                            {p.fabric} &bull; {p.color}
                          </span>
                        </div>
                      </div>
                    </td>

                    <td className="py-3 px-4 font-mono text-[#A3A3A3]">{p.category}</td>

                    <td className="py-3 px-4 font-mono font-bold text-[#F5F5F5]">
                      ${p.price.toFixed(2)}
                    </td>

                    <td className="py-3 px-4">
                      {isColdStart ? (
                        <span className="px-2 py-0.5 rounded-full text-[9px] font-mono font-bold bg-[#C9AD82] text-[#141414]">
                          0 (NO TRANSACTION HISTORY)
                        </span>
                      ) : (
                        <span className="font-mono text-[#E5E5E5]">
                          {p.salesHistoryCount < 0 ? 'Sales history unavailable' : `${p.salesHistoryCount} purchases`}
                        </span>
                      )}
                    </td>

                    <td className="py-3 px-4">
                      <div className="flex items-center gap-2">
                        <span className={`w-2 h-2 rounded-full ${p.inStock && p.stockCount > 0 ? 'bg-[#2E7D32]' : 'bg-[#D32F2F]'}`} />
                        <span className="font-mono font-bold text-xs">
                          {p.stockCount} units
                        </span>
                      </div>
                    </td>

                    <td className="py-3 px-4">
                      {p.inStock && p.stockCount > 0 ? (
                        <span className="text-[10px] font-mono font-medium text-[#2E7D32] bg-[#1C1C1C] px-2 py-0.5 rounded-full">
                          Active in Gating Filter
                        </span>
                      ) : (
                        <span className="text-[10px] font-mono font-medium text-[#D32F2F] bg-[#1C1C1C] px-2 py-0.5 rounded-full">
                          Suppressed (Sold Out)
                        </span>
                      )}
                    </td>

                    <td className="py-3 px-4 text-right">
                      <div className="flex items-center justify-end gap-1.5">
                        {p.inStock && p.stockCount > 0 ? (
                          <button
                            onClick={() => onUpdateStock(p.id, false, 0)}
                            className="px-2.5 py-1 rounded-lg border border-[#4A3030] text-[#D32F2F] hover:bg-[#1C1C1C] text-[11px] font-medium transition-colors cursor-pointer"
                            title="Mark Sold Out"
                          >
                            Mark Sold Out
                          </button>
                        ) : (
                          <button
                            onClick={() => onUpdateStock(p.id, true, 10)}
                            className="px-2.5 py-1 rounded-lg bg-[#0B0B0B] text-white hover:bg-[#242424] text-[11px] font-medium transition-colors cursor-pointer"
                          >
                            +10 Restock
                          </button>
                        )}

                        <button
                          onClick={() => onUpdateStock(p.id, true, p.stockCount + 5)}
                          className="px-2 py-1 rounded-lg border border-[#303030] bg-[#141414] text-[#E5E5E5] hover:bg-[#1C1C1C] text-[11px] font-medium transition-colors cursor-pointer"
                          title="Add 5 units"
                        >
                          +5
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
