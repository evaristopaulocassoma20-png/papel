import React, { useState, useMemo, useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  Plus,
  CheckCircle2,
  AlertCircle,
  Calendar,
  ArrowUpRight,
  BarChart3,
  Lock,
  Trash2,
  BookOpen,
  History,
  ListChecks,
  PauseCircle,
  PlayCircle,
  Layers,
  ShieldAlert,
  Flag,
  X,
} from 'lucide-react';
import {
  MarketPosition,
  MarketSide,
  OrderAction,
  OrderInputMode,
  OrderKind,
  PLATFORM_MODE,
  PlatformFeeConfig,
  PredictionMarket,
  ProbPoint,
  RiskSnapshot,
  UserRole,
} from '../types/blochen';
import {
  computeOfficialMarketPricing,
  CONTRACT_PAYOUT_KZ,
  DEFAULT_FEE_CONFIG,
  formatKz,
  MIN_MARKET_CREATION_KZ,
  quoteHybridOrder,
} from '../domain/ammEngine';
import { AnimatedKz, AnimatedPercent } from './AnimatedNumber';
import { ProbabilityChart } from './ProbabilityChart';

interface MarketsScreenProps {
  markets: PredictionMarket[];
  positions: MarketPosition[];
  currentUserId: string;
  userRole: UserRole;
  risk: RiskSnapshot;
  feeConfig?: PlatformFeeConfig;
  walletBalanceKz: number;
  reservedBalanceKz: number;
  isLoggedIn: boolean;
  onPlaceOrder: (payload: {
    marketId: string;
    action: OrderAction;
    orderKind: OrderKind;
    side: MarketSide;
    contracts: number;
    budgetKz?: number;
    limitPriceKz?: number;
    expectedVersion?: number;
  }) => Promise<boolean> | void;
  onCancelOrder: (marketId: string, orderId: string) => void;
  onMintPairs: (marketId: string, pairs: number) => void;
  onRedeemPairs: (marketId: string, pairs: number) => void;
  onCreateMarket: (
    question: string,
    optionA: string,
    optionB: string,
    closingDate: string,
    initialLiquidityKz: number
  ) => void;
  onPauseMarket: (marketId: string) => void;
  onCloseMarket: (marketId: string) => void;
  onDisputeMarket: (marketId: string, reason: string) => void;
  onResolveMarket: (
    marketId: string,
    winningSide: MarketSide,
    evidence: string
  ) => void;
  onSettleMarket: (marketId: string) => void;
  onCancelMarket: (marketId: string) => void;
  onRequireLogin: () => void;
}

type BookTab = 'orderbook' | 'trades' | 'open_orders';

export const MarketsScreen: React.FC<MarketsScreenProps> = ({
  markets,
  positions,
  currentUserId,
  userRole,
  risk,
  feeConfig = DEFAULT_FEE_CONFIG,
  walletBalanceKz,
  reservedBalanceKz,
  isLoggedIn,
  onPlaceOrder,
  onCancelOrder,
  onMintPairs,
  onRedeemPairs,
  onCreateMarket,
  onPauseMarket,
  onCloseMarket,
  onDisputeMarket,
  onResolveMarket,
  onSettleMarket,
  onCancelMarket,
}: MarketsScreenProps) => {
  const publicMarkets = useMemo(
    () => markets.filter((m) => m.status !== 'PENDING_APPROVAL'),
    [markets]
  );
  const [selectedMarketId, setSelectedMarketId] = useState<string>(
    publicMarkets[0]?.id ?? markets[0]?.id ?? ''
  );
  const prevMarketCountRef = useRef(publicMarkets.length);

  const [action, setAction] = useState<OrderAction>('BUY');
  const [orderKind, setOrderKind] = useState<OrderKind>('MARKET');
  const [inputMode, setInputMode] = useState<OrderInputMode>('CONTRACTS');
  const [selectedSide, setSelectedSide] = useState<MarketSide>('A');
  const [contractsInput, setContractsInput] = useState<string>('10');
  const [budgetInput, setBudgetInput] = useState<string>('1000');
  const [limitPriceInput, setLimitPriceInput] = useState<string>('');
  const [bookTab, setBookTab] = useState<BookTab>('orderbook');
  const [hoveredPoint, setHoveredPoint] = useState<ProbPoint | null>(null);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);

  const [showCreateModal, setShowCreateModal] = useState(false);
  const [newQuestion, setNewQuestion] = useState('');
  const [newOptionA, setNewOptionA] = useState('SIM');
  const [newOptionB, setNewOptionB] = useState('NÃO');
  const [newClosingDate, setNewClosingDate] = useState('31 Dez 2027');
  const [newLiquidity, setNewLiquidity] = useState(String(MIN_MARKET_CREATION_KZ));

  const [resolutionEvidence, setResolutionEvidence] = useState(
    'Comunicado oficial verificado após encerramento do mercado.'
  );
  const [pairCountInput, setPairCountInput] = useState<string>('10');

  useEffect(() => {
    if (publicMarkets.length > prevMarketCountRef.current && publicMarkets[0]) {
      setSelectedMarketId(publicMarkets[0].id);
    }
    prevMarketCountRef.current = publicMarkets.length;
  }, [publicMarkets]);

  const activeMarket =
    publicMarkets.find((m) => m.id === selectedMarketId) ?? publicMarkets[0] ?? markets[0];
  const officialPricing = useMemo(
    () =>
      activeMarket
        ? activeMarket.officialPricing ?? computeOfficialMarketPricing(activeMarket)
        : null,
    [activeMarket]
  );

  useEffect(() => {
    if (!officialPricing) return;
    setLimitPriceInput(
      String(selectedSide === 'A' ? officialPricing.priceAKz : officialPricing.priceBKz)
    );
  }, [activeMarket?.id, selectedSide, officialPricing?.priceAKz, officialPricing?.priceBKz]);

  const useBudgetMode = action === 'BUY' && inputMode === 'BUDGET_KZ';
  const contractsNum = Math.max(0, Math.floor(Number(contractsInput.replace(/\D/g, '')) || 0));
  const budgetNum = Math.max(0, Math.floor(Number(budgetInput.replace(/\D/g, '')) || 0));
  const defaultLimitFallback = officialPricing
    ? selectedSide === 'A'
      ? officialPricing.priceAKz
      : officialPricing.priceBKz
    : 50;
  const limitPriceNum = Math.min(
    99,
    Math.max(1, Math.floor(Number(limitPriceInput.replace(/\D/g, '')) || defaultLimitFallback))
  );

  const userPosition = positions.find(
    (p) => p.marketId === activeMarket?.id && p.userId === currentUserId
  );

  const quote = useMemo(() => {
    if (!activeMarket) return null;
    return quoteHybridOrder(activeMarket, {
      userId: currentUserId,
      action,
      orderKind,
      side: selectedSide,
      contracts: contractsNum,
      budgetKz: useBudgetMode ? budgetNum : undefined,
      limitPriceKz: orderKind === 'LIMIT' ? limitPriceNum : undefined,
      walletBalanceKz,
      position: userPosition,
      feeConfig,
    });
  }, [
    activeMarket,
    currentUserId,
    action,
    orderKind,
    selectedSide,
    contractsNum,
    useBudgetMode,
    budgetNum,
    limitPriceNum,
    walletBalanceKz,
    userPosition,
    feeConfig,
  ]);

  const handleConfirmOrder = async () => {
    if (!activeMarket || !quote || !quote.isAllowed || isSubmitting) return;
    setIsSubmitting(true);
    try {
      await onPlaceOrder({
        marketId: activeMarket.id,
        action,
        orderKind,
        side: selectedSide,
        contracts: quote.contractsRequested,
        budgetKz: useBudgetMode ? budgetNum : undefined,
        limitPriceKz: orderKind === 'LIMIT' ? limitPriceNum : undefined,
        expectedVersion: activeMarket.version,
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleCreateSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const liq = Math.round(Number(newLiquidity.replace(/\D/g, '')) || 0);
    if (
      !newQuestion.trim() ||
      !newOptionA.trim() ||
      !newOptionB.trim() ||
      liq < MIN_MARKET_CREATION_KZ
    ) {
      return;
    }
    onCreateMarket(
      newQuestion.trim(),
      newOptionA.trim(),
      newOptionB.trim(),
      newClosingDate.trim() || '31 Dez 2027',
      liq
    );
    setShowCreateModal(false);
    setNewQuestion('');
  };

  if (!activeMarket || !officialPricing) return null;

  const probA = officialPricing.probA;
  const probAPct = officialPricing.probAPct;
  const probBPct = officialPricing.probBPct;
  const priceAKz = officialPricing.priceAKz;
  const priceBKz = officialPricing.priceBKz;

  const displayedProbA = hoveredPoint
    ? Number((hoveredPoint.probA * 100).toFixed(1))
    : probAPct;
  const displayedProbB = Number((100 - displayedProbA).toFixed(1));
  const displayedPriceAKz = hoveredPoint
    ? Math.min(99, Math.max(1, Math.round(hoveredPoint.probA * 100)))
    : priceAKz;
  const displayedPriceBKz = 100 - displayedPriceAKz;

  const restingAsks = activeMarket.orderBook
    .filter((o) => o.side === selectedSide && o.action === 'SELL' && o.remainingQty > 0)
    .sort((a, b) => a.priceKz - b.priceKz);
  const restingBids = activeMarket.orderBook
    .filter((o) => o.side === selectedSide && o.action === 'BUY' && o.remainingQty > 0)
    .sort((a, b) => b.priceKz - a.priceKz);
  const myOpenOrders = activeMarket.orderBook.filter((o) => o.userId === currentUserId);

  const availableSharesA = Math.max(
    0,
    (userPosition?.sharesA ?? 0) - (userPosition?.reservedSharesA ?? 0)
  );
  const availableSharesB = Math.max(
    0,
    (userPosition?.sharesB ?? 0) - (userPosition?.reservedSharesB ?? 0)
  );
  const selectedAvailableShares = selectedSide === 'A' ? availableSharesA : availableSharesB;
  const freeRedeemablePairs = Math.min(availableSharesA, availableSharesB);
  const pairCountNum = Math.max(1, Math.floor(Number(pairCountInput.replace(/\D/g, '')) || 1));

  const handleSelectAction = (nextAction: OrderAction) => {
    setAction(nextAction);
    if (nextAction === 'SELL') {
      const currentAvail = selectedSide === 'A' ? availableSharesA : availableSharesB;
      const otherSide: MarketSide = selectedSide === 'A' ? 'B' : 'A';
      const otherAvail = otherSide === 'A' ? availableSharesA : availableSharesB;
      let targetAvail = currentAvail;
      if (currentAvail === 0 && otherAvail > 0) {
        setSelectedSide(otherSide);
        targetAvail = otherAvail;
      }
      if (targetAvail > 0) {
        const currentQty = Math.floor(Number(contractsInput.replace(/\D/g, '')) || 0);
        if (currentQty === 0 || currentQty > targetAvail) {
          setContractsInput(String(targetAvail));
        }
      }
    } else if (contractsNum === 0) {
      setContractsInput('10');
    }
  };

  const handleSelectSide = (side: MarketSide) => {
    setSelectedSide(side);
    if (action === 'SELL') {
      const targetAvail = side === 'A' ? availableSharesA : availableSharesB;
      if (targetAvail > 0 && (contractsNum === 0 || contractsNum > targetAvail)) {
        setContractsInput(String(targetAvail));
      }
    }
  };

  const bookMetricsSelected =
    selectedSide === 'A' ? officialPricing.sideA : officialPricing.sideB;
  const isAdminManager =
    userRole === UserRole.MASTER_ADMIN || userRole === UserRole.MARKET_MANAGER;
  const canPauseOrClose =
    isAdminManager ||
    userRole === UserRole.RISK_MANAGER ||
    userRole === UserRole.OPERATIONAL_ADMIN;

  const marketStatusLabel: Record<string, { text: string; cls: string }> = {
    OPEN: { text: 'Aberto para Negociação', cls: 'text-market-green' },
    PAUSED: { text: 'Suspenso (PAUSED)', cls: 'text-amber-400' },
    CLOSED: { text: 'Encerrado (CLOSED)', cls: 'text-amber-400' },
    RESOLUTION_PENDING: { text: 'Aguarda Confirmação', cls: 'text-sky-400' },
    DISPUTED: { text: 'Contestado (DISPUTED)', cls: 'text-market-red' },
    RESOLVED: { text: 'Resultado Confirmado (RESOLVED)', cls: 'text-sky-400' },
    SETTLED: { text: 'Liquidado (SETTLED)', cls: 'text-market-green' },
    CANCELLED: { text: 'Anulado (CANCELLED)', cls: 'text-market-text-muted' },
  };
  const currentStatusBadge = marketStatusLabel[activeMarket.status] ?? {
    text: activeMarket.status,
    cls: 'text-market-text-muted',
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-6 pb-28 md:pb-16 space-y-6">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2 text-xs text-market-text-muted">
            <span className="font-mono-kz text-market-green font-semibold">
              MODO {PLATFORM_MODE}
            </span>
            <span aria-hidden="true">·</span>
            <span>Motor Híbrido CLOB + LMSR</span>
            <span aria-hidden="true">·</span>
            <span>Liquidação 100 Kz / contrato</span>
            <span aria-hidden="true">·</span>
            <span
              className={`font-mono-kz font-semibold inline-flex items-center gap-1 ${
                risk.level >= 5
                  ? 'text-market-red'
                  : risk.level >= 3
                    ? 'text-amber-400'
                    : 'text-market-green'
              }`}
            >
              <ShieldAlert className="w-3.5 h-3.5" />
              Risco Nível {risk.level} ({risk.status})
            </span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-white">
            Mercados Preditivos em Kwanzas
          </h1>
        </div>

        <button
          type="button"
          onClick={() => setShowCreateModal(true)}
          className="market-button-primary inline-flex items-center justify-center gap-2 h-10 text-xs sm:text-sm"
        >
          <Plus className="w-4 h-4 stroke-[2.5]" />
          <span>Criar Mercado (mín. 2.500 Kz)</span>
        </button>
      </div>

      {/* Market Selector Strip */}
      <div className="flex items-center gap-2.5 overflow-x-auto no-scrollbar pb-1">
        {publicMarkets.map((m) => {
          const isSelected = m.id === activeMarket.id;
          const mPricing = m.officialPricing ?? computeOfficialMarketPricing(m);
          return (
            <button
              key={m.id}
              type="button"
              onClick={() => {
                setSelectedMarketId(m.id);
                setHoveredPoint(null);
              }}
              className={`px-3.5 py-2.5 rounded-xl border text-left transition-colors shrink-0 max-w-xs ${
                isSelected
                  ? 'bg-market-card-lighter border-market-green text-white'
                  : 'bg-market-card border-market-border text-market-text-muted hover:text-white hover:border-market-text-muted/40'
              }`}
            >
              <div className="text-xs font-semibold truncate text-white">{m.question}</div>
              <div className="text-[11px] font-mono-kz text-market-text-muted mt-1 flex items-center justify-between gap-3">
                <span>
                  <span className="text-market-green font-semibold">
                    {m.optionALabel} {mPricing.probAPct}% ({mPricing.priceAKz} Kz)
                  </span>{' '}
                  ·{' '}
                  <span className="text-market-red font-semibold">
                    {m.optionBLabel} {mPricing.probBPct}% ({mPricing.priceBKz} Kz)
                  </span>
                </span>
                <span className="text-[10px] text-market-text-muted">
                  {m.status === 'OPEN'
                    ? 'Aberto'
                    : m.status === 'PAUSED'
                      ? 'Pausado'
                      : m.status === 'CLOSED'
                        ? 'Encerrado'
                        : m.status === 'CANCELLED'
                          ? 'Anulado'
                          : 'Resolvido'}
                </span>
              </div>
            </button>
          );
        })}
      </div>

      {/* 2-Column CASSOMASLIME Trading Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left 8 Cols: Chart, Outcomes, Order Book / Trades, Lifecycle */}
        <motion.div
          key={activeMarket.id}
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
          className="lg:col-span-8 space-y-5"
        >
          {/* Event Header & Interactive Dual-Curve Chart */}
          <div className="market-card p-5 sm:p-6 space-y-5">
            <div className="space-y-2">
              <div className="flex flex-wrap items-center gap-2 text-xs text-market-text-muted">
                <span className={`font-semibold ${currentStatusBadge.cls}`}>
                  {currentStatusBadge.text}
                </span>
                <span aria-hidden="true">·</span>
                <span className="inline-flex items-center gap-1 font-mono-kz text-market-text-main">
                  <BarChart3 className="w-3.5 h-3.5 text-market-green" />
                  <span>{formatKz(activeMarket.totalVolumeKz)} Vol.</span>
                </span>
                <span aria-hidden="true">·</span>
                <span className="inline-flex items-center gap-1">
                  <Calendar className="w-3.5 h-3.5" />
                  <span>{activeMarket.closingDate}</span>
                </span>
                {activeMarket.isEnterpriseMarket && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="text-[11px] font-mono-kz text-sky-400">
                      Mercado Empresarial
                    </span>
                  </>
                )}
              </div>

              <h2 className="text-xl sm:text-2xl font-bold text-white leading-snug">
                {activeMarket.question}
              </h2>

              {activeMarket.isCreatorSubmitted && (
                <div className="text-xs text-market-text-muted bg-market-bg border border-market-border rounded-xl p-3 space-y-1">
                  {activeMarket.description && (
                    <p className="text-market-text-main">{activeMarket.description}</p>
                  )}
                  <div className="text-[11px] text-market-text-muted flex flex-wrap gap-3">
                    {activeMarket.officialSource && (
                      <span>
                        Fonte oficial:{' '}
                        <strong className="text-white">{activeMarket.officialSource}</strong>
                      </span>
                    )}
                    {activeMarket.resolutionRules && (
                      <span>Critério: {activeMarket.resolutionRules}</span>
                    )}
                  </div>
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-center gap-8">
                <div>
                  <div className="text-xs font-semibold text-market-green">
                    {activeMarket.optionALabel}
                  </div>
                  <div className="flex items-baseline gap-2 mt-0.5">
                    <AnimatedPercent
                      value={displayedProbA}
                      className="text-3xl font-bold text-market-green tabular-nums"
                    />
                    <span className="text-xs font-mono-kz text-market-text-muted">
                      ({displayedPriceAKz} Kz)
                    </span>
                  </div>
                </div>
                <div>
                  <div className="text-xs font-semibold text-market-red">
                    {activeMarket.optionBLabel}
                  </div>
                  <div className="flex items-baseline gap-2 mt-0.5">
                    <AnimatedPercent
                      value={displayedProbB}
                      className="text-3xl font-bold text-market-red tabular-nums"
                    />
                    <span className="text-xs font-mono-kz text-market-text-muted">
                      ({displayedPriceBKz} Kz)
                    </span>
                  </div>
                </div>
              </div>

              <div className="text-right space-y-0.5">
                <span className="text-xs font-mono-kz text-market-text-muted block">
                  {hoveredPoint
                    ? new Date(hoveredPoint.timestamp).toLocaleString('pt-AO', {
                        day: '2-digit',
                        month: 'short',
                        hour: '2-digit',
                        minute: '2-digit',
                      })
                    : `${activeMarket.escrowId} · v${activeMarket.version ?? 1} · ${activeMarket.activePairs.toLocaleString('pt-AO')} pares`}
                </span>
                <span className="text-[11px] font-mono-kz text-market-green block">
                  Liquidez: {formatKz(officialPricing.availableLiquidityKz)}
                </span>
              </div>
            </div>

            <ProbabilityChart
              history={activeMarket.history}
              currentProbA={probA}
              optionALabel={activeMarket.optionALabel}
              optionBLabel={activeMarket.optionBLabel}
              height={208}
              onHoverPoint={setHoveredPoint}
            />
          </div>

          {/* Binary Outcomes Table */}
          <div className="market-card">
            <div className="px-5 py-3 border-b border-market-border flex items-center justify-between text-xs font-semibold text-market-text-muted">
              <span>Contrato Binário (Liquidação 100 Kz)</span>
              <div className="flex items-center gap-6 sm:gap-10">
                <span>Probabilidade / Preço</span>
                <span className="w-28 sm:w-36 text-right">Selecionar</span>
              </div>
            </div>

            <div className="divide-y divide-market-border">
              <div className="px-5 py-3.5 flex items-center justify-between gap-4 hover:bg-market-card-lighter/40 transition-colors">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="font-bold text-sm sm:text-base text-market-green truncate">
                      {activeMarket.optionALabel}
                    </span>
                  </div>
                  <span className="text-xs font-mono-kz text-market-text-muted block mt-0.5">
                    Sua Posição: {availableSharesA} contratos disponíveis
                  </span>
                </div>

                <div className="flex items-center gap-5 sm:gap-10 shrink-0">
                  <div className="text-right font-mono-kz">
                    <span className="text-base sm:text-lg font-bold text-white block">
                      {probAPct}%
                    </span>
                    <span className="text-[11px] text-market-green">{priceAKz} Kz</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleSelectSide('A')}
                    className={`h-9 w-28 sm:w-36 rounded-lg text-xs font-bold transition-colors whitespace-nowrap ${
                      selectedSide === 'A'
                        ? 'bg-market-green text-market-bg'
                        : 'bg-market-green/10 hover:bg-market-green/20 text-market-green border border-market-green/25'
                    }`}
                  >
                    {action === 'BUY' ? 'Comprar' : 'Vender'} {activeMarket.optionALabel}
                  </button>
                </div>
              </div>

              <div className="px-5 py-3.5 flex items-center justify-between gap-4 hover:bg-market-card-lighter/40 transition-colors">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="font-bold text-sm sm:text-base text-market-red truncate">
                      {activeMarket.optionBLabel}
                    </span>
                  </div>
                  <span className="text-xs font-mono-kz text-market-text-muted block mt-0.5">
                    Sua Posição: {availableSharesB} contratos disponíveis
                  </span>
                </div>

                <div className="flex items-center gap-5 sm:gap-10 shrink-0">
                  <div className="text-right font-mono-kz">
                    <span className="text-base sm:text-lg font-bold text-white block">
                      {probBPct}%
                    </span>
                    <span className="text-[11px] text-market-red">{priceBKz} Kz</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleSelectSide('B')}
                    className={`h-9 w-28 sm:w-36 rounded-lg text-xs font-bold transition-colors whitespace-nowrap ${
                      selectedSide === 'B'
                        ? 'bg-market-red text-white'
                        : 'bg-market-red/10 hover:bg-market-red/20 text-market-red border border-market-red/25'
                    }`}
                  >
                    {action === 'BUY' ? 'Comprar' : 'Vender'} {activeMarket.optionBLabel}
                  </button>
                </div>
              </div>
            </div>

            {/* CLOB Bid / Ask / Midpoint / Spread Strip */}
            <div className="px-5 py-3 bg-market-bg/60 border-t border-market-border grid grid-cols-2 sm:grid-cols-5 gap-3 text-xs font-mono-kz">
              <div>
                <span className="text-[11px] text-market-text-muted block font-sans">
                  Melhor Compra (Bid)
                </span>
                <span className="text-market-green font-bold">
                  {bookMetricsSelected.bestBidKz !== null ? `${bookMetricsSelected.bestBidKz} Kz` : '—'}
                </span>
              </div>
              <div>
                <span className="text-[11px] text-market-text-muted block font-sans">
                  Melhor Venda (Ask)
                </span>
                <span className="text-market-red font-bold">
                  {bookMetricsSelected.bestAskKz !== null ? `${bookMetricsSelected.bestAskKz} Kz` : '—'}
                </span>
              </div>
              <div>
                <span className="text-[11px] text-market-text-muted block font-sans">
                  Referência (Midpoint)
                </span>
                <span className="text-white font-bold">
                  {bookMetricsSelected.midpointKz !== null
                    ? `${bookMetricsSelected.midpointKz} Kz`
                    : bookMetricsSelected.displayLabel}
                </span>
              </div>
              <div>
                <span className="text-[11px] text-market-text-muted block font-sans">
                  Spread CLOB
                </span>
                <span className="text-amber-400 font-bold">
                  {bookMetricsSelected.spreadKz !== null ? `${bookMetricsSelected.spreadKz} Kz` : '—'}
                </span>
              </div>
              <div>
                <span className="text-[11px] text-market-text-muted block font-sans">
                  Último Negócio
                </span>
                <span className="text-sky-400 font-bold">
                  {bookMetricsSelected.lastTradeKz !== null
                    ? `${bookMetricsSelected.lastTradeKz} Kz`
                    : 'Sem preço disponível'}
                </span>
              </div>
            </div>
          </div>

          {/* Mint / Redeem Pairs Card */}
          <div className="market-card p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="flex items-center gap-2 text-xs font-bold text-white">
                <Layers className="w-4 h-4 text-market-green" />
                <span>
                  Emissão & Resgate Direto de Pares (100 Kz = 1 {activeMarket.optionALabel} + 1{' '}
                  {activeMarket.optionBLabel})
                </span>
              </div>
              <p className="text-[11px] text-market-text-muted font-mono-kz">
                Pares livres elegíveis para resgate:{' '}
                <strong className="text-white">{freeRedeemablePairs}</strong> · Shares em ordens
                abertas ficam bloqueadas.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <input
                type="number"
                min={1}
                value={pairCountInput}
                onChange={(e) => setPairCountInput(e.target.value)}
                className="w-20 h-9 px-2.5 rounded-lg bg-market-bg border border-market-border font-mono-kz text-xs font-bold text-white text-center focus:outline-none focus:border-market-green"
              />
              <button
                type="button"
                disabled={activeMarket.status !== 'OPEN' || pairCountNum * 100 > walletBalanceKz}
                onClick={() => onMintPairs(activeMarket.id, pairCountNum)}
                className="h-9 px-3 rounded-lg bg-market-green/10 hover:bg-market-green disabled:opacity-40 text-market-green hover:text-market-bg border border-market-green/30 text-xs font-bold transition-colors whitespace-nowrap"
              >
                Criar Par ({formatKz(pairCountNum * 100)})
              </button>
              <button
                type="button"
                disabled={freeRedeemablePairs < 1 || pairCountNum > freeRedeemablePairs}
                onClick={() => onRedeemPairs(activeMarket.id, pairCountNum)}
                className="h-9 px-3 rounded-lg bg-market-bg hover:bg-market-card-lighter disabled:opacity-40 text-market-text-main border border-market-border text-xs font-bold transition-colors whitespace-nowrap"
              >
                Destruir Par (+{formatKz(pairCountNum * 100)})
              </button>
            </div>
          </div>

          {/* CLOB Order Book + Trades + Open Orders */}
          <div className="market-card">
            <div className="px-4 border-b border-market-border flex items-center gap-2 overflow-x-auto no-scrollbar">
              {[
                { id: 'orderbook' as BookTab, label: 'Livro de Ordens (CLOB)', icon: BookOpen },
                {
                  id: 'trades' as BookTab,
                  label: `Trades (${activeMarket.trades.length})`,
                  icon: History,
                },
                {
                  id: 'open_orders' as BookTab,
                  label: `Ordens Abertas (${myOpenOrders.length})`,
                  icon: ListChecks,
                },
              ].map((t) => {
                const Icon = t.icon;
                const active = bookTab === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setBookTab(t.id)}
                    className={`relative px-3.5 py-3 text-xs font-semibold whitespace-nowrap inline-flex items-center gap-1.5 border-b-2 transition-colors ${
                      active
                        ? 'text-white border-market-green'
                        : 'text-market-text-muted border-transparent hover:text-white'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                    <span>{t.label}</span>
                  </button>
                );
              })}
            </div>

            <div className="p-4 sm:p-5">
              {bookTab === 'orderbook' && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {/* Asks (Sellers) */}
                  <div className="space-y-2">
                    <div className="flex justify-between text-xs font-semibold text-market-red">
                      <span>
                        Ofertas de Venda (
                        {selectedSide === 'A'
                          ? activeMarket.optionALabel
                          : activeMarket.optionBLabel}
                        )
                      </span>
                      <span className="font-mono-kz text-market-text-muted">Preço · Qtd</span>
                    </div>
                    {restingAsks.length === 0 ? (
                      <p className="text-xs text-market-text-muted py-3">
                        Sem vendas no livro. LMSR fornece liquidez contínua.
                      </p>
                    ) : (
                      <div className="space-y-1.5">
                        {restingAsks.map((o) => (
                          <button
                            key={o.id}
                            type="button"
                            onClick={() => {
                              setAction('BUY');
                              setOrderKind('LIMIT');
                              setLimitPriceInput(String(o.priceKz));
                            }}
                            className="w-full px-3 py-2 rounded-lg bg-market-red/10 hover:bg-market-red/20 border border-market-red/20 flex items-center justify-between text-xs font-mono-kz transition-colors"
                          >
                            <span className="text-market-red font-bold">{o.priceKz} Kz</span>
                            <span className="text-market-text-main">{o.remainingQty} contratos</span>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Bids (Buyers) */}
                  <div className="space-y-2">
                    <div className="flex justify-between text-xs font-semibold text-market-green">
                      <span>
                        Ofertas de Compra (
                        {selectedSide === 'A'
                          ? activeMarket.optionALabel
                          : activeMarket.optionBLabel}
                        )
                      </span>
                      <span className="font-mono-kz text-market-text-muted">Preço · Qtd</span>
                    </div>
                    {restingBids.length === 0 ? (
                      <p className="text-xs text-market-text-muted py-3">
                        Sem compras no livro. LMSR garante liquidez para venda antecipada.
                      </p>
                    ) : (
                      <div className="space-y-1.5">
                        {restingBids.map((o) => (
                          <button
                            key={o.id}
                            type="button"
                            onClick={() => {
                              handleSelectAction('SELL');
                              setOrderKind('LIMIT');
                              setLimitPriceInput(String(o.priceKz));
                            }}
                            className="w-full px-3 py-2 rounded-lg bg-market-green/10 hover:bg-market-green/20 border border-market-green/20 flex items-center justify-between text-xs font-mono-kz transition-colors"
                          >
                            <span className="text-market-green font-bold">{o.priceKz} Kz</span>
                            <span className="text-market-text-main">{o.remainingQty} contratos</span>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              )}

              {bookTab === 'trades' && (
                <div className="space-y-2">
                  {activeMarket.trades.length === 0 ? (
                    <p className="text-xs text-market-text-muted py-3">
                      Ainda não há negócios executados neste mercado.
                    </p>
                  ) : (
                    <div className="divide-y divide-market-border">
                      {activeMarket.trades.slice(0, 8).map((tr) => (
                        <div
                          key={tr.id}
                          className="py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs font-mono-kz"
                        >
                          <div className="flex items-center gap-2">
                            <span
                              className={
                                tr.action === 'BUY'
                                  ? 'text-market-green font-bold'
                                  : 'text-market-red font-bold'
                              }
                            >
                              {tr.action === 'BUY' ? 'COMPRA' : 'VENDA'}
                            </span>
                            <span className="text-white">
                              {tr.contracts}×{' '}
                              {tr.side === 'A'
                                ? activeMarket.optionALabel
                                : activeMarket.optionBLabel}
                            </span>
                            <span className="text-market-text-muted">@ {tr.avgPriceKz} Kz</span>
                            <span className="text-[11px] text-market-text-muted">{tr.id}</span>
                          </div>
                          <div className="flex items-center gap-3 text-market-text-muted">
                            <span className="text-sky-400">{tr.engine}</span>
                            <span>Taxa: {formatKz(tr.feeKz)}</span>
                            {tr.changeRefundedKz > 0 && (
                              <span className="text-market-green">
                                Troco: {formatKz(tr.changeRefundedKz)}
                              </span>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {bookTab === 'open_orders' && (
                <div className="space-y-2">
                  {myOpenOrders.length === 0 ? (
                    <p className="text-xs text-market-text-muted py-3">
                      Não tem ordens limitadas abertas neste mercado.
                    </p>
                  ) : (
                    <div className="divide-y divide-market-border">
                      {myOpenOrders.map((o) => (
                        <div
                          key={o.id}
                          className="py-2.5 flex items-center justify-between gap-3 text-xs font-mono-kz"
                        >
                          <div>
                            <span
                              className={
                                o.action === 'BUY'
                                  ? 'text-market-green font-bold'
                                  : 'text-market-red font-bold'
                              }
                            >
                              {o.action === 'BUY' ? 'COMPRA LIMITADA' : 'VENDA LIMITADA'}
                            </span>
                            <span className="text-white ml-2">
                              {o.remainingQty}×{' '}
                              {o.side === 'A'
                                ? activeMarket.optionALabel
                                : activeMarket.optionBLabel}{' '}
                              @ {o.priceKz} Kz
                            </span>
                          </div>
                          <button
                            type="button"
                            onClick={() => onCancelOrder(activeMarket.id, o.id)}
                            className="h-8 px-2.5 rounded-lg bg-market-red/10 hover:bg-market-red text-market-red hover:text-white inline-flex items-center gap-1 transition-colors whitespace-nowrap"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            <span>Cancelar</span>
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Market Lifecycle: Pause -> Close -> Dispute -> Resolve -> Settle / Cancel */}
          <div className="market-card p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-white">
                  Ciclo de Vida, Disputa e Liquidação Oficial (100 Kz / contrato vencedor)
                </h3>
                <p className="text-xs text-market-text-muted mt-0.5">
                  Aberto → Pausado/Encerrado → Contestado (opcional) → Confirmado (RESOLVED) →
                  Liquidado (SETTLED).
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                {canPauseOrClose &&
                  (activeMarket.status === 'OPEN' || activeMarket.status === 'PAUSED') && (
                    <button
                      type="button"
                      onClick={() => onPauseMarket(activeMarket.id)}
                      className="h-9 px-3 rounded-lg bg-market-bg hover:bg-market-card-lighter border border-market-border text-market-text-main text-xs font-bold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
                    >
                      {activeMarket.status === 'PAUSED' ? (
                        <>
                          <PlayCircle className="w-3.5 h-3.5 text-market-green" />
                          <span>Retomar</span>
                        </>
                      ) : (
                        <>
                          <PauseCircle className="w-3.5 h-3.5 text-amber-400" />
                          <span>Pausar</span>
                        </>
                      )}
                    </button>
                  )}

                {canPauseOrClose &&
                  (activeMarket.status === 'OPEN' || activeMarket.status === 'PAUSED') && (
                    <button
                      type="button"
                      onClick={() => onCloseMarket(activeMarket.id)}
                      className="h-9 px-3 rounded-lg bg-amber-500/10 hover:bg-amber-500/20 border border-amber-500/30 text-amber-400 text-xs font-bold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
                    >
                      <Lock className="w-3.5 h-3.5" />
                      <span>Encerrar</span>
                    </button>
                  )}

                {!['SETTLED', 'CANCELLED', 'DISPUTED'].includes(activeMarket.status) && (
                  <button
                    type="button"
                    onClick={() => onDisputeMarket(activeMarket.id, resolutionEvidence)}
                    className="h-9 px-3 rounded-lg bg-market-red/10 hover:bg-market-red/20 border border-market-red/30 text-market-red text-xs font-bold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
                  >
                    <Flag className="w-3.5 h-3.5" />
                    <span>Contestar</span>
                  </button>
                )}
              </div>
            </div>

            {!isAdminManager &&
              activeMarket.status !== 'SETTLED' &&
              activeMarket.status !== 'CANCELLED' && (
                <p className="text-[11px] font-mono-kz text-amber-400 bg-amber-500/10 border border-amber-500/25 rounded-lg px-3 py-2">
                  Perfil atual: <strong>{userRole}</strong>. Para resolver, liquidar ou anular
                  mercados, altere o perfil SANDBOX para <strong>MARKET_MANAGER</strong> ou{' '}
                  <strong>MASTER_ADMIN</strong> em Perfil.
                </p>
              )}

            {activeMarket.status === 'SETTLED' ? (
              <div className="p-3.5 rounded-xl bg-market-green/10 border border-market-green/30 text-xs space-y-1">
                <div className="flex items-center gap-1.5 font-bold text-market-green">
                  <CheckCircle2 className="w-4 h-4" />
                  <span>
                    Liquidado Definitivamente (SETTLED):{' '}
                    {activeMarket.winningSide === 'A'
                      ? activeMarket.optionALabel
                      : activeMarket.optionBLabel}
                  </span>
                </div>
                {activeMarket.resolutionEvidence && (
                  <p className="text-market-text-main">{activeMarket.resolutionEvidence}</p>
                )}
              </div>
            ) : activeMarket.status === 'CANCELLED' ? (
              <div className="p-3.5 rounded-xl bg-market-bg border border-market-border text-xs text-market-text-muted">
                Mercado anulado (CANCELLED). Ordens abertas e garantias devolvidas.
              </div>
            ) : activeMarket.status === 'RESOLVED' ? (
              <div className="p-3.5 rounded-xl bg-sky-500/10 border border-sky-500/30 text-xs space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-bold text-sky-400">
                    Resultado Confirmado:{' '}
                    {activeMarket.winningSide === 'A'
                      ? activeMarket.optionALabel
                      : activeMarket.optionBLabel}
                  </span>
                  <button
                    type="button"
                    onClick={() => onSettleMarket(activeMarket.id)}
                    className="market-button-primary h-9 text-xs"
                  >
                    Liquidar Pagamentos (100 Kz · SETTLED)
                  </button>
                </div>
                {activeMarket.resolutionEvidence && (
                  <p className="text-market-text-main">{activeMarket.resolutionEvidence}</p>
                )}
              </div>
            ) : (
              <div className="space-y-3 pt-2 border-t border-market-border">
                <input
                  type="text"
                  value={resolutionEvidence}
                  onChange={(e) => setResolutionEvidence(e.target.value)}
                  placeholder="Evidência oficial / motivo de resolução ou contestação..."
                  className="market-input h-10 text-xs"
                />
                {activeMarket.isCreatorSubmitted && activeMarket.creatorId === currentUserId && (
                  <p className="text-[11px] text-market-red bg-market-red/10 border border-market-red/30 rounded-lg px-3 py-2">
                    Regra de integridade: o criador deste mercado não pode resolver o próprio
                    mercado.
                  </p>
                )}
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={
                      activeMarket.isCreatorSubmitted && activeMarket.creatorId === currentUserId
                    }
                    onClick={() => onResolveMarket(activeMarket.id, 'A', resolutionEvidence)}
                    className="h-9 px-3.5 rounded-lg bg-market-green/10 hover:bg-market-green disabled:opacity-40 text-market-green hover:text-market-bg border border-market-green/30 text-xs font-bold transition-colors whitespace-nowrap"
                  >
                    Confirmar {activeMarket.optionALabel} (RESOLVED)
                  </button>
                  <button
                    type="button"
                    disabled={
                      activeMarket.isCreatorSubmitted && activeMarket.creatorId === currentUserId
                    }
                    onClick={() => onResolveMarket(activeMarket.id, 'B', resolutionEvidence)}
                    className="h-9 px-3.5 rounded-lg bg-market-red/10 hover:bg-market-red disabled:opacity-40 text-market-red hover:text-white border border-market-red/30 text-xs font-bold transition-colors whitespace-nowrap"
                  >
                    Confirmar {activeMarket.optionBLabel} (RESOLVED)
                  </button>
                  {isAdminManager && (
                    <button
                      type="button"
                      onClick={() => onCancelMarket(activeMarket.id)}
                      className="h-9 px-3 rounded-lg bg-market-bg hover:bg-market-red/15 text-market-text-muted hover:text-market-red border border-market-border text-xs font-semibold transition-colors ml-auto whitespace-nowrap"
                    >
                      Anular Mercado
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>
        </motion.div>

        {/* Right 4 Cols (Sticky): CASSOMASLIME Hybrid Order Ticket */}
        <motion.div
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.28, delay: 0.04 }}
          className="lg:col-span-4 lg:sticky lg:top-20 market-card p-5 space-y-4"
        >
          {/* Comprar vs Vender Tabs */}
          <div className="flex items-center justify-between border-b border-market-border pb-3">
            <div className="flex items-center gap-4">
              {(['BUY', 'SELL'] as OrderAction[]).map((act) => (
                <button
                  key={act}
                  type="button"
                  onClick={() => handleSelectAction(act)}
                  className={`text-sm font-bold pb-1.5 border-b-2 transition-colors whitespace-nowrap ${
                    action === act
                      ? act === 'BUY'
                        ? 'text-white border-market-green'
                        : 'text-market-red border-market-red'
                      : 'text-market-text-muted border-transparent hover:text-white'
                  }`}
                >
                  {act === 'BUY' ? 'Comprar' : 'Vender'}
                </button>
              ))}
            </div>

            <div className="text-right">
              <AnimatedKz
                value={walletBalanceKz}
                prefix="Disp: "
                className="text-[11px] text-market-green block font-semibold"
              />
              {reservedBalanceKz > 0 && (
                <span className="text-[10px] font-mono-kz text-market-text-muted">
                  Res: {formatKz(reservedBalanceKz)}
                </span>
              )}
            </div>
          </div>

          {!isLoggedIn && (
            <div className="px-3 py-1.5 rounded-lg bg-market-green/10 border border-market-green/25 text-[11px] font-mono-kz text-market-green flex items-center justify-between gap-2">
              <span>Modo Visitante SANDBOX ativo</span>
              <span>Saldo livre: {formatKz(walletBalanceKz)}</span>
            </div>
          )}

          {/* Sua Posição Rápida */}
          <div className="px-3 py-2 rounded-xl bg-market-bg border border-market-border flex items-center justify-between text-[11px] font-mono-kz">
            <span className="text-market-text-muted">Sua Posição</span>
            <div className="flex items-center gap-2.5">
              <span className="text-market-green font-semibold">
                {activeMarket.optionALabel}: {availableSharesA}
              </span>
              <span className="text-market-border">·</span>
              <span className="text-market-red font-semibold">
                {activeMarket.optionBLabel}: {availableSharesB}
              </span>
            </div>
          </div>

          {/* Order Kind: Mercado vs Limitada */}
          <div className="market-tab-list gap-1">
            <button
              type="button"
              onClick={() => setOrderKind('MARKET')}
              className={`market-tab-trigger text-xs ${
                orderKind === 'MARKET'
                  ? 'market-tab-trigger-active'
                  : 'market-tab-trigger-inactive'
              }`}
            >
              Ordem de Mercado
            </button>
            <button
              type="button"
              onClick={() => setOrderKind('LIMIT')}
              className={`market-tab-trigger text-xs ${
                orderKind === 'LIMIT'
                  ? 'market-tab-trigger-active'
                  : 'market-tab-trigger-inactive'
              }`}
            >
              Ordem Limitada
            </button>
          </div>

          {/* Binary Side Selector */}
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => handleSelectSide('A')}
              className={`h-12 px-3 rounded-xl border text-left transition-colors flex items-center justify-between ${
                selectedSide === 'A'
                  ? 'bg-market-green border-market-green text-market-bg'
                  : 'bg-market-bg border-market-border text-market-text-muted hover:text-white hover:border-market-green/40'
              }`}
            >
              <span className="font-bold text-xs truncate">{activeMarket.optionALabel}</span>
              <span className="font-mono-kz text-xs font-bold">{priceAKz} Kz</span>
            </button>

            <button
              type="button"
              onClick={() => handleSelectSide('B')}
              className={`h-12 px-3 rounded-xl border text-left transition-colors flex items-center justify-between ${
                selectedSide === 'B'
                  ? 'bg-market-red border-market-red text-white'
                  : 'bg-market-bg border-market-border text-market-text-muted hover:text-white hover:border-market-red/40'
              }`}
            >
              <span className="font-bold text-xs truncate">{activeMarket.optionBLabel}</span>
              <span className="font-mono-kz text-xs font-bold">{priceBKz} Kz</span>
            </button>
          </div>

          {/* Contracts vs Integer-Budget Input */}
          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-market-text-muted">
                {useBudgetMode ? 'Orçamento (Kz · Sem frações)' : 'Contratos (Inteiros)'}
              </span>
              {action === 'BUY' ? (
                <div className="flex items-center gap-1 bg-market-bg p-0.5 rounded-lg border border-market-border">
                  <button
                    type="button"
                    onClick={() => setInputMode('CONTRACTS')}
                    className={`px-2 py-0.5 rounded text-[10px] font-bold transition-colors ${
                      inputMode === 'CONTRACTS'
                        ? 'bg-market-card-lighter text-white'
                        : 'text-market-text-muted hover:text-white'
                    }`}
                  >
                    Contratos
                  </button>
                  <button
                    type="button"
                    onClick={() => setInputMode('BUDGET_KZ')}
                    className={`px-2 py-0.5 rounded text-[10px] font-bold transition-colors ${
                      inputMode === 'BUDGET_KZ'
                        ? 'bg-market-card-lighter text-white'
                        : 'text-market-text-muted hover:text-white'
                    }`}
                  >
                    Valor (Kz)
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setContractsInput(String(selectedAvailableShares))}
                  className="font-mono-kz text-market-green hover:underline"
                >
                  Vender tudo ({selectedAvailableShares})
                </button>
              )}
            </div>

            {useBudgetMode ? (
              <>
                <div className="relative">
                  <input
                    type="number"
                    min={100}
                    step={100}
                    value={budgetInput}
                    onChange={(e) => setBudgetInput(e.target.value)}
                    className="market-input h-11 pr-12 font-mono-kz text-base font-bold"
                  />
                  <span className="absolute right-3.5 top-1/2 -translate-y-1/2 text-xs font-mono-kz text-market-text-muted">
                    Kz
                  </span>
                </div>
                <div className="grid grid-cols-4 gap-1.5">
                  {[1000, 2500, 5000, 10000].map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setBudgetInput(String(preset))}
                      className="h-8 rounded-lg bg-market-bg hover:bg-market-card-lighter border border-market-border hover:border-market-green/50 font-mono-kz text-[11px] font-semibold text-market-text-muted hover:text-white transition-colors"
                    >
                      {(preset / 1000).toFixed(preset % 1000 === 0 ? 0 : 1)}k
                    </button>
                  ))}
                </div>
              </>
            ) : (
              <>
                <input
                  type="number"
                  min={1}
                  step={1}
                  value={contractsInput}
                  onChange={(e) => setContractsInput(e.target.value)}
                  className="market-input h-11 font-mono-kz text-base font-bold"
                />

                {action === 'BUY' ? (
                  <div className="grid grid-cols-4 gap-1.5">
                    {[10, 25, 50, 100].map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => setContractsInput(String(preset))}
                        className="h-8 rounded-lg bg-market-bg hover:bg-market-card-lighter border border-market-border hover:border-market-green/50 font-mono-kz text-[11px] font-semibold text-market-text-muted hover:text-white transition-colors"
                      >
                        {preset}×
                      </button>
                    ))}
                  </div>
                ) : (
                  <div className="grid grid-cols-4 gap-1.5">
                    {[
                      { label: '25%', qty: Math.max(1, Math.floor(selectedAvailableShares * 0.25)) },
                      { label: '50%', qty: Math.max(1, Math.floor(selectedAvailableShares * 0.5)) },
                      { label: '75%', qty: Math.max(1, Math.floor(selectedAvailableShares * 0.75)) },
                      { label: '100%', qty: Math.max(0, selectedAvailableShares) },
                    ].map((preset) => (
                      <button
                        key={preset.label}
                        type="button"
                        disabled={selectedAvailableShares === 0}
                        onClick={() => setContractsInput(String(preset.qty))}
                        className="h-8 rounded-lg bg-market-bg hover:bg-market-card-lighter disabled:opacity-40 border border-market-border font-mono-kz text-[11px] font-semibold text-market-text-muted hover:text-white transition-colors"
                      >
                        {preset.label}
                      </button>
                    ))}
                  </div>
                )}
              </>
            )}
          </div>

          {/* Limit Price Input (for LIMIT orders) */}
          {orderKind === 'LIMIT' && (
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-market-text-muted">
                  Preço Limite (1 a 99 Kz)
                </span>
                <span className="font-mono-kz text-market-text-muted">
                  Prob. {limitPriceNum}%
                </span>
              </div>
              <div className="relative">
                <input
                  type="number"
                  min={1}
                  max={99}
                  value={limitPriceInput}
                  onChange={(e) => setLimitPriceInput(e.target.value)}
                  className="market-input h-11 pr-12 font-mono-kz text-sm font-bold"
                />
                <span className="absolute right-3.5 top-1/2 -translate-y-1/2 text-xs font-mono-kz text-market-text-muted">
                  Kz
                </span>
              </div>
            </div>
          )}

          {/* Transparent Double-Entry Quote Summary */}
          {quote && (
            <div className="rounded-xl bg-market-bg border border-market-border p-3.5 space-y-2 text-xs">
              <div className="flex justify-between text-market-text-muted">
                <span>Motor de Execução</span>
                <span className="font-mono-kz font-semibold text-sky-400">
                  {quote.engineLabel}
                </span>
              </div>
              {useBudgetMode && (
                <div className="flex justify-between text-market-text-muted">
                  <span>Contratos inteiros apurados</span>
                  <span className="font-mono-kz font-bold text-white">
                    {quote.contractsRequested}×
                  </span>
                </div>
              )}
              {(quote.clobContracts > 0 || quote.lmsrContracts > 0) && (
                <div className="flex justify-between text-market-text-muted">
                  <span>Divisão CLOB / LMSR</span>
                  <span className="font-mono-kz text-white">
                    {quote.clobContracts} CLOB + {quote.lmsrContracts} LMSR
                  </span>
                </div>
              )}
              <div className="flex justify-between text-market-text-muted">
                <span>Preço médio</span>
                <span className="font-mono-kz text-white">{quote.avgPriceKz} Kz / cota</span>
              </div>
              <div className="flex justify-between text-market-text-muted">
                <span>{action === 'BUY' ? 'Custo base' : 'Valor bruto'}</span>
                <span className="font-mono-kz text-white">{formatKz(quote.baseAmountKz)}</span>
              </div>
              <div className="flex justify-between text-market-text-muted">
                <span>
                  {action === 'SELL'
                    ? `Taxa Venda Antecipada (${Number((feeConfig.earlySellFeeRate * 100).toFixed(2))}%)`
                    : quote.restingContracts > 0 && quote.clobContracts + quote.lmsrContracts === 0
                      ? 'Taxa Maker (0% no livro)'
                      : `Comissão Taker (${Number((feeConfig.tradingFeeRate * 100).toFixed(2))}%, mín. ${feeConfig.minTradingFeeKz} Kz)`}
                </span>
                <span className="font-mono-kz text-amber-400">{formatKz(quote.feeKz)}</span>
              </div>
              {quote.changeRefundedKz > 0 && (
                <div className="flex justify-between text-market-green">
                  <span>Troco automático devolvido</span>
                  <span className="font-mono-kz font-bold">
                    +{formatKz(quote.changeRefundedKz)}
                  </span>
                </div>
              )}
              <div className="flex justify-between text-white font-bold pt-2 border-t border-market-border">
                <span>{action === 'BUY' ? 'Total líquido debitado' : 'Líquido a receber'}</span>
                <span
                  className={`font-mono-kz ${
                    action === 'BUY' ? 'text-white' : 'text-market-green'
                  }`}
                >
                  {formatKz(Math.abs(quote.totalWalletImpactKz))}
                </span>
              </div>
              {action === 'BUY' && (
                <div className="flex justify-between text-market-green font-semibold">
                  <span>
                    Se vencer ({quote.contractsRequested} × {CONTRACT_PAYOUT_KZ} Kz)
                  </span>
                  <span className="font-mono-kz">{formatKz(quote.potentialPayoutKz)}</span>
                </div>
              )}
            </div>
          )}

          {quote && !quote.isAllowed && quote.blockReason && (
            <div className="flex items-start gap-2 p-3 rounded-xl bg-market-red/10 border border-market-red/30 text-xs text-market-red">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{quote.blockReason}</span>
            </div>
          )}

          <button
            type="button"
            disabled={!quote?.isAllowed || isSubmitting}
            onClick={handleConfirmOrder}
            className={`w-full h-12 rounded-xl font-bold text-sm flex items-center justify-center gap-2 transition-colors ${
              action === 'BUY' ? 'market-button-primary' : 'market-button-red'
            }`}
          >
            <span>
              {isSubmitting
                ? 'A executar no Ledger...'
                : `${action === 'BUY' ? 'Comprar' : 'Vender'} ${
                    quote?.contractsRequested ?? contractsNum
                  }× ${selectedSide === 'A' ? activeMarket.optionALabel : activeMarket.optionBLabel}`}
            </span>
            <ArrowUpRight className="w-4 h-4" />
          </button>
        </motion.div>
      </div>

      {/* Create Prediction Market Modal (min 2.500 Kz) */}
      <AnimatePresence>
        {showCreateModal && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setShowCreateModal(false)}
            className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
          >
            <motion.form
              initial={{ opacity: 0, y: 20, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 16, scale: 0.98 }}
              transition={{ duration: 0.2 }}
              onClick={(e) => e.stopPropagation()}
              onSubmit={handleCreateSubmit}
              className="w-full sm:max-w-lg rounded-t-2xl sm:rounded-2xl market-card p-5 sm:p-6 space-y-4 shadow-2xl"
            >
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-lg font-bold text-white">Criar Mercado Preditivo</h3>
                  <p className="text-xs text-market-text-muted">
                    Depósito mínimo de criação: 2.500 Kz (liquidez inicial LMSR 50/50)
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowCreateModal(false)}
                  className="p-2 rounded-lg bg-market-bg border border-market-border text-market-text-muted hover:text-white transition-colors"
                  aria-label="Fechar"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="space-y-3">
                <div>
                  <label className="block text-xs font-semibold text-market-text-muted mb-1">
                    Pergunta do Mercado
                  </label>
                  <input
                    required
                    type="text"
                    value={newQuestion}
                    onChange={(e) => setNewQuestion(e.target.value)}
                    placeholder="Ex: O Petro de Luanda vence o Girabola 2027?"
                    className="market-input h-11"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-market-text-muted mb-1">
                      Opção A (100 Kz)
                    </label>
                    <input
                      required
                      type="text"
                      value={newOptionA}
                      onChange={(e) => setNewOptionA(e.target.value)}
                      className="market-input h-11"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-market-text-muted mb-1">
                      Opção B (100 Kz)
                    </label>
                    <input
                      required
                      type="text"
                      value={newOptionB}
                      onChange={(e) => setNewOptionB(e.target.value)}
                      className="market-input h-11"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-market-text-muted mb-1">
                      Data de Encerramento
                    </label>
                    <input
                      required
                      type="text"
                      value={newClosingDate}
                      onChange={(e) => setNewClosingDate(e.target.value)}
                      className="market-input h-11"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-market-text-muted mb-1">
                      Liquidez Inicial (mín. 2.500 Kz)
                    </label>
                    <input
                      required
                      type="number"
                      min={MIN_MARKET_CREATION_KZ}
                      step={500}
                      value={newLiquidity}
                      onChange={(e) => setNewLiquidity(e.target.value)}
                      className="market-input h-11 font-mono-kz"
                    />
                  </div>
                </div>
              </div>

              <div className="p-3 rounded-xl bg-market-bg border border-market-border text-xs text-market-text-muted">
                Serão debitados{' '}
                <span className="font-mono-kz text-white font-semibold">
                  {formatKz(Number(newLiquidity) || 0)}
                </span>{' '}
                para iniciar o mercado em 50% / 50% (50 Kz cada contrato) e alimentar o algoritmo
                LMSR.
              </div>

              <button
                type="submit"
                disabled={
                  (Number(newLiquidity) || 0) < MIN_MARKET_CREATION_KZ ||
                  (Number(newLiquidity) || 0) > walletBalanceKz
                }
                className="w-full h-12 rounded-xl market-button-primary text-sm"
              >
                Depositar {formatKz(Number(newLiquidity) || 0)} e Abrir Mercado
              </button>
            </motion.form>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};
