import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  CheckCircle2,
  ChevronDown,
  Clock,
  Code,
  Coins,
  Layers,
  Link2,
  Loader2,
  Lock,
  PauseCircle,
  PlayCircle,
  Scale,
  ShieldAlert,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  MarketPosition,
  MarketReconciliationReport,
  MarketSide,
  OrderAction,
  OrderInputMode,
  OrderKind,
  PlatformFeeConfig,
  PredictionMarket,
  RiskSnapshot,
  UserProfile,
  UserRole,
} from '../../types/blochen';
import {
  CONTRACT_PAYOUT_KZ,
  formatKz,
  quoteHybridOrder,
} from '../../domain/ammEngine';
import {
  buildMarketChartData,
  ChartTimeRange,
  cn,
  getMarketOfficialProbA,
  inferMarketCategory,
  MARKET_STATUS_LABELS,
} from '../../domain/marketViewHelpers';
import { MarketThumb } from './MarketThumb';
import { OrderBookPanel } from './OrderBookPanel';
import { RecentTradesPanel } from './RecentTradesPanel';

const CandlestickShape = (props: any) => {
  const {
    x,
    y,
    width,
    height,
    payload,
    parentViewBox,
    candleMode = 'BOTH',
  } = props;
  if (!payload || typeof x !== 'number' || typeof width !== 'number') return null;

  // Bar uses dataKey="fullRange" = [0, 100] on YAxis domain [0, 100],
  // so y maps directly to 100 and (y + height) maps to 0.
  const plotY = typeof y === 'number' && typeof height === 'number' && height > 0 ? y : (parentViewBox?.y ?? 0);
  const plotH = typeof height === 'number' && height > 0 ? height : (parentViewBox?.height ?? 0);
  if (plotH <= 0) return null;

  const toY = (val: number) =>
    plotY + ((100 - Math.min(99.5, Math.max(0.5, val))) / 100) * plotH;

  const drawCandle = (
    cx: number,
    cw: number,
    o: number,
    h: number,
    l: number,
    c: number,
    upColor: string,
    downColor: string,
    outlined: boolean
  ) => {
    const yOpen = toY(o);
    const yClose = toY(c);
    const yHigh = toY(h);
    const yLow = toY(l);
    const bullish = c >= o;
    const color = bullish ? upColor : downColor;
    const bodyTop = Math.min(yOpen, yClose);
    const bodyHeight = Math.max(Math.abs(yOpen - yClose), 3);
    const bodyX = cx - cw / 2;

    return (
      <g>
        <line
          x1={cx}
          y1={Math.min(yHigh, bodyTop - 2)}
          x2={cx}
          y2={Math.max(yLow, bodyTop + bodyHeight + 2)}
          stroke={color}
          strokeWidth={1.6}
        />
        <line x1={bodyX - 2} y1={yOpen} x2={cx} y2={yOpen} stroke={color} strokeWidth={1.4} />
        <line x1={cx} y1={yClose} x2={bodyX + cw + 2} y2={yClose} stroke={color} strokeWidth={1.4} />
        <rect
          x={bodyX}
          y={bodyTop}
          width={cw}
          height={bodyHeight}
          fill={outlined ? '#0b0e11' : color}
          stroke={color}
          strokeWidth={1.6}
          rx={1.5}
        />
      </g>
    );
  };

  if (candleMode === 'A') {
    const cw = Math.max(5, Math.min(18, width * 0.62));
    return drawCandle(
      x + width / 2,
      cw,
      payload.open,
      payload.high,
      payload.low,
      payload.close,
      '#00c853',
      '#ff3d00',
      false
    );
  }

  if (candleMode === 'B') {
    const cw = Math.max(5, Math.min(18, width * 0.62));
    return drawCandle(
      x + width / 2,
      cw,
      payload.openB,
      payload.highB,
      payload.lowB,
      payload.closeB,
      '#00c853',
      '#ff3d00',
      false
    );
  }

  // BOTH mode: draw SIM candle on left & NÃO candle on right of each time bucket
  const cw = Math.max(4, Math.min(12, width * 0.34));
  const gap = Math.max(2, cw * 0.35);
  const leftCx = x + width / 2 - cw / 2 - gap / 2;
  const rightCx = x + width / 2 + cw / 2 + gap / 2;

  return (
    <g>
      {drawCandle(
        leftCx,
        cw,
        payload.open,
        payload.high,
        payload.low,
        payload.close,
        '#00c853',
        '#ff3d00',
        false
      )}
      {drawCandle(
        rightCx,
        cw,
        payload.openB,
        payload.highB,
        payload.lowB,
        payload.closeB,
        '#38bdf8',
        '#f59e0b',
        true
      )}
    </g>
  );
};

export const MarketDetailView: React.FC<{
  markets: PredictionMarket[];
  positions: MarketPosition[];
  user: UserProfile;
  walletBalanceKz: number;
  reservedBalanceKz: number;
  risk: RiskSnapshot;
  feeConfig: PlatformFeeConfig;
  reconciliations?: Record<string, MarketReconciliationReport>;
  addToast: (msg: string, type?: 'success' | 'error' | 'info') => void;
  onPlaceOrder: (payload: {
    marketId: string;
    action: OrderAction;
    orderKind: OrderKind;
    side: MarketSide;
    contracts: number;
    budgetKz?: number;
    limitPriceKz?: number;
    expectedVersion?: number;
  }) => Promise<boolean>;
  onCancelOrder: (marketId: string, orderId: string) => Promise<void>;
  onMintPairs: (marketId: string, pairs: number) => Promise<void>;
  onRedeemPairs: (marketId: string, pairs: number) => Promise<void>;
  onPauseMarket: (marketId: string) => Promise<void>;
  onCloseMarket: (marketId: string) => Promise<void>;
  onDisputeMarket: (marketId: string, reason: string) => Promise<void>;
  onResolveMarket: (marketId: string, winningSide: MarketSide, evidence: string) => Promise<void>;
  onSettleMarket: (marketId: string) => Promise<void>;
  onCancelMarket: (marketId: string) => Promise<void>;
}> = ({
  markets,
  positions,
  user,
  walletBalanceKz,
  risk,
  feeConfig,
  reconciliations,
  addToast,
  onPlaceOrder,
  onCancelOrder,
  onMintPairs,
  onRedeemPairs,
  onPauseMarket,
  onCloseMarket,
  onDisputeMarket,
  onResolveMarket,
  onSettleMarket,
  onCancelMarket,
}) => {
  const { id } = useParams();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const market = markets.find((m) => m.id === id);

  const [side, setSide] = useState<MarketSide>('A');
  const [action, setAction] = useState<OrderAction>('BUY');
  const [orderKind, setOrderKind] = useState<OrderKind>('MARKET');
  const [inputMode, setInputMode] = useState<OrderInputMode>('BUDGET_KZ');
  const [amountInput, setAmountInput] = useState<string>('500');
  const [limitPriceInput, setLimitPriceInput] = useState<string>('55');
  const [isPending, setIsPending] = useState(false);
  const [lastExecSummary, setLastExecSummary] = useState<{
    action: OrderAction;
    sideLabel: string;
    contracts: number;
    grossKz: number;
    feeKz: number;
    avgPriceKz: number;
    engineLabel: string;
  } | null>(null);

  const [timeRange, setTimeRange] = useState<ChartTimeRange>('1D');
  const [chartType, setChartType] = useState<'probability' | 'price' | 'candlestick'>('probability');
  const [showYesSeries, setShowYesSeries] = useState(true);
  const [showNoSeries, setShowNoSeries] = useState(true);
  const [candleMode, setCandleMode] = useState<'BOTH' | 'A' | 'B'>('BOTH');
  const [showGridLines, setShowGridLines] = useState(true);
  const [showLegend, setShowLegend] = useState(true);
  const [showChartSettings, setShowChartSettings] = useState(false);

  const [rulesTab, setRulesTab] = useState<'rules' | 'context'>('rules');
  const [communityTab, setCommunityTab] = useState<'orderbook' | 'positions' | 'activity' | 'pairs'>(
    'orderbook'
  );
  const [relatedFilter, setRelatedFilter] = useState<string>('Todos');
  const [showEmbedModal, setShowEmbedModal] = useState(false);

  // Pair mint/redeem state
  const [mintPairsInput, setMintPairsInput] = useState('10');
  const [redeemPairsInput, setRedeemPairsInput] = useState('1');
  // Resolution & dispute modal controls
  const [showResolveBox, setShowResolveBox] = useState(false);
  const [resolveSide, setResolveSide] = useState<MarketSide>('A');
  const [resolveEvidence, setResolveEvidence] = useState('');
  const [disputeReason, setDisputeReason] = useState('');

  const tradePanelRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const outParam = searchParams.get('outcome');
    const typeParam = searchParams.get('type');
    if (outParam === 'No') setSide('B');
    else if (outParam === 'Yes') setSide('A');
    if (typeParam === 'sell') setAction('SELL');
    else if (typeParam === 'buy') setAction('BUY');
  }, [searchParams]);

  useEffect(() => {
    if (action === 'SELL') {
      setInputMode('CONTRACTS');
    }
  }, [action]);

  const userPosition = useMemo(
    () =>
      market
        ? positions.find(
            (p) => p.marketId === market.id && p.userId === user.id && (p.accountScope ?? 'USER') === 'USER'
          )
        : undefined,
    [market, positions, user.id]
  );

  const pricing = useMemo(() => {
    if (!market) return null;
    const probA = getMarketOfficialProbA(market);
    const priceAKz = market.officialPricing?.priceAKz ?? Math.round(probA * CONTRACT_PAYOUT_KZ);
    const priceBKz = CONTRACT_PAYOUT_KZ - priceAKz;
    const pctA = market.officialPricing?.probAPct ?? Number((probA * 100).toFixed(1));
    const pctB = market.officialPricing?.probBPct ?? Number((100 - pctA).toFixed(1));
    return {
      probA,
      priceAKz,
      priceBKz,
      pctA,
      pctB,
      sideA: market.officialPricing?.sideA,
      sideB: market.officialPricing?.sideB,
      availableLiquidityKz:
        market.officialPricing?.availableLiquidityKz ??
        market.marketEscrowKz + Math.max(0, market.poolCashKz),
    };
  }, [market]);

  const parsedAmount = Number(amountInput) || 0;
  const parsedLimitPrice = Math.min(99, Math.max(1, Math.round(Number(limitPriceInput) || 50)));

  const quote = useMemo(() => {
    if (!market) return null;
    const useBudget = action === 'BUY' && orderKind === 'MARKET' && inputMode === 'BUDGET_KZ';
    return quoteHybridOrder(market, {
      userId: user.id,
      accountScope: 'USER',
      action,
      orderKind,
      side,
      contracts: useBudget ? 0 : Math.floor(parsedAmount),
      budgetKz: useBudget ? Math.floor(parsedAmount) : undefined,
      limitPriceKz: orderKind === 'LIMIT' ? parsedLimitPrice : undefined,
      walletBalanceKz,
      position: userPosition,
      feeConfig: {
        tradingFeeRate: feeConfig.tradingFeeRate,
        earlySellFeeRate: feeConfig.earlySellFeeRate,
        lpFeeRate: feeConfig.lpFeeRate,
        minTradingFeeKz: feeConfig.minTradingFeeKz,
      },
    });
  }, [
    market,
    user.id,
    action,
    orderKind,
    side,
    inputMode,
    parsedAmount,
    parsedLimitPrice,
    walletBalanceKz,
    userPosition,
    feeConfig,
  ]);

  const chartData = useMemo(
    () => (market ? buildMarketChartData(market, side, timeRange) : { linePoints: [], candles: [] }),
    [market, side, timeRange]
  );

  const relatedMarketsData = useMemo(() => {
    if (!market) return { chips: ['Todos'], items: [] as PredictionMarket[] };
    const cat = inferMarketCategory(market);
    const chips = ['Todos', cat];
    const others = markets.filter((m) => m.id !== market.id && m.status !== 'PENDING_APPROVAL');
    const items =
      relatedFilter === 'Todos'
        ? others.slice(0, 5)
        : others.filter((m) => inferMarketCategory(m) === relatedFilter).slice(0, 5);
    return { chips, items };
  }, [markets, market, relatedFilter]);

  if (!market || !pricing) {
    return (
      <div className="max-w-4xl mx-auto px-4 py-16 text-center space-y-4">
        <h2 className="text-xl font-bold text-white">Mercado não encontrado</h2>
        <p className="text-sm text-market-text-muted">
          O mercado solicitado não existe ou foi removido.
        </p>
        <Link to="/" className="market-button-primary inline-flex items-center gap-2 text-sm">
          <ArrowLeft className="w-4 h-4" /> Voltar aos Mercados
        </Link>
      </div>
    );
  }

  const category = inferMarketCategory(market);
  const activeSideLabel = side === 'A' ? market.optionALabel || 'Sim' : market.optionBLabel || 'Não';
  const activeSidePriceKz = side === 'A' ? pricing.priceAKz : pricing.priceBKz;
  const activeSidePct = side === 'A' ? pricing.pctA : pricing.pctB;
  const activeMetrics = side === 'A' ? pricing.sideA : pricing.sideB;
  const freeSharesA = Math.max(0, (userPosition?.sharesA ?? 0) - (userPosition?.reservedSharesA ?? 0));
  const freeSharesB = Math.max(0, (userPosition?.sharesB ?? 0) - (userPosition?.reservedSharesB ?? 0));
  const freeSideShares = side === 'A' ? freeSharesA : freeSharesB;
  const redeemablePairs = Math.min(freeSharesA, freeSharesB);

  const isTradingBlocked = market.status !== 'OPEN' || market.isResolved || risk.level >= 5;
  const canModerate =
    user.role === UserRole.MASTER_ADMIN ||
    user.role === UserRole.MARKET_MANAGER ||
    user.role === UserRole.OPERATIONAL_ADMIN;
  const canSettle =
    user.role === UserRole.MASTER_ADMIN || user.role === UserRole.FINANCE_VERIFIER;
  const isCreatorSelfResolveBlocked =
    market.creatorId === user.id && user.role !== UserRole.MASTER_ADMIN;
  const reconciliation = reconciliations?.[market.id];

  const handleSubmitOrder = async () => {
    if (!quote || !quote.isAllowed || isTradingBlocked) {
      if (quote?.blockReason) addToast(quote.blockReason, 'error');
      return;
    }
    setIsPending(true);
    try {
      const useBudget = action === 'BUY' && orderKind === 'MARKET' && inputMode === 'BUDGET_KZ';
      const ok = await onPlaceOrder({
        marketId: market.id,
        action,
        orderKind,
        side,
        contracts: quote.contractsRequested,
        budgetKz: useBudget ? Math.floor(parsedAmount) : undefined,
        limitPriceKz: orderKind === 'LIMIT' ? parsedLimitPrice : undefined,
        expectedVersion: market.version,
      });
      if (ok) {
        setLastExecSummary({
          action,
          sideLabel: activeSideLabel,
          contracts: quote.contractsRequested,
          grossKz: quote.baseAmountKz,
          feeKz: quote.feeKz,
          avgPriceKz: quote.avgPriceKz,
          engineLabel: quote.engineLabel,
        });
      }
    } finally {
      setIsPending(false);
    }
  };

  return (
    <div className="max-w-7xl mx-auto px-4 md:px-8 py-6">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* LEFT COLUMN: 8 cols */}
        <div className="lg:col-span-8 space-y-6">
          {/* Header Block */}
          <div className="space-y-3">
            <div className="flex items-start justify-between gap-4">
              <div className="flex items-start gap-3.5 min-w-0">
                <MarketThumb
                  className="w-12 h-12 rounded-xl mt-0.5"
                  isCrypto={category === 'Crypto'}
                  fallbackLabel={category}
                />
                <div className="space-y-1.5 min-w-0">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-[#8b96a6]">
                    <Link to="/" className="hover:text-white inline-flex items-center gap-1">
                      <ArrowLeft className="w-3.5 h-3.5" />
                      Mercados
                    </Link>
                    <span>/</span>
                    <span className="text-[#c5d0de] font-medium">{category}</span>
                    <span>·</span>
                    <span className="inline-flex items-center gap-1">
                      <Clock className="w-3.5 h-3.5" />
                      {market.closingDate}
                    </span>
                    <span>·</span>
                    <span
                      className={cn(
                        'font-semibold',
                        market.status === 'OPEN'
                          ? 'text-[#3dd68c]'
                          : market.status === 'DISPUTED' || market.status === 'PAUSED'
                            ? 'text-amber-400'
                            : 'text-[#8b96a6]'
                      )}
                    >
                      {MARKET_STATUS_LABELS[market.status] ?? market.status}
                    </span>
                    {market.isResolved && market.winningSide && (
                      <>
                        <span>·</span>
                        <span className="text-[#3dd68c] font-semibold">
                          Resolvido:{' '}
                          {market.winningSide === 'A'
                            ? market.optionALabel
                            : market.optionBLabel}
                        </span>
                      </>
                    )}
                  </div>
                  <h1 className="text-xl sm:text-2xl font-bold text-white leading-snug tracking-tight">
                    {market.question}
                  </h1>
                </div>
              </div>

              {/* Action Icons */}
              <div className="flex items-center gap-1.5 shrink-0 pt-1">
                <button
                  type="button"
                  onClick={() => setShowEmbedModal(true)}
                  className="p-2 rounded-lg text-[#8b96a6] hover:text-white hover:bg-[#1e2631] transition-colors"
                  title="Incorporar mercado"
                >
                  <Code className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard?.writeText(window.location.href).catch(() => {});
                    addToast('Link copiado para a área de transferência.', 'success');
                  }}
                  className="p-2 rounded-lg text-[#8b96a6] hover:text-white hover:bg-[#1e2631] transition-colors"
                  title="Copiar ligação"
                >
                  <Link2 className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Chart Block (Dual Live SIM + NÃO & Fixed OHLC Candlesticks) */}
            <div className="space-y-3 pt-2">
              {showLegend && (
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs">
                      {/* SIM Live Pill (always visible, clickable toggle) */}
                      <button
                        type="button"
                        onClick={() => {
                          if (chartType === 'candlestick') {
                            setCandleMode((m) => (m === 'A' ? 'BOTH' : 'A'));
                          } else if (showYesSeries && !showNoSeries) {
                            setShowNoSeries(true);
                          } else {
                            setShowYesSeries((v) => !v);
                          }
                        }}
                        className={cn(
                          'flex items-center gap-1.5 px-2 py-1 rounded-lg border transition-colors cursor-pointer',
                          (chartType === 'candlestick' ? candleMode !== 'B' : showYesSeries)
                            ? 'bg-market-green/10 border-market-green/35 text-white'
                            : 'bg-transparent border-[#242c37] text-[#6e7b8b]'
                        )}
                      >
                        <span className="w-2 h-2 rounded-full shrink-0 bg-market-green" />
                        <span className="font-semibold text-market-green">
                          {market.optionALabel || 'SIM'}
                        </span>
                        <span className="font-bold tabular-nums">
                          {pricing.pctA}% ({formatKz(pricing.priceAKz)})
                        </span>
                      </button>

                      {/* NÃO Live Pill (always visible, clickable toggle) */}
                      <button
                        type="button"
                        onClick={() => {
                          if (chartType === 'candlestick') {
                            setCandleMode((m) => (m === 'B' ? 'BOTH' : 'B'));
                          } else if (showNoSeries && !showYesSeries) {
                            setShowYesSeries(true);
                          } else {
                            setShowNoSeries((v) => !v);
                          }
                        }}
                        className={cn(
                          'flex items-center gap-1.5 px-2 py-1 rounded-lg border transition-colors cursor-pointer',
                          (chartType === 'candlestick' ? candleMode !== 'A' : showNoSeries)
                            ? 'bg-market-red/10 border-market-red/35 text-white'
                            : 'bg-transparent border-[#242c37] text-[#6e7b8b]'
                        )}
                      >
                        <span className="w-2 h-2 rounded-full shrink-0 bg-market-red" />
                        <span className="font-semibold text-market-red">
                          {market.optionBLabel || 'NÃO'}
                        </span>
                        <span className="font-bold tabular-nums">
                          {pricing.pctB}% ({formatKz(pricing.priceBKz)})
                        </span>
                      </button>

                      {/* Bid / Ask / Spread for active side */}
                      <div className="flex items-center gap-3 text-[#8b96a6] tabular-nums">
                        <span>
                          Bid ({activeSideLabel}):{' '}
                          <strong className="text-white">
                            {activeMetrics?.bestBidKz !== null && activeMetrics?.bestBidKz !== undefined
                              ? formatKz(activeMetrics.bestBidKz)
                              : '—'}
                          </strong>
                        </span>
                        <span>
                          Ask:{' '}
                          <strong className="text-white">
                            {activeMetrics?.bestAskKz !== null && activeMetrics?.bestAskKz !== undefined
                              ? formatKz(activeMetrics.bestAskKz)
                              : '—'}
                          </strong>
                        </span>
                        <span>
                          Spread:{' '}
                          <strong className="text-white">
                            {activeMetrics?.spreadKz !== null && activeMetrics?.spreadKz !== undefined
                              ? formatKz(activeMetrics.spreadKz)
                              : '—'}
                          </strong>
                        </span>
                      </div>
                    </div>

                    {/* Quick Chart Type Switcher (% | KZ | Velas) */}
                    <div className="flex items-center gap-1 bg-[#14191f] border border-[#242c37] p-0.5 rounded-lg text-[11px]">
                      {[
                        { id: 'probability', label: '%' },
                        { id: 'price', label: 'KZ' },
                        { id: 'candlestick', label: 'Velas' },
                      ].map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => setChartType(opt.id as any)}
                          className={cn(
                            'px-2.5 py-1 rounded-md font-bold transition-colors cursor-pointer',
                            chartType === opt.id
                              ? 'bg-[#2d8cff] text-white'
                              : 'text-[#8b96a6] hover:text-white'
                          )}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Live OHLC Bar when in Candlestick Mode */}
                  {chartType === 'candlestick' && chartData.candles.length > 0 && (
                    <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-1.5 rounded-lg bg-[#14191f] border border-[#242c37] text-[11px] font-mono tabular-nums">
                      <div className="flex flex-wrap items-center gap-3">
                        {(() => {
                          const lastCandle = chartData.candles[chartData.candles.length - 1];
                          return (
                            <>
                              {candleMode !== 'B' && (
                                <div className="flex items-center gap-2">
                                  <span className="font-bold text-market-green">
                                    {market.optionALabel}:
                                  </span>
                                  <span className="text-[#8b96a6]">
                                    Ab <strong className="text-white">{lastCandle.open}</strong>
                                  </span>
                                  <span className="text-[#8b96a6]">
                                    Máx <strong className="text-market-green">{lastCandle.high}</strong>
                                  </span>
                                  <span className="text-[#8b96a6]">
                                    Mín <strong className="text-market-red">{lastCandle.low}</strong>
                                  </span>
                                  <span className="text-[#8b96a6]">
                                    Fec <strong className="text-white">{lastCandle.close} KZ</strong>
                                  </span>
                                </div>
                              )}
                              {candleMode === 'BOTH' && (
                                <span className="text-[#344052]">|</span>
                              )}
                              {candleMode !== 'A' && (
                                <div className="flex items-center gap-2">
                                  <span className="font-bold text-[#38bdf8]">
                                    {market.optionBLabel}:
                                  </span>
                                  <span className="text-[#8b96a6]">
                                    Ab <strong className="text-white">{lastCandle.openB}</strong>
                                  </span>
                                  <span className="text-[#8b96a6]">
                                    Máx <strong className="text-[#38bdf8]">{lastCandle.highB}</strong>
                                  </span>
                                  <span className="text-[#8b96a6]">
                                    Mín <strong className="text-amber-400">{lastCandle.lowB}</strong>
                                  </span>
                                  <span className="text-[#8b96a6]">
                                    Fec <strong className="text-white">{lastCandle.closeB} KZ</strong>
                                  </span>
                                </div>
                              )}
                            </>
                          );
                        })()}
                      </div>
                      <div className="flex items-center gap-1">
                        {[
                          { id: 'BOTH', label: 'Ambos' },
                          { id: 'A', label: market.optionALabel || 'SIM' },
                          { id: 'B', label: market.optionBLabel || 'NÃO' },
                        ].map((m) => (
                          <button
                            key={m.id}
                            type="button"
                            onClick={() => setCandleMode(m.id as any)}
                            className={cn(
                              'px-2 py-0.5 rounded text-[10px] font-bold transition-colors cursor-pointer',
                              candleMode === m.id
                                ? 'bg-[#263140] text-white'
                                : 'text-[#8b96a6] hover:text-white'
                            )}
                          >
                            {m.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Chart Canvas */}
              <div className="h-[310px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  {chartType === 'candlestick' ? (
                    <BarChart
                      data={chartData.candles}
                      margin={{ top: 10, right: 48, left: 0, bottom: 5 }}
                    >
                      {showGridLines && (
                        <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#242c37" />
                      )}
                      <XAxis
                        dataKey="label"
                        axisLine={false}
                        tickLine={false}
                        tick={{ fill: '#6e7b8b', fontSize: 11 }}
                        minTickGap={26}
                      />
                      <YAxis
                        orientation="right"
                        domain={[0, 100]}
                        axisLine={false}
                        tickLine={false}
                        tick={{ fill: '#6e7b8b', fontSize: 11 }}
                        tickFormatter={(val) => `${val} KZ`}
                        width={48}
                      />
                      <Tooltip
                        cursor={{ fill: 'rgba(255,255,255,0.04)' }}
                        content={(props: any) => {
                          const { active: isActive, payload } = props;
                          if (isActive && payload && payload.length) {
                            const d = payload[0].payload;
                            return (
                              <div className="bg-[#1b222c] border border-[#2d3745] px-3.5 py-2.5 rounded-xl shadow-xl text-xs font-mono space-y-2 tabular-nums">
                                <div className="text-[#8b96a6] font-semibold border-b border-[#28313e] pb-1">
                                  Vela · {d.label}
                                  {d.tradesCount > 0 ? ` (${d.tradesCount} neg.)` : ''}
                                </div>
                                <div className="grid grid-cols-2 gap-4">
                                  {candleMode !== 'B' && (
                                    <div className="space-y-0.5">
                                      <div className="text-market-green font-bold">
                                        {market.optionALabel} (Subida)
                                      </div>
                                      <div className="text-white">Abertura: {d.open} KZ</div>
                                      <div className="text-[#3dd68c]">Máxima: {d.high} KZ</div>
                                      <div className="text-[#f87171]">Mínima: {d.low} KZ</div>
                                      <div className="text-white font-semibold">
                                        Fecho: {d.close} KZ
                                      </div>
                                    </div>
                                  )}
                                  {candleMode !== 'A' && (
                                    <div className="space-y-0.5">
                                      <div className="text-[#38bdf8] font-bold">
                                        {market.optionBLabel} (Descida)
                                      </div>
                                      <div className="text-white">Abertura: {d.openB} KZ</div>
                                      <div className="text-[#38bdf8]">Máxima: {d.highB} KZ</div>
                                      <div className="text-amber-400">Mínima: {d.lowB} KZ</div>
                                      <div className="text-white font-semibold">
                                        Fecho: {d.closeB} KZ
                                      </div>
                                    </div>
                                  )}
                                </div>
                              </div>
                            );
                          }
                          return null;
                        }}
                      />
                      <Bar
                        dataKey="fullRange"
                        isAnimationActive={false}
                        shape={(props: any) => (
                          <CandlestickShape {...props} candleMode={candleMode} />
                        )}
                      />
                      {chartData.candles.length > 0 && candleMode !== 'B' && (
                        <ReferenceLine
                          y={chartData.candles[chartData.candles.length - 1].close}
                          stroke="#00c853"
                          strokeDasharray="3 3"
                        />
                      )}
                      {chartData.candles.length > 0 && candleMode !== 'A' && (
                        <ReferenceLine
                          y={chartData.candles[chartData.candles.length - 1].closeB}
                          stroke="#ff3d00"
                          strokeDasharray="3 3"
                        />
                      )}
                    </BarChart>
                  ) : (
                    <LineChart
                      data={chartData.linePoints}
                      margin={{ top: 10, right: 48, left: 0, bottom: 5 }}
                    >
                      {showGridLines && (
                        <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#242c37" />
                      )}
                      <XAxis
                        dataKey="label"
                        axisLine={false}
                        tickLine={false}
                        tick={{ fill: '#6e7b8b', fontSize: 11 }}
                        minTickGap={35}
                      />
                      <YAxis
                        orientation="right"
                        domain={chartType === 'price' ? [0, 100] : [0, 1]}
                        axisLine={false}
                        tickLine={false}
                        tick={{ fill: '#6e7b8b', fontSize: 11 }}
                        tickFormatter={(val) =>
                          chartType === 'price'
                            ? `${Math.round(Number(val))} KZ`
                            : `${Math.round(Number(val) * 100)}%`
                        }
                        width={48}
                      />
                      <Tooltip
                        content={(props: any) => {
                          const { active: isActive, payload, label } = props;
                          if (isActive && payload && payload.length) {
                            const pt = payload[0].payload;
                            return (
                              <div className="bg-[#1b222c] border border-[#2d3745] px-3 py-2 rounded-xl shadow-xl text-xs space-y-1 tabular-nums">
                                <div className="text-[#8b96a6] font-medium">{label}</div>
                                <div className="text-market-green font-semibold">
                                  {market.optionALabel || 'SIM'}: {pt.pctA}% ({pt.priceAKz} KZ)
                                </div>
                                <div className="text-market-red font-semibold">
                                  {market.optionBLabel || 'NÃO'}: {pt.pctB}% ({pt.priceBKz} KZ)
                                </div>
                              </div>
                            );
                          }
                          return null;
                        }}
                      />
                      {(showYesSeries || !showNoSeries) && (
                        <Line
                          type="monotone"
                          dataKey={chartType === 'price' ? 'priceAKz' : 'probA'}
                          name={market.optionALabel || 'SIM'}
                          stroke="#00c853"
                          strokeWidth={side === 'A' ? 2.6 : 1.9}
                          dot={false}
                          activeDot={{ r: 4 }}
                          isAnimationActive={false}
                        />
                      )}
                      {(showNoSeries || !showYesSeries) && (
                        <Line
                          type="monotone"
                          dataKey={chartType === 'price' ? 'priceBKz' : 'probB'}
                          name={market.optionBLabel || 'NÃO'}
                          stroke="#ff3d00"
                          strokeWidth={side === 'B' ? 2.6 : 1.9}
                          dot={false}
                          activeDot={{ r: 4 }}
                          isAnimationActive={false}
                        />
                      )}
                    </LineChart>
                  )}
                </ResponsiveContainer>
              </div>

              {/* Volume + Closing Date + Timeframes + Settings Row */}
              <div className="flex flex-wrap items-center justify-between gap-3 pt-1 pb-2 border-b border-[#242c37]">
                <div className="flex flex-wrap items-center gap-2 text-xs text-[#8b96a6] tabular-nums">
                  <span className="font-semibold text-[#c5d0de]">
                    {formatKz(market.totalVolumeKz)} Vol.
                  </span>
                  <span className="opacity-40">·</span>
                  <span>Liquidez Cofre: {formatKz(pricing.availableLiquidityKz)}</span>
                  <span className="opacity-40">·</span>
                  <span>{market.activePairs.toLocaleString('pt-AO')} pares</span>
                </div>

                <div className="flex items-center gap-1 relative">
                  {(['1H', '6H', '1D', '1W', '1M', 'TUDO'] as ChartTimeRange[]).map((range) => (
                    <button
                      key={range}
                      type="button"
                      onClick={() => setTimeRange(range)}
                      className={cn(
                        'px-2.5 py-1 rounded-md text-xs font-semibold transition-colors whitespace-nowrap',
                        timeRange === range
                          ? 'bg-[#263140] text-white'
                          : 'text-[#8b96a6] hover:text-white'
                      )}
                    >
                      {range === 'TUDO' ? 'ALL' : range}
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={() => setShowChartSettings((s) => !s)}
                    className="ml-1 p-1.5 rounded-md text-[#8b96a6] hover:text-white hover:bg-[#1e2631] transition-colors"
                    title="Definições do gráfico"
                  >
                    <SlidersHorizontal className="w-3.5 h-3.5" />
                  </button>

                  {showChartSettings && (
                    <div className="absolute right-0 bottom-9 z-30 w-56 bg-[#1b222c] border border-[#2d3745] rounded-xl shadow-2xl p-3 space-y-2.5 text-xs">
                      <div className="font-semibold text-white">Vista do Gráfico</div>
                      <div className="grid grid-cols-3 gap-1 bg-[#14191f] p-1 rounded-lg">
                        {[
                          { id: 'probability', label: '%' },
                          { id: 'price', label: 'KZ' },
                          { id: 'candlestick', label: 'Velas' },
                        ].map((opt) => (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => setChartType(opt.id as any)}
                            className={cn(
                              'py-1 rounded text-[11px] font-semibold',
                              chartType === opt.id
                                ? 'bg-[#2d8cff] text-white'
                                : 'text-[#8b96a6] hover:text-white'
                            )}
                          >
                            {opt.label}
                          </button>
                        ))}
                      </div>
                      <label className="flex items-center justify-between text-[#c5d0de] cursor-pointer">
                        <span>Mostrar ambos (SIM + NÃO)</span>
                        <input
                          type="checkbox"
                          checked={showYesSeries && showNoSeries}
                          onChange={(e) => {
                            if (e.target.checked) {
                              setShowYesSeries(true);
                              setShowNoSeries(true);
                              setCandleMode('BOTH');
                            } else {
                              setShowYesSeries(side === 'A');
                              setShowNoSeries(side === 'B');
                              setCandleMode(side);
                            }
                          }}
                          className="accent-[#2d8cff]"
                        />
                      </label>
                      <label className="flex items-center justify-between text-[#c5d0de] cursor-pointer">
                        <span>Linhas da grelha</span>
                        <input
                          type="checkbox"
                          checked={showGridLines}
                          onChange={(e) => setShowGridLines(e.target.checked)}
                          className="accent-[#2d8cff]"
                        />
                      </label>
                      <label className="flex items-center justify-between text-[#c5d0de] cursor-pointer">
                        <span>Legenda superior</span>
                        <input
                          type="checkbox"
                          checked={showLegend}
                          onChange={(e) => setShowLegend(e.target.checked)}
                          className="accent-[#2d8cff]"
                        />
                      </label>
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* Governance / Lifecycle Toolbar for Admins or Dispute Actions */}
          {(canModerate || canSettle || market.status === 'RESOLUTION_PENDING') && (
            <div className="bg-[#161b22] border border-[#242c37] rounded-xl p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-semibold text-white">
                  <Scale className="w-4 h-4 text-[#2d8cff]" />
                  Ciclo de Vida & Resolução ({market.escrowId})
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {canModerate && (market.status === 'OPEN' || market.status === 'PAUSED') && (
                    <button
                      type="button"
                      onClick={() => onPauseMarket(market.id)}
                      className="px-3 py-1.5 rounded-lg bg-[#1e2631] hover:bg-[#2a3442] text-xs font-semibold text-white inline-flex items-center gap-1.5"
                    >
                      {market.status === 'PAUSED' ? (
                        <>
                          <PlayCircle className="w-3.5 h-3.5 text-[#3dd68c]" /> Retomar
                        </>
                      ) : (
                        <>
                          <PauseCircle className="w-3.5 h-3.5 text-amber-400" /> Pausar
                        </>
                      )}
                    </button>
                  )}
                  {canModerate && (market.status === 'OPEN' || market.status === 'PAUSED') && (
                    <button
                      type="button"
                      onClick={() => onCloseMarket(market.id)}
                      className="px-3 py-1.5 rounded-lg bg-[#1e2631] hover:bg-[#2a3442] text-xs font-semibold text-amber-300"
                    >
                      Encerrar Ordens
                    </button>
                  )}
                  {canModerate && !market.isResolved && market.status !== 'CANCELLED' && (
                    <button
                      type="button"
                      onClick={() => setShowResolveBox((v) => !v)}
                      disabled={isCreatorSelfResolveBlocked}
                      title={
                        isCreatorSelfResolveBlocked
                          ? 'Criador do mercado não pode autoliquidar.'
                          : 'Propor ou confirmar resultado oficial'
                      }
                      className="px-3 py-1.5 rounded-lg bg-[#1a73e8]/20 border border-[#1a73e8]/40 text-xs font-semibold text-[#60a5fa] hover:bg-[#1a73e8]/30 disabled:opacity-40"
                    >
                      {market.status === 'RESOLUTION_PENDING'
                        ? 'Confirmar Resultado'
                        : 'Propor / Resolver'}
                    </button>
                  )}
                  {canSettle && (market.status === 'RESOLVED' || market.status === 'RESOLVING') && (
                    <button
                      type="button"
                      disabled={Boolean(reconciliation && !reconciliation.canSettle)}
                      onClick={() => onSettleMarket(market.id)}
                      className="px-3 py-1.5 rounded-lg bg-market-green text-market-bg text-xs font-bold disabled:opacity-40"
                    >
                      {market.status === 'RESOLVING'
                        ? 'Retomar Liquidação (SETTLED)'
                        : 'Liquidar Pagamentos (SETTLED)'}
                    </button>
                  )}
                  {canModerate && market.status !== 'SETTLED' && market.status !== 'CANCELLED' && (
                    <button
                      type="button"
                      onClick={() => onCancelMarket(market.id)}
                      className="px-3 py-1.5 rounded-lg bg-market-red/15 border border-market-red/30 text-market-red text-xs font-semibold hover:bg-market-red/25"
                    >
                      Anular Mercado
                    </button>
                  )}
                </div>
              </div>

              {reconciliation?.status === 'PENDING_RECONCILIATION' && (
                <div className="pt-2 border-t border-[#242c37] flex flex-wrap items-center justify-between gap-2 text-xs text-amber-300">
                  <span>
                    Reconciliação Escrow Pendente (ΔSIM={reconciliation.diffA}, ΔNÃO={reconciliation.diffB}
                    {reconciliation.unbackedSellOrdersCount > 0
                      ? `, ${reconciliation.unbackedSellOrdersCount} ordens s/ lastro`
                      : ''}
                    ). Liquidação definitiva bloqueada até auditoria.
                  </span>
                  <Link
                    to="/admin"
                    className="px-2.5 py-1 rounded bg-amber-500/20 border border-amber-500/40 font-bold hover:bg-amber-500/30"
                  >
                    Reconciliar no Admin
                  </Link>
                </div>
              )}

              {showResolveBox && (
                <div className="pt-3 border-t border-[#242c37] space-y-3 text-xs">
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setResolveSide('A')}
                      className={cn(
                        'py-2 rounded-lg font-semibold border',
                        resolveSide === 'A'
                          ? 'bg-[#16a34a]/20 border-[#16a34a] text-[#3dd68c]'
                          : 'bg-[#14191f] border-[#28313e] text-[#8b96a6]'
                      )}
                    >
                      Vence: {market.optionALabel}
                    </button>
                    <button
                      type="button"
                      onClick={() => setResolveSide('B')}
                      className={cn(
                        'py-2 rounded-lg font-semibold border',
                        resolveSide === 'B'
                          ? 'bg-[#dc2626]/20 border-[#dc2626] text-[#f87171]'
                          : 'bg-[#14191f] border-[#28313e] text-[#8b96a6]'
                      )}
                    >
                      Vence: {market.optionBLabel}
                    </button>
                  </div>
                  <input
                    type="text"
                    value={resolveEvidence}
                    onChange={(e) => setResolveEvidence(e.target.value)}
                    placeholder="Evidência oficial / fonte verificável (obrigatório)..."
                    className="market-input"
                  />
                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setShowResolveBox(false)}
                      className="market-button-outline text-xs py-1.5 px-3"
                    >
                      Fechar
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        await onResolveMarket(market.id, resolveSide, resolveEvidence);
                        setShowResolveBox(false);
                      }}
                      className="market-button-primary text-xs py-1.5 px-4"
                    >
                      Submeter Decisão
                    </button>
                  </div>
                </div>
              )}

              {market.status === 'RESOLUTION_PENDING' && (
                <div className="pt-2 border-t border-[#242c37] flex flex-wrap items-center gap-2 text-xs">
                  <span className="text-amber-300 font-medium">
                    Resultado proposto:{' '}
                    <strong>
                      {market.proposedOutcome === 'A' ? market.optionALabel : market.optionBLabel}
                    </strong>{' '}
                    — Período de contestação aberto.
                  </span>
                  <input
                    type="text"
                    value={disputeReason}
                    onChange={(e) => setDisputeReason(e.target.value)}
                    placeholder="Motivo de contestação..."
                    className="market-input flex-1 py-1.5 text-xs"
                  />
                  <button
                    type="button"
                    onClick={() => onDisputeMarket(market.id, disputeReason)}
                    className="px-3 py-1.5 rounded-lg bg-amber-500/20 border border-amber-500/40 text-amber-300 font-semibold"
                  >
                    Contestar
                  </button>
                </div>
              )}
            </div>
          )}

          {/* Rules / Contexto do Mercado */}
          <div className="pt-2 space-y-4">
            <div className="flex items-center gap-6 border-b border-[#242c37]">
              <button
                type="button"
                onClick={() => setRulesTab('rules')}
                className={cn(
                  'pb-3 text-base font-semibold border-b-2 transition-colors',
                  rulesTab === 'rules'
                    ? 'text-white border-white'
                    : 'text-[#8b96a6] border-transparent hover:text-white'
                )}
              >
                Regras
              </button>
              <button
                type="button"
                onClick={() => setRulesTab('context')}
                className={cn(
                  'pb-3 text-base font-semibold border-b-2 transition-colors',
                  rulesTab === 'context'
                    ? 'text-white border-white'
                    : 'text-[#8b96a6] border-transparent hover:text-white'
                )}
              >
                Contexto do Mercado
              </button>
            </div>

            {rulesTab === 'rules' ? (
              <div className="bg-[#161922] border border-[#232836] rounded-xl p-5 space-y-3 text-sm text-[#c5d0de] leading-relaxed">
                <p>
                  {market.resolutionRules ||
                    market.description ||
                    `Este mercado resolve para "${market.optionALabel}" se o evento descrito em "${market.question}" for confirmado oficialmente até ${market.closingDate}. Caso contrário, resolve para "${market.optionBLabel}".`}
                </p>
                <div className="flex flex-wrap gap-4 text-xs text-[#8b96a6] pt-2 border-t border-[#232836] tabular-nums">
                  <span>
                    Liquidação: <strong className="text-white">100 Kz / quota vencedora</strong>
                  </span>
                  <span>
                    Cofre Garantia: <strong className="text-white">{formatKz(market.marketEscrowKz)}</strong>
                  </span>
                  {reconciliation && (
                    <span>
                      Auditoria Escrow:{' '}
                      <strong
                        className={
                          reconciliation.status === 'RECONCILED'
                            ? 'text-[#3dd68c]'
                            : 'text-amber-400'
                        }
                      >
                        {reconciliation.status === 'RECONCILED'
                          ? 'Reconciliado'
                          : 'Reconciliação Pendente'}
                      </strong>
                    </span>
                  )}
                  {market.officialSource && (
                    <span>
                      Fonte: <strong className="text-white">{market.officialSource}</strong>
                    </span>
                  )}
                </div>
              </div>
            ) : (
              <div className="bg-[#161922] border border-[#232836] rounded-xl p-5 space-y-2 text-sm text-[#c5d0de]">
                <p>
                  Motor Híbrido CLOB + LMSR: ordens diretas no livro são executadas por prioridade preço-tempo (incluindo cruzamento complementar SIM+NÃO = 100 Kz). Sem contraparte no livro, ordens a mercado acedem à liquidez contínua LMSR com proteção de slippage.
                </p>
                <p className="text-xs text-[#8b96a6] tabular-nums">
                  Escrow ID: {market.escrowId} · Versão: v{market.version} · Taxa Compra:{' '}
                  {(feeConfig.tradingFeeRate * 100).toFixed(1)}% · Taxa Venda Antecipada:{' '}
                  {(feeConfig.earlySellFeeRate * 100).toFixed(1)}%
                </p>
              </div>
            )}
          </div>

          {/* Bottom Community Tabs: OrderBook | Positions | Recent Trades | Mint/Redeem Pairs */}
          <div className="space-y-4 pt-2">
            <div className="flex items-center gap-6 border-b border-[#242c37] overflow-x-auto no-scrollbar">
              {[
                { id: 'orderbook', label: 'Livro de Ordens' },
                { id: 'positions', label: 'As Suas Posições' },
                { id: 'activity', label: 'Negócios Recentes' },
                { id: 'pairs', label: 'Pares 100 Kz' },
              ].map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setCommunityTab(t.id as any)}
                  className={cn(
                    'pb-3 text-sm font-semibold border-b-2 transition-colors whitespace-nowrap',
                    communityTab === t.id
                      ? 'text-white border-white'
                      : 'text-[#8b96a6] border-transparent hover:text-white'
                  )}
                >
                  {t.label}
                </button>
              ))}
            </div>

            {communityTab === 'orderbook' && (
              <OrderBookPanel
                market={market}
                side={side}
                onSideChange={setSide}
                currentUserId={user.id}
                onCancelOrder={onCancelOrder}
                onSelectOrder={(sel) => {
                  setSide(sel.side);
                  setAction(sel.action);
                  setOrderKind('LIMIT');
                  setLimitPriceInput(String(sel.priceKz));
                  tradePanelRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
                }}
              />
            )}

            {communityTab === 'positions' && (
              <div className="market-card divide-y divide-[#222a35]">
                {userPosition &&
                (userPosition.sharesA > 0 ||
                  userPosition.sharesB > 0 ||
                  userPosition.reservedSharesA > 0 ||
                  userPosition.reservedSharesB > 0) ? (
                  <>
                    {userPosition.sharesA > 0 && (() => {
                      const costA = userPosition.costBasisAKz ?? 0;
                      const avgA = userPosition.sharesA > 0 ? Math.round(costA / userPosition.sharesA) : pricing.priceAKz;
                      const valA = userPosition.sharesA * pricing.priceAKz;
                      const pnlA = valA - costA;
                      return (
                        <div className="p-4 flex flex-wrap items-center justify-between gap-4">
                          <div className="space-y-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="px-2 py-0.5 rounded bg-market-green/15 text-xs font-bold text-market-green">
                                {market.optionALabel}
                              </span>
                              <span className="text-xs text-white font-semibold tabular-nums">
                                {userPosition.sharesA} quotas ({freeSharesA} livres
                                {userPosition.reservedSharesA > 0 ? ` · ${userPosition.reservedSharesA} em ordem` : ''})
                              </span>
                              <span
                                className={cn(
                                  'text-xs font-bold tabular-nums',
                                  pnlA >= 0 ? 'text-market-green' : 'text-market-red'
                                )}
                              >
                                {pnlA >= 0 ? '+' : ''}
                                {formatKz(pnlA)}
                              </span>
                            </div>
                            <div className="text-xs text-[#8b96a6] tabular-nums">
                              Médio: {formatKz(avgA)} · Atual: {formatKz(pricing.priceAKz)} · Valor:{' '}
                              <strong className="text-white">{formatKz(valA)}</strong> · Se vencer:{' '}
                              {formatKz(userPosition.sharesA * CONTRACT_PAYOUT_KZ)}
                            </div>
                          </div>
                          <button
                            type="button"
                            disabled={freeSharesA < 1}
                            onClick={() => {
                              setSide('A');
                              setAction('SELL');
                              setOrderKind('MARKET');
                              setAmountInput(String(freeSharesA));
                              tradePanelRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
                            }}
                            className="px-3.5 py-1.5 rounded-lg bg-[#421c21] text-[#f87171] hover:bg-[#52232a] disabled:opacity-40 text-xs font-semibold"
                          >
                            Vender {market.optionALabel}
                          </button>
                        </div>
                      );
                    })()}
                    {userPosition.sharesB > 0 && (() => {
                      const costB = userPosition.costBasisBKz ?? 0;
                      const avgB = userPosition.sharesB > 0 ? Math.round(costB / userPosition.sharesB) : pricing.priceBKz;
                      const valB = userPosition.sharesB * pricing.priceBKz;
                      const pnlB = valB - costB;
                      return (
                        <div className="p-4 flex flex-wrap items-center justify-between gap-4">
                          <div className="space-y-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="px-2 py-0.5 rounded bg-market-red/15 text-xs font-bold text-market-red">
                                {market.optionBLabel}
                              </span>
                              <span className="text-xs text-white font-semibold tabular-nums">
                                {userPosition.sharesB} quotas ({freeSharesB} livres
                                {userPosition.reservedSharesB > 0 ? ` · ${userPosition.reservedSharesB} em ordem` : ''})
                              </span>
                              <span
                                className={cn(
                                  'text-xs font-bold tabular-nums',
                                  pnlB >= 0 ? 'text-market-green' : 'text-market-red'
                                )}
                              >
                                {pnlB >= 0 ? '+' : ''}
                                {formatKz(pnlB)}
                              </span>
                            </div>
                            <div className="text-xs text-[#8b96a6] tabular-nums">
                              Médio: {formatKz(avgB)} · Atual: {formatKz(pricing.priceBKz)} · Valor:{' '}
                              <strong className="text-white">{formatKz(valB)}</strong> · Se vencer:{' '}
                              {formatKz(userPosition.sharesB * CONTRACT_PAYOUT_KZ)}
                            </div>
                          </div>
                          <button
                            type="button"
                            disabled={freeSharesB < 1}
                            onClick={() => {
                              setSide('B');
                              setAction('SELL');
                              setOrderKind('MARKET');
                              setAmountInput(String(freeSharesB));
                              tradePanelRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
                            }}
                            className="px-3.5 py-1.5 rounded-lg bg-[#421c21] text-[#f87171] hover:bg-[#52232a] disabled:opacity-40 text-xs font-semibold"
                          >
                            Vender {market.optionBLabel}
                          </button>
                        </div>
                      );
                    })()}
                  </>
                ) : (
                  <div className="p-8 text-center text-xs text-[#7c8b9e]">
                    Não possui posições abertas neste mercado.
                  </div>
                )}
              </div>
            )}

            {communityTab === 'activity' && <RecentTradesPanel market={market} />}

            {communityTab === 'pairs' && (
              <div className="market-card p-5 space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div>
                    <h4 className="text-sm font-bold text-white flex items-center gap-2">
                      <Layers className="w-4 h-4 text-market-green" />
                      Emissão & Resgate de Pares Completos (100 Kz / par)
                    </h4>
                    <p className="text-xs text-market-text-muted mt-1">
                      Bloqueie 100 Kz para emitir 1 {market.optionALabel} + 1 {market.optionBLabel}, ou destrua pares livres iguais para libertar 100 Kz imediatamente.
                    </p>
                  </div>
                  <div className="px-3 py-1.5 rounded-lg bg-market-bg border border-market-border text-[11px] font-mono tabular-nums text-market-text-muted">
                    Cofre: <strong className="text-white">{market.activePairs.toLocaleString('pt-AO')} pares</strong> ={' '}
                    <strong className="text-market-green">{formatKz(market.marketEscrowKz)}</strong>
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="bg-market-bg border border-market-border rounded-xl p-4 space-y-3">
                    <div className="text-xs font-semibold text-white">Criar Par (Mint 100 Kz/par)</div>
                    <div className="flex items-center gap-2">
                      <input
                        type="number"
                        min={1}
                        step={1}
                        value={mintPairsInput}
                        onChange={(e) => setMintPairsInput(e.target.value)}
                        className="market-input font-mono tabular-nums"
                      />
                      <button
                        type="button"
                        onClick={() => onMintPairs(market.id, Math.max(1, Math.floor(Number(mintPairsInput) || 1)))}
                        disabled={isTradingBlocked}
                        className="market-button-primary text-xs px-4 py-2.5 whitespace-nowrap"
                      >
                        Criar ({formatKz((Math.max(1, Math.floor(Number(mintPairsInput) || 1))) * CONTRACT_PAYOUT_KZ)})
                      </button>
                    </div>
                  </div>
                  <div className="bg-market-bg border border-market-border rounded-xl p-4 space-y-3">
                    <div className="flex items-center justify-between text-xs font-semibold text-white tabular-nums">
                      <span>Destruir Pares Livres ({redeemablePairs} disponíveis)</span>
                      <span className="text-[10px] text-market-text-muted">
                        {freeSharesA} SIM · {freeSharesB} NÃO
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      <input
                        type="number"
                        min={1}
                        max={Math.max(1, redeemablePairs)}
                        step={1}
                        value={redeemablePairs > 0 ? Math.min(redeemablePairs, Math.max(1, Math.floor(Number(redeemPairsInput) || redeemablePairs))) : 0}
                        onChange={(e) => setRedeemPairsInput(e.target.value)}
                        disabled={redeemablePairs < 1}
                        className="market-input font-mono tabular-nums"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          const qty = Math.min(redeemablePairs, Math.max(1, Math.floor(Number(redeemPairsInput) || redeemablePairs)));
                          onRedeemPairs(market.id, qty);
                        }}
                        disabled={redeemablePairs < 1 || market.status === 'SETTLED' || market.status === 'CANCELLED'}
                        className="market-button-outline text-xs px-4 py-2.5 flex items-center justify-center gap-1.5 whitespace-nowrap"
                      >
                        <Coins className="w-4 h-4 text-market-green" />
                        Resgatar (+{formatKz((redeemablePairs > 0 ? Math.min(redeemablePairs, Math.max(1, Math.floor(Number(redeemPairsInput) || redeemablePairs))) : 0) * CONTRACT_PAYOUT_KZ)})
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* RIGHT COLUMN: Sticky Trade Ticket + Related Markets (4 cols) */}
        <div className="lg:col-span-4 space-y-5">
          <div ref={tradePanelRef} className="lg:sticky lg:top-20 space-y-5">
            <div className="bg-[#1b222c] border border-[#28313e] rounded-2xl overflow-hidden shadow-xl">
              {lastExecSummary ? (
                <div className="p-6 text-center space-y-4">
                  <div className="w-11 h-11 rounded-full bg-market-green/15 text-market-green flex items-center justify-center mx-auto">
                    <CheckCircle2 className="w-6 h-6" />
                  </div>
                  <div>
                    <h4 className="text-sm font-bold text-white">Ordem Executada</h4>
                    <p className="text-xs text-[#8b96a6] mt-0.5">
                      {lastExecSummary.sideLabel} · Motor {lastExecSummary.engineLabel}
                    </p>
                  </div>
                  <div className="bg-[#14191f] rounded-xl p-3.5 text-xs space-y-2 border border-[#252d38] tabular-nums">
                    <div className="flex justify-between">
                      <span className="text-[#8b96a6]">Operação</span>
                      <span className="text-white font-semibold">
                        {lastExecSummary.action === 'BUY' ? 'Compra' : 'Venda'}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-[#8b96a6]">Contratos</span>
                      <span className="text-[#3dd68c] font-semibold">
                        {lastExecSummary.contracts}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-[#8b96a6]">Preço Médio</span>
                      <span className="text-white font-semibold">
                        {formatKz(lastExecSummary.avgPriceKz)}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-[#8b96a6]">Valor Base</span>
                      <span className="text-white font-semibold">
                        {formatKz(lastExecSummary.grossKz)}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-[#8b96a6]">Taxa</span>
                      <span className="text-[#9aa8b8]">{formatKz(lastExecSummary.feeKz)}</span>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setLastExecSummary(null)}
                    className="w-full py-2.5 bg-[#1a73e8] hover:bg-[#1967d2] text-white font-semibold text-xs rounded-xl"
                  >
                    Nova operação
                  </button>
                </div>
              ) : (
                <>
                  {/* Comprar | Vender + Mercado | Limite */}
                  <div className="px-4 flex items-center justify-between border-b border-[#242c37]">
                    <div className="flex items-center gap-5">
                      <button
                        type="button"
                        onClick={() => setAction('BUY')}
                        className={cn(
                          'py-3 text-sm font-semibold border-b-2 transition-colors',
                          action === 'BUY'
                            ? 'text-white border-white'
                            : 'text-[#8b96a6] border-transparent hover:text-white'
                        )}
                      >
                        Comprar
                      </button>
                      <button
                        type="button"
                        onClick={() => setAction('SELL')}
                        className={cn(
                          'py-3 text-sm font-semibold border-b-2 transition-colors',
                          action === 'SELL'
                            ? 'text-white border-white'
                            : 'text-[#8b96a6] border-transparent hover:text-white'
                        )}
                      >
                        Vender
                      </button>
                    </div>

                    <button
                      type="button"
                      onClick={() =>
                        setOrderKind((prev) => {
                          const next = prev === 'MARKET' ? 'LIMIT' : 'MARKET';
                          if (next === 'LIMIT') {
                            setLimitPriceInput(String(activeSidePriceKz));
                            setInputMode('CONTRACTS');
                            if (parsedAmount > 50) setAmountInput('10');
                          }
                          return next;
                        })
                      }
                      className="inline-flex items-center gap-1 text-xs font-semibold text-[#c5d0de] hover:text-white py-2"
                    >
                      {orderKind === 'MARKET' ? 'Mercado' : 'Limite'}
                      <ChevronDown className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  <div className="p-4 space-y-4">
                    {isTradingBlocked && (
                      <div className="bg-[#421c21]/70 border border-[#6b2a33] rounded-xl p-3 flex items-start gap-2.5 text-xs text-[#f87171]">
                        <Lock className="w-4 h-4 shrink-0 mt-0.5" />
                        <span>
                          Negociações indisponíveis ({MARKET_STATUS_LABELS[market.status]}).
                        </span>
                      </div>
                    )}

                    {/* Sim / Não Price Buttons */}
                    <div className="grid grid-cols-2 gap-2.5">
                      <button
                        type="button"
                        onClick={() => {
                          setSide('A');
                          if (orderKind === 'LIMIT') setLimitPriceInput(String(pricing.priceAKz));
                        }}
                        className={cn(
                          'py-3 px-3 rounded-xl text-sm font-bold tabular-nums transition-colors',
                          side === 'A'
                            ? 'bg-[#16a34a] text-white'
                            : 'bg-[#26303d] text-[#9aa8b8] hover:text-white'
                        )}
                      >
                        {market.optionALabel} {pricing.priceAKz} KZ
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setSide('B');
                          if (orderKind === 'LIMIT') setLimitPriceInput(String(pricing.priceBKz));
                        }}
                        className={cn(
                          'py-3 px-3 rounded-xl text-sm font-bold tabular-nums transition-colors',
                          side === 'B'
                            ? 'bg-[#dc2626] text-white'
                            : 'bg-[#26303d] text-[#9aa8b8] hover:text-white'
                        )}
                      >
                        {market.optionBLabel} {pricing.priceBKz} KZ
                      </button>
                    </div>

                    {/* Input Mode Toggle when Market BUY */}
                    {action === 'BUY' && orderKind === 'MARKET' && (
                      <div className="grid grid-cols-2 gap-1 bg-[#14191f] p-1 rounded-lg border border-[#28313e] text-xs">
                        <button
                          type="button"
                          onClick={() => {
                            setInputMode('BUDGET_KZ');
                            setAmountInput('500');
                          }}
                          className={cn(
                            'py-1.5 rounded-md font-semibold transition-colors',
                            inputMode === 'BUDGET_KZ'
                              ? 'bg-[#252e3a] text-white'
                              : 'text-[#8b96a6] hover:text-white'
                          )}
                        >
                          Montante (KZ)
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setInputMode('CONTRACTS');
                            setAmountInput('10');
                          }}
                          className={cn(
                            'py-1.5 rounded-md font-semibold transition-colors',
                            inputMode === 'CONTRACTS'
                              ? 'bg-[#252e3a] text-white'
                              : 'text-[#8b96a6] hover:text-white'
                          )}
                        >
                          Contratos
                        </button>
                      </div>
                    )}

                    {/* Limit Price Row */}
                    {orderKind === 'LIMIT' && (
                      <div className="flex items-center justify-between gap-3 bg-[#14191f] border border-[#28313e] rounded-xl px-3.5 py-2.5">
                        <div className="flex flex-col">
                          <span className="text-xs font-medium text-[#8b96a6]">
                            Preço limite (1–99 Kz)
                          </span>
                          <span className="text-[11px] text-[#6e7b8b] tabular-nums">
                            Prob. implícita: {parsedLimitPrice}%
                          </span>
                        </div>
                        <input
                          type="number"
                          min={1}
                          max={99}
                          step={1}
                          value={limitPriceInput}
                          onChange={(e) => setLimitPriceInput(e.target.value)}
                          className="w-20 bg-transparent text-right text-lg font-bold text-white outline-none tabular-nums"
                        />
                      </div>
                    )}

                    {/* Amount / Shares Input Row */}
                    <div className="space-y-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-semibold text-white">
                          {action === 'BUY' && orderKind === 'MARKET' && inputMode === 'BUDGET_KZ'
                            ? 'Montante'
                            : 'Contratos'}
                        </span>
                        <div className="flex items-center gap-1.5">
                          <input
                            type="number"
                            min={1}
                            step={1}
                            value={amountInput}
                            onChange={(e) => setAmountInput(e.target.value)}
                            placeholder="0"
                            className="w-32 bg-transparent text-right text-2xl font-bold text-white placeholder-[#4b5665] outline-none tabular-nums"
                          />
                          <span className="text-xs font-semibold text-[#8b96a6]">
                            {action === 'BUY' && orderKind === 'MARKET' && inputMode === 'BUDGET_KZ'
                              ? 'KZ'
                              : 'sh'}
                          </span>
                        </div>
                      </div>

                      {/* Quick Chips */}
                      <div className="grid grid-cols-4 gap-1.5">
                        {action === 'BUY' && orderKind === 'MARKET' && inputMode === 'BUDGET_KZ'
                          ? ([100, 500, 1000, 'Máx'] as const).map((chip) => (
                              <button
                                key={String(chip)}
                                type="button"
                                onClick={() => {
                                  if (chip === 'Máx') {
                                    setAmountInput(String(Math.floor(walletBalanceKz)));
                                  } else {
                                    setAmountInput(
                                      String(Math.max(0, Math.floor(parsedAmount)) + chip)
                                    );
                                  }
                                }}
                                className="py-1.5 bg-[#252e3a] hover:bg-[#313d4d] rounded-lg text-xs font-semibold text-[#c5d0de] hover:text-white transition-colors tabular-nums"
                              >
                                {typeof chip === 'number'
                                  ? `+${chip.toLocaleString('pt-AO')}`
                                  : chip}
                              </button>
                            ))
                          : action === 'SELL'
                            ? (['25%', '50%', '75%', 'Máx'] as const).map((pctLabel) => (
                                <button
                                  key={pctLabel}
                                  type="button"
                                  onClick={() => {
                                    if (freeSideShares <= 0) {
                                      addToast(
                                        `Não possui contratos livres de ${activeSideLabel} para vender.`,
                                        'info'
                                      );
                                      return;
                                    }
                                    const frac =
                                      pctLabel === 'Máx' ? 1 : parseInt(pctLabel, 10) / 100;
                                    setAmountInput(
                                      String(Math.max(1, Math.floor(freeSideShares * frac)))
                                    );
                                  }}
                                  className="py-1.5 bg-[#252e3a] hover:bg-[#313d4d] rounded-lg text-xs font-semibold text-[#c5d0de] hover:text-white transition-colors tabular-nums"
                                >
                                  {pctLabel}
                                </button>
                              ))
                            : ([5, 10, 25, 50] as const).map((qty) => (
                                <button
                                  key={qty}
                                  type="button"
                                  onClick={() => setAmountInput(String(qty))}
                                  className="py-1.5 bg-[#252e3a] hover:bg-[#313d4d] rounded-lg text-xs font-semibold text-[#c5d0de] hover:text-white transition-colors tabular-nums"
                                >
                                  {qty} sh
                                </button>
                              ))}
                      </div>
                    </div>

                    {/* Quote Summary Breakdown */}
                    {quote && parsedAmount > 0 && (
                      <div className="bg-[#14191f] border border-[#252d38] rounded-xl p-3.5 space-y-2 text-xs tabular-nums">
                        <div className="flex justify-between text-[#8b96a6]">
                          <span>Motor</span>
                          <span className="text-white font-semibold">{quote.engineLabel}</span>
                        </div>
                        <div className="flex justify-between text-[#8b96a6]">
                          <span>Contratos</span>
                          <span className="text-white font-semibold">
                            {quote.contractsRequested} ({quote.clobContracts} CLOB ·{' '}
                            {quote.lmsrContracts} LMSR)
                          </span>
                        </div>
                        <div className="flex justify-between text-[#8b96a6]">
                          <span>Preço médio</span>
                          <span className="text-white font-semibold">
                            {formatKz(quote.avgPriceKz)}
                          </span>
                        </div>
                        <div className="flex justify-between text-[#8b96a6]">
                          <span>
                            Taxa ({action === 'SELL' ? '2% venda' : '1% compra'})
                          </span>
                          <span className="text-white">{formatKz(quote.feeKz)}</span>
                        </div>
                        {quote.changeRefundedKz > 0 && (
                          <div className="flex justify-between text-[#3dd68c]">
                            <span>Troco devolvido</span>
                            <span className="font-semibold">
                              +{formatKz(quote.changeRefundedKz)}
                            </span>
                          </div>
                        )}
                        <div className="flex justify-between pt-2 border-t border-[#222a35]">
                          <span className="text-[#8b96a6]">
                            {action === 'BUY' ? 'Prémio se vencer' : 'Recebimento líquido'}
                          </span>
                          <span className="text-[#3dd68c] font-bold">
                            {action === 'BUY'
                              ? formatKz(quote.potentialPayoutKz)
                              : formatKz(Math.max(0, quote.totalWalletImpactKz))}
                          </span>
                        </div>
                        <div className="flex justify-between text-[11px] text-[#6e7b8b]">
                          <span>Nova prob. {market.optionALabel}</span>
                          <span>
                            {Math.round(quote.probABefore * 100)}% →{' '}
                            {Math.round(quote.probAAfter * 100)}%
                          </span>
                        </div>
                      </div>
                    )}

                    {quote && !quote.isAllowed && quote.blockReason && parsedAmount > 0 && (
                      <div className="bg-amber-500/10 border border-amber-500/30 rounded-xl p-3 flex items-start gap-2 text-xs text-amber-300">
                        <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                        <span>{quote.blockReason}</span>
                      </div>
                    )}

                    {/* Primary CTA */}
                    <button
                      type="button"
                      onClick={() => {
                        if (action === 'BUY' && quote && !quote.isAllowed && walletBalanceKz < (quote.baseAmountKz + quote.feeKz)) {
                          navigate('/profile?tab=deposit');
                          return;
                        }
                        handleSubmitOrder();
                      }}
                      disabled={
                        isPending ||
                        isTradingBlocked ||
                        !quote ||
                        (!quote.isAllowed && !quote.blockReason?.includes('Saldo insuficiente'))
                      }
                      className="w-full py-3.5 bg-[#1a73e8] hover:bg-[#1967d2] disabled:bg-[#2a3442] disabled:text-[#6e7b8b] text-white font-semibold text-sm rounded-xl transition-colors flex items-center justify-center gap-2"
                    >
                      {isPending && <Loader2 className="w-4 h-4 animate-spin" />}
                      {isTradingBlocked
                        ? MARKET_STATUS_LABELS[market.status]
                        : isPending
                          ? 'A processar...'
                          : orderKind === 'LIMIT'
                            ? `Registar Ordem Limite (${activeSideLabel})`
                            : action === 'BUY'
                              ? quote && quote.blockReason?.includes('Saldo insuficiente')
                                ? 'Depositar Saldo'
                                : `Comprar ${activeSideLabel}`
                              : `Vender ${activeSideLabel}`}
                    </button>

                    <div className="flex items-center justify-between text-[11px] text-[#7c8b9e] tabular-nums">
                      <span>Disponível: {formatKz(walletBalanceKz)}</span>
                      <Link to="/learn" className="underline hover:text-white">
                        Regras de Negociação
                      </Link>
                    </div>
                  </div>
                </>
              )}
            </div>

            {/* RELATED MARKETS CARD */}
            {relatedMarketsData.items.length > 0 && (
              <div className="bg-[#1b222c] border border-[#28313e] rounded-2xl p-4 space-y-3">
                <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-1">
                  {relatedMarketsData.chips.map((chip) => (
                    <button
                      key={chip}
                      type="button"
                      onClick={() => setRelatedFilter(chip)}
                      className={cn(
                        'px-2.5 py-1 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition-colors',
                        relatedFilter === chip
                          ? 'bg-white text-[#14191f]'
                          : 'bg-[#242d3a] text-[#9aa8b8] hover:text-white'
                      )}
                    >
                      {chip}
                    </button>
                  ))}
                </div>

                <div className="divide-y divide-[#242c37]">
                  {relatedMarketsData.items.map((rel) => {
                    const relCat = inferMarketCategory(rel);
                    const topProb = Math.round(getMarketOfficialProbA(rel) * 100);
                    return (
                      <Link
                        key={rel.id}
                        to={`/market/${rel.id}`}
                        className="py-3 flex items-center justify-between gap-3 hover:opacity-90 transition-opacity"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <MarketThumb
                            isCrypto={relCat === 'Crypto'}
                            fallbackLabel={relCat}
                            className="w-8 h-8 rounded-lg"
                          />
                          <span className="text-xs font-medium text-[#d4dde7] line-clamp-2 leading-snug">
                            {rel.question}
                          </span>
                        </div>
                        <span className="text-sm font-bold text-white tabular-nums shrink-0">
                          {topProb}%
                        </span>
                      </Link>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Embed Modal */}
      {showEmbedModal && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-4">
          <div
            onClick={() => setShowEmbedModal(false)}
            className="absolute inset-0 bg-black/75 backdrop-blur-sm"
          />
          <div className="relative w-full max-w-md bg-[#1b222c] border border-[#2d3745] rounded-2xl p-5 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-white">Incorporar Mercado</h3>
              <button
                type="button"
                onClick={() => setShowEmbedModal(false)}
                className="p-1 text-[#8b96a6] hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <pre className="bg-[#14191f] border border-[#252d38] rounded-xl p-3 text-[11px] font-mono text-[#c5d0de] overflow-x-auto">
              {`<iframe src="${window.location.origin}/market/${market.id}" width="100%" height="520" frameborder="0"></iframe>`}
            </pre>
            <button
              type="button"
              onClick={() => {
                navigator.clipboard
                  ?.writeText(
                    `<iframe src="${window.location.origin}/market/${market.id}" width="100%" height="520" frameborder="0"></iframe>`
                  )
                  .catch(() => {});
                addToast('Código de incorporação copiado.', 'success');
                setShowEmbedModal(false);
              }}
              className="w-full py-2.5 bg-[#1a73e8] text-white text-xs font-semibold rounded-xl flex items-center justify-center gap-1.5"
            >
              <Check className="w-3.5 h-3.5" /> Copiar código
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
