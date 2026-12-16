import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowRight,
  BookOpen,
  CheckCircle2,
  Edit3,
  HelpCircle,
  Layers,
  PlusCircle,
  ShieldCheck,
  Trash2,
  TrendingUp,
  Wallet,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  LiquidityProviderProfile,
  LpEntityType,
  LpOperationLog,
  MarketPosition,
  MarketSide,
  OrderAction,
  PaymentMethod,
  PlatformFeeConfig,
  PredictionMarket,
  ProgramPayout,
} from '../types/blochen';
import { computeOfficialMarketPricing, formatKz } from '../domain/ammEngine';
import { cn, getMarketOfficialProbA, inferMarketCategory } from '../domain/marketViewHelpers';
import { ProgramGuideModal } from './cassoma/ProgramGuideModal';

const PAYMENT_OPTIONS: Array<{ id: PaymentMethod; label: string }> = [
  { id: PaymentMethod.TRANSFERENCIA_IBAN, label: 'Transferência Bancária (IBAN)' },
  { id: PaymentMethod.MULTICAIXA_EXPRESS, label: 'Multicaixa Express' },
  { id: PaymentMethod.REFERENCIA_MULTICAIXA, label: 'Referência Multicaixa' },
  { id: PaymentMethod.UNITEL_MONEY, label: 'Unitel Money' },
  { id: PaymentMethod.AFRIMONEY, label: 'Afrimoney' },
  { id: PaymentMethod.KWIK, label: 'Kwik' },
  { id: PaymentMethod.PAYPAY, label: 'PayPay' },
];

const STATUS_BADGE: Record<string, { label: string; cls: string }> = {
  PENDING: { label: 'Pendente', cls: 'text-amber-400 border-amber-500/30 bg-amber-500/10' },
  UNDER_REVIEW: { label: 'Em análise', cls: 'text-sky-400 border-sky-500/30 bg-sky-500/10' },
  APPROVED: { label: 'Ativo', cls: 'text-market-green border-market-green/30 bg-market-green/10' },
  REJECTED: { label: 'Rejeitado', cls: 'text-market-red border-market-red/30 bg-market-red/10' },
  SUSPENDED: { label: 'Suspenso', cls: 'text-market-red border-market-red/30 bg-market-red/10' },
  CLOSED: { label: 'Encerrado', cls: 'text-market-text-muted border-market-border bg-market-bg' },
};

const PAYOUT_STATUS_LABEL: Record<string, string> = {
  PENDING: 'Pendente',
  UNDER_VERIFICATION: 'Em verificação',
  APPROVED: 'Aprovado',
  PROCESSING: 'Em processamento',
  PAID: 'Pago',
  REJECTED: 'Rejeitado',
  FAILED: 'Falhado',
  CANCELLED: 'Cancelado',
};

interface LiquidityProviderPanelProps {
  isLoggedIn: boolean;
  currentUserId: string;
  userEmail: string;
  userName: string;
  walletBalanceKz: number;
  profile: LiquidityProviderProfile | null;
  markets: PredictionMarket[];
  positions: MarketPosition[];
  operations: LpOperationLog[];
  payouts: ProgramPayout[];
  feeConfig: PlatformFeeConfig;
  onApplyLp?: (payload: {
    entityType: LpEntityType;
    legalName: string;
    taxIdOrBi: string;
    contactPhone: string;
    contactEmail: string;
    bankMethod: PaymentMethod;
    bankDestination: string;
    termsAccepted: boolean;
  }) => Promise<boolean>;
  onDepositLpCapital: (amountKz: number) => Promise<boolean>;
  onPlaceLpOrder: (payload: {
    marketId: string;
    action: OrderAction;
    side: MarketSide;
    contracts: number;
    limitPriceKz: number;
    expectedVersion?: number;
  }) => Promise<boolean>;
  onModifyLpOrder: (
    orderId: string,
    payload: { priceKz: number; contracts: number }
  ) => Promise<boolean>;
  onCancelLpOrder: (orderId: string) => Promise<boolean>;
  onRequestPayout: (payload: {
    category: 'LIQUIDITY_PROVIDER';
    method: PaymentMethod;
    destination: string;
    amountKz: number;
  }) => Promise<boolean>;
  onCancelPayout: (payoutId: string) => Promise<boolean>;
}

export const LiquidityProviderPanel: React.FC<LiquidityProviderPanelProps> = ({
  isLoggedIn,
  currentUserId,
  userName,
  walletBalanceKz,
  profile,
  markets,
  positions,
  operations,
  payouts,
  feeConfig,
  onDepositLpCapital,
  onPlaceLpOrder,
  onModifyLpOrder,
  onCancelLpOrder,
  onRequestPayout,
  onCancelPayout,
}) => {
  const [guideOpen, setGuideOpen] = useState(false);

  // Markets authorized by Creator or Admin for LPs
  const authorizedOpenMarkets = useMemo(() => {
    return markets.filter((m) => {
      if (m.status !== 'OPEN') return false;
      if (m.allowLpLiquidity === false) return false;
      if (profile && profile.allowedMarketIds !== 'ALL') {
        return profile.allowedMarketIds.includes(m.id);
      }
      return true;
    });
  }, [markets, profile]);

  const [depositInput, setDepositInput] = useState('2500');
  const [offerMarketId, setOfferMarketId] = useState('');
  const [offerAction, setOfferAction] = useState<OrderAction>('BUY');
  const [offerSide, setOfferSide] = useState<MarketSide>('A');
  const [offerQty, setOfferQty] = useState('25');
  const [offerPrice, setOfferPrice] = useState('50');

  const [editingOrderId, setEditingOrderId] = useState<string | null>(null);
  const [editQty, setEditQty] = useState('');
  const [editPrice, setEditPrice] = useState('');

  const [withdrawAmount, setWithdrawAmount] = useState(String(feeConfig.minWithdrawalKz));
  const [withdrawMethod, setWithdrawMethod] = useState<PaymentMethod>(
    profile?.bankMethod ?? PaymentMethod.MULTICAIXA_EXPRESS
  );
  const [withdrawDest, setWithdrawDest] = useState('');
  const [busy, setBusy] = useState(false);

  const lpPositions = useMemo(
    () => positions.filter((p) => p.userId === currentUserId && p.accountScope === 'LP'),
    [positions, currentUserId]
  );

  const lpOpenOrders = useMemo(
    () =>
      markets.flatMap((m) =>
        m.orderBook
          .filter(
            (o) => o.userId === currentUserId && o.accountScope === 'LP' && o.remainingQty > 0
          )
          .map((o) => ({ order: o, marketQuestion: m.question, market: m }))
      ),
    [markets, currentUserId]
  );

  const metrics = useMemo(() => {
    const simShares = lpPositions.reduce((s, p) => s + p.sharesA, 0);
    const naoShares = lpPositions.reduce((s, p) => s + p.sharesB, 0);
    const totalCostA = lpPositions.reduce((s, p) => s + (p.costBasisAKz ?? 0), 0);
    const totalCostB = lpPositions.reduce((s, p) => s + (p.costBasisBKz ?? 0), 0);
    const currentPositionsValueKz = lpPositions.reduce((sum, p) => {
      const m = markets.find((mk) => mk.id === p.marketId);
      if (!m) return sum;
      const pr = m.officialPricing ?? computeOfficialMarketPricing(m);
      return sum + p.sharesA * pr.priceAKz + p.sharesB * pr.priceBKz;
    }, 0);
    const unrealizedPnlKz = currentPositionsValueKz - (totalCostA + totalCostB);
    return {
      simShares,
      naoShares,
      avgPriceAKz: simShares > 0 ? Math.round(totalCostA / simShares) : 0,
      avgPriceBKz: naoShares > 0 ? Math.round(totalCostB / naoShares) : 0,
      currentPositionsValueKz,
      unrealizedPnlKz,
    };
  }, [lpPositions, markets]);

  const lpChartData = useMemo(() => {
    const myOps = operations
      .filter((o) => o.lpUserId === currentUserId)
      .slice()
      .sort((a, b) => a.timestamp - b.timestamp);
    if (myOps.length === 0) {
      return [
        { label: 'Início', capitalKz: profile?.totalDepositedKz ?? 0, pnlKz: 0 },
        {
          label: 'Atual',
          capitalKz:
            (profile?.availableCapitalKz ?? 0) +
            (profile?.reservedCapitalKz ?? 0) +
            metrics.currentPositionsValueKz,
          pnlKz:
            (profile?.realizedProfitKz ?? 0) -
            (profile?.realizedLossKz ?? 0) +
            metrics.unrealizedPnlKz,
        },
      ];
    }
    let runningCap = 0;
    let runningPnl = 0;
    return myOps.map((op, idx) => {
      if (op.operationType === 'DEPOSIT') runningCap += op.amountKz;
      if (op.operationType === 'WITHDRAWAL') runningCap = Math.max(0, runningCap - op.amountKz);
      runningPnl += op.realizedPnlDeltaKz || 0;
      const d = new Date(op.timestamp);
      return {
        label:
          idx === myOps.length - 1
            ? 'Agora'
            : d.toLocaleTimeString('pt-AO', { hour: '2-digit', minute: '2-digit' }),
        capitalKz: runningCap + runningPnl,
        pnlKz:
          idx === myOps.length - 1
            ? (profile?.realizedProfitKz ?? 0) -
              (profile?.realizedLossKz ?? 0) +
              metrics.unrealizedPnlKz
            : runningPnl,
      };
    });
  }, [operations, currentUserId, profile, metrics]);

  // Require login first (no separate LP account application needed!)
  if (!isLoggedIn) {
    return (
      <div className="space-y-4">
        <div className="market-card p-6 text-center space-y-4">
          <div className="w-12 h-12 rounded-xl bg-market-green/15 text-market-green flex items-center justify-center mx-auto">
            <Layers className="w-6 h-6" />
          </div>
          <div className="space-y-1 max-w-lg mx-auto">
            <h2 className="text-lg font-bold text-white">Conta de Provedor LP Integrada</h2>
            <p className="text-xs text-market-text-muted">
              Não precisa de criar uma conta separada de Provedor LP. Inicie sessão com a sua conta
              MarketPay, deposite a partir da sua carteira pessoal e comece imediatamente a prover
              liquidez nos mercados autorizados.
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-3">
            <Link to="/login" className="market-button-primary px-5 py-2.5 text-xs font-bold">
              Entrar na Conta
            </Link>
            <button
              type="button"
              onClick={() => setGuideOpen(true)}
              className="market-button-outline px-4 py-2.5 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <HelpCircle className="w-4 h-4 text-market-green" />
              Saber mais sobre Provedor LP
            </button>
          </div>
        </div>
        <ProgramGuideModal
          mode={guideOpen ? 'LP' : null}
          feeConfig={feeConfig}
          onClose={() => setGuideOpen(false)}
        />
      </div>
    );
  }

  // Respect explicit admin suspension/rejection if ever triggered
  if (profile && ['SUSPENDED', 'REJECTED', 'CLOSED'].includes(profile.status)) {
    const badge = STATUS_BADGE[profile.status] ?? STATUS_BADGE.SUSPENDED;
    return (
      <div className="market-card p-6 space-y-4">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-white">Conta Provedor LP</h2>
            <p className="text-xs text-market-text-muted mt-0.5">{profile.legalName}</p>
          </div>
          <span className={`market-badge border text-xs ${badge.cls}`}>{badge.label}</span>
        </div>
        <p className="text-xs text-market-text-main bg-market-bg border border-market-border rounded-lg p-3">
          {profile.statusReason ?? 'Acesso LP temporariamente restrito pela administração.'}
        </p>
      </div>
    );
  }

  const effectiveProfile: LiquidityProviderProfile = profile ?? {
    id: `lp-${currentUserId}`,
    userId: currentUserId,
    entityType: 'INDIVIDUAL',
    legalName: userName,
    taxIdOrBi: 'CONTA-ATIVA',
    contactPhone: '+244',
    contactEmail: '',
    bankMethod: PaymentMethod.MULTICAIXA_EXPRESS,
    bankDestinationMasked: 'Carteira Pessoal',
    termsAccepted: true,
    contractVersion: 'v1.0-MKTPAY-LP',
    status: 'APPROVED',
    totalDepositedKz: 0,
    totalWithdrawnKz: 0,
    availableCapitalKz: 0,
    reservedCapitalKz: 0,
    inPositionsKz: 0,
    pendingPayoutsKz: 0,
    realizedProfitKz: 0,
    realizedLossKz: 0,
    feesPaidKz: 0,
    incentivesEarnedKz: 0,
    maxMarketExposureKz: feeConfig.defaultLpMarketExposureKz,
    maxCommittedCapitalKz: feeConfig.defaultLpCommittedLimitKz,
    allowedMarketIds: 'ALL',
    riskAlerts: [],
    createdAt: Date.now(),
    updatedAt: Date.now(),
  };

  const badge = STATUS_BADGE[effectiveProfile.status] ?? STATUS_BADGE.APPROVED;
  const activeOfferMarket =
    authorizedOpenMarkets.find((m) => m.id === offerMarketId) ?? authorizedOpenMarkets[0];
  const committedTotalKz = effectiveProfile.reservedCapitalKz + effectiveProfile.inPositionsKz;
  const committedPct =
    effectiveProfile.maxCommittedCapitalKz > 0
      ? Math.min(100, Math.round((committedTotalKz / effectiveProfile.maxCommittedCapitalKz) * 100))
      : 0;
  const netRealizedPnlKz = effectiveProfile.realizedProfitKz - effectiveProfile.realizedLossKz;

  return (
    <div className="space-y-5">
      {/* Header + Strict Capital Separation Metrics */}
      <div className="market-card p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-base sm:text-lg font-bold text-white">
                Conta Provedor de Liquidez (LP)
              </h2>
              <span className={`market-badge border ${badge.cls}`}>{badge.label}</span>
            </div>
            <p className="text-xs text-market-text-muted mt-0.5">
              {effectiveProfile.legalName} · Conta LP ativa automaticamente · Taxa LP:{' '}
              <span className="font-mono-kz text-white">
                {(feeConfig.lpFeeRate * 100).toFixed(2)}%
              </span>
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => setGuideOpen(true)}
              className="px-3.5 py-2 rounded-lg bg-market-bg border border-market-border hover:border-market-green text-xs font-bold text-white inline-flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <BookOpen className="w-3.5 h-3.5 text-market-green" />
              Saber mais sobre Provedor LP
            </button>
            <div className="text-right text-[11px] font-mono-kz text-market-text-muted">
              <span>Exposição Máx./Mercado: {formatKz(effectiveProfile.maxMarketExposureKz)}</span>
              <span className="block">
                Comprometido: {formatKz(committedTotalKz)} /{' '}
                {formatKz(effectiveProfile.maxCommittedCapitalKz)} ({committedPct}%)
              </span>
            </div>
          </div>
        </div>

        {/* Strict Separation Grid */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 pt-3 border-t border-market-border text-xs font-mono-kz">
          <div className="bg-market-bg rounded-lg p-3 border border-market-border">
            <span className="text-[10px] text-market-text-muted block font-sans">
              Total Depositado na LP
            </span>
            <span className="text-white font-bold text-sm">
              {formatKz(effectiveProfile.totalDepositedKz)}
            </span>
          </div>
          <div className="bg-market-bg rounded-lg p-3 border border-market-green/30">
            <span className="text-[10px] text-market-green block font-sans">
              Disponível LP (Levantável)
            </span>
            <span className="text-market-green font-bold text-sm">
              {formatKz(effectiveProfile.availableCapitalKz)}
            </span>
          </div>
          <div className="bg-market-bg rounded-lg p-3 border border-amber-500/25">
            <span className="text-[10px] text-amber-400 block font-sans">
              Bloqueado em Ordens
            </span>
            <span className="text-amber-400 font-bold text-sm">
              {formatKz(effectiveProfile.reservedCapitalKz)}
            </span>
          </div>
          <div className="bg-market-bg rounded-lg p-3 border border-sky-500/25">
            <span className="text-[10px] text-sky-400 block font-sans">
              Capital em Posições
            </span>
            <span className="text-sky-400 font-bold text-sm">
              {formatKz(effectiveProfile.inPositionsKz)}
            </span>
          </div>
          <div className="bg-market-bg rounded-lg p-3 border border-market-border">
            <span className="text-[10px] text-market-text-muted block font-sans">
              Rendimento Realizado
            </span>
            <span
              className={cn(
                'font-bold text-sm',
                netRealizedPnlKz >= 0 ? 'text-market-green' : 'text-market-red'
              )}
            >
              {netRealizedPnlKz >= 0 ? '+' : ''}
              {formatKz(netRealizedPnlKz)}
            </span>
          </div>
          <div className="bg-market-bg rounded-lg p-3 border border-market-border">
            <span className="text-[10px] text-market-text-muted block font-sans">
              L/P Não Realizado
            </span>
            <span
              className={cn(
                'font-bold text-sm',
                metrics.unrealizedPnlKz >= 0 ? 'text-market-green' : 'text-market-red'
              )}
            >
              {metrics.unrealizedPnlKz >= 0 ? '+' : ''}
              {formatKz(metrics.unrealizedPnlKz)}
            </span>
          </div>
        </div>

        {/* Shares, Avg Acquisition, Fees & Incentives */}
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 text-xs font-mono-kz">
          <div>
            <span className="text-[11px] text-market-text-muted block font-sans">
              Shares SIM (Médio)
            </span>
            <span className="text-white font-semibold">
              {metrics.simShares}× ({metrics.avgPriceAKz} Kz)
            </span>
          </div>
          <div>
            <span className="text-[11px] text-market-text-muted block font-sans">
              Shares NÃO (Médio)
            </span>
            <span className="text-white font-semibold">
              {metrics.naoShares}× ({metrics.avgPriceBKz} Kz)
            </span>
          </div>
          <div>
            <span className="text-[11px] text-market-text-muted block font-sans">
              Valor Posições LP
            </span>
            <span className="text-white font-semibold">
              {formatKz(metrics.currentPositionsValueKz)}
            </span>
          </div>
          <div>
            <span className="text-[11px] text-market-text-muted block font-sans">
              Taxas / Incentivos
            </span>
            <span className="text-market-text-main">
              -{formatKz(effectiveProfile.feesPaidKz)} / +
              {formatKz(effectiveProfile.incentivesEarnedKz)}
            </span>
          </div>
          <div>
            <span className="text-[11px] text-market-text-muted block font-sans">
              Levantamentos Pendentes
            </span>
            <span className="text-amber-400 font-semibold">
              {formatKz(effectiveProfile.pendingPayoutsKz)}
            </span>
          </div>
        </div>

        {effectiveProfile.riskAlerts.length > 0 && (
          <div className="p-3 rounded-lg bg-amber-500/10 border border-amber-500/30 text-xs text-amber-400 flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            <div>
              <span className="font-bold">Alertas de Risco recentes:</span>{' '}
              {effectiveProfile.riskAlerts[0]}
            </div>
          </div>
        )}
      </div>

      {/* LP Deposit + Performance Chart */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-5 market-card p-5 space-y-4">
          <div className="flex items-center justify-between text-xs">
            <span className="font-bold text-white flex items-center gap-1.5 text-sm">
              <Wallet className="w-4 h-4 text-market-green" />
              Depositar na Conta Provedor LP
            </span>
            <span className="font-mono-kz text-market-text-muted">
              Saldo Conta: <strong className="text-white">{formatKz(walletBalanceKz)}</strong>
            </span>
          </div>
          <p className="text-[11px] text-market-text-muted">
            Transfira saldo da sua carteira principal para a sua conta Provedor LP (mínimo 100 Kz)
            para publicar ofertas no CLOB.
          </p>
          <div className="flex flex-wrap gap-1.5">
            {[500, 1000, 2500, 5000, 10000].map((v) => (
              <button
                key={v}
                type="button"
                onClick={() => setDepositInput(String(v))}
                className={cn(
                  'px-2.5 py-1 rounded text-[11px] font-bold border transition-colors cursor-pointer tabular-nums',
                  Number(depositInput) === v
                    ? 'bg-market-green/15 border-market-green text-market-green'
                    : 'bg-market-bg border-market-border text-market-text-muted hover:text-white'
                )}
              >
                {formatKz(v)}
              </button>
            ))}
          </div>
          <div className="flex items-center gap-2">
            <input
              type="number"
              min={100}
              step={100}
              value={depositInput}
              onChange={(e) => setDepositInput(e.target.value)}
              className="market-input flex-1 h-10 py-1.5 font-mono-kz text-xs font-bold"
            />
            <button
              type="button"
              disabled={busy || Number(depositInput) < 100 || Number(depositInput) > walletBalanceKz}
              onClick={async () => {
                setBusy(true);
                try {
                  await onDepositLpCapital(Math.round(Number(depositInput) || 0));
                } finally {
                  setBusy(false);
                }
              }}
              className="market-button-primary h-10 px-4 text-xs cursor-pointer disabled:opacity-50"
            >
              Depositar na LP
            </button>
          </div>
        </div>

        <div className="lg:col-span-7 market-card p-5 flex flex-col justify-between space-y-2">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-sm font-bold text-white flex items-center gap-1.5">
                <TrendingUp className="w-4 h-4 text-market-green" />
                Movimentação & Rentabilidade LP
              </h3>
              <p className="text-[11px] text-market-text-muted">
                Evolução de capital alocado e rendimento acumulado na conta LP
              </p>
            </div>
            <span className="text-xs font-mono-kz font-bold text-market-green tabular-nums">
              {netRealizedPnlKz + metrics.unrealizedPnlKz >= 0 ? '+' : ''}
              {formatKz(netRealizedPnlKz + metrics.unrealizedPnlKz)} L/P
            </span>
          </div>
          <div className="h-32 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={lpChartData} margin={{ top: 6, right: 6, left: -12, bottom: 0 }}>
                <defs>
                  <linearGradient id="lpCapGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#00c853" stopOpacity={0.28} />
                    <stop offset="95%" stopColor="#00c853" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#21262d" vertical={false} />
                <XAxis dataKey="label" stroke="#8b949e" fontSize={10} tickLine={false} axisLine={false} />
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
                  formatter={(v, name) => [
                    formatKz(Number(v ?? 0)),
                    name === 'capitalKz' ? 'Património LP' : 'L/P LP',
                  ]}
                />
                <Area
                  type="monotone"
                  dataKey="capitalKz"
                  stroke="#00c853"
                  strokeWidth={2}
                  fill="url(#lpCapGrad)"
                  isAnimationActive={false}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Authorized Markets for LP Provision */}
      <div className="market-card p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-white flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-market-green" />
              Mercados Disponíveis & Autorizados para Provedores LP ({authorizedOpenMarkets.length})
            </h3>
            <p className="text-[11px] text-market-text-muted mt-0.5">
              Apenas mercados abertos autorizados pelo Criador ou Administração aceitam ofertas de
              Provedores LP.
            </p>
          </div>
        </div>

        {authorizedOpenMarkets.length === 0 ? (
          <p className="text-xs text-market-text-muted py-4">
            Nenhum mercado aberto está autorizado para Provedores LP no momento.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="market-table text-xs">
              <thead>
                <tr>
                  <th>Mercado</th>
                  <th>Autorização</th>
                  <th className="text-right">Prob. SIM / NÃO</th>
                  <th className="text-right">Liquidez</th>
                  <th className="text-right">Volume</th>
                  <th className="text-right">Ação</th>
                </tr>
              </thead>
              <tbody>
                {authorizedOpenMarkets.map((m) => {
                  const pA = Math.round(getMarketOfficialProbA(m) * 100);
                  const pB = 100 - pA;
                  const authLabel =
                    m.isEnterpriseMarket || m.lpAuthorizedBy === 'ADMIN'
                      ? 'Administração'
                      : m.lpAuthorizedBy === 'BOTH'
                        ? 'Criador & Admin'
                        : 'Criador';
                  const isSelected = activeOfferMarket?.id === m.id;
                  return (
                    <tr key={m.id} className={cn(isSelected && 'bg-market-green/5')}>
                      <td className="max-w-xs">
                        <Link
                          to={`/market/${m.id}`}
                          className="font-semibold text-white hover:text-market-green line-clamp-1"
                        >
                          {m.question}
                        </Link>
                        <div className="text-[10px] text-market-text-muted">
                          {inferMarketCategory(m)} · {m.orderBook.length} ofertas no livro
                        </div>
                      </td>
                      <td>
                        <span className="px-2 py-0.5 rounded bg-market-green/10 border border-market-green/25 text-market-green text-[10px] font-bold">
                          {authLabel}
                        </span>
                      </td>
                      <td className="text-right font-mono-kz tabular-nums">
                        <span className="text-market-green font-bold">{pA}%</span>
                        <span className="text-market-text-muted mx-1">/</span>
                        <span className="text-market-red font-bold">{pB}%</span>
                      </td>
                      <td className="text-right font-mono-kz tabular-nums text-white">
                        {formatKz(m.officialPricing?.availableLiquidityKz ?? m.marketEscrowKz)}
                      </td>
                      <td className="text-right font-mono-kz tabular-nums text-market-text-muted">
                        {formatKz(m.totalVolumeKz)}
                      </td>
                      <td className="text-right">
                        <button
                          type="button"
                          onClick={() => setOfferMarketId(m.id)}
                          className={cn(
                            'px-2.5 py-1 rounded text-[11px] font-bold transition-colors cursor-pointer inline-flex items-center gap-1',
                            isSelected
                              ? 'bg-market-green text-market-bg'
                              : 'bg-market-blue/15 text-market-blue hover:bg-market-blue/25'
                          )}
                        >
                          {isSelected ? 'Selecionado' : 'Prover Liquidez'}
                          <ArrowRight className="w-3 h-3" />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Place CLOB Limit Offer + Payout Request */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-7 market-card p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-white">
              Colocar Oferta no CLOB (Prioridade Preço/Tempo)
            </h3>
            <span className="text-[11px] font-mono-kz text-market-green font-bold">
              Disp. LP: {formatKz(effectiveProfile.availableCapitalKz)}
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div className="sm:col-span-2">
              <label className="block text-market-text-muted mb-1">Mercado Autorizado</label>
              <select
                value={activeOfferMarket?.id ?? ''}
                onChange={(e) => setOfferMarketId(e.target.value)}
                className="market-input h-9 py-1.5"
              >
                {authorizedOpenMarkets.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.question}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-market-text-muted mb-1">Direção</label>
              <div className="grid grid-cols-2 gap-1.5">
                {(['BUY', 'SELL'] as OrderAction[]).map((act) => (
                  <button
                    key={act}
                    type="button"
                    onClick={() => setOfferAction(act)}
                    className={`h-9 rounded-lg border font-bold transition-colors cursor-pointer ${
                      offerAction === act
                        ? act === 'BUY'
                          ? 'bg-market-green border-market-green text-market-bg'
                          : 'bg-market-red border-market-red text-white'
                        : 'bg-market-bg border-market-border text-market-text-muted hover:text-white'
                    }`}
                  >
                    {act === 'BUY' ? 'Compra' : 'Venda'}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="block text-market-text-muted mb-1">Contrato</label>
              <div className="grid grid-cols-2 gap-1.5">
                {(['A', 'B'] as MarketSide[]).map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => setOfferSide(s)}
                    className={`h-9 rounded-lg border font-bold transition-colors cursor-pointer ${
                      offerSide === s
                        ? s === 'A'
                          ? 'bg-market-green border-market-green text-market-bg'
                          : 'bg-market-red border-market-red text-white'
                        : 'bg-market-bg border-market-border text-market-text-muted hover:text-white'
                    }`}
                  >
                    {s === 'A' ? 'SIM' : 'NÃO'}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="block text-market-text-muted mb-1">Quantidade (Shares)</label>
              <input
                type="number"
                min={1}
                value={offerQty}
                onChange={(e) => setOfferQty(e.target.value)}
                className="market-input h-9 py-1.5 font-mono-kz"
              />
            </div>

            <div>
              <label className="block text-market-text-muted mb-1">
                Preço por Share (1 – 99 Kz)
              </label>
              <input
                type="number"
                min={1}
                max={99}
                value={offerPrice}
                onChange={(e) => setOfferPrice(e.target.value)}
                className="market-input h-9 py-1.5 font-mono-kz"
              />
            </div>
          </div>

          <button
            type="button"
            disabled={busy || !activeOfferMarket}
            onClick={async () => {
              if (!activeOfferMarket) return;
              setBusy(true);
              try {
                await onPlaceLpOrder({
                  marketId: activeOfferMarket.id,
                  action: offerAction,
                  side: offerSide,
                  contracts: Math.max(1, Math.floor(Number(offerQty) || 0)),
                  limitPriceKz: Math.min(99, Math.max(1, Math.round(Number(offerPrice) || 50))),
                  expectedVersion: activeOfferMarket.version,
                });
              } finally {
                setBusy(false);
              }
            }}
            className="market-button-primary h-10 px-4 text-xs inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <PlusCircle className="w-4 h-4" />
            <span>
              Publicar Oferta LP ({offerAction === 'BUY' ? 'Compra' : 'Venda'}{' '}
              {offerSide === 'A' ? 'SIM' : 'NÃO'})
            </span>
          </button>
        </div>

        {/* Payout Request */}
        <div className="lg:col-span-5 market-card p-5 space-y-3 text-xs">
          <div className="flex items-center justify-between">
            <span className="font-bold text-white text-sm">Levantar Capital Disponível LP</span>
            <span className="font-mono-kz text-[11px] text-market-green font-bold">
              Máx: {formatKz(effectiveProfile.availableCapitalKz)}
            </span>
          </div>
          <p className="text-[11px] text-market-text-muted">
            O levantamento retira fundos disponíveis da conta LP para a sua conta bancária/carteira
            móvel (mín. {formatKz(feeConfig.minWithdrawalKz)}).
          </p>
          <div className="grid grid-cols-2 gap-2">
            <select
              value={withdrawMethod}
              onChange={(e) => setWithdrawMethod(e.target.value as PaymentMethod)}
              className="market-input h-9 py-1.5 px-2.5"
            >
              {PAYMENT_OPTIONS.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.label}
                </option>
              ))}
            </select>
            <input
              type="number"
              min={feeConfig.minWithdrawalKz}
              value={withdrawAmount}
              onChange={(e) => setWithdrawAmount(e.target.value)}
              placeholder="Valor Kz"
              className="market-input h-9 py-1.5 px-2.5 font-mono-kz"
            />
          </div>
          <input
            type="text"
            value={withdrawDest}
            onChange={(e) => setWithdrawDest(e.target.value)}
            placeholder="IBAN, nº Multicaixa ou Telefone (ex: 923 000 000)"
            className="market-input h-9 py-1.5 font-mono-kz"
          />
          <button
            type="button"
            disabled={busy || effectiveProfile.availableCapitalKz < feeConfig.minWithdrawalKz}
            onClick={async () => {
              setBusy(true);
              try {
                await onRequestPayout({
                  category: 'LIQUIDITY_PROVIDER',
                  method: withdrawMethod,
                  destination: withdrawDest.trim() || effectiveProfile.bankDestinationMasked,
                  amountKz: Math.round(Number(withdrawAmount) || 0),
                });
              } finally {
                setBusy(false);
              }
            }}
            className="w-full market-button-outline h-9 text-white font-bold cursor-pointer disabled:opacity-50"
          >
            Solicitar Levantamento LP
          </button>
        </div>
      </div>

      {/* Active LP Offers */}
      <div className="market-card p-5 space-y-3">
        <h3 className="text-sm font-bold text-white">
          Ofertas LP Ativas no CLOB ({lpOpenOrders.length})
        </h3>
        {lpOpenOrders.length === 0 ? (
          <p className="text-xs text-market-text-muted py-3">
            Sem ofertas LP ativas no livro. Selecione um mercado autorizado acima e publique uma
            oferta SIM ou NÃO.
          </p>
        ) : (
          <div className="market-table-container">
            <table className="market-table text-xs">
              <thead>
                <tr className="border-b border-market-border text-market-text-muted">
                  <th className="py-2 pr-3 font-semibold">Mercado</th>
                  <th className="py-2 px-3 font-semibold">Oferta</th>
                  <th className="py-2 px-3 text-right font-semibold">Preço</th>
                  <th className="py-2 px-3 text-right font-semibold">Restante / Total</th>
                  <th className="py-2 pl-3 text-right font-semibold">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-market-border font-mono-kz">
                {lpOpenOrders.map(({ order, marketQuestion }) => {
                  const isUnfilled = order.remainingQty === order.quantity;
                  const isEditing = editingOrderId === order.id;
                  return (
                    <tr key={order.id} className="hover:bg-market-card-lighter/40">
                      <td className="py-2.5 pr-3 font-sans text-market-text-main max-w-xs truncate">
                        {marketQuestion}
                      </td>
                      <td className="py-2.5 px-3">
                        <span
                          className={
                            order.action === 'BUY' ? 'text-market-green' : 'text-market-red'
                          }
                        >
                          {order.action === 'BUY' ? 'Compra' : 'Venda'}{' '}
                          {order.side === 'A' ? 'SIM' : 'NÃO'}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 text-right text-white">
                        {isEditing ? (
                          <input
                            type="number"
                            min={1}
                            max={99}
                            value={editPrice}
                            onChange={(e) => setEditPrice(e.target.value)}
                            className="w-16 h-7 px-2 rounded bg-market-bg border border-market-green text-right text-white"
                          />
                        ) : (
                          `${order.priceKz} Kz`
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-right text-white">
                        {isEditing ? (
                          <input
                            type="number"
                            min={1}
                            value={editQty}
                            onChange={(e) => setEditQty(e.target.value)}
                            className="w-16 h-7 px-2 rounded bg-market-bg border border-market-green text-right text-white"
                          />
                        ) : (
                          `${order.remainingQty} / ${order.quantity}`
                        )}
                      </td>
                      <td className="py-2.5 pl-3 text-right whitespace-nowrap space-x-2">
                        {isEditing ? (
                          <button
                            type="button"
                            onClick={async () => {
                              await onModifyLpOrder(order.id, {
                                priceKz: Number(editPrice),
                                contracts: Number(editQty),
                              });
                              setEditingOrderId(null);
                            }}
                            className="text-market-green hover:underline font-sans font-bold cursor-pointer"
                          >
                            Guardar
                          </button>
                        ) : (
                          isUnfilled && (
                            <button
                              type="button"
                              onClick={() => {
                                setEditingOrderId(order.id);
                                setEditPrice(String(order.priceKz));
                                setEditQty(String(order.quantity));
                              }}
                              className="text-sky-400 hover:underline inline-flex items-center gap-1 font-sans cursor-pointer"
                            >
                              <Edit3 className="w-3 h-3" />
                              Editar
                            </button>
                          )
                        )}
                        <button
                          type="button"
                          onClick={() => onCancelLpOrder(order.id)}
                          className="text-market-red hover:underline inline-flex items-center gap-1 font-sans cursor-pointer"
                        >
                          <Trash2 className="w-3 h-3" />
                          Cancelar
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Operation History & Payout History */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="market-card p-5 space-y-3">
          <h3 className="text-sm font-bold text-white">
            Histórico de Operações LP ({operations.length})
          </h3>
          {operations.length === 0 ? (
            <p className="text-xs text-market-text-muted">Sem operações LP registadas.</p>
          ) : (
            <div className="divide-y divide-market-border max-h-72 overflow-y-auto pr-1">
              {operations.slice(0, 25).map((op) => (
                <div key={op.id} className="py-2 flex items-center justify-between gap-3 text-xs">
                  <div className="min-w-0">
                    <span className="font-mono-kz text-[10px] text-sky-400 mr-2">
                      {op.operationType}
                    </span>
                    <span className="text-market-text-main">{op.details}</span>
                  </div>
                  <span className="font-mono-kz text-white shrink-0">
                    {formatKz(op.amountKz)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="market-card p-5 space-y-3">
          <h3 className="text-sm font-bold text-white">
            Histórico de Pagamentos LP ({payouts.length})
          </h3>
          {payouts.length === 0 ? (
            <p className="text-xs text-market-text-muted">Sem pedidos de levantamento LP.</p>
          ) : (
            <div className="divide-y divide-market-border max-h-72 overflow-y-auto pr-1">
              {payouts.map((p) => (
                <div key={p.id} className="py-2.5 flex items-center justify-between gap-3 text-xs">
                  <div>
                    <div className="font-mono-kz text-white font-semibold">
                      {p.referenceCode} · {formatKz(p.amountKz)}
                    </div>
                    <div className="text-[11px] text-market-text-muted">
                      {p.methodLabel} · {p.destinationMasked} ·{' '}
                      <span className="text-market-text-main">
                        {PAYOUT_STATUS_LABEL[p.status] ?? p.status}
                      </span>
                      {p.receiptCode && ` · Comp: ${p.receiptCode}`}
                    </div>
                  </div>
                  {(p.status === 'PENDING' || p.status === 'UNDER_VERIFICATION') && (
                    <button
                      type="button"
                      onClick={() => onCancelPayout(p.id)}
                      className="text-market-red hover:underline font-semibold cursor-pointer"
                    >
                      Cancelar
                    </button>
                  )}
                  {p.status === 'PAID' && <CheckCircle2 className="w-4 h-4 text-market-green" />}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      <ProgramGuideModal
        mode={guideOpen ? 'LP' : null}
        feeConfig={feeConfig}
        onClose={() => setGuideOpen(false)}
      />
    </div>
  );
};
