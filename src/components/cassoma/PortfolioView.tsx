import React, { useEffect, useState, useMemo } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  Search,
  Download,
  TrendingUp,
  Eye,
  EyeOff,
  ArrowDownLeft,
  ArrowUpRight,
  Lock,
  Layers,
  ShieldCheck,
  CheckCircle2,
  Clock,
  RefreshCw,
} from 'lucide-react';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from 'recharts';
import {
  AppState,
  MarketPosition,
  PredictionMarket,
  SandboxTransferStatus,
  WalletTransaction,
} from '../../types/blochen';
import {
  CONTRACT_PAYOUT_KZ,
  formatKz,
} from '../../domain/ammEngine';
import {
  cn,
  getMarketOfficialProbA,
  inferMarketCategory,
  MARKET_STATUS_LABELS,
} from '../../domain/marketViewHelpers';
import { MarketThumb } from './MarketThumb';
import { LiquidityProviderPanel } from '../LiquidityProviderPanel';
import { MarketCreatorPanel } from '../MarketCreatorPanel';

interface PortfolioViewProps {
  state: AppState;
  onCancelOrder: (marketId: string, orderId: string) => Promise<void>;
  onRedeemPairs: (marketId: string, pairs: number) => Promise<void>;
  onAdvanceTransfer: (transferId: string) => Promise<void>;
  // LP Program props
  onApplyLp: React.ComponentProps<typeof LiquidityProviderPanel>['onApplyLp'];
  onDepositLpCapital: React.ComponentProps<typeof LiquidityProviderPanel>['onDepositLpCapital'];
  onPlaceLpOrder: React.ComponentProps<typeof LiquidityProviderPanel>['onPlaceLpOrder'];
  onModifyLpOrder: React.ComponentProps<typeof LiquidityProviderPanel>['onModifyLpOrder'];
  onCancelLpOrder: React.ComponentProps<typeof LiquidityProviderPanel>['onCancelLpOrder'];
  onRequestPayout: (payload: {
    category: 'LIQUIDITY_PROVIDER' | 'MARKET_CREATOR';
    method: AppState['sandboxTransfers'][number]['method'];
    destination: string;
    amountKz: number;
  }) => Promise<boolean>;
  onCancelPayout: (payoutId: string) => Promise<boolean>;
  // Creator Program props
  onApplyCreator: React.ComponentProps<typeof MarketCreatorPanel>['onApplyCreator'];
  onSubmitCreatorMarket: React.ComponentProps<typeof MarketCreatorPanel>['onSubmitCreatorMarket'];
  onToggleMarketLpAuth: (marketId: string, allowLpLiquidity: boolean) => Promise<boolean>;
}

const PNL_TIMEFRAMES = ['1D', '1W', '1M', '1 ano', 'YTD', 'TODOS'] as const;
type PnlTimeframe = (typeof PNL_TIMEFRAMES)[number];

const SANDBOX_STEP_LABEL: Record<SandboxTransferStatus, string> = {
  PENDING_VALIDATION: 'Validação Pendente',
  PROCESSING: 'Em Processamento',
  CONFIRMED: 'Confirmado',
};

export const PortfolioView: React.FC<PortfolioViewProps> = ({
  state,
  onCancelOrder,
  onRedeemPairs,
  onAdvanceTransfer,
  onApplyLp,
  onDepositLpCapital,
  onPlaceLpOrder,
  onModifyLpOrder,
  onCancelLpOrder,
  onRequestPayout,
  onCancelPayout,
  onApplyCreator,
  onSubmitCreatorMarket,
  onToggleMarketLpAuth,
}) => {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const [balanceHidden, setBalanceHidden] = useState(false);

  const tabParam = searchParams.get('tab');
  const validTabs = ['positions', 'open_orders', 'activity', 'lp', 'creator'] as const;
  const initialBottomTab = validTabs.includes(tabParam as (typeof validTabs)[number])
    ? (tabParam as (typeof validTabs)[number])
    : 'positions';
  const [bottomTab, setBottomTab] = useState<(typeof validTabs)[number]>(initialBottomTab);

  useEffect(() => {
    const t = searchParams.get('tab');
    if (t && validTabs.includes(t as (typeof validTabs)[number])) {
      setBottomTab(t as (typeof validTabs)[number]);
    }
  }, [searchParams]);

  const selectBottomTab = (tab: (typeof validTabs)[number]) => {
    setBottomTab(tab);
    setSearchParams(tab === 'positions' ? {} : { tab });
  };

  const [posFilter, setPosFilter] = useState<'active' | 'closed'>('active');
  const [searchQuery, setSearchQuery] = useState('');
  const [pnlRange, setPnlRange] = useState<PnlTimeframe>('1M');
  const [busyId, setBusyId] = useState<string | null>(null);

  const marketById = useMemo(
    () => new Map(state.markets.map((m) => [m.id, m])),
    [state.markets]
  );

  // User positions (USER scope)
  const userPositions = useMemo(() => {
    return state.positions.filter(
      (p) =>
        p.userId === state.user.id &&
        (p.accountScope ?? 'USER') === 'USER' &&
        (p.sharesA > 0 || p.sharesB > 0 || p.reservedSharesA > 0 || p.reservedSharesB > 0)
    );
  }, [state.positions, state.user.id]);

  // Flatten side-level positions (SIM / NÃO) for CASSOMASLIME table
  const sidePositions = useMemo(() => {
    const rows: Array<{
      key: string;
      market: PredictionMarket;
      position: MarketPosition;
      side: 'A' | 'B';
      sideLabel: string;
      totalShares: number;
      freeShares: number;
      reservedShares: number;
      avgPriceKz: number;
      currentPriceKz: number;
      currentValueKz: number;
      costBasisKz: number;
      unrealizedPnlKz: number;
      canRedeemPairs: number;
      isSettled: boolean;
    }> = [];

    for (const pos of userPositions) {
      const m = marketById.get(pos.marketId);
      if (!m) continue;
      const isSettled = m.status === 'SETTLED' || m.status === 'CANCELLED';
      const probA = getMarketOfficialProbA(m);
      const priceAKz =
        (m.status === 'RESOLVED' || m.status === 'SETTLED') && m.winningSide
          ? m.winningSide === 'A'
            ? CONTRACT_PAYOUT_KZ
            : 0
          : Math.round(probA * CONTRACT_PAYOUT_KZ);
      const priceBKz =
        (m.status === 'RESOLVED' || m.status === 'SETTLED') && m.winningSide
          ? m.winningSide === 'B'
            ? CONTRACT_PAYOUT_KZ
            : 0
          : Math.round((1 - probA) * CONTRACT_PAYOUT_KZ);
      const canRedeemPairs = isSettled ? 0 : Math.min(pos.sharesA, pos.sharesB);

      const totalSharesA = pos.sharesA + pos.reservedSharesA;
      if (totalSharesA > 0) {
        const totalAllShares = totalSharesA + pos.sharesB + pos.reservedSharesB;
        const estCostA = isSettled
          ? 0
          : pos.costBasisAKz ??
            (totalAllShares > 0
              ? Math.round((pos.investedKz * totalSharesA) / totalAllShares)
              : 0);
        const avgPriceKz =
          !isSettled && totalSharesA > 0 ? Math.round(estCostA / totalSharesA) : priceAKz;
        const currentValueKz = isSettled ? 0 : totalSharesA * priceAKz;
        rows.push({
          key: `${pos.marketId}-A`,
          market: m,
          position: pos,
          side: 'A',
          sideLabel: 'SIM',
          totalShares: totalSharesA,
          freeShares: pos.sharesA,
          reservedShares: pos.reservedSharesA,
          avgPriceKz,
          currentPriceKz: priceAKz,
          currentValueKz,
          costBasisKz: estCostA,
          unrealizedPnlKz: isSettled ? pos.realizedPnlKz : currentValueKz - estCostA,
          canRedeemPairs,
          isSettled,
        });
      }

      const totalSharesB = pos.sharesB + pos.reservedSharesB;
      if (totalSharesB > 0) {
        const totalAllShares = pos.sharesA + pos.reservedSharesA + totalSharesB;
        const estCostB = isSettled
          ? 0
          : pos.costBasisBKz ??
            (totalAllShares > 0
              ? Math.round((pos.investedKz * totalSharesB) / totalAllShares)
              : 0);
        const avgPriceKz =
          !isSettled && totalSharesB > 0 ? Math.round(estCostB / totalSharesB) : priceBKz;
        const currentValueKz = isSettled ? 0 : totalSharesB * priceBKz;
        rows.push({
          key: `${pos.marketId}-B`,
          market: m,
          position: pos,
          side: 'B',
          sideLabel: 'NÃO',
          totalShares: totalSharesB,
          freeShares: pos.sharesB,
          reservedShares: pos.reservedSharesB,
          avgPriceKz,
          currentPriceKz: priceBKz,
          currentValueKz,
          costBasisKz: estCostB,
          unrealizedPnlKz: isSettled ? pos.realizedPnlKz : currentValueKz - estCostB,
          canRedeemPairs,
          isSettled,
        });
      }
    }
    return rows;
  }, [userPositions, marketById]);

  const filteredSidePositions = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return sidePositions.filter((row) => {
      const isClosed =
        row.market.status === 'RESOLVED' ||
        row.market.status === 'SETTLED' ||
        row.market.status === 'CANCELLED';
      if (posFilter === 'active' && isClosed) return false;
      if (posFilter === 'closed' && !isClosed) return false;
      if (q && !row.market.question.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [sidePositions, posFilter, searchQuery]);

  // Open CLOB orders for current user
  const openOrders = useMemo(() => {
    return state.markets.flatMap((m) =>
      m.orderBook
        .filter((o) => o.userId === state.user.id && o.remainingQty > 0)
        .map((o) => ({ order: o, market: m }))
    );
  }, [state.markets, state.user.id]);

  // Wallet metrics (4 buckets strictly preserved)
  const totalWalletReconciliationKz =
    state.walletBalanceKz +
    state.reservedBalanceKz +
    state.pendingWithdrawalsKz +
    state.investedCapitalKz;

  const positionsCurrentValueKz = useMemo(
    () => sidePositions.reduce((sum, r) => sum + r.currentValueKz, 0),
    [sidePositions]
  );

  const realizedPnlTotalKz = useMemo(
    () => userPositions.reduce((sum, p) => sum + (p.realizedPnlKz || 0), 0),
    [userPositions]
  );

  const activeSidePositionsCount = useMemo(
    () =>
      sidePositions.filter(
        (r) =>
          r.market.status !== 'RESOLVED' &&
          r.market.status !== 'SETTLED' &&
          r.market.status !== 'CANCELLED'
      ).length,
    [sidePositions]
  );

  const unrealizedPnlTotalKz = useMemo(
    () =>
      sidePositions
        .filter((r) => !r.isSettled)
        .reduce((sum, r) => sum + r.unrealizedPnlKz, 0),
    [sidePositions]
  );

  const totalPnlKz = realizedPnlTotalKz + unrealizedPnlTotalKz;

  const biggestWinKz = useMemo(() => {
    const wins = state.transactions
      .filter((t) => t.type === 'MARKET_PAYOUT' || t.type === 'MARKET_SELL')
      .map((t) => t.amountKz);
    const posBest = sidePositions.map((r) => Math.max(0, r.unrealizedPnlKz));
    return Math.max(0, ...wins, ...posBest);
  }, [state.transactions, sidePositions]);

  // Chart series derived from transactions & live PnL
  const pnlSeries = useMemo(() => {
    const txs = [...state.transactions].sort((a, b) => a.timestamp - b.timestamp);
    if (txs.length === 0) {
      return [
        { label: 'Início', pnl: 0 },
        { label: 'Hoje', pnl: totalPnlKz },
      ];
    }
    const maxPts =
      pnlRange === '1D' ? 6 : pnlRange === '1W' ? 10 : pnlRange === '1M' ? 16 : txs.length;
    const slice = txs.slice(-Math.max(2, maxPts));
    let running = 0;
    const pts = slice.map((tx: WalletTransaction, idx: number) => {
      if (tx.type === 'MARKET_PAYOUT' || tx.type === 'MARKET_SELL') {
        running += Math.round(tx.amountKz * 0.25);
      } else if (tx.type === 'MARKET_BUY') {
        running -= Math.round(tx.feeKz);
      }
      const d = new Date(tx.timestamp);
      return {
        label:
          idx === slice.length - 1
            ? 'Agora'
            : d.toLocaleDateString('pt-AO', { day: '2-digit', month: 'short' }),
        pnl: idx === slice.length - 1 ? totalPnlKz : running,
      };
    });
    return pts;
  }, [state.transactions, pnlRange, totalPnlKz]);

  const userLpProfile = useMemo(
    () => state.liquidityProviders.find((lp) => lp.userId === state.user.id) ?? null,
    [state.liquidityProviders, state.user.id]
  );

  const userCreatorProfile = useMemo(
    () => state.marketCreators.find((c) => c.userId === state.user.id) ?? null,
    [state.marketCreators, state.user.id]
  );

  const handleExportCsv = () => {
    const headers = ['Mercado', 'Lado', 'Shares', 'Preço Médio (Kz)', 'Preço Atual (Kz)', 'Valor Atual (Kz)', 'L/P (Kz)'];
    const lines = sidePositions.map((r) =>
      [
        `"${r.market.question.replace(/"/g, '""')}"`,
        r.sideLabel,
        r.totalShares,
        r.avgPriceKz,
        r.currentPriceKz,
        r.currentValueKz,
        r.unrealizedPnlKz,
      ].join(',')
    );
    const csv = [headers.join(','), ...lines].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `marketpay-portfolio-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const maskVal = (val: string) => (balanceHidden ? '••••• Kz' : val);

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
      {/* Top 2-Card Hero (Matching CASSOMASLIME PortfolioView) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left: Saldo disponível + 4-bucket Wallet Breakdown + Deposit/Withdraw */}
        <div className="lg:col-span-5 market-card p-6 flex flex-col justify-between">
          <div>
            <div className="flex items-start justify-between gap-4">
              <div>
                <div className="flex items-center gap-2 text-xs font-medium text-market-text-muted">
                  <span>Saldo disponível</span>
                  <button
                    type="button"
                    onClick={() => setBalanceHidden(!balanceHidden)}
                    className="p-1 rounded hover:bg-market-card-hover text-market-text-muted hover:text-white transition-colors"
                    title={balanceHidden ? 'Mostrar valores' : 'Ocultar valores'}
                  >
                    {balanceHidden ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                  </button>
                </div>
                <div className="text-3xl font-bold text-white mt-1 tabular-nums">
                  {maskVal(formatKz(state.walletBalanceKz))}
                </div>
                <div className="text-xs text-market-text-muted mt-1 flex items-center gap-1.5 tabular-nums">
                  <span>
                    Património total: <strong className="text-white">{maskVal(formatKz(totalWalletReconciliationKz))}</strong>
                  </span>
                </div>
              </div>
              <div className="w-9 h-9 rounded-full bg-market-bg border border-market-border flex items-center justify-center shrink-0">
                <ShieldCheck className="w-4 h-4 text-market-green" />
              </div>
            </div>

            {/* 4-Bucket Wallet Reconciliation Strip (Mandatory PDF Sec. 7) */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 mt-4 p-3 rounded-lg bg-market-bg/80 border border-market-border text-[11px]">
              <div>
                <div className="text-market-text-muted">Disponível</div>
                <div className="font-bold text-market-green tabular-nums mt-0.5">
                  {maskVal(formatKz(state.walletBalanceKz))}
                </div>
              </div>
              <div>
                <div className="text-market-text-muted">Reservado</div>
                <div className="font-bold text-amber-400 tabular-nums mt-0.5">
                  {maskVal(formatKz(state.reservedBalanceKz))}
                </div>
              </div>
              <div>
                <div className="text-market-text-muted">Garantia / Pos.</div>
                <div className="font-bold text-white tabular-nums mt-0.5">
                  {maskVal(formatKz(state.investedCapitalKz))}
                </div>
              </div>
              <div>
                <div className="text-market-text-muted">Levant. Pend.</div>
                <div className="font-bold text-sky-400 tabular-nums mt-0.5">
                  {maskVal(formatKz(state.pendingWithdrawalsKz))}
                </div>
              </div>
            </div>

            {/* 3 Centered KPIs matching CASSOMASLIME */}
            <div className="grid grid-cols-3 gap-3 mt-5 pt-5 border-t border-market-border text-center">
              <div>
                <div className="text-[11px] text-market-text-muted">Valor Posições</div>
                <div className="text-sm font-bold text-white tabular-nums mt-1">
                  {maskVal(formatKz(positionsCurrentValueKz))}
                </div>
              </div>
              <div className="border-x border-market-border px-2">
                <div className="text-[11px] text-market-text-muted">Maior Ganho</div>
                <div className="text-sm font-bold text-market-green tabular-nums mt-1">
                  {maskVal(formatKz(biggestWinKz))}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-market-text-muted">Previsões</div>
                <div className="text-sm font-bold text-white tabular-nums mt-1">
                  {sidePositions.length}
                </div>
              </div>
            </div>
          </div>

          {/* Depósito / Retirar Buttons */}
          <div className="grid grid-cols-2 gap-3 mt-6">
            <button
              type="button"
              onClick={() => navigate('/profile?tab=deposit')}
              className="flex items-center justify-center gap-2 py-2.5 px-4 rounded-lg bg-market-blue hover:bg-blue-600 text-white text-sm font-bold transition-colors cursor-pointer"
            >
              <ArrowDownLeft className="w-4 h-4" />
              <span>Depósito</span>
            </button>
            <button
              type="button"
              onClick={() => navigate('/profile?tab=withdraw')}
              className="flex items-center justify-center gap-2 py-2.5 px-4 rounded-lg bg-market-bg hover:bg-market-card-hover border border-market-border text-white text-sm font-bold transition-colors cursor-pointer"
            >
              <ArrowUpRight className="w-4 h-4" />
              <span>Retirar</span>
            </button>
          </div>
        </div>

        {/* Right: Lucro/Prejuízo AreaChart */}
        <div className="lg:col-span-7 market-card p-6 flex flex-col justify-between">
          <div className="flex flex-wrap items-start justify-between gap-3 mb-4">
            <div>
              <div className="flex items-center gap-1.5 text-xs text-market-text-muted font-medium">
                <span
                  className={cn(
                    'w-2 h-2 rounded-full',
                    totalPnlKz >= 0 ? 'bg-market-green' : 'bg-market-red'
                  )}
                />
                <span>Lucro/Prejuízo</span>
              </div>
              <div
                className={cn(
                  'text-2xl font-bold tabular-nums mt-1',
                  totalPnlKz >= 0 ? 'text-market-green' : 'text-market-red'
                )}
              >
                {balanceHidden
                  ? '••••• Kz'
                  : `${totalPnlKz >= 0 ? '+' : ''}${formatKz(totalPnlKz)}`}
              </div>
              <div className="text-[11px] text-market-text-muted mt-0.5 tabular-nums">
                Realizado: {formatKz(realizedPnlTotalKz)} · Não realizado: {formatKz(unrealizedPnlTotalKz)}
              </div>
            </div>

            <div className="flex items-center gap-1 bg-market-bg border border-market-border rounded-lg p-1">
              {PNL_TIMEFRAMES.map((tf) => (
                <button
                  key={tf}
                  type="button"
                  onClick={() => setPnlRange(tf)}
                  className={cn(
                    'px-2 py-1 text-[11px] font-bold rounded transition-colors cursor-pointer',
                    pnlRange === tf
                      ? 'bg-market-card text-white'
                      : 'text-market-text-muted hover:text-white'
                  )}
                >
                  {tf}
                </button>
              ))}
            </div>
          </div>

          <div className="relative h-44 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={pnlSeries} margin={{ top: 6, right: 6, left: -12, bottom: 0 }}>
                <defs>
                  <linearGradient id="pnlGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop
                      offset="5%"
                      stopColor={totalPnlKz >= 0 ? '#00c853' : '#ff3d00'}
                      stopOpacity={0.28}
                    />
                    <stop
                      offset="95%"
                      stopColor={totalPnlKz >= 0 ? '#00c853' : '#ff3d00'}
                      stopOpacity={0}
                    />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#21262d" vertical={false} />
                <XAxis
                  dataKey="label"
                  stroke="#8b949e"
                  fontSize={10}
                  tickLine={false}
                  axisLine={false}
                />
                <YAxis
                  stroke="#8b949e"
                  fontSize={10}
                  tickLine={false}
                  axisLine={false}
                  tickFormatter={(v) => `${Math.round(v / 1000)}k`}
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#13171c',
                    border: '1px solid #21262d',
                    borderRadius: '8px',
                    fontSize: '12px',
                  }}
                  formatter={(v) => [formatKz(Number(v ?? 0)), 'L/P']}
                />
                <Area
                  type="monotone"
                  dataKey="pnl"
                  stroke={totalPnlKz >= 0 ? '#00c853' : '#ff3d00'}
                  strokeWidth={2}
                  fill="url(#pnlGrad)"
                  isAnimationActive={false}
                />
              </AreaChart>
            </ResponsiveContainer>
            <div className="pointer-events-none absolute bottom-2 right-3 text-xs font-extrabold tracking-tight text-white/10 select-none">
              MarketPay
            </div>
          </div>
        </div>
      </div>

      {/* Bottom Tabbed Section (CASSOMASLIME Tabs + LP & Creator Programs) */}
      <div className="market-card overflow-hidden">
        <div className="px-6 border-b border-market-border flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-6 overflow-x-auto no-scrollbar">
            {[
              { id: 'positions', label: `Posições (${activeSidePositionsCount})` },
              { id: 'open_orders', label: `Ordens Abertas (${openOrders.length})` },
              { id: 'activity', label: 'Atividade & Movimentos' },
              { id: 'lp', label: 'Provedor LP' },
              { id: 'creator', label: 'Criador' },
            ].map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => selectBottomTab(t.id as (typeof validTabs)[number])}
                className={cn(
                  'py-4 text-sm font-semibold border-b-2 transition-colors whitespace-nowrap cursor-pointer',
                  bottomTab === t.id
                    ? 'border-white text-white'
                    : 'border-transparent text-market-text-muted hover:text-white'
                )}
              >
                {t.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={handleExportCsv}
            className="flex items-center gap-1.5 text-xs font-medium text-market-text-muted hover:text-white py-2 transition-colors cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Exportar CSV</span>
          </button>
        </div>

        {/* Positions Tab */}
        {bottomTab === 'positions' && (
          <div className="p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-1 bg-market-bg border border-market-border rounded-lg p-1">
                <button
                  type="button"
                  onClick={() => setPosFilter('active')}
                  className={cn(
                    'px-3 py-1.5 text-xs font-bold rounded transition-colors cursor-pointer',
                    posFilter === 'active'
                      ? 'bg-market-card text-white'
                      : 'text-market-text-muted hover:text-white'
                  )}
                >
                  Ativas
                </button>
                <button
                  type="button"
                  onClick={() => setPosFilter('closed')}
                  className={cn(
                    'px-3 py-1.5 text-xs font-bold rounded transition-colors cursor-pointer',
                    posFilter === 'closed'
                      ? 'bg-market-card text-white'
                      : 'text-market-text-muted hover:text-white'
                  )}
                >
                  Encerradas / Liquidadas
                </button>
              </div>

              <div className="relative w-full sm:w-64">
                <Search className="w-3.5 h-3.5 text-market-text-muted absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Filtrar posições..."
                  className="market-input w-full pl-9 py-1.5 text-xs"
                />
              </div>
            </div>

            {filteredSidePositions.length === 0 ? (
              <div className="py-12 text-center text-sm text-market-text-muted">
                Nenhuma posição {posFilter === 'active' ? 'ativa' : 'encerrada'} encontrada.
                <div className="mt-3">
                  <Link
                    to="/"
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-market-blue text-white text-xs font-bold hover:bg-blue-600 transition-colors"
                  >
                    Explorar Mercados
                  </Link>
                </div>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="market-table">
                  <thead>
                    <tr>
                      <th>Mercado</th>
                      <th>Lado</th>
                      <th className="text-right">Shares</th>
                      <th className="text-right">Médio</th>
                      <th className="text-right">Atual</th>
                      <th className="text-right">Valor</th>
                      <th className="text-right">L/P Não Realizado</th>
                      <th className="text-right">Ações</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredSidePositions.map((row) => (
                      <tr key={row.key}>
                        <td className="max-w-xs">
                          <Link
                            to={`/market/${row.market.id}`}
                            className="flex items-center gap-2.5 group"
                          >
                            <MarketThumb
                              className="w-8 h-8 rounded-lg"
                              isCrypto={inferMarketCategory(row.market) === 'Crypto'}
                              fallbackLabel={inferMarketCategory(row.market)}
                            />
                            <div className="min-w-0">
                              <div className="text-xs font-semibold text-white group-hover:text-market-green truncate">
                                {row.market.question}
                              </div>
                              <div className="text-[10px] text-market-text-muted">
                                {MARKET_STATUS_LABELS[row.market.status]}
                              </div>
                            </div>
                          </Link>
                        </td>
                        <td>
                          <span
                            className={cn(
                              'px-2 py-0.5 rounded text-[11px] font-bold',
                              row.side === 'A'
                                ? 'bg-market-green/15 text-market-green'
                                : 'bg-market-red/15 text-market-red'
                            )}
                          >
                            {row.sideLabel}
                          </span>
                        </td>
                        <td className="text-right font-mono-kz tabular-nums">
                          {row.totalShares}
                          {row.reservedShares > 0 && (
                            <span className="block text-[10px] text-amber-400">
                              {row.reservedShares} res.
                            </span>
                          )}
                        </td>
                        <td className="text-right font-mono-kz tabular-nums">
                          {row.avgPriceKz} Kz
                        </td>
                        <td className="text-right font-mono-kz tabular-nums">
                          {row.currentPriceKz} Kz
                        </td>
                        <td className="text-right font-bold text-white tabular-nums">
                          {formatKz(row.currentValueKz)}
                        </td>
                        <td
                          className={cn(
                            'text-right font-bold tabular-nums',
                            row.unrealizedPnlKz >= 0 ? 'text-market-green' : 'text-market-red'
                          )}
                        >
                          {row.unrealizedPnlKz >= 0 ? '+' : ''}
                          {formatKz(row.unrealizedPnlKz)}
                        </td>
                        <td className="text-right space-x-2 whitespace-nowrap">
                          {row.canRedeemPairs > 0 && row.side === 'A' && (
                            <button
                              type="button"
                              disabled={busyId === row.market.id}
                              onClick={async () => {
                                setBusyId(row.market.id);
                                await onRedeemPairs(row.market.id, row.canRedeemPairs);
                                setBusyId(null);
                              }}
                              className="px-2.5 py-1 rounded bg-market-bg border border-market-border hover:border-market-green text-[11px] font-bold text-market-green transition-colors cursor-pointer"
                            >
                              Resgatar {row.canRedeemPairs}p
                            </button>
                          )}
                          <Link
                            to={`/market/${row.market.id}`}
                            className="inline-block px-2.5 py-1 rounded bg-market-blue/15 text-market-blue hover:bg-market-blue/25 text-[11px] font-bold transition-colors"
                          >
                            Negociar
                          </Link>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {/* Open Orders Tab */}
        {bottomTab === 'open_orders' && (
          <div className="p-6">
            {openOrders.length === 0 ? (
              <div className="py-12 text-center text-sm text-market-text-muted">
                Não tens ordens limitadas abertas no livro de ordens.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="market-table">
                  <thead>
                    <tr>
                      <th>Mercado</th>
                      <th>Tipo</th>
                      <th>Lado</th>
                      <th className="text-right">Preço</th>
                      <th className="text-right">Restante / Total</th>
                      <th className="text-right">Reservado</th>
                      <th className="text-right">Ação</th>
                    </tr>
                  </thead>
                  <tbody>
                    {openOrders.map(({ order, market }) => (
                      <tr key={order.id}>
                        <td className="max-w-xs">
                          <Link
                            to={`/market/${market.id}`}
                            className="text-xs font-semibold text-white hover:text-market-green line-clamp-1"
                          >
                            {market.question}
                          </Link>
                        </td>
                        <td>
                          <div className="flex items-center gap-1.5">
                            <span
                              className={cn(
                                'text-xs font-bold',
                                order.action === 'BUY' ? 'text-market-green' : 'text-market-red'
                              )}
                            >
                              {order.action === 'BUY' ? 'Compra' : 'Venda'}
                            </span>
                            {order.accountScope === 'LP' && (
                              <span className="px-1.5 py-0.5 rounded bg-sky-500/15 text-sky-400 text-[9px] font-bold">
                                LP
                              </span>
                            )}
                          </div>
                        </td>
                        <td>
                          <span
                            className={cn(
                              'px-2 py-0.5 rounded text-[11px] font-bold',
                              order.side === 'A'
                                ? 'bg-market-green/15 text-market-green'
                                : 'bg-market-red/15 text-market-red'
                            )}
                          >
                            {order.side === 'A' ? 'SIM' : 'NÃO'}
                          </span>
                        </td>
                        <td className="text-right font-mono-kz tabular-nums">{order.priceKz} Kz</td>
                        <td className="text-right font-mono-kz tabular-nums">
                          {order.remainingQty} / {order.quantity}
                        </td>
                        <td className="text-right font-mono-kz tabular-nums text-amber-400">
                          {order.reservedKz > 0 ? formatKz(order.reservedKz) : `${order.remainingQty} sh`}
                        </td>
                        <td className="text-right">
                          <button
                            type="button"
                            disabled={busyId === order.id}
                            onClick={async () => {
                              setBusyId(order.id);
                              await onCancelOrder(market.id, order.id);
                              setBusyId(null);
                            }}
                            className="px-2.5 py-1 rounded bg-market-red/15 text-market-red hover:bg-market-red/25 text-[11px] font-bold transition-colors cursor-pointer"
                          >
                            {busyId === order.id ? '...' : 'Cancelar'}
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {/* Activity & SANDBOX Transfers Tab */}
        {bottomTab === 'activity' && (
          <div className="p-6 space-y-6">
            {/* Pending SANDBOX Transfers */}
            {state.sandboxTransfers.length > 0 && (
              <div>
                <h4 className="text-xs font-bold uppercase tracking-wider text-market-text-muted mb-3">
                  Movimentos SANDBOX (Depósitos & Levantamentos)
                </h4>
                <div className="space-y-2">
                  {state.sandboxTransfers.slice(0, 8).map((tr) => (
                    <div
                      key={tr.id}
                      className="flex flex-wrap items-center justify-between gap-3 p-3 rounded-lg bg-market-bg border border-market-border text-xs"
                    >
                      <div className="flex items-center gap-3">
                        <span
                          className={cn(
                            'px-2 py-0.5 rounded font-bold text-[10px]',
                            tr.kind === 'DEPOSIT'
                              ? 'bg-market-green/15 text-market-green'
                              : 'bg-sky-500/15 text-sky-400'
                          )}
                        >
                          {tr.kind === 'DEPOSIT' ? 'DEPÓSITO' : 'LEVANTAMENTO'}
                        </span>
                        <div>
                          <div className="font-semibold text-white">
                            {tr.methodLabel} · {formatKz(tr.grossAmountKz)}
                          </div>
                          <div className="text-[11px] text-market-text-muted font-mono-kz">
                            Ref: {tr.referenceCode}
                            {tr.feeKz > 0 ? ` · Taxa: ${formatKz(tr.feeKz)}` : ''}
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <span
                          className={cn(
                            'px-2 py-0.5 rounded text-[10px] font-bold flex items-center gap-1',
                            tr.status === 'CONFIRMED'
                              ? 'bg-market-green/15 text-market-green'
                              : 'bg-amber-500/15 text-amber-400'
                          )}
                        >
                          {tr.status === 'CONFIRMED' ? (
                            <CheckCircle2 className="w-3 h-3" />
                          ) : (
                            <Clock className="w-3 h-3" />
                          )}
                          {SANDBOX_STEP_LABEL[tr.status]}
                        </span>
                        {tr.status !== 'CONFIRMED' && (
                          <button
                            type="button"
                            disabled={busyId === tr.id}
                            onClick={async () => {
                              setBusyId(tr.id);
                              await onAdvanceTransfer(tr.id);
                              setBusyId(null);
                            }}
                            className="px-2.5 py-1 rounded bg-market-blue hover:bg-blue-600 text-white text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                          >
                            <RefreshCw className="w-3 h-3" />
                            Avançar
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Recent Wallet Transactions */}
            <div>
              <h4 className="text-xs font-bold uppercase tracking-wider text-market-text-muted mb-3">
                Histórico Contabilístico Recente
              </h4>
              {state.transactions.length === 0 ? (
                <p className="text-xs text-market-text-muted">Sem movimentos registados.</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="market-table">
                    <thead>
                      <tr>
                        <th>Descrição</th>
                        <th>Método / Tipo</th>
                        <th className="text-right">Valor</th>
                        <th className="text-right">Taxa</th>
                        <th className="text-right">Data</th>
                      </tr>
                    </thead>
                    <tbody>
                      {state.transactions.slice(0, 20).map((tx) => (
                        <tr key={tx.id}>
                          <td className="text-xs font-medium text-white">{tx.title}</td>
                          <td className="text-[11px] text-market-text-muted">
                            {tx.methodLabel ?? tx.type}
                          </td>
                          <td
                            className={cn(
                              'text-right font-mono-kz font-bold tabular-nums',
                              tx.amountKz >= 0 ? 'text-market-green' : 'text-white'
                            )}
                          >
                            {tx.amountKz >= 0 ? '+' : ''}
                            {formatKz(tx.amountKz)}
                          </td>
                          <td className="text-right font-mono-kz text-market-text-muted tabular-nums">
                            {formatKz(tx.feeKz)}
                          </td>
                          <td className="text-right text-[11px] text-market-text-muted tabular-nums">
                            {new Date(tx.timestamp).toLocaleString('pt-AO', {
                              day: '2-digit',
                              month: 'short',
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        )}

        {/* Liquidity Provider Program Tab */}
        {bottomTab === 'lp' && (
          <div className="p-6">
            <LiquidityProviderPanel
              isLoggedIn={state.user.isLoggedIn}
              currentUserId={state.user.id}
              userEmail={state.user.email}
              userName={state.user.name}
              walletBalanceKz={state.walletBalanceKz}
              profile={userLpProfile}
              markets={state.markets}
              positions={state.positions}
              operations={state.lpOperations}
              payouts={state.programPayouts}
              feeConfig={state.feeConfig}
              onApplyLp={onApplyLp}
              onDepositLpCapital={onDepositLpCapital}
              onPlaceLpOrder={onPlaceLpOrder}
              onModifyLpOrder={onModifyLpOrder}
              onCancelLpOrder={onCancelLpOrder}
              onRequestPayout={(payload) => onRequestPayout(payload)}
              onCancelPayout={onCancelPayout}
            />
          </div>
        )}

        {/* Market Creator Program Tab */}
        {bottomTab === 'creator' && (
          <div className="p-6">
            <MarketCreatorPanel
              isLoggedIn={state.user.isLoggedIn}
              currentUserId={state.user.id}
              userEmail={state.user.email}
              userName={state.user.name}
              profile={userCreatorProfile}
              markets={state.markets}
              positions={state.positions}
              commissions={state.commissionRecords}
              payouts={state.programPayouts}
              feeConfig={state.feeConfig}
              onApplyCreator={onApplyCreator}
              onSubmitCreatorMarket={onSubmitCreatorMarket}
              onToggleMarketLpAuth={onToggleMarketLpAuth}
              onRequestPayout={(payload) => onRequestPayout(payload)}
              onCancelPayout={onCancelPayout}
            />
          </div>
        )}
      </div>
    </div>
  );
};
