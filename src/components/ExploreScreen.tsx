import React, { useMemo } from 'react';
import {
  Search,
  X,
  ArrowRight,
  Plus,
  TrendingUp,
} from 'lucide-react';
import {
  CATEGORY_META,
  Mission,
  MissionCategory,
  PredictionMarket,
} from '../types/blochen';
import { computeOfficialMarketPricing, formatKz } from '../domain/ammEngine';
import { CategoryEmblem } from './CategoryEmblem';
import { AnimatedKz, AnimatedPercent } from './AnimatedNumber';
import { ProbabilityChart } from './ProbabilityChart';

interface ExploreScreenProps {
  missions: Mission[];
  featuredMarket: PredictionMarket | undefined;
  marketsLiquidityKz: number;
  selectedCategory: MissionCategory | 'ALL';
  onSelectCategory: (cat: MissionCategory | 'ALL') => void;
  searchQuery: string;
  onSearchChange: (q: string) => void;
  onSelectMission: (mission: Mission) => void;
  onGoToMarkets: () => void;
  onCreateMission: () => void;
}

export const ExploreScreen: React.FC<ExploreScreenProps> = ({
  missions,
  featuredMarket,
  marketsLiquidityKz,
  selectedCategory,
  onSelectCategory,
  searchQuery,
  onSearchChange,
  onSelectMission,
  onGoToMarkets,
  onCreateMission,
}) => {
  const filteredMissions = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return missions.filter((m) => {
      const catMatch = selectedCategory === 'ALL' || m.category === selectedCategory;
      const textMatch =
        !q ||
        m.title.toLowerCase().includes(q) ||
        m.description.toLowerCase().includes(q) ||
        m.locationLabel.toLowerCase().includes(q) ||
        CATEGORY_META[m.category].label.toLowerCase().includes(q);
      return catMatch && textMatch;
    });
  }, [missions, selectedCategory, searchQuery]);

  const totalOpenPoolKz = useMemo(
    () => missions.reduce((sum, m) => sum + m.rewardPerSlotKz * m.remainingSlots, 0),
    [missions]
  );

  const totalOpenSlots = useMemo(
    () => missions.reduce((sum, m) => sum + m.remainingSlots, 0),
    [missions]
  );

  const featuredPricing = featuredMarket
    ? featuredMarket.officialPricing ?? computeOfficialMarketPricing(featuredMarket)
    : null;
  const probA = featuredPricing ? featuredPricing.probAPct : null;
  const probB = featuredPricing ? featuredPricing.probBPct : null;

  return (
    <div className="max-w-7xl mx-auto px-4 md:px-8 py-8 pb-28 md:pb-16 space-y-8">
      {/* Page Header + Direct Search + Primary Green Create CTA */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-white">Missões &amp; Mercados</h1>
          <p className="text-sm text-market-text-muted mt-0.5">
            Execute missões locais verificadas em escrow ou negocie previsões em Kwanza (Kz).
          </p>
        </div>

        <div className="flex items-center gap-3">
          <div className="relative w-full md:w-72">
            <Search className="w-4 h-4 text-market-text-muted absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder="Filtrar missões..."
              className="market-input pl-9 pr-8 py-2"
              aria-label="Pesquisar missões"
            />
            {searchQuery && (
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

          <button
            type="button"
            onClick={onCreateMission}
            className="market-button-primary text-sm flex items-center gap-1.5"
          >
            <Plus className="w-4 h-4" />
            <span>Criar</span>
          </button>
        </div>
      </div>

      {/* Category Filter Tabs (CASSOMASLIME underline bar) */}
      <div
        className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1 border-b border-market-border"
        role="tablist"
        aria-label="Categorias de missões"
      >
        <button
          type="button"
          onClick={() => onSelectCategory('ALL')}
          className={`px-3.5 py-2 text-sm font-medium whitespace-nowrap border-b-2 -mb-[1px] transition-colors shrink-0 ${
            selectedCategory === 'ALL'
              ? 'border-market-green text-white'
              : 'border-transparent text-market-text-muted hover:text-white'
          }`}
        >
          Todos ({missions.length})
        </button>

        {Object.values(MissionCategory).map((cat) => {
          const meta = CATEGORY_META[cat];
          const active = selectedCategory === cat;
          return (
            <button
              key={cat}
              type="button"
              onClick={() => onSelectCategory(cat)}
              className={`px-3.5 py-2 text-sm font-medium whitespace-nowrap border-b-2 -mb-[1px] transition-colors shrink-0 ${
                active
                  ? 'border-market-green text-white'
                  : 'border-transparent text-market-text-muted hover:text-white'
              }`}
            >
              {meta.shortLabel}
            </button>
          );
        })}
      </div>

      {/* Featured Market Hero + Platform Summary */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        {featuredMarket && featuredPricing && probA !== null && probB !== null && (
          <div
            onClick={onGoToMarkets}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') onGoToMarkets();
            }}
            className="lg:col-span-8 cursor-pointer market-card p-5 sm:p-6 flex flex-col justify-between gap-4 hover:border-market-green/40 transition-colors"
          >
            <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
              <div className="space-y-1.5">
                <div className="flex items-center gap-2 text-xs text-market-text-muted">
                  <span className="inline-flex items-center gap-1 text-market-green font-semibold">
                    <TrendingUp className="w-3.5 h-3.5" />
                    <span>Mercado em Destaque</span>
                  </span>
                  <span aria-hidden="true" className="opacity-40">·</span>
                  <span className="font-mono-kz tabular-nums">{formatKz(featuredMarket.totalVolumeKz)} vol.</span>
                  <span aria-hidden="true" className="opacity-40">·</span>
                  <span>{featuredMarket.closingDate}</span>
                </div>
                <h2 className="text-lg sm:text-xl font-bold text-white leading-snug">
                  {featuredMarket.question}
                </h2>
              </div>

              <div className="flex items-center gap-4 shrink-0">
                <div>
                  <span className="text-xs text-market-text-muted block">
                    {featuredMarket.optionALabel}
                  </span>
                  <AnimatedPercent
                    value={probA}
                    className="text-2xl font-bold text-market-green tabular-nums"
                  />
                </div>
                <div className="h-8 w-px bg-market-border" />
                <div>
                  <span className="text-xs text-market-text-muted block">
                    {featuredMarket.optionBLabel}
                  </span>
                  <AnimatedPercent
                    value={probB}
                    className="text-2xl font-bold text-market-red tabular-nums"
                  />
                </div>
              </div>
            </div>

            <ProbabilityChart
              history={featuredMarket.history}
              currentProbA={featuredPricing.probA}
              optionALabel={featuredMarket.optionALabel}
              optionBLabel={featuredMarket.optionBLabel}
              height={112}
              compact
              showOptionB={false}
            />

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <div className="h-10 px-3 rounded-lg bg-market-green/10 border border-market-green/20 flex items-center justify-between text-xs font-semibold">
                <span className="text-market-green">{featuredMarket.optionALabel}</span>
                <span className="font-mono-kz text-white font-bold tabular-nums">
                  {probA}% · {featuredPricing.priceAKz} Kz
                </span>
              </div>
              <div className="h-10 px-3 rounded-lg bg-market-red/10 border border-market-red/20 flex items-center justify-between text-xs font-semibold">
                <span className="text-market-red">{featuredMarket.optionBLabel}</span>
                <span className="font-mono-kz text-white font-bold tabular-nums">
                  {probB}% · {featuredPricing.priceBKz} Kz
                </span>
              </div>
              <div className="h-10 px-3.5 rounded-lg bg-market-green hover:bg-market-green-hover text-market-bg text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors">
                <span>Abrir Terminal</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </div>
            </div>
          </div>
        )}

        <div className="lg:col-span-4 market-card p-5 sm:p-6 flex flex-col justify-between gap-4">
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-sm font-semibold text-white">
                Resumo da Plataforma
              </span>
              <span className="text-xs font-mono-kz text-market-green font-semibold">
                95% Líquido
              </span>
            </div>

            <div className="divide-y divide-market-border/60">
              <div className="py-2.5 flex items-center justify-between">
                <span className="text-xs text-market-text-muted">Prémios em Escrow</span>
                <AnimatedKz value={totalOpenPoolKz} className="text-sm font-bold text-white tabular-nums" />
              </div>
              <div className="py-2.5 flex items-center justify-between">
                <span className="text-xs text-market-text-muted">Liquidez nos Mercados</span>
                <AnimatedKz value={marketsLiquidityKz} className="text-sm font-bold text-market-green tabular-nums" />
              </div>
              <div className="py-2.5 flex items-center justify-between">
                <span className="text-xs text-market-text-muted">Vagas Abertas</span>
                <span className="font-mono-kz text-sm font-bold text-white tabular-nums">
                  {totalOpenSlots} vagas · {missions.length} missões
                </span>
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={onCreateMission}
            className="market-button-primary w-full py-2.5 text-sm flex items-center justify-center gap-2"
          >
            <Plus className="w-4 h-4" />
            <span>Publicar Missão em Escrow</span>
          </button>
        </div>
      </section>

      {/* Missions Grid (CASSOMASLIME MarketCard style) */}
      <section className="space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-bold text-white">
            Missões Disponíveis <span className="text-sm font-normal text-market-text-muted tabular-nums">({filteredMissions.length})</span>
          </h2>
          <span className="hidden sm:inline text-xs text-market-text-muted">
            Clique num cartão para enviar prova ou gerar link de convite
          </span>
        </div>

        {filteredMissions.length === 0 ? (
          <div className="market-card p-12 text-center space-y-3">
            <Search className="w-8 h-8 text-market-text-muted mx-auto" />
            <h3 className="text-base font-semibold text-white">Nenhuma missão encontrada</h3>
            <p className="text-sm text-market-text-muted">
              Ajuste a pesquisa ou selecione outra categoria.
            </p>
            <button
              type="button"
              onClick={() => {
                onSelectCategory('ALL');
                onSearchChange('');
              }}
              className="market-button-outline text-sm"
            >
              Mostrar Todas
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {filteredMissions.map((mission) => {
              const meta = CATEGORY_META[mission.category];
              const slotPct =
                mission.totalSlots > 0
                  ? Math.round((mission.remainingSlots / mission.totalSlots) * 100)
                  : 0;
              const totalPool = mission.rewardPerSlotKz * mission.totalSlots;
              const net95 = Math.round(mission.rewardPerSlotKz * 0.95);

              return (
                <article
                  key={mission.id}
                  onClick={() => onSelectMission(mission)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') onSelectMission(mission);
                  }}
                  className="market-card p-5 flex flex-col justify-between gap-4 cursor-pointer group hover:border-market-green/40 transition-colors"
                >
                  <div className="space-y-4">
                    {/* Header: Emblem + Title + Availability % */}
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-start gap-3 min-w-0">
                        <CategoryEmblem category={mission.category} size={40} interactive={false} />
                        <div className="min-w-0">
                          <h3 className="text-sm font-semibold text-white line-clamp-2 leading-snug group-hover:text-market-green transition-colors">
                            {mission.title}
                          </h3>
                          <span className="text-xs text-market-text-muted block mt-0.5 truncate">
                            {meta.shortLabel}
                          </span>
                        </div>
                      </div>
                      <span className="text-xs font-mono-kz font-bold text-white tabular-nums shrink-0">
                        {slotPct}%
                      </span>
                    </div>

                    {/* Two Outcome-style Tiles (Emerald payout + Action) */}
                    <div className="grid grid-cols-2 gap-2.5">
                      <div className="flex items-center justify-between px-3 py-2 rounded-lg bg-market-green/10 border border-market-green/20">
                        <span className="text-xs font-semibold text-market-green">Líquido</span>
                        <span className="text-xs sm:text-sm font-bold text-white font-mono-kz tabular-nums">
                          {formatKz(net95)}
                        </span>
                      </div>
                      <div
                        className={`flex items-center justify-center px-3 py-2 rounded-lg border text-xs font-semibold transition-colors ${
                          mission.remainingSlots > 0
                            ? 'bg-market-card-lighter border-market-border text-white group-hover:border-market-green/50 group-hover:text-market-green'
                            : 'bg-market-bg border-market-border text-market-text-muted'
                        }`}
                      >
                        {mission.remainingSlots === 0 ? 'Esgotada' : 'Enviar Prova'}
                      </div>
                    </div>
                  </div>

                  {/* Minimal Footer */}
                  <div className="pt-3 border-t border-market-border/60 flex items-center justify-between gap-2 text-xs text-market-text-muted">
                    <div className="truncate tabular-nums font-mono-kz">
                      <span>{formatKz(totalPool)} pool</span>
                      <span className="mx-1.5 opacity-40">·</span>
                      <span>
                        {mission.remainingSlots}/{mission.totalSlots} vagas
                      </span>
                    </div>
                    <span className="truncate max-w-[120px]">{mission.locationLabel}</span>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
};
