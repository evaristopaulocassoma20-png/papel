import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  BookOpen,
  CheckCircle2,
  FileText,
  HelpCircle,
  Lock,
  PlusCircle,
  ShieldAlert,
  ShieldCheck,
  TrendingUp,
  Users,
} from 'lucide-react';
import {
  Area,
  Bar,
  CartesianGrid,
  ComposedChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  CommissionRecord,
  MarketCreatorProfile,
  MarketPosition,
  PaymentMethod,
  PlatformFeeConfig,
  PredictionMarket,
  ProgramPayout,
} from '../types/blochen';
import { CONTRACT_PAYOUT_KZ, formatKz } from '../domain/ammEngine';
import { cn, getMarketOfficialProbA, MARKET_STATUS_LABELS } from '../domain/marketViewHelpers';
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

interface MarketCreatorPanelProps {
  isLoggedIn: boolean;
  currentUserId: string;
  userEmail: string;
  userName: string;
  profile: MarketCreatorProfile | null;
  markets: PredictionMarket[];
  positions: MarketPosition[];
  commissions: CommissionRecord[];
  payouts: ProgramPayout[];
  feeConfig: PlatformFeeConfig;
  onApplyCreator?: (payload: {
    fullName: string;
    taxIdOrBi: string;
    contactPhone: string;
    contactEmail: string;
    bio: string;
    expertise: string;
    termsAccepted: boolean;
  }) => Promise<boolean>;
  onSubmitCreatorMarket?: (payload: {
    question: string;
    description: string;
    category: string;
    openingDate: string;
    closingDate: string;
    resolutionRules: string;
    officialSource: string;
    references: string;
    optionALabel: string;
    optionBLabel: string;
  }) => Promise<boolean>;
  onToggleMarketLpAuth: (marketId: string, allowLpLiquidity: boolean) => Promise<boolean>;
  onRequestPayout: (payload: {
    category: 'MARKET_CREATOR';
    method: PaymentMethod;
    destination: string;
    amountKz: number;
  }) => Promise<boolean>;
  onCancelPayout: (payoutId: string) => Promise<boolean>;
}

export const MarketCreatorPanel: React.FC<MarketCreatorPanelProps> = ({
  isLoggedIn,
  currentUserId,
  userName,
  profile,
  markets,
  positions,
  commissions,
  payouts,
  feeConfig,
  onToggleMarketLpAuth,
  onRequestPayout,
  onCancelPayout,
}) => {
  const [guideOpen, setGuideOpen] = useState(false);
  const [payoutMethod, setPayoutMethod] = useState<PaymentMethod>(PaymentMethod.MULTICAIXA_EXPRESS);
  const [payoutDest, setPayoutDest] = useState('');
  const [payoutAmount, setPayoutAmount] = useState(String(feeConfig.minWithdrawalKz));
  const [busy, setBusy] = useState(false);
  const [togglingId, setTogglingId] = useState<string | null>(null);

  // All markets created by this user (via /criar-mercado or creator submissions)
  const creatorMarkets = useMemo(
    () => markets.filter((m) => m.creatorId === currentUserId),
    [markets, currentUserId]
  );

  // Per-market analytics: unique participants, creation deposit, pool/settlement return + commissions, net PnL
  const marketAnalytics = useMemo(() => {
    const uniqueGlobal = new Set<string>();

    const rows = creatorMarkets.map((m) => {
      const participants = new Set<string>();
      for (const tr of m.trades) {
        participants.add(tr.userId);
        uniqueGlobal.add(tr.userId);
      }
      for (const ord of m.orderBook) {
        participants.add(ord.userId);
        uniqueGlobal.add(ord.userId);
      }
      for (const pos of positions) {
        if (
          pos.marketId === m.id &&
          (pos.sharesA > 0 ||
            pos.sharesB > 0 ||
            pos.reservedSharesA > 0 ||
            pos.reservedSharesB > 0 ||
            pos.realizedPnlKz !== 0)
        ) {
          participants.add(pos.userId);
          uniqueGlobal.add(pos.userId);
        }
      }

      const initialDepositKz = m.initialCreatorDepositKz ?? (m.isCreatorSubmitted ? 0 : m.totalLiquidityKz);
      const commissionKz = m.creatorCommissionTotalKz ?? 0;

      let poolEstimatedReturnKz = 0;
      if (m.status === 'SETTLED') {
        poolEstimatedReturnKz = m.creatorSettledReturnKz ?? 0;
      } else if (m.status === 'CANCELLED') {
        poolEstimatedReturnKz = initialDepositKz;
      } else if (m.status === 'RESOLVED' && m.winningSide) {
        const winPoolShares = m.winningSide === 'A' ? m.poolSharesA : m.poolSharesB;
        poolEstimatedReturnKz = winPoolShares * CONTRACT_PAYOUT_KZ + Math.max(0, m.poolCashKz);
      } else {
        const pA = getMarketOfficialProbA(m);
        poolEstimatedReturnKz = Math.round(
          m.poolSharesA * pA * CONTRACT_PAYOUT_KZ +
            m.poolSharesB * (1 - pA) * CONTRACT_PAYOUT_KZ +
            Math.max(0, m.poolCashKz)
        );
      }

      const totalCreatorValueKz = poolEstimatedReturnKz + commissionKz;
      const netPnlKz = totalCreatorValueKz - initialDepositKz;

      return {
        market: m,
        participantsCount: participants.size,
        initialDepositKz,
        poolEstimatedReturnKz,
        commissionKz,
        totalCreatorValueKz,
        netPnlKz,
      };
    });

    return { rows, uniqueParticipantsTotal: uniqueGlobal.size };
  }, [creatorMarkets, positions]);

  const summary = useMemo(() => {
    const totalCreated = creatorMarkets.length;
    const active = creatorMarkets.filter((m) => m.status === 'OPEN').length;
    const closed = creatorMarkets.filter((m) =>
      ['CLOSED', 'RESOLVED', 'SETTLED', 'CANCELLED'].includes(m.status)
    ).length;
    const volumeKz = creatorMarkets.reduce((s, m) => s + m.totalVolumeKz, 0);
    const totalDepositedKz = marketAnalytics.rows.reduce((s, r) => s + r.initialDepositKz, 0);
    const totalCurrentValueKz = marketAnalytics.rows.reduce((s, r) => s + r.totalCreatorValueKz, 0);
    const netPnlKz = totalCurrentValueKz - totalDepositedKz;
    const feesKz = creatorMarkets.reduce((s, m) => s + (m.feesGeneratedKz ?? 0), 0);
    const commissionAccruedKz = creatorMarkets.reduce(
      (s, m) => s + (m.creatorCommissionTotalKz ?? 0),
      0
    );
    return {
      totalCreated,
      active,
      closed,
      volumeKz,
      totalDepositedKz,
      totalCurrentValueKz,
      netPnlKz,
      feesKz,
      commissionAccruedKz,
      uniqueParticipants: marketAnalytics.uniqueParticipantsTotal,
    };
  }, [creatorMarkets, marketAnalytics]);

  // Creator movement & profitability chart over trades across all created markets
  const movementChartData = useMemo(() => {
    const allTrades = creatorMarkets
      .flatMap((m) => m.trades.map((tr) => ({ tr, market: m })))
      .sort((a, b) => a.tr.timestamp - b.tr.timestamp);

    if (allTrades.length === 0) {
      if (marketAnalytics.rows.length === 0) {
        return [{ label: 'Sem mercados', volumeKz: 0, pnlKz: 0 }];
      }
      return marketAnalytics.rows.map((r, i) => ({
        label: `M${i + 1}`,
        volumeKz: r.market.totalVolumeKz,
        pnlKz: r.netPnlKz,
      }));
    }

    let cumVol = 0;
    let cumComm = 0;
    const rateDefault = profile?.commissionRate ?? feeConfig.defaultCreatorCommissionRate;

    return allTrades.map(({ tr, market }, idx) => {
      cumVol += tr.grossKz;
      const rate = market.creatorCommissionRate ?? rateDefault;
      cumComm += Math.floor(tr.feeKz * rate);
      const d = new Date(tr.timestamp);
      return {
        label:
          idx === allTrades.length - 1
            ? 'Agora'
            : d.toLocaleTimeString('pt-AO', { hour: '2-digit', minute: '2-digit' }),
        volumeKz: cumVol,
        pnlKz: idx === allTrades.length - 1 ? summary.netPnlKz : cumComm,
      };
    });
  }, [creatorMarkets, marketAnalytics.rows, profile, feeConfig, summary.netPnlKz]);

  if (!isLoggedIn) {
    return (
      <div className="space-y-4">
        <div className="market-card p-6 text-center space-y-4">
          <div className="w-12 h-12 rounded-xl bg-market-blue/15 text-market-blue flex items-center justify-center mx-auto">
            <TrendingUp className="w-6 h-6" />
          </div>
          <div className="space-y-1 max-w-lg mx-auto">
            <h2 className="text-lg font-bold text-white">Painel do Criador Integrado</h2>
            <p className="text-xs text-market-text-muted">
              Não precisa de criar uma conta separada de Criador. Entre na sua conta MarketPay, use
              o saldo da carteira em <strong className="text-white">Criar Mercado</strong> e
              acompanhe aqui participantes, movimentação e rentabilidade.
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
              Saber mais sobre Criador
            </button>
          </div>
        </div>
        <ProgramGuideModal
          mode={guideOpen ? 'CREATOR' : null}
          feeConfig={feeConfig}
          onClose={() => setGuideOpen(false)}
        />
      </div>
    );
  }

  if (profile && ['SUSPENDED', 'REJECTED', 'CLOSED'].includes(profile.status)) {
    const badge = STATUS_BADGE[profile.status] ?? STATUS_BADGE.SUSPENDED;
    return (
      <div className="market-card p-6 space-y-3">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-base font-bold text-white">Conta Criador de Mercados</h2>
            <p className="text-xs text-market-text-muted mt-0.5">{profile.fullName}</p>
          </div>
          <span className={`market-badge border text-xs ${badge.cls}`}>{badge.label}</span>
        </div>
        <p className="text-xs text-market-text-main bg-market-bg border border-market-border rounded-lg p-3">
          {profile.statusReason ?? 'Acesso de criador suspenso pela administração.'}
        </p>
      </div>
    );
  }

  const effectiveProfile: MarketCreatorProfile = profile ?? {
    id: `crt-${currentUserId}`,
    userId: currentUserId,
    fullName: userName,
    taxIdOrBi: 'CONTA-ATIVA',
    contactPhone: '+244',
    contactEmail: '',
    bio: '',
    expertise: 'Mercados Nacionais',
    termsAccepted: true,
    contractVersion: 'v1.0-MKTPAY-CREATOR',
    status: 'APPROVED',
    commissionRate: feeConfig.defaultCreatorCommissionRate,
    commissionSuspended: false,
    totalFeesGeneratedKz: summary.feesKz,
    totalCommissionAccruedKz: summary.commissionAccruedKz,
    availableCommissionKz: summary.commissionAccruedKz,
    pendingPayoutCommissionKz: 0,
    paidCommissionKz: 0,
    createdAt: Date.now(),
    updatedAt: Date.now(),
  };

  const badge = STATUS_BADGE[effectiveProfile.status] ?? STATUS_BADGE.APPROVED;

  return (
    <div className="space-y-5">
      {/* Creator Metrics Summary Header */}
      <div className="market-card p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-base sm:text-lg font-bold text-white">
                Painel do Criador de Mercados
              </h2>
              <span className={`market-badge border ${badge.cls}`}>{badge.label}</span>
            </div>
            <p className="text-xs text-market-text-muted mt-0.5">
              {effectiveProfile.fullName} · Comissão sobre taxas:{' '}
              <strong className="font-mono-kz text-market-green">
                {Math.round(effectiveProfile.commissionRate * 100)}%
              </strong>{' '}
              · Crie mercados com o saldo da carteira em Criar Mercado
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => setGuideOpen(true)}
              className="px-3.5 py-2 rounded-lg bg-market-bg border border-market-border hover:border-market-green text-xs font-bold text-white inline-flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <BookOpen className="w-3.5 h-3.5 text-market-green" />
              Saber mais sobre Criador
            </button>
            <Link
              to="/criar-mercado"
              className="market-button-primary px-4 py-2 text-xs font-bold inline-flex items-center gap-1.5"
            >
              <PlusCircle className="w-4 h-4" />
              Criar Novo Mercado
            </Link>
          </div>
        </div>

        {effectiveProfile.commissionSuspended && (
          <div className="p-3 rounded-lg bg-market-red/10 border border-market-red/30 text-xs text-market-red flex items-start gap-2">
            <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
            <div>
              <strong>Remuneração suspensa para investigação:</strong>{' '}
              {effectiveProfile.suspensionReason ?? 'Em revisão administrativa.'}
              {effectiveProfile.suspensionEvidence && (
                <span className="block text-[11px] text-market-text-muted mt-0.5">
                  Evidência: {effectiveProfile.suspensionEvidence}
                </span>
              )}
            </div>
          </div>
        )}

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 pt-3 border-t border-market-border text-xs font-mono-kz">
          <div className="bg-market-bg rounded-lg p-3 border border-market-border">
            <span className="text-[10px] text-market-text-muted block font-sans">
              Mercados Criados
            </span>
            <span className="text-white font-bold text-sm">
              {summary.totalCreated}{' '}
              <span className="text-[11px] font-normal text-market-text-muted">
                ({summary.active} abertos)
              </span>
            </span>
          </div>
          <div className="bg-market-bg rounded-lg p-3 border border-market-border">
            <span className="text-[10px] text-market-text-muted block font-sans">
              Participantes Únicos
            </span>
            <span className="text-sky-400 font-bold text-sm flex items-center gap-1">
              <Users className="w-3.5 h-3.5" />
              {summary.uniqueParticipants}
            </span>
          </div>
          <div className="bg-market-bg rounded-lg p-3 border border-market-border">
            <span className="text-[10px] text-market-text-muted block font-sans">
              Valor na Criação
            </span>
            <span className="text-white font-bold text-sm">
              {formatKz(summary.totalDepositedKz)}
            </span>
          </div>
          <div
            className={cn(
              'bg-market-bg rounded-lg p-3 border',
              summary.netPnlKz >= 0 ? 'border-market-green/30' : 'border-market-red/30'
            )}
          >
            <span className="text-[10px] text-market-text-muted block font-sans">
              Ganho / Perda (L/P)
            </span>
            <span
              className={cn(
                'font-bold text-sm',
                summary.netPnlKz >= 0 ? 'text-market-green' : 'text-market-red'
              )}
            >
              {summary.netPnlKz >= 0 ? '+' : ''}
              {formatKz(summary.netPnlKz)}
            </span>
          </div>
          <div className="bg-market-bg rounded-lg p-3 border border-market-border">
            <span className="text-[10px] text-market-text-muted block font-sans">
              Volume Movimentado
            </span>
            <span className="text-white font-bold text-sm">{formatKz(summary.volumeKz)}</span>
          </div>
          <div className="bg-market-bg rounded-lg p-3 border border-market-green/30">
            <span className="text-[10px] text-market-green block font-sans">
              Comissão Disponível
            </span>
            <span className="text-market-green font-bold text-sm">
              {formatKz(effectiveProfile.availableCommissionKz)}
            </span>
          </div>
        </div>
      </div>

      {/* Profitability & Movement Chart + Commission Payout Request */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-8 market-card p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-white flex items-center gap-2">
                <TrendingUp className="w-4 h-4 text-market-green" />
                Movimentação & Rentabilidade dos Mercados Criados
              </h3>
              <p className="text-[11px] text-market-text-muted">
                Barras = Volume negociado (Kz) · Linha = Ganho / Perda acumulada do Criador (Kz)
              </p>
            </div>
            <div className="text-right text-xs font-mono-kz">
              <span className="text-market-text-muted">Taxas Geradas: </span>
              <span className="text-amber-400 font-bold">
                {formatKz(Math.max(summary.feesKz, effectiveProfile.totalFeesGeneratedKz))}
              </span>
            </div>
          </div>

          <div className="h-52 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={movementChartData} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
                <defs>
                  <linearGradient id="creatorPnlGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop
                      offset="5%"
                      stopColor={summary.netPnlKz >= 0 ? '#00c853' : '#ff3d00'}
                      stopOpacity={0.28}
                    />
                    <stop
                      offset="95%"
                      stopColor={summary.netPnlKz >= 0 ? '#00c853' : '#ff3d00'}
                      stopOpacity={0}
                    />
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
                    name === 'volumeKz' ? 'Movimentação (Volume)' : 'Rentabilidade Criador',
                  ]}
                />
                <Bar dataKey="volumeKz" fill="#2f81f7" fillOpacity={0.35} radius={[4, 4, 0, 0]} />
                <Area
                  type="monotone"
                  dataKey="pnlKz"
                  stroke={summary.netPnlKz >= 0 ? '#00c853' : '#ff3d00'}
                  strokeWidth={2.5}
                  fill="url(#creatorPnlGrad)"
                  isAnimationActive={false}
                />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Creator Commission Payout Request */}
        <div className="lg:col-span-4 market-card p-5 space-y-3 text-xs flex flex-col justify-between">
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-white">Levantar Comissões</h3>
              <span className="font-mono-kz text-market-green font-bold">
                {formatKz(effectiveProfile.availableCommissionKz)}
              </span>
            </div>
            <p className="text-market-text-muted text-[11px]">
              Acumulada:{' '}
              <strong className="font-mono-kz text-white">
                {formatKz(effectiveProfile.totalCommissionAccruedKz)}
              </strong>{' '}
              · Pendente:{' '}
              <strong className="font-mono-kz text-amber-400">
                {formatKz(effectiveProfile.pendingPayoutCommissionKz)}
              </strong>{' '}
              · Paga:{' '}
              <strong className="font-mono-kz text-white">
                {formatKz(effectiveProfile.paidCommissionKz)}
              </strong>
            </p>
            <select
              value={payoutMethod}
              onChange={(e) => setPayoutMethod(e.target.value as PaymentMethod)}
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
              value={payoutAmount}
              onChange={(e) => setPayoutAmount(e.target.value)}
              placeholder="Valor Kz"
              className="market-input h-9 py-1.5 font-mono-kz"
            />
            <input
              type="text"
              value={payoutDest}
              onChange={(e) => setPayoutDest(e.target.value)}
              placeholder="IBAN / Conta / Telefone de destino"
              className="market-input h-9 py-1.5 font-mono-kz"
            />
          </div>
          <button
            type="button"
            disabled={
              busy ||
              effectiveProfile.commissionSuspended ||
              effectiveProfile.availableCommissionKz < feeConfig.minWithdrawalKz
            }
            onClick={async () => {
              setBusy(true);
              try {
                await onRequestPayout({
                  category: 'MARKET_CREATOR',
                  method: payoutMethod,
                  destination: payoutDest,
                  amountKz: Math.round(Number(payoutAmount) || 0),
                });
              } finally {
                setBusy(false);
              }
            }}
            className="w-full market-button-primary h-9 text-xs cursor-pointer disabled:opacity-50"
          >
            Solicitar Pagamento de Comissão
          </button>
        </div>
      </div>

      {/* Creator Markets Table */}
      <div className="market-card p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-bold text-white flex items-center gap-2">
            <FileText className="w-4 h-4 text-market-green" />
            <span>Os Meus Mercados Criados ({creatorMarkets.length})</span>
          </h3>
          <Link to="/criar-mercado" className="text-xs font-bold text-market-green hover:underline">
            + Abrir novo mercado (2.500+ Kz)
          </Link>
        </div>
        {creatorMarkets.length === 0 ? (
          <div className="py-8 text-center space-y-3">
            <p className="text-xs text-market-text-muted">
              Ainda não criou nenhum mercado com esta conta.
            </p>
            <Link
              to="/criar-mercado"
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-market-green text-market-bg text-xs font-bold"
            >
              <PlusCircle className="w-4 h-4" />
              Criar Primeiro Mercado
            </Link>
          </div>
        ) : (
          <div className="market-table-container">
            <table className="market-table text-xs">
              <thead>
                <tr className="border-b border-market-border text-market-text-muted">
                  <th className="py-2 pr-3 font-semibold">Mercado / Fonte</th>
                  <th className="py-2 px-3 font-semibold">Estado</th>
                  <th className="py-2 px-3 text-right font-semibold">Participantes</th>
                  <th className="py-2 px-3 text-right font-semibold">Criação</th>
                  <th className="py-2 px-3 text-right font-semibold">Volume</th>
                  <th className="py-2 px-3 text-right font-semibold">Comissão</th>
                  <th className="py-2 px-3 text-right font-semibold">Ganho / Perda</th>
                  <th className="py-2 pl-3 text-right font-semibold">Autorização LP</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-market-border font-mono-kz">
                {marketAnalytics.rows.map(
                  ({
                    market: m,
                    participantsCount,
                    initialDepositKz,
                    commissionKz,
                    netPnlKz,
                  }) => {
                    const lpEnabled = m.allowLpLiquidity !== false;
                    return (
                      <tr key={m.id} className="hover:bg-market-card-lighter/40">
                        <td className="py-2.5 pr-3 font-sans max-w-xs">
                          <Link
                            to={`/market/${m.id}`}
                            className="text-white font-semibold hover:text-market-green line-clamp-1"
                          >
                            {m.question}
                          </Link>
                          <div className="text-[11px] text-market-text-muted truncate">
                            Fonte: {m.officialSource ?? 'Mercado Preditivo'}
                            {m.rejectionReason && (
                              <span className="text-market-red ml-2">
                                · Rejeição: {m.rejectionReason}
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="py-2.5 px-3 font-sans text-market-text-main">
                          {MARKET_STATUS_LABELS[m.status] ?? m.status}
                        </td>
                        <td className="py-2.5 px-3 text-right text-sky-400 font-bold">
                          {participantsCount}
                        </td>
                        <td className="py-2.5 px-3 text-right text-white">
                          {formatKz(initialDepositKz)}
                        </td>
                        <td className="py-2.5 px-3 text-right text-white">
                          {formatKz(m.totalVolumeKz)}
                        </td>
                        <td className="py-2.5 px-3 text-right text-amber-400">
                          {formatKz(commissionKz)}
                        </td>
                        <td
                          className={cn(
                            'py-2.5 px-3 text-right font-bold',
                            netPnlKz >= 0 ? 'text-market-green' : 'text-market-red'
                          )}
                        >
                          {netPnlKz >= 0 ? '+' : ''}
                          {formatKz(netPnlKz)}
                        </td>
                        <td className="py-2.5 pl-3 text-right font-sans">
                          <button
                            type="button"
                            disabled={togglingId === m.id || m.status !== 'OPEN'}
                            onClick={async () => {
                              setTogglingId(m.id);
                              await onToggleMarketLpAuth(m.id, !lpEnabled);
                              setTogglingId(null);
                            }}
                            className={cn(
                              'px-2.5 py-1 rounded text-[11px] font-bold border inline-flex items-center gap-1 transition-colors cursor-pointer disabled:opacity-50',
                              lpEnabled
                                ? 'bg-market-green/15 border-market-green/30 text-market-green hover:bg-market-green/25'
                                : 'bg-market-bg border-market-border text-market-text-muted hover:text-white'
                            )}
                            title="Permitir ou bloquear entrada de Provedores LP neste mercado"
                          >
                            {lpEnabled ? (
                              <>
                                <ShieldCheck className="w-3 h-3" /> LP Ativo
                              </>
                            ) : (
                              <>
                                <Lock className="w-3 h-3" /> LP Bloq.
                              </>
                            )}
                          </button>
                        </td>
                      </tr>
                    );
                  }
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Commission Records & Payout History */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="market-card p-5 space-y-3">
          <h3 className="text-sm font-bold text-white">
            Registos de Comissões Elegíveis ({commissions.length})
          </h3>
          {commissions.length === 0 ? (
            <p className="text-xs text-market-text-muted">
              Sem comissões ainda. Recebe {Math.round(effectiveProfile.commissionRate * 100)}% das
              taxas líquidas geradas pelas negociações nos seus mercados.
            </p>
          ) : (
            <div className="divide-y divide-market-border max-h-72 overflow-y-auto pr-1 text-xs">
              {commissions.slice(0, 30).map((c) => (
                <div key={c.id} className="py-2 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-white truncate">{c.marketQuestion}</div>
                    <div className="font-mono-kz text-[11px] text-market-text-muted">
                      Taxa elegível: {formatKz(c.eligibleNetFeeKz)} · Rate{' '}
                      {Math.round(c.commissionRate * 100)}% · {c.status}
                    </div>
                  </div>
                  <span className="font-mono-kz font-bold text-market-green shrink-0">
                    +{formatKz(c.commissionKz)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="market-card p-5 space-y-3">
          <h3 className="text-sm font-bold text-white">
            Histórico de Pagamentos de Comissões ({payouts.length})
          </h3>
          {payouts.length === 0 ? (
            <p className="text-xs text-market-text-muted">Sem pedidos de pagamento submetidos.</p>
          ) : (
            <div className="divide-y divide-market-border max-h-72 overflow-y-auto pr-1 text-xs">
              {payouts.map((p) => (
                <div key={p.id} className="py-2.5 flex items-center justify-between gap-2">
                  <div>
                    <div className="font-mono-kz text-white font-semibold">
                      {p.referenceCode} · {formatKz(p.amountKz)}
                    </div>
                    <div className="text-[11px] text-market-text-muted">
                      {p.methodLabel} · {p.destinationMasked} ·{' '}
                      <span className="text-market-text-main">
                        {PAYOUT_STATUS_LABEL[p.status] ?? p.status}
                      </span>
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
        mode={guideOpen ? 'CREATOR' : null}
        feeConfig={feeConfig}
        onClose={() => setGuideOpen(false)}
      />
    </div>
  );
};
