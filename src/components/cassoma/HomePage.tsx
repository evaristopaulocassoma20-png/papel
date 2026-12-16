import React, { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowRight, Plus, Search, Share2, X } from 'lucide-react';
import { PredictionMarket } from '../../types/blochen';
import {
  CASSOMA_CATEGORIES,
  cn,
  getMarketOfficialProbA,
  getMarketTags,
  inferMarketCategory,
} from '../../domain/marketViewHelpers';
import { MarketThumb } from './MarketThumb';

const MarketCard: React.FC<{
  market: PredictionMarket;
  addToast: (msg: string, type?: 'success' | 'error' | 'info') => void;
}> = ({ market, addToast }) => {
  const navigate = useNavigate();
  const probA = getMarketOfficialProbA(market);
  const yesPct = Math.round(probA * 100);
  const noPct = Math.max(0, 100 - yesPct);
  const category = inferMarketCategory(market);

  return (
    <div className="market-card p-5 flex flex-col justify-between gap-4 hover:border-market-green/40 transition-colors">
      <div className="space-y-4">
        {/* Header */}
        <div
          className="flex items-start gap-3 cursor-pointer group"
          onClick={() => navigate(`/market/${market.id}`)}
        >
          <MarketThumb
            className="w-10 h-10 rounded-lg mt-0.5"
            isCrypto={category === 'Crypto'}
            fallbackLabel={category}
          />
          <div className="flex-1 min-w-0">
            <h3 className="text-sm font-semibold text-white line-clamp-2 leading-snug group-hover:text-market-green transition-colors">
              {market.question}
            </h3>
          </div>
        </div>

        {/* Binary Outcomes */}
        <div className="space-y-2">
          <div className="grid grid-cols-2 gap-2.5">
            <Link
              to={`/market/${market.id}?outcome=Yes&type=buy`}
              className="flex items-center justify-between px-3 py-2 rounded-lg bg-market-green/10 hover:bg-market-green/20 border border-market-green/20 transition-colors"
            >
              <span className="text-xs font-semibold text-market-green truncate">
                {market.optionALabel || 'Sim'}
              </span>
              <span className="text-sm font-bold text-white tabular-nums">{yesPct}%</span>
            </Link>
            <Link
              to={`/market/${market.id}?outcome=No&type=buy`}
              className="flex items-center justify-between px-3 py-2 rounded-lg bg-market-red/10 hover:bg-market-red/20 border border-market-red/20 transition-colors"
            >
              <span className="text-xs font-semibold text-market-red truncate">
                {market.optionBLabel || 'Não'}
              </span>
              <span className="text-sm font-bold text-white tabular-nums">{noPct}%</span>
            </Link>
          </div>
        </div>
      </div>

      {/* Footer */}
      <div className="pt-3 border-t border-market-border/60 flex items-center justify-between gap-2 text-xs text-market-text-muted">
        <div className="truncate tabular-nums">
          <span>{category}</span>
          <span className="mx-1.5 opacity-40">·</span>
          <span>{(market.totalVolumeKz || 0).toLocaleString('pt-AO')} KZ vol.</span>
        </div>
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            navigator.clipboard?.writeText(`${window.location.origin}/market/${market.id}`).catch(() => {});
            addToast('Link do mercado copiado!', 'success');
          }}
          className="p-1.5 hover:bg-market-card-lighter rounded-lg hover:text-white transition-colors shrink-0"
          title="Partilhar mercado"
        >
          <Share2 className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
};

export const HomePage: React.FC<{
  markets: PredictionMarket[];
  search: string;
  activeCategory: string;
  onCategoryChange: (cat: string) => void;
  onSearchChange: (val: string) => void;
  addToast: (msg: string, type?: 'success' | 'error' | 'info') => void;
}> = ({
  markets,
  search,
  activeCategory,
  onCategoryChange,
  onSearchChange,
  addToast,
}) => {
  const [visibleMarketsCount, setVisibleMarketsCount] = useState(9);
  const [homeSearchParams] = useSearchParams();

  useEffect(() => {
    const catParam = homeSearchParams.get('category');
    if (catParam) {
      onCategoryChange(catParam);
    }
  }, [homeSearchParams, onCategoryChange]);

  const filteredMarkets = useMemo(() => {
    let result = (markets || []).filter((m) => m.status !== 'PENDING_APPROVAL');

    if (activeCategory === 'Em Alta') {
      result = [...result].sort((a, b) => (b.totalVolumeKz || 0) - (a.totalVolumeKz || 0));
    } else if (activeCategory !== 'Todos') {
      result = result.filter((m) => {
        const cat = inferMarketCategory(m);
        const tags = getMarketTags(m);
        return cat === activeCategory || tags.includes(activeCategory);
      });
    }

    if (search.trim()) {
      const q = search.toLowerCase();
      result = result.filter(
        (m) =>
          m.question.toLowerCase().includes(q) ||
          inferMarketCategory(m).toLowerCase().includes(q) ||
          getMarketTags(m).some((t) => t.toLowerCase().includes(q))
      );
    }

    return result;
  }, [markets, activeCategory, search]);

  return (
    <div className="max-w-7xl mx-auto px-4 md:px-8 py-8 space-y-8">
      {/* Page Header + Direct Search */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-white">Mercados de Previsão</h1>
          <p className="text-sm text-market-text-muted mt-0.5">
            Preveja resultados reais e negocie quotas em Kwanza (KZ).
          </p>
        </div>

        <div className="flex items-center gap-3">
          <div className="relative w-full md:w-72">
            <Search className="w-4 h-4 text-market-text-muted absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder="Filtrar mercados..."
              className="market-input pl-9 pr-8 py-2"
            />
            {search && (
              <button
                type="button"
                onClick={() => onSearchChange('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-market-text-muted hover:text-white"
                aria-label="Limpar pesquisa"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
          <Link to="/criar-mercado" className="market-button-primary text-sm flex items-center gap-1.5">
            <Plus className="w-4 h-4" />
            Criar
          </Link>
        </div>
      </div>

      {/* Category Filter Tabs */}
      <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1 border-b border-market-border">
        {CASSOMA_CATEGORIES.map((tab) => {
          const active = activeCategory === tab;
          return (
            <button
              key={tab}
              type="button"
              onClick={() => {
                onCategoryChange(tab);
                setVisibleMarketsCount(9);
              }}
              className={cn(
                'px-3.5 py-2 text-sm font-medium whitespace-nowrap border-b-2 -mb-[1px] transition-colors',
                active
                  ? 'border-market-green text-white'
                  : 'border-transparent text-market-text-muted hover:text-white'
              )}
            >
              {tab}
            </button>
          );
        })}
      </div>

      {/* Markets Grid */}
      <section className="space-y-6">
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {filteredMarkets.slice(0, visibleMarketsCount).map((market) => (
            <MarketCard key={market.id} market={market} addToast={addToast} />
          ))}
        </div>

        {filteredMarkets.length === 0 && (
          <div className="market-card p-12 text-center space-y-3">
            <Search className="w-8 h-8 text-market-text-muted mx-auto" />
            <h3 className="text-base font-semibold text-white">Nenhum mercado encontrado</h3>
            <p className="text-sm text-market-text-muted">
              Ajuste a pesquisa ou selecione outra categoria.
            </p>
            <button
              type="button"
              onClick={() => {
                onSearchChange('');
                onCategoryChange('Todos');
              }}
              className="market-button-outline text-sm"
            >
              Mostrar Todos
            </button>
          </div>
        )}

        {visibleMarketsCount < filteredMarkets.length && (
          <div className="flex justify-center pt-2">
            <button
              type="button"
              onClick={() => setVisibleMarketsCount((prev) => prev + 9)}
              className="market-button-outline text-sm flex items-center gap-2"
            >
              Carregar mais mercados <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        )}
      </section>
    </div>
  );
};
