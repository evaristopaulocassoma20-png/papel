import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Activity,
  AlertTriangle,
  BarChart3,
  BookOpen,
  CheckCircle2,
  Coins,
  FileCheck2,
  LayoutDashboard,
  Lock,
  PauseCircle,
  PlayCircle,
  RefreshCw,
  Scale,
  ShieldAlert,
  ShieldCheck,
  TrendingUp,
  Users,
  Wallet,
} from 'lucide-react';
import {
  AppState,
  MarketSide,
  PredictionMarket,
  SandboxTransferStatus,
  UserRole,
} from '../../types/blochen';
import {
  formatKz,
  MAX_ALLOCATABLE_TREASURY_KZ,
  PROTECTED_TREASURY_RESERVE_KZ,
  TOTAL_ENTERPRISE_TREASURY_KZ,
} from '../../domain/ammEngine';
import {
  cn,
  getMarketOfficialProbA,
  isAdminRole,
  MARKET_STATUS_LABELS,
  ROLE_LABELS,
} from '../../domain/marketViewHelpers';
import { AdminGovernancePanel } from '../AdminGovernancePanel';

type AdminSection =
  | 'overview'
  | 'markets'
  | 'treasury'
  | 'transfers'
  | 'governance'
  | 'audit';

interface AdminDashboardProps {
  state: AppState;
  onRefreshState: () => Promise<void>;
  onSwitchRole: (role: UserRole) => Promise<void>;
  onAllocateTreasury: (marketId: string, amountKz: number) => Promise<void>;
  onPauseMarket: (marketId: string) => Promise<void>;
  onCloseMarket: (marketId: string) => Promise<void>;
  onResolveMarket: (
    marketId: string,
    winningSide: MarketSide,
    resolutionEvidence: string
  ) => Promise<void>;
  onSettleMarket: (marketId: string) => Promise<void>;
  onCancelMarket: (marketId: string) => Promise<void>;
  onAdvanceTransfer: (transferId: string) => Promise<void>;
  onReconcileMarket: (marketId: string, backUnbackedSellOrders?: boolean) => Promise<void>;
  // Governance props for AdminGovernancePanel
  onUpdateLpStatus: React.ComponentProps<typeof AdminGovernancePanel>['onUpdateLpStatus'];
  onUpdateLpLimits: React.ComponentProps<typeof AdminGovernancePanel>['onUpdateLpLimits'];
  onGrantLpIncentive: React.ComponentProps<typeof AdminGovernancePanel>['onGrantLpIncentive'];
  onUpdateCreatorStatus: React.ComponentProps<typeof AdminGovernancePanel>['onUpdateCreatorStatus'];
  onUpdateCreatorCommission: React.ComponentProps<
    typeof AdminGovernancePanel
  >['onUpdateCreatorCommission'];
  onReviewCreatorMarket: React.ComponentProps<typeof AdminGovernancePanel>['onReviewCreatorMarket'];
  onVerifyPayout: React.ComponentProps<typeof AdminGovernancePanel>['onVerifyPayout'];
  onApprovePayout: React.ComponentProps<typeof AdminGovernancePanel>['onApprovePayout'];
  onSettlePayout: React.ComponentProps<typeof AdminGovernancePanel>['onSettlePayout'];
  onRejectPayout: React.ComponentProps<typeof AdminGovernancePanel>['onRejectPayout'];
  onUpdateFees: React.ComponentProps<typeof AdminGovernancePanel>['onUpdateFees'];
  onModerateMissionReport?: (
    reportId: string,
    action: 'HIDE_CONTENT' | 'RESTORE_CONTENT' | 'DISMISS' | 'HIDE_AND_SUSPEND',
    note?: string
  ) => Promise<void>;
  onToggleUserSuspension?: (userId: string, suspended: boolean, reason?: string) => Promise<void>;
}

const TRANSFER_STATUS_LABEL: Record<SandboxTransferStatus, string> = {
  PENDING_VALIDATION: 'Validação Pendente',
  PROCESSING: 'Em Processamento',
  CONFIRMED: 'Confirmado',
};

export const AdminDashboard: React.FC<AdminDashboardProps> = ({
  state,
  onRefreshState,
  onSwitchRole,
  onAllocateTreasury,
  onPauseMarket,
  onCloseMarket,
  onResolveMarket,
  onSettleMarket,
  onCancelMarket,
  onAdvanceTransfer,
  onReconcileMarket,
  onUpdateLpStatus,
  onUpdateLpLimits,
  onGrantLpIncentive,
  onUpdateCreatorStatus,
  onUpdateCreatorCommission,
  onReviewCreatorMarket,
  onVerifyPayout,
  onApprovePayout,
  onSettlePayout,
  onRejectPayout,
  onUpdateFees,
  onModerateMissionReport,
  onToggleUserSuspension,
}) => {
  const [section, setSection] = useState<AdminSection>('overview');
  const [refreshing, setRefreshing] = useState(false);

  // Market resolution inline modal state
  const [resolvingMarket, setResolvingMarket] = useState<PredictionMarket | null>(null);
  const [resolveSide, setResolveSide] = useState<MarketSide>('A');
  const [resolveEvidence, setResolveEvidence] = useState(
    'Fonte oficial verificada em Diário / Comunicado Oficial BNA 2026.'
  );

  // Treasury allocation inputs
  const [allocMarketId, setAllocMarketId] = useState<string>(
    () => state.markets.find((m) => m.isEnterpriseMarket)?.id ?? state.markets[0]?.id ?? ''
  );
  const [allocAmountKz, setAllocAmountKz] = useState<number>(10000);
  const [busyId, setBusyId] = useState<string | null>(null);

  const hasAdminAccess = isAdminRole(state.user.role);

  const totalEscrowKz = useMemo(
    () => state.markets.reduce((sum, m) => sum + m.marketEscrowKz, 0),
    [state.markets]
  );

  const totalVolumeKz = useMemo(
    () => state.markets.reduce((sum, m) => sum + m.totalVolumeKz, 0),
    [state.markets]
  );

  const pendingReconciliationsCount = useMemo(
    () =>
      Object.values(state.reconciliations ?? {}).filter(
        (r) => r.status === 'PENDING_RECONCILIATION'
      ).length,
    [state.reconciliations]
  );

  const pendingApprovalsCount = useMemo(
    () =>
      state.markets.filter((m) => m.status === 'PENDING_APPROVAL').length +
      state.liquidityProviders.filter((l) => l.status === 'PENDING' || l.status === 'UNDER_REVIEW')
        .length +
      state.marketCreators.filter((c) => c.status === 'PENDING' || c.status === 'UNDER_REVIEW')
        .length +
      state.programPayouts.filter((p) => p.status !== 'PAID' && p.status !== 'REJECTED' && p.status !== 'CANCELLED').length +
      (state.mission_comment_reports ?? []).filter((r) => r.status === 'PENDING').length +
      pendingReconciliationsCount,
    [state, pendingReconciliationsCount]
  );

  const allocatableRemainingKz = Math.max(
    0,
    state.treasury.maxAllocatableKz - state.treasury.allocatedLiquidityKz
  );
  const treasuryPct = Math.min(
    100,
    Math.round(
      (state.treasury.allocatedLiquidityKz / Math.max(1, state.treasury.maxAllocatableKz)) * 100
    )
  );

  const navItems: Array<{ id: AdminSection; label: string; icon: React.ComponentType<{ className?: string }> }> = [
    { id: 'overview', label: 'Visão Geral', icon: LayoutDashboard },
    { id: 'markets', label: 'Mercados & Resolução', icon: BarChart3 },
    { id: 'treasury', label: 'Tesouraria & Risco', icon: ShieldCheck },
    { id: 'transfers', label: 'Movimentos SANDBOX', icon: Wallet },
    { id: 'governance', label: 'Programas & Dual-Approval', icon: Users },
    { id: 'audit', label: 'Auditoria & Ledger', icon: BookOpen },
  ];

  if (!hasAdminAccess) {
    return (
      <div className="max-w-3xl mx-auto px-4 py-16">
        <div className="market-card p-8 text-center space-y-4">
          <ShieldAlert className="w-10 h-10 text-amber-400 mx-auto" />
          <h1 className="text-xl font-bold text-white">Acesso Restrito ao Painel Administrativo</h1>
          <p className="text-sm text-market-text-muted">
            O teu perfil atual é <strong>{ROLE_LABELS[state.user.role]}</strong>. Apenas perfis
            administrativos (Master Admin, Market Manager, Finance Verifier, Risk Manager ou
            Operational Admin) podem aceder à consola administrativa.
          </p>
          <div className="flex flex-wrap justify-center gap-3 pt-2">
            <button
              type="button"
              onClick={() => onSwitchRole(UserRole.MASTER_ADMIN)}
              className="market-button-primary px-5 py-2.5 text-xs cursor-pointer"
            >
              Ativar Master Admin (SANDBOX)
            </button>
            <Link
              to="/"
              className="px-5 py-2.5 rounded-lg bg-market-bg border border-market-border text-xs font-bold text-white"
            >
              Voltar aos Mercados
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-[85vh] bg-market-bg text-market-text-main flex flex-col lg:flex-row border-t border-market-border">
      {/* CASSOMASLIME AdminShell Sidebar */}
      <aside className="w-full lg:w-64 shrink-0 bg-market-card border-b lg:border-b-0 lg:border-r border-market-border flex flex-col justify-between">
        <div>
          <div className="px-5 py-4 border-b border-market-border flex items-center justify-between">
            <div>
              <div className="text-xs font-bold uppercase tracking-wider text-market-green">
                MarketPay Admin
              </div>
              <div className="text-[11px] text-market-text-muted mt-0.5">
                {ROLE_LABELS[state.user.role]}
              </div>
            </div>
            {pendingApprovalsCount > 0 && (
              <span className="px-2 py-0.5 rounded bg-amber-500/15 text-amber-400 text-[10px] font-bold tabular-nums">
                {pendingApprovalsCount} pend.
              </span>
            )}
          </div>

          <nav className="p-3 flex lg:flex-col gap-1 overflow-x-auto no-scrollbar">
            {navItems.map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setSection(item.id)}
                  className={cn(
                    'flex items-center gap-2.5 px-3 py-2.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer text-left',
                    section === item.id
                      ? 'bg-market-green/15 text-market-green border border-market-green/30'
                      : 'text-market-text-muted hover:text-white hover:bg-market-bg'
                  )}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>
        </div>

        {/* Quick SANDBOX Role Switcher */}
        <div className="hidden lg:block p-4 border-t border-market-border space-y-2">
          <label className="block text-[10px] font-bold uppercase tracking-wider text-market-text-muted">
            Perfil RBAC Ativo (SANDBOX)
          </label>
          <select
            value={state.user.role}
            onChange={(e) => onSwitchRole(e.target.value as UserRole)}
            className="market-input w-full text-xs py-1.5"
          >
            {Object.values(UserRole).map((role) => (
              <option key={role} value={role}>
                {ROLE_LABELS[role]}
              </option>
            ))}
          </select>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Status Header matching AdminShell */}
        <div className="px-6 py-4 bg-market-card/60 border-b border-market-border flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <h1 className="text-lg font-bold text-white">
              {navItems.find((n) => n.id === section)?.label}
            </h1>
            <span
              className={cn(
                'px-2.5 py-0.5 rounded text-[11px] font-bold border',
                state.risk.level >= 4
                  ? 'bg-market-red/15 border-market-red/30 text-market-red'
                  : state.risk.level === 3
                    ? 'bg-amber-500/15 border-amber-500/30 text-amber-400'
                    : 'bg-market-green/15 border-market-green/30 text-market-green'
              )}
            >
              Risco Nível {state.risk.level}/5 · {state.risk.status}
            </span>
          </div>

          <button
            type="button"
            disabled={refreshing}
            onClick={async () => {
              setRefreshing(true);
              await onRefreshState();
              setRefreshing(false);
            }}
            className="px-3 py-1.5 rounded-lg bg-market-card border border-market-border hover:border-market-green text-xs font-bold text-white flex items-center gap-1.5 cursor-pointer"
          >
            <RefreshCw className={cn('w-3.5 h-3.5', refreshing && 'animate-spin')} />
            <span>Atualizar</span>
          </button>
        </div>

        <div className="p-6 space-y-6">
          {/* OVERVIEW SECTION */}
          {section === 'overview' && (
            <div className="space-y-6">
              <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
                <div className="market-card p-5">
                  <div className="text-xs text-market-text-muted">Receita da Plataforma</div>
                  <div className="text-2xl font-bold text-market-green tabular-nums mt-1">
                    {formatKz(state.platformRevenueKz)}
                  </div>
                  <div className="text-[11px] text-market-text-muted mt-1">
                    Taxa compra {(state.feeConfig.tradingFeeRate * 100).toFixed(1)}% · Venda{' '}
                    {(state.feeConfig.earlySellFeeRate * 100).toFixed(1)}%
                  </div>
                </div>

                <div className="market-card p-5">
                  <div className="text-xs text-market-text-muted">Escrow Bloqueado (100 Kz/par)</div>
                  <div className="text-2xl font-bold text-white tabular-nums mt-1">
                    {formatKz(totalEscrowKz)}
                  </div>
                  <div className="text-[11px] text-market-green mt-1 tabular-nums">
                    Cobertura verificada vs passivo: {formatKz(state.risk.coveredEscrowKz)}
                  </div>
                </div>

                <div className="market-card p-5">
                  <div className="text-xs text-market-text-muted">Volume Total Negociado</div>
                  <div className="text-2xl font-bold text-white tabular-nums mt-1">
                    {formatKz(totalVolumeKz)}
                  </div>
                  <div className="text-[11px] text-market-text-muted mt-1 tabular-nums">
                    {state.markets.length} mercados ativos/registados
                  </div>
                </div>

                <div className="market-card p-5">
                  <div className="text-xs text-market-text-muted">Reserva Protegida Inviolável</div>
                  <div className="text-2xl font-bold text-amber-400 tabular-nums mt-1">
                    {formatKz(state.treasury.protectedReserveKz)}
                  </div>
                  <div className="text-[11px] text-market-text-muted mt-1 tabular-nums">
                    Total Tesouraria: {formatKz(state.treasury.totalTreasuryKz)}
                  </div>
                </div>
              </div>

              {/* Markets Summary Table */}
              <div className="market-card overflow-hidden">
                <div className="px-5 py-4 border-b border-market-border flex items-center justify-between">
                  <h2 className="text-sm font-bold text-white">Estado dos Mercados & Cobertura</h2>
                  <button
                    type="button"
                    onClick={() => setSection('markets')}
                    className="text-xs font-bold text-market-green hover:underline cursor-pointer"
                  >
                    Gerir todos →
                  </button>
                </div>
                <div className="overflow-x-auto">
                  <table className="market-table">
                    <thead>
                      <tr>
                        <th>Mercado</th>
                        <th>Estado</th>
                        <th>Reconciliação</th>
                        <th className="text-right">Prob. SIM</th>
                        <th className="text-right">Pares / Escrow</th>
                        <th className="text-right">Volume</th>
                      </tr>
                    </thead>
                    <tbody>
                      {state.markets.slice(0, 8).map((m) => {
                        const rec = state.reconciliations?.[m.id];
                        const isRecOk = !rec || rec.status === 'RECONCILED';
                        return (
                          <tr key={m.id}>
                            <td className="max-w-sm">
                              <Link
                                to={`/market/${m.id}`}
                                className="text-xs font-semibold text-white hover:text-market-green line-clamp-1"
                              >
                                {m.question}
                              </Link>
                            </td>
                            <td>
                              <span className="px-2 py-0.5 rounded bg-market-bg border border-market-border text-[10px] font-bold">
                                {MARKET_STATUS_LABELS[m.status]}
                              </span>
                            </td>
                            <td>
                              {isRecOk ? (
                                <span className="px-2 py-0.5 rounded bg-market-green/15 text-market-green text-[10px] font-bold">
                                  Reconciliado
                                </span>
                              ) : (
                                <span className="px-2 py-0.5 rounded bg-amber-500/15 text-amber-400 text-[10px] font-bold">
                                  Pendente ({rec.diffA + rec.diffB} sh)
                                </span>
                              )}
                            </td>
                            <td className="text-right font-mono-kz font-bold text-market-green tabular-nums">
                              {Math.round(getMarketOfficialProbA(m) * 100)}%
                            </td>
                            <td className="text-right font-mono-kz tabular-nums">
                              {m.activePairs}p · {formatKz(m.marketEscrowKz)}
                            </td>
                            <td className="text-right font-mono-kz tabular-nums">
                              {formatKz(m.totalVolumeKz)}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* MARKETS & RESOLUTION SECTION */}
          {section === 'markets' && (
            <div className="space-y-4">
              {resolvingMarket && (
                <div className="market-card p-5 border-market-green/40 space-y-4">
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-bold text-white flex items-center gap-2">
                      <Scale className="w-4 h-4 text-market-green" />
                      Confirmar Resolução: {resolvingMarket.question}
                    </h3>
                    <button
                      type="button"
                      onClick={() => setResolvingMarket(null)}
                      className="text-xs text-market-text-muted hover:text-white cursor-pointer"
                    >
                      Fechar
                    </button>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => setResolveSide('A')}
                        className={cn(
                          'flex-1 py-2 rounded-lg text-xs font-bold border cursor-pointer',
                          resolveSide === 'A'
                            ? 'bg-market-green text-market-bg border-market-green'
                            : 'bg-market-bg border-market-border text-market-text-muted'
                        )}
                      >
                        Vence {resolvingMarket.optionALabel || 'SIM'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setResolveSide('B')}
                        className={cn(
                          'flex-1 py-2 rounded-lg text-xs font-bold border cursor-pointer',
                          resolveSide === 'B'
                            ? 'bg-market-red text-white border-market-red'
                            : 'bg-market-bg border-market-border text-market-text-muted'
                        )}
                      >
                        Vence {resolvingMarket.optionBLabel || 'NÃO'}
                      </button>
                    </div>
                    <input
                      type="text"
                      value={resolveEvidence}
                      onChange={(e) => setResolveEvidence(e.target.value)}
                      placeholder="Evidência oficial de resolução..."
                      className="market-input md:col-span-2 text-xs"
                    />
                  </div>
                  <button
                    type="button"
                    disabled={busyId === resolvingMarket.id || resolveEvidence.trim().length < 5}
                    onClick={async () => {
                      setBusyId(resolvingMarket.id);
                      await onResolveMarket(resolvingMarket.id, resolveSide, resolveEvidence.trim());
                      setBusyId(null);
                      setResolvingMarket(null);
                    }}
                    className="market-button-primary px-5 py-2 text-xs cursor-pointer"
                  >
                    Confirmar Resultado ({resolveSide === 'A' ? 'SIM' : 'NÃO'})
                  </button>
                </div>
              )}

              <div className="market-card overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="market-table">
                    <thead>
                      <tr>
                        <th>Mercado</th>
                        <th>Tipo</th>
                        <th>Estado</th>
                        <th>Escrow / Reconciliação</th>
                        <th className="text-right">Escrow</th>
                        <th className="text-right">Controlos de Ciclo de Vida</th>
                      </tr>
                    </thead>
                    <tbody>
                      {state.markets.map((m) => {
                        const rec = state.reconciliations?.[m.id];
                        const needsRec = rec?.status === 'PENDING_RECONCILIATION';
                        const settleBlocked = rec ? !rec.canSettle : false;
                        return (
                          <tr key={m.id}>
                            <td className="max-w-xs">
                              <Link
                                to={`/market/${m.id}`}
                                className="text-xs font-semibold text-white hover:text-market-green line-clamp-1"
                              >
                                {m.question}
                              </Link>
                              <div className="text-[10px] text-market-text-muted font-mono-kz">
                                {m.id} · v{m.version} · Criador: {m.creatorId}
                              </div>
                            </td>
                            <td className="text-[11px]">
                              {m.isEnterpriseMarket ? (
                                <span className="px-2 py-0.5 rounded bg-market-blue/15 text-market-blue font-bold">
                                  Empresa
                                </span>
                              ) : (
                                <span className="px-2 py-0.5 rounded bg-market-bg border border-market-border text-market-text-muted">
                                  Comunidade
                                </span>
                              )}
                            </td>
                            <td>
                              <span className="px-2 py-0.5 rounded bg-market-bg border border-market-border text-[10px] font-bold">
                                {MARKET_STATUS_LABELS[m.status]}
                              </span>
                            </td>
                            <td className="text-[11px]">
                              {!needsRec ? (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-market-green/15 text-market-green font-bold">
                                  <CheckCircle2 className="w-3 h-3" /> Reconciliado
                                </span>
                              ) : (
                                <div className="space-y-0.5">
                                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-amber-500/15 text-amber-400 font-bold">
                                    <AlertTriangle className="w-3 h-3" /> Pendente
                                  </span>
                                  <div className="text-[10px] text-amber-300 font-mono-kz">
                                    ΔSIM={rec.diffA} · ΔNÃO={rec.diffB}
                                    {rec.unbackedSellOrdersCount > 0
                                      ? ` · ${rec.unbackedSellOrdersCount} ord. s/ lastro`
                                      : ''}
                                  </div>
                                </div>
                              )}
                            </td>
                            <td className="text-right font-mono-kz tabular-nums">
                              <div>{formatKz(m.marketEscrowKz)}</div>
                              {m.poolCashKz > 0 && (
                                <div className="text-[10px] text-market-text-muted">
                                  Pool: {formatKz(m.poolCashKz)}
                                </div>
                              )}
                            </td>
                            <td className="text-right space-x-1.5 whitespace-nowrap">
                              {needsRec && (
                                <button
                                  type="button"
                                  disabled={busyId === `rec-${m.id}`}
                                  onClick={async () => {
                                    setBusyId(`rec-${m.id}`);
                                    await onReconcileMarket(m.id, true);
                                    setBusyId(null);
                                  }}
                                  className="px-2 py-1 rounded bg-amber-500/20 border border-amber-500/40 text-amber-300 text-[11px] font-bold hover:bg-amber-500/30 cursor-pointer"
                                >
                                  Reconciliar Escrow
                                </button>
                              )}
                              {(m.status === 'OPEN' || m.status === 'PAUSED') && (
                                <button
                                  type="button"
                                  disabled={busyId === m.id}
                                  onClick={async () => {
                                    setBusyId(m.id);
                                    await onPauseMarket(m.id);
                                    setBusyId(null);
                                  }}
                                  className="px-2 py-1 rounded bg-market-bg border border-market-border text-[11px] font-bold text-amber-400 hover:border-amber-400 cursor-pointer"
                                >
                                  {m.status === 'PAUSED' ? 'Retomar' : 'Pausar'}
                                </button>
                              )}
                              {(m.status === 'OPEN' || m.status === 'PAUSED') && (
                                <button
                                  type="button"
                                  disabled={busyId === m.id}
                                  onClick={async () => {
                                    setBusyId(m.id);
                                    await onCloseMarket(m.id);
                                    setBusyId(null);
                                  }}
                                  className="px-2 py-1 rounded bg-market-bg border border-market-border text-[11px] font-bold text-white hover:border-white cursor-pointer"
                                >
                                  Encerrar
                                </button>
                              )}
                              {(m.status === 'CLOSED' ||
                                m.status === 'RESOLUTION_PENDING' ||
                                m.status === 'DISPUTED') && (
                                <button
                                  type="button"
                                  onClick={() => setResolvingMarket(m)}
                                  className="px-2 py-1 rounded bg-market-green/15 text-market-green text-[11px] font-bold hover:bg-market-green/25 cursor-pointer"
                                >
                                  Resolver
                                </button>
                              )}
                              {(m.status === 'RESOLVED' || m.status === 'RESOLVING') && (
                                <button
                                  type="button"
                                  disabled={busyId === m.id || settleBlocked}
                                  title={
                                    settleBlocked
                                      ? 'Reconcilie o Escrow deste mercado antes de liquidar.'
                                      : 'Executar liquidação definitiva (100 Kz por share vencedora)'
                                  }
                                  onClick={async () => {
                                    setBusyId(m.id);
                                    await onSettleMarket(m.id);
                                    setBusyId(null);
                                  }}
                                  className="px-2 py-1 rounded bg-market-green text-market-bg text-[11px] font-bold disabled:opacity-40 cursor-pointer"
                                >
                                  {m.status === 'RESOLVING'
                                    ? 'Retomar Liquidação'
                                    : 'Liquidar (Pagar 100 Kz)'}
                                </button>
                              )}
                              {m.status !== 'SETTLED' && m.status !== 'CANCELLED' && (
                                <button
                                  type="button"
                                  disabled={busyId === m.id}
                                  onClick={async () => {
                                    setBusyId(m.id);
                                    await onCancelMarket(m.id);
                                    setBusyId(null);
                                  }}
                                  className="px-2 py-1 rounded bg-market-red/15 text-market-red text-[11px] font-bold hover:bg-market-red/25 cursor-pointer"
                                >
                                  Anular
                                </button>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* TREASURY & RISK SECTION */}
          {section === 'treasury' && (
            <div className="space-y-6">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div className="market-card p-5">
                  <div className="text-xs text-market-text-muted">Tesouraria Total Empresa</div>
                  <div className="text-2xl font-bold text-white tabular-nums mt-1">
                    {formatKz(state.treasury.totalTreasuryKz || TOTAL_ENTERPRISE_TREASURY_KZ)}
                  </div>
                  <div className="text-[11px] text-market-text-muted mt-1">
                    Capital institucional segregado
                  </div>
                </div>

                <div className="market-card p-5">
                  <div className="text-xs text-market-text-muted">Alocável / Em Uso</div>
                  <div className="text-2xl font-bold text-market-green tabular-nums mt-1">
                    {formatKz(allocatableRemainingKz)} livre
                  </div>
                  <div className="text-[11px] text-market-text-muted mt-1 tabular-nums">
                    Alocado: {formatKz(state.treasury.allocatedLiquidityKz)} de{' '}
                    {formatKz(state.treasury.maxAllocatableKz || MAX_ALLOCATABLE_TREASURY_KZ)} (
                    {treasuryPct}%)
                  </div>
                </div>

                <div className="market-card p-5 border-amber-500/30">
                  <div className="text-xs text-amber-400 flex items-center gap-1.5 font-bold">
                    <Lock className="w-3.5 h-3.5" /> Reserva Protegida Inviolável
                  </div>
                  <div className="text-2xl font-bold text-white tabular-nums mt-1">
                    {formatKz(state.treasury.protectedReserveKz || PROTECTED_TREASURY_RESERVE_KZ)}
                  </div>
                  <div className="text-[11px] text-market-text-muted mt-1">
                    Bloqueada contra AMM, bots e admins operacionais
                  </div>
                </div>
              </div>

              {/* Risk Meter */}
              <div className="market-card p-6 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <div>
                    <h3 className="text-sm font-bold text-white">
                      Motor de Risco & Limite de Perdas (5% Exposição Empresarial)
                    </h3>
                    <p className="text-xs text-market-text-muted mt-0.5">
                      Nível &lt; 3 Normal · Nível 3 Warning · Nível 4 Protection · Nível 5 Halted
                    </p>
                  </div>
                  <div className="text-right tabular-nums text-xs">
                    <div>
                      Perda Corporativa:{' '}
                      <strong className="text-white">
                        {state.risk.corporateLossPct.toFixed(2)}%
                      </strong>{' '}
                      (máx. 5.00%)
                    </div>
                    <div>
                      Passivo Máx: <strong className="text-white">{formatKz(state.risk.maxLiabilityKz)}</strong>
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-5 gap-2">
                  {[1, 2, 3, 4, 5].map((lvl) => (
                    <div
                      key={lvl}
                      className={cn(
                        'p-2.5 rounded-lg border text-center text-xs font-bold',
                        state.risk.level >= lvl
                          ? lvl >= 5
                            ? 'bg-market-red/20 border-market-red text-market-red'
                            : lvl >= 3
                              ? 'bg-amber-500/20 border-amber-500 text-amber-400'
                              : 'bg-market-green/20 border-market-green text-market-green'
                          : 'bg-market-bg border-market-border text-market-text-muted'
                      )}
                    >
                      Nível {lvl}
                    </div>
                  ))}
                </div>
              </div>

              {/* Enterprise Liquidity Allocation Form */}
              <div className="market-card p-6 space-y-4">
                <h3 className="text-sm font-bold text-white">
                  Alocar Liquidez Empresarial (Apenas Mercados Autorizados / Empresa)
                </h3>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3 items-end">
                  <div>
                    <label className="block text-xs text-market-text-muted mb-1">Mercado Alvo</label>
                    <select
                      value={allocMarketId}
                      onChange={(e) => setAllocMarketId(e.target.value)}
                      className="market-input w-full text-xs"
                    >
                      {state.markets.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.isEnterpriseMarket ? '[Empresa] ' : '[Comum] '}
                          {m.question.slice(0, 52)}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs text-market-text-muted mb-1">
                      Montante a Alocar (Kz)
                    </label>
                    <input
                      type="number"
                      min={1000}
                      step={1000}
                      value={allocAmountKz}
                      onChange={(e) => setAllocAmountKz(Number(e.target.value))}
                      className="market-input w-full text-xs font-mono-kz font-bold"
                    />
                  </div>
                  <button
                    type="button"
                    disabled={!allocMarketId || busyId === 'alloc'}
                    onClick={async () => {
                      setBusyId('alloc');
                      await onAllocateTreasury(allocMarketId, allocAmountKz);
                      setBusyId(null);
                    }}
                    className="market-button-primary py-2.5 px-4 text-xs cursor-pointer"
                  >
                    Alocar Liquidez da Tesouraria
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* SANDBOX TRANSFERS SECTION */}
          {section === 'transfers' && (
            <div className="market-card p-6 space-y-4">
              <h2 className="text-base font-bold text-white">
                Fila de Validação de Depósitos & Levantamentos SANDBOX
              </h2>
              {state.sandboxTransfers.length === 0 ? (
                <p className="text-xs text-market-text-muted">Sem movimentos pendentes.</p>
              ) : (
                <div className="space-y-2.5">
                  {state.sandboxTransfers.map((tr) => (
                    <div
                      key={tr.id}
                      className="p-4 rounded-xl bg-market-bg border border-market-border flex flex-wrap items-center justify-between gap-3 text-xs"
                    >
                      <div>
                        <div className="font-bold text-white">
                          {tr.kind === 'DEPOSIT' ? 'Depósito' : 'Levantamento'} · {tr.methodLabel}{' '}
                          · {formatKz(tr.grossAmountKz)}
                        </div>
                        <div className="text-[11px] text-market-text-muted font-mono-kz mt-0.5">
                          ID: {tr.id} · Ref: {tr.referenceCode}
                          {tr.destination ? ` · Destino: ${tr.destination}` : ''}
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="px-2.5 py-1 rounded bg-market-card border border-market-border text-[11px] font-bold">
                          {TRANSFER_STATUS_LABEL[tr.status]}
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
                            className="px-3 py-1.5 rounded-lg bg-market-blue hover:bg-blue-600 text-white font-bold cursor-pointer"
                          >
                            Avançar Estado
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* GOVERNANCE & DUAL-APPROVAL SECTION */}
          {section === 'governance' && (
            <div className="market-card p-6">
              <AdminGovernancePanel
                currentUserId={state.user.id}
                userRole={state.user.role}
                liquidityProviders={state.liquidityProviders}
                marketCreators={state.marketCreators}
                markets={state.markets}
                programPayouts={state.programPayouts}
                feeConfig={state.feeConfig}
                feeChangeHistory={state.feeChangeHistory}
                onUpdateLpStatus={onUpdateLpStatus}
                onUpdateLpLimits={onUpdateLpLimits}
                onGrantLpIncentive={onGrantLpIncentive}
                onUpdateCreatorStatus={onUpdateCreatorStatus}
                onUpdateCreatorCommission={onUpdateCreatorCommission}
                onReviewCreatorMarket={onReviewCreatorMarket}
                onVerifyPayout={onVerifyPayout}
                onApprovePayout={onApprovePayout}
                onSettlePayout={onSettlePayout}
                onRejectPayout={onRejectPayout}
                onUpdateFees={onUpdateFees}
              />
            </div>
          )}

          {/* AUDIT LOGS, RECONCILIATION & LEDGER SECTION */}
          {section === 'audit' && (
            <div className="space-y-6">
              {/* Escrow Reconciliation & TRD-SEED-001 Audit Table */}
              <div className="market-card overflow-hidden">
                <div className="px-5 py-4 border-b border-market-border flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="text-sm font-bold text-white flex items-center gap-2">
                      <FileCheck2 className="w-4 h-4 text-market-green" />
                      Reconciliação Escrow (100 Kz/par) & Auditoria TRD-SEED-001
                    </h2>
                    <p className="text-[11px] text-market-text-muted mt-0.5">
                      Garantia contabilística: Pares Emitidos = Pool + Carteiras + Pendentes. Separação: Alocação Empresa · Escrow · Caixa AMM.
                    </p>
                  </div>
                </div>
                <div className="overflow-x-auto">
                  <table className="market-table">
                    <thead>
                      <tr>
                        <th>Mercado</th>
                        <th className="text-right">Pares / Escrow</th>
                        <th className="text-right">Pool SIM / NÃO</th>
                        <th className="text-right">Carteiras SIM / NÃO</th>
                        <th className="text-right">Δ SIM / Δ NÃO</th>
                        <th className="text-right">Empresa / Caixa AMM</th>
                        <th>Estado / Ação</th>
                      </tr>
                    </thead>
                    <tbody>
                      {state.markets.map((m) => {
                        const rec = state.reconciliations?.[m.id];
                        return (
                          <tr key={m.id}>
                            <td className="max-w-xs">
                              <div className="text-xs font-semibold text-white line-clamp-1">
                                {m.question}
                              </div>
                              <div className="text-[10px] text-market-text-muted font-mono-kz">
                                {m.id} · {m.escrowId}
                              </div>
                              {rec && rec.seedAuditFindings.length > 0 && (
                                <div className="mt-1 space-y-0.5">
                                  {rec.seedAuditFindings.map((f) => (
                                    <div
                                      key={f.tradeId}
                                      className="text-[10px] font-mono-kz text-amber-300"
                                    >
                                      {f.tradeId}: {f.contracts}× {f.side === 'A' ? 'SIM' : 'NÃO'} ({f.buyerUserName}) — {f.status}
                                    </div>
                                  ))}
                                </div>
                              )}
                            </td>
                            <td className="text-right font-mono-kz tabular-nums text-xs">
                              <div>{m.activePairs}p</div>
                              <div className="text-market-green">{formatKz(m.marketEscrowKz)}</div>
                            </td>
                            <td className="text-right font-mono-kz tabular-nums text-xs">
                              {rec ? `${rec.poolSharesA} / ${rec.poolSharesB}` : `${m.poolSharesA} / ${m.poolSharesB}`}
                            </td>
                            <td className="text-right font-mono-kz tabular-nums text-xs">
                              {rec ? `${rec.walletSharesA} / ${rec.walletSharesB}` : '—'}
                            </td>
                            <td className="text-right font-mono-kz tabular-nums text-xs">
                              <span
                                className={
                                  rec && (rec.diffA !== 0 || rec.diffB !== 0)
                                    ? 'text-amber-400 font-bold'
                                    : 'text-market-green'
                                }
                              >
                                {rec ? `${rec.diffA} / ${rec.diffB}` : '0 / 0'}
                              </span>
                            </td>
                            <td className="text-right font-mono-kz tabular-nums text-[11px]">
                              <div>Emp: {formatKz(m.enterpriseAllocationKz ?? 0)}</div>
                              <div className="text-market-text-muted">AMM: {formatKz(m.poolCashKz)}</div>
                            </td>
                            <td className="whitespace-nowrap">
                              {rec?.status === 'PENDING_RECONCILIATION' ? (
                                <button
                                  type="button"
                                  disabled={busyId === `rec-${m.id}`}
                                  onClick={async () => {
                                    setBusyId(`rec-${m.id}`);
                                    await onReconcileMarket(m.id, true);
                                    setBusyId(null);
                                  }}
                                  className="px-2.5 py-1 rounded bg-amber-500/20 border border-amber-500/40 text-amber-300 text-[11px] font-bold hover:bg-amber-500/30 cursor-pointer"
                                >
                                  Reconciliar
                                </button>
                              ) : (
                                <span className="px-2 py-0.5 rounded bg-market-green/15 text-market-green text-[10px] font-bold">
                                  Reconciliado (OK)
                                </span>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Settlements Table */}
              <div className="market-card overflow-hidden">
                <div className="px-5 py-4 border-b border-market-border">
                  <h2 className="text-sm font-bold text-white">
                    Registo de Liquidações de Mercados ({(state.settlements ?? []).length})
                  </h2>
                </div>
                {(state.settlements ?? []).length === 0 ? (
                  <p className="p-5 text-xs text-market-text-muted">
                    Ainda não existem liquidações executadas neste ambiente.
                  </p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="market-table">
                      <thead>
                        <tr>
                          <th>Mercado / ID</th>
                          <th>Vencedor</th>
                          <th>Estado</th>
                          <th className="text-right">Total Pago</th>
                          <th className="text-right">Retorno Pool / Criador</th>
                        </tr>
                      </thead>
                      <tbody>
                        {(state.settlements ?? []).map((stl) => (
                          <tr key={stl.id}>
                            <td className="font-mono-kz text-xs">
                              <div className="text-white font-bold">{stl.marketId}</div>
                              <div className="text-[10px] text-market-text-muted">{stl.id}</div>
                            </td>
                            <td className="text-xs font-bold text-market-green">
                              {stl.winningSide === 'A' ? 'SIM' : 'NÃO'} ({stl.winningSharesPaidTotal} sh)
                            </td>
                            <td>
                              <span className="px-2 py-0.5 rounded bg-market-bg border border-market-border text-[10px] font-bold">
                                {stl.status}
                              </span>
                            </td>
                            <td className="text-right font-mono-kz text-xs text-white tabular-nums">
                              {formatKz(stl.userPayoutTotalKz + stl.lpPayoutTotalKz)}
                            </td>
                            <td className="text-right font-mono-kz text-xs text-market-green tabular-nums">
                              {formatKz(stl.creatorReturnKz + stl.poolCashReturnedKz)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              {/* Community Comment Reports & User Suspension Moderation */}
              <div className="market-card overflow-hidden">
                <div className="px-5 py-4 border-b border-market-border flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="text-sm font-bold text-white">
                      Moderação Comunitária · Denúncias em Missões ({(state.mission_comment_reports ?? []).length})
                    </h2>
                    <p className="text-[11px] text-market-text-muted mt-0.5">
                      Oculte ou restaure comentários denunciados e suspenda contas que violem as regras.
                    </p>
                  </div>
                </div>
                {(state.mission_comment_reports ?? []).length === 0 ? (
                  <p className="p-5 text-xs text-market-text-muted">
                    Sem denúncias registadas nas missões comunitárias.
                  </p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="market-table">
                      <thead>
                        <tr>
                          <th>Alvo / Missão</th>
                          <th>Denunciante / Motivo</th>
                          <th>Autor</th>
                          <th>Estado</th>
                          <th className="text-right">Ações</th>
                        </tr>
                      </thead>
                      <tbody>
                        {(state.mission_comment_reports ?? []).map((rep) => {
                          const targetWallet = state.wallets?.[rep.authorId];
                          const isAuthorSuspended = Boolean(targetWallet?.isSuspended);
                          return (
                            <tr key={rep.id}>
                              <td className="text-xs">
                                <Link
                                  to={`/missoes/${rep.missionId}`}
                                  className="font-bold text-white hover:text-market-green"
                                >
                                  {rep.targetType} · {rep.targetId}
                                </Link>
                                <div className="text-[10px] text-market-text-muted">
                                  Missão: {rep.missionId}
                                </div>
                              </td>
                              <td className="text-xs">
                                <div className="font-semibold text-white">{rep.reporterName}</div>
                                <div className="text-[11px] text-market-text-muted">{rep.reason}</div>
                              </td>
                              <td className="text-xs font-mono-kz">
                                <div>{rep.authorId}</div>
                                {isAuthorSuspended && (
                                  <span className="text-[10px] text-market-red font-bold">
                                    SUSPENSO
                                  </span>
                                )}
                              </td>
                              <td className="text-xs font-bold">{rep.status}</td>
                              <td className="text-right space-x-1.5 whitespace-nowrap">
                                {onModerateMissionReport && (
                                  <>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        onModerateMissionReport(
                                          rep.id,
                                          'HIDE_CONTENT',
                                          'Conteúdo ocultado por moderação'
                                        )
                                      }
                                      className="px-2 py-1 rounded bg-amber-500/20 text-amber-300 text-[11px] font-bold cursor-pointer"
                                    >
                                      Ocultar
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        onModerateMissionReport(
                                          rep.id,
                                          'HIDE_AND_SUSPEND',
                                          'Ocultado e utilizador suspenso'
                                        )
                                      }
                                      className="px-2 py-1 rounded bg-market-red/20 text-market-red text-[11px] font-bold cursor-pointer"
                                    >
                                      Ocultar &amp; Suspender
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        onModerateMissionReport(
                                          rep.id,
                                          'RESTORE_CONTENT',
                                          'Restaurado pela moderação'
                                        )
                                      }
                                      className="px-2 py-1 rounded bg-market-green/15 text-market-green text-[11px] font-bold cursor-pointer"
                                    >
                                      Restaurar
                                    </button>
                                  </>
                                )}
                                {onToggleUserSuspension && rep.authorId && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      onToggleUserSuspension(
                                        rep.authorId,
                                        !isAuthorSuspended,
                                        isAuthorSuspended ? 'Reativado' : 'Suspenso por moderação'
                                      )
                                    }
                                    className="px-2 py-1 rounded bg-market-bg border border-market-border text-[11px] font-bold text-white cursor-pointer"
                                  >
                                    {isAuthorSuspended ? 'Reativar Conta' : 'Suspender Conta'}
                                  </button>
                                )}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              <div className="market-card overflow-hidden">
                <div className="px-5 py-4 border-b border-market-border">
                  <h2 className="text-sm font-bold text-white">
                    Registo Imutável de Auditoria ({state.auditLogs.length})
                  </h2>
                </div>
                <div className="overflow-x-auto">
                  <table className="market-table">
                    <thead>
                      <tr>
                        <th>Ator / Perfil</th>
                        <th>Ação</th>
                        <th>Alvo</th>
                        <th>Detalhes</th>
                        <th className="text-right">Hora</th>
                      </tr>
                    </thead>
                    <tbody>
                      {state.auditLogs.slice(0, 40).map((log) => (
                        <tr key={log.id}>
                          <td>
                            <div className="text-xs font-bold text-white">{log.actorId}</div>
                            <div className="text-[10px] text-market-green">{log.actorRole}</div>
                          </td>
                          <td className="font-mono-kz text-xs font-bold">{log.action}</td>
                          <td className="font-mono-kz text-xs text-market-text-muted">
                            {log.targetId}
                          </td>
                          <td className="text-xs text-market-text-muted max-w-md">
                            {log.details}
                          </td>
                          <td className="text-right text-[11px] text-market-text-muted tabular-nums">
                            {new Date(log.timestamp).toLocaleTimeString('pt-AO')}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              <div className="market-card overflow-hidden">
                <div className="px-5 py-4 border-b border-market-border">
                  <h2 className="text-sm font-bold text-white">
                    Últimos Lançamentos do Livro Razão ({state.ledgerEntries.length})
                  </h2>
                </div>
                <div className="overflow-x-auto">
                  <table className="market-table">
                    <thead>
                      <tr>
                        <th>Referência</th>
                        <th>Débito</th>
                        <th>Crédito</th>
                        <th className="text-right">Montante</th>
                        <th>Descrição</th>
                      </tr>
                    </thead>
                    <tbody>
                      {state.ledgerEntries.slice(0, 30).map((le) => (
                        <tr key={le.id}>
                          <td className="font-mono-kz text-[11px] text-market-text-muted">
                            {le.referenceId}
                          </td>
                          <td className="font-mono-kz text-xs text-market-red">{le.debitAccount}</td>
                          <td className="font-mono-kz text-xs text-market-green">
                            {le.creditAccount}
                          </td>
                          <td className="text-right font-mono-kz font-bold text-white tabular-nums">
                            {formatKz(le.amountKz)}
                          </td>
                          <td className="text-xs text-market-text-muted">{le.description}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
