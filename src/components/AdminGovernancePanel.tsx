import React, { useState, useMemo } from 'react';
import {
  CheckCircle2,
  Coins,
  FileCheck2,
  Percent,
  Search,
  ShieldAlert,
  ShieldCheck,
  Users,
} from 'lucide-react';
import {
  FeeChangeHistoryEntry,
  LiquidityProviderProfile,
  MarketCreatorProfile,
  PlatformFeeConfig,
  PredictionMarket,
  ProgramApplicationStatus,
  ProgramPayout,
  UserRole,
} from '../types/blochen';
import { formatKz } from '../domain/ammEngine';

type GovernanceSubTab = 'lps' | 'creators_markets' | 'payouts' | 'fees';

interface AdminGovernancePanelProps {
  currentUserId: string;
  userRole: UserRole;
  liquidityProviders: LiquidityProviderProfile[];
  marketCreators: MarketCreatorProfile[];
  markets: PredictionMarket[];
  programPayouts: ProgramPayout[];
  feeConfig: PlatformFeeConfig;
  feeChangeHistory: FeeChangeHistoryEntry[];
  onUpdateLpStatus: (id: string, status: ProgramApplicationStatus, reason: string) => Promise<boolean>;
  onUpdateLpLimits: (
    id: string,
    payload: { maxMarketExposureKz: number; maxCommittedCapitalKz: number; allowedMarketIds?: 'ALL' | string[] }
  ) => Promise<boolean>;
  onGrantLpIncentive: (id: string, amountKz: number, reason: string) => Promise<boolean>;
  onUpdateCreatorStatus: (id: string, status: ProgramApplicationStatus, reason: string) => Promise<boolean>;
  onUpdateCreatorCommission: (
    id: string,
    payload: { commissionRate?: number; commissionSuspended?: boolean; reason?: string; evidence?: string }
  ) => Promise<boolean>;
  onReviewCreatorMarket: (
    marketId: string,
    payload: {
      decision?: 'APPROVE' | 'REJECT';
      reason?: string;
      evidence?: string;
      creatorCommissionRate?: number;
      creatorCommissionSuspended?: boolean;
    }
  ) => Promise<boolean>;
  onVerifyPayout: (id: string) => Promise<boolean>;
  onApprovePayout: (id: string) => Promise<boolean>;
  onSettlePayout: (id: string, receiptNote?: string) => Promise<boolean>;
  onRejectPayout: (id: string, reason: string) => Promise<boolean>;
  onUpdateFees: (payload: Partial<PlatformFeeConfig> & { reason: string; scope: string }) => Promise<boolean>;
}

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

export const AdminGovernancePanel: React.FC<AdminGovernancePanelProps> = ({
  currentUserId,
  userRole,
  liquidityProviders,
  marketCreators,
  markets,
  programPayouts,
  feeConfig,
  feeChangeHistory,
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
}) => {
  const [subTab, setSubTab] = useState<GovernanceSubTab>('lps');
  const [actionReason, setActionReason] = useState('Validação operacional conforme critérios MarketPay.');
  const [actionEvidence, setActionEvidence] = useState('Registo de auditoria interna #AUD-2026');

  const [limitMarketExp, setLimitMarketExp] = useState(String(feeConfig.defaultLpMarketExposureKz));
  const [limitCommitted, setLimitCommitted] = useState(String(feeConfig.defaultLpCommittedLimitKz));
  const [incentiveKz, setIncentiveKz] = useState('1000');

  const [customRatePct, setCustomRatePct] = useState('25');

  const [payoutSearch, setPayoutSearch] = useState('');
  const [payoutStatusFilter, setPayoutStatusFilter] = useState<string>('ALL');
  const [payoutCategoryFilter, setPayoutCategoryFilter] = useState<string>('ALL');
  const [payoutDateFilter, setPayoutDateFilter] = useState<string>('');
  const [selectedReceiptPayout, setSelectedReceiptPayout] = useState<ProgramPayout | null>(null);

  const [tradingPct, setTradingPct] = useState(String((feeConfig.tradingFeeRate * 100).toFixed(2)));
  const [earlySellPct, setEarlySellPct] = useState(String((feeConfig.earlySellFeeRate * 100).toFixed(2)));
  const [lpFeePct, setLpFeePct] = useState(String((feeConfig.lpFeeRate * 100).toFixed(2)));
  const [creatorCommPct, setCreatorCommPct] = useState(
    String((feeConfig.defaultCreatorCommissionRate * 100).toFixed(1))
  );
  const [incentiveBudgetKz, setIncentiveBudgetKz] = useState(String(feeConfig.incentiveBudgetKz));
  const [minWithdrawKz, setMinWithdrawKz] = useState(String(feeConfig.minWithdrawalKz));
  const [maxWithdrawKz, setMaxWithdrawKz] = useState(String(feeConfig.maxWithdrawalKz));
  const [dualThresholdKz, setDualThresholdKz] = useState(String(feeConfig.dualApprovalThresholdKz));
  const [minLpCapKz, setMinLpCapKz] = useState(String(feeConfig.minLpCapitalKz));
  const [feeReason, setFeeReason] = useState('');
  const [feeScope, setFeeScope] = useState('Todos os mercados (Prospectivo)');

  const isMaster = userRole === UserRole.MASTER_ADMIN;
  const isOperational = userRole === UserRole.OPERATIONAL_ADMIN;
  const isFinance = userRole === UserRole.FINANCE_VERIFIER;
  const isMarketMgr = userRole === UserRole.MARKET_MANAGER;
  const isRiskMgr = userRole === UserRole.RISK_MANAGER;
  const hasAnyGovernanceAccess =
    isMaster || isOperational || isFinance || isMarketMgr || isRiskMgr;

  const creatorMarkets = useMemo(
    () => markets.filter((m) => m.isCreatorSubmitted),
    [markets]
  );

  const filteredPayouts = useMemo(() => {
    return programPayouts.filter((p) => {
      if (payoutStatusFilter !== 'ALL' && p.status !== payoutStatusFilter) return false;
      if (payoutCategoryFilter !== 'ALL' && p.category !== payoutCategoryFilter) return false;
      if (payoutDateFilter) {
        const d = new Date(p.createdAt).toISOString().slice(0, 10);
        if (d !== payoutDateFilter) return false;
      }
      if (payoutSearch.trim()) {
        const q = payoutSearch.toLowerCase();
        const match =
          p.beneficiaryName.toLowerCase().includes(q) ||
          p.referenceCode.toLowerCase().includes(q) ||
          (p.firstApproverId ?? '').toLowerCase().includes(q);
        if (!match) return false;
      }
      return true;
    });
  }, [programPayouts, payoutStatusFilter, payoutCategoryFilter, payoutDateFilter, payoutSearch]);

  if (!hasAnyGovernanceAccess) {
    return (
      <div className="market-card p-6 text-center space-y-2">
        <ShieldAlert className="w-8 h-8 text-amber-400 mx-auto" />
        <h3 className="text-base font-bold text-white">
          Gestão de Liquidez e Criadores (Acesso Administrativo)
        </h3>
        <p className="text-xs text-market-text-muted">
          O seu perfil atual (<span className="font-mono-kz text-white">{userRole}</span>) não
          possui permissões administrativas. Altere o perfil RBAC de teste SANDBOX para{' '}
          <strong className="text-white">MASTER_ADMIN</strong>,{' '}
          <strong className="text-white">OPERATIONAL_ADMIN</strong> ou{' '}
          <strong className="text-white">FINANCE_VERIFIER</strong>.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Header + Subtabs */}
      <div className="market-card p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-base sm:text-lg font-bold text-white flex items-center gap-2">
              <ShieldCheck className="w-5 h-5 text-market-green" />
              <span>Gestão de Liquidez e Criadores</span>
            </h2>
            <p className="text-xs text-market-text-muted mt-0.5">
              Controlo administrativo integrado ao painel de Perfil · Função ativa:{' '}
              <span className="font-mono-kz text-sky-400 font-semibold">{userRole}</span>
            </p>
          </div>
          <div className="text-xs font-mono-kz text-market-text-muted">
            Orçamento Incentivos:{' '}
            <strong className="text-market-green">
              {formatKz(Math.max(0, feeConfig.incentiveBudgetKz - feeConfig.incentiveSpentKz))}
            </strong>{' '}
            / {formatKz(feeConfig.incentiveBudgetKz)}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 border-t border-market-border pt-3">
          {(
            [
              { id: 'lps' as GovernanceSubTab, label: `Fornecedores (${liquidityProviders.length})`, icon: Users },
              {
                id: 'creators_markets' as GovernanceSubTab,
                label: `Criadores (${marketCreators.length}) & Mercados (${creatorMarkets.length})`,
                icon: FileCheck2,
              },
              { id: 'payouts' as GovernanceSubTab, label: `Pagamentos (${programPayouts.length})`, icon: Coins },
              { id: 'fees' as GovernanceSubTab, label: 'Taxas, Limites & Histórico', icon: Percent },
            ] as const
          ).map((t) => {
            const Icon = t.icon;
            const active = subTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setSubTab(t.id)}
                className={`h-9 px-3 rounded-lg border text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-market-green border-market-green text-market-bg font-bold'
                    : 'bg-market-bg border-market-border text-market-text-muted hover:text-white'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{t.label}</span>
              </button>
            );
          })}
        </div>

        {/* Shared Admin Reason / Evidence Bar */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs pt-1">
          <div>
            <label className="block text-[11px] font-semibold text-market-text-muted mb-1">
              Motivo Administrativo (Aprovação / Rejeição / Suspensão)
            </label>
            <input
              value={actionReason}
              onChange={(e) => setActionReason(e.target.value)}
              className="market-input h-9 py-1.5"
            />
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-market-text-muted mb-1">
              Evidência / Referência de Auditoria
            </label>
            <input
              value={actionEvidence}
              onChange={(e) => setActionEvidence(e.target.value)}
              className="market-input h-9 py-1.5 font-mono-kz"
            />
          </div>
        </div>
      </div>

      {/* Subtab 1: Liquidity Providers Management */}
      {subTab === 'lps' && (
        <div className="market-card p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <h3 className="text-sm font-bold text-white">
              Fornecedores de Liquidez Registados
            </h3>
            <div className="flex flex-wrap items-center gap-2 text-xs font-mono-kz">
              <label className="text-market-text-muted">Exp. Mercado:</label>
              <input
                type="number"
                value={limitMarketExp}
                onChange={(e) => setLimitMarketExp(e.target.value)}
                className="w-24 h-8 px-2 rounded bg-market-bg border border-market-border text-white focus:outline-none focus:border-market-green"
              />
              <label className="text-market-text-muted">Cap. Comp.:</label>
              <input
                type="number"
                value={limitCommitted}
                onChange={(e) => setLimitCommitted(e.target.value)}
                className="w-24 h-8 px-2 rounded bg-market-bg border border-market-border text-white focus:outline-none focus:border-market-green"
              />
              <label className="text-market-text-muted">Incentivo:</label>
              <input
                type="number"
                value={incentiveKz}
                onChange={(e) => setIncentiveKz(e.target.value)}
                className="w-20 h-8 px-2 rounded bg-market-bg border border-market-border text-white focus:outline-none focus:border-market-green"
              />
            </div>
          </div>

          {liquidityProviders.length === 0 ? (
            <p className="text-xs text-market-text-muted py-4 text-center">
              Sem fornecedores de liquidez registados. Um utilizador pode aderir no separador
              "Fornecedor LP".
            </p>
          ) : (
            <div className="space-y-3">
              {liquidityProviders.map((lp) => {
                const lpOrdersCount = markets.reduce(
                  (s, m) =>
                    s +
                    m.orderBook.filter(
                      (o) =>
                        o.userId === lp.userId && o.accountScope === 'LP' && o.remainingQty > 0
                    ).length,
                  0
                );
                return (
                  <div
                    key={lp.id}
                    className="rounded-xl bg-market-bg border border-market-border p-4 space-y-3 text-xs"
                  >
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="font-bold text-white text-sm">{lp.legalName}</span>
                          <span className="font-mono-kz text-[11px] text-market-text-muted">
                            {lp.entityType} · {lp.taxIdOrBi} · {lp.status}
                          </span>
                        </div>
                        <p className="text-[11px] text-market-text-muted mt-0.5">
                          {lp.contactEmail} · {lp.contactPhone} · Destino:{' '}
                          {lp.bankDestinationMasked}
                        </p>
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {(isMaster || isOperational) && (
                          <>
                            <button
                              type="button"
                              onClick={() => onUpdateLpStatus(lp.id, 'APPROVED', actionReason)}
                              className="h-8 px-2.5 rounded bg-market-green hover:bg-market-green-hover text-market-bg font-bold"
                            >
                              {lp.status === 'SUSPENDED' ? 'Reativar' : 'Aprovar'}
                            </button>
                            <button
                              type="button"
                              onClick={() => onUpdateLpStatus(lp.id, 'UNDER_REVIEW', actionReason)}
                              className="h-8 px-2.5 rounded bg-sky-500/15 text-sky-400 font-semibold"
                            >
                              Analisar
                            </button>
                            <button
                              type="button"
                              onClick={() => onUpdateLpStatus(lp.id, 'SUSPENDED', actionReason)}
                              className="h-8 px-2.5 rounded bg-amber-500/15 text-amber-400 font-semibold"
                            >
                              Suspender
                            </button>
                            <button
                              type="button"
                              onClick={() => onUpdateLpStatus(lp.id, 'REJECTED', actionReason)}
                              className="h-8 px-2.5 rounded bg-market-red/15 text-market-red font-semibold"
                            >
                              Rejeitar
                            </button>
                          </>
                        )}
                        {(isMaster || isRiskMgr || isOperational) && (
                          <button
                            type="button"
                            onClick={() =>
                              onUpdateLpLimits(lp.id, {
                                maxMarketExposureKz:
                                  Number(limitMarketExp) || lp.maxMarketExposureKz,
                                maxCommittedCapitalKz:
                                  Number(limitCommitted) || lp.maxCommittedCapitalKz,
                              })
                            }
                            className="h-8 px-2.5 rounded bg-market-card border border-market-border hover:bg-market-card-lighter text-white font-semibold"
                          >
                            Aplicar Limites
                          </button>
                        )}
                        {(isMaster || isOperational) && lp.status === 'APPROVED' && (
                          <button
                            type="button"
                            onClick={() =>
                              onGrantLpIncentive(lp.id, Number(incentiveKz) || 0, actionReason)
                            }
                            className="h-8 px-2.5 rounded bg-market-green/15 text-market-green font-semibold"
                          >
                            + Incentivo
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-6 gap-2 pt-2 border-t border-market-border font-mono-kz text-[11px]">
                      <div>
                        <span className="text-market-text-muted block font-sans">
                          Disponibilizado
                        </span>
                        <span className="text-white">{formatKz(lp.totalDepositedKz)}</span>
                      </div>
                      <div>
                        <span className="text-market-text-muted block font-sans">Disponível</span>
                        <span className="text-market-green">{formatKz(lp.availableCapitalKz)}</span>
                      </div>
                      <div>
                        <span className="text-market-text-muted block font-sans">
                          Ordens ({lpOrdersCount}) / Pos.
                        </span>
                        <span className="text-amber-400">
                          {formatKz(lp.reservedCapitalKz)} / {formatKz(lp.inPositionsKz)}
                        </span>
                      </div>
                      <div>
                        <span className="text-market-text-muted block font-sans">
                          Lucro / Prej. Real.
                        </span>
                        <span className="text-white">
                          +{formatKz(lp.realizedProfitKz)} / -{formatKz(lp.realizedLossKz)}
                        </span>
                      </div>
                      <div>
                        <span className="text-market-text-muted block font-sans">
                          Limites (Merc./Total)
                        </span>
                        <span className="text-market-text-main">
                          {formatKz(lp.maxMarketExposureKz)} / {formatKz(lp.maxCommittedCapitalKz)}
                        </span>
                      </div>
                      <div>
                        <span className="text-market-text-muted block font-sans">Incentivos</span>
                        <span className="text-sky-400">{formatKz(lp.incentivesEarnedKz)}</span>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Subtab 2: Creators & Submitted Markets Management */}
      {subTab === 'creators_markets' && (
        <div className="space-y-4">
          <div className="market-card p-5 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-white">
                Criadores de Mercados ({marketCreators.length})
              </h3>
              <div className="flex items-center gap-2 text-xs font-mono-kz">
                <span className="text-market-text-muted">Comissão personalizada (%):</span>
                <input
                  type="number"
                  min={0}
                  max={80}
                  value={customRatePct}
                  onChange={(e) => setCustomRatePct(e.target.value)}
                  className="w-16 h-8 px-2 rounded bg-market-bg border border-market-border text-white focus:outline-none focus:border-market-green"
                />
              </div>
            </div>

            {marketCreators.length === 0 ? (
              <p className="text-xs text-market-text-muted py-3">
                Sem criadores registados ainda.
              </p>
            ) : (
              <div className="space-y-3">
                {marketCreators.map((c) => (
                  <div
                    key={c.id}
                    className="rounded-xl bg-market-bg border border-market-border p-4 space-y-2.5 text-xs"
                  >
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <div>
                        <span className="font-bold text-white text-sm">{c.fullName}</span>
                        <span className="font-mono-kz text-[11px] text-market-text-muted ml-2">
                          {c.status} · Taxa {Math.round(c.commissionRate * 100)}%
                          {c.commissionSuspended ? ' · COMISSÃO SUSPENSA' : ''}
                        </span>
                        <p className="text-[11px] text-market-text-muted mt-0.5">{c.bio}</p>
                      </div>

                      <div className="flex flex-wrap gap-1.5">
                        {(isMaster || isOperational) && (
                          <>
                            <button
                              type="button"
                              onClick={() => onUpdateCreatorStatus(c.id, 'APPROVED', actionReason)}
                              className="h-8 px-2.5 rounded bg-market-green text-market-bg font-bold"
                            >
                              Aprovar
                            </button>
                            <button
                              type="button"
                              onClick={() => onUpdateCreatorStatus(c.id, 'SUSPENDED', actionReason)}
                              className="h-8 px-2.5 rounded bg-amber-500/15 text-amber-400 font-semibold"
                            >
                              Suspender
                            </button>
                            <button
                              type="button"
                              onClick={() => onUpdateCreatorStatus(c.id, 'REJECTED', actionReason)}
                              className="h-8 px-2.5 rounded bg-market-red/15 text-market-red font-semibold"
                            >
                              Rejeitar
                            </button>
                          </>
                        )}
                        {isMaster && (
                          <>
                            <button
                              type="button"
                              onClick={() =>
                                onUpdateCreatorCommission(c.id, {
                                  commissionRate: (Number(customRatePct) || 20) / 100,
                                  reason: actionReason,
                                })
                              }
                              className="h-8 px-2.5 rounded bg-sky-500/15 text-sky-400 font-semibold"
                            >
                              Definir {customRatePct}%
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                onUpdateCreatorCommission(c.id, {
                                  commissionSuspended: !c.commissionSuspended,
                                  reason: actionReason,
                                  evidence: actionEvidence,
                                })
                              }
                              className="h-8 px-2.5 rounded bg-market-card border border-market-border text-market-text-main font-semibold"
                            >
                              {c.commissionSuspended ? 'Retomar Comissão' : 'Suspender Comissão'}
                            </button>
                          </>
                        )}
                      </div>
                    </div>

                    <div className="grid grid-cols-4 gap-2 pt-2 border-t border-market-border font-mono-kz text-[11px]">
                      <div>
                        <span className="text-market-text-muted block font-sans">
                          Taxas Geradas
                        </span>
                        <span className="text-amber-400">{formatKz(c.totalFeesGeneratedKz)}</span>
                      </div>
                      <div>
                        <span className="text-market-text-muted block font-sans">Acumulada</span>
                        <span className="text-white">{formatKz(c.totalCommissionAccruedKz)}</span>
                      </div>
                      <div>
                        <span className="text-market-text-muted block font-sans">Disponível</span>
                        <span className="text-market-green">
                          {formatKz(c.availableCommissionKz)}
                        </span>
                      </div>
                      <div>
                        <span className="text-market-text-muted block font-sans">Paga</span>
                        <span className="text-market-text-main">
                          {formatKz(c.paidCommissionKz)}
                        </span>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="market-card p-5 space-y-3">
            <h3 className="text-sm font-bold text-white">
              Mercados Submetidos por Criadores ({creatorMarkets.length})
            </h3>
            {creatorMarkets.length === 0 ? (
              <p className="text-xs text-market-text-muted">
                Nenhum mercado submetido por criadores ainda.
              </p>
            ) : (
              <div className="space-y-2.5 text-xs">
                {creatorMarkets.map((m) => (
                  <div
                    key={m.id}
                    className="rounded-xl bg-market-bg border border-market-border p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="space-y-1">
                      <div className="flex items-center gap-2">
                        <span className="font-bold text-white">{m.question}</span>
                        <span className="font-mono-kz text-[11px] text-amber-400">{m.status}</span>
                      </div>
                      <p className="text-[11px] text-market-text-muted">
                        Fonte: {m.officialSource} · Encerramento: {m.closingDate} · Comissão:{' '}
                        {Math.round(
                          (m.creatorCommissionRate ?? feeConfig.defaultCreatorCommissionRate) * 100
                        )}
                        %{m.creatorCommissionSuspended ? ' (SUSPENSA)' : ''}
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-1.5 shrink-0">
                      {m.status === 'PENDING_APPROVAL' &&
                        (isMaster || isOperational || isMarketMgr) && (
                          <>
                            <button
                              type="button"
                              onClick={() => onReviewCreatorMarket(m.id, { decision: 'APPROVE' })}
                              className="h-8 px-3 rounded bg-market-green text-market-bg font-bold"
                            >
                              Publicar (OPEN)
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                onReviewCreatorMarket(m.id, {
                                  decision: 'REJECT',
                                  reason: actionReason,
                                })
                              }
                              className="h-8 px-3 rounded bg-market-red/15 text-market-red font-semibold"
                            >
                              Rejeitar
                            </button>
                          </>
                        )}
                      {isMaster && (
                        <>
                          <button
                            type="button"
                            onClick={() =>
                              onReviewCreatorMarket(m.id, {
                                creatorCommissionRate: (Number(customRatePct) || 20) / 100,
                                reason: actionReason,
                              })
                            }
                            className="h-8 px-2.5 rounded bg-sky-500/15 text-sky-400 font-semibold"
                          >
                            Comissão {customRatePct}%
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              onReviewCreatorMarket(m.id, {
                                creatorCommissionSuspended: !m.creatorCommissionSuspended,
                                reason: actionReason,
                                evidence: actionEvidence,
                              })
                            }
                            className="h-8 px-2.5 rounded bg-market-card border border-market-border text-market-text-main font-semibold"
                          >
                            {m.creatorCommissionSuspended ? 'Reativar Com.' : 'Suspender Com.'}
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Subtab 3: Payouts & Dual-Approval Table */}
      {subTab === 'payouts' && (
        <div className="market-card p-5 space-y-4">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-bold text-white">
                Pagamentos & Dupla Aprovação (Limite &gt;{' '}
                {formatKz(feeConfig.dualApprovalThresholdKz)})
              </h3>
              <p className="text-[11px] text-market-text-muted">
                O iniciador não pode aprovar sozinho pagamentos acima do limite. Liquidação final
                requer MASTER_ADMIN ou FINANCE_VERIFIER.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 text-xs">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-market-text-muted absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  value={payoutSearch}
                  onChange={(e) => setPayoutSearch(e.target.value)}
                  placeholder="Beneficiário ou ref..."
                  className="h-8 pl-8 pr-2.5 rounded-lg bg-market-bg border border-market-border text-white focus:outline-none focus:border-market-green"
                />
              </div>
              <select
                value={payoutCategoryFilter}
                onChange={(e) => setPayoutCategoryFilter(e.target.value)}
                className="h-8 px-2.5 rounded-lg bg-market-bg border border-market-border text-white"
              >
                <option value="ALL">Todas Categorias</option>
                <option value="LIQUIDITY_PROVIDER">Fornecedor</option>
                <option value="MARKET_CREATOR">Criador</option>
              </select>
              <select
                value={payoutStatusFilter}
                onChange={(e) => setPayoutStatusFilter(e.target.value)}
                className="h-8 px-2.5 rounded-lg bg-market-bg border border-market-border text-white"
              >
                <option value="ALL">Todos Estados</option>
                <option value="PENDING">Pendente</option>
                <option value="UNDER_VERIFICATION">Em verificação</option>
                <option value="APPROVED">Aprovado</option>
                <option value="PAID">Pago</option>
                <option value="REJECTED">Rejeitado</option>
              </select>
              <input
                type="date"
                value={payoutDateFilter}
                onChange={(e) => setPayoutDateFilter(e.target.value)}
                className="h-8 px-2 rounded-lg bg-market-bg border border-market-border font-mono-kz text-white"
              />
            </div>
          </div>

          {filteredPayouts.length === 0 ? (
            <p className="text-xs text-market-text-muted py-4 text-center">
              Sem pagamentos correspondentes aos filtros atuais.
            </p>
          ) : (
            <div className="market-table-container">
              <table className="market-table text-xs">
                <thead>
                  <tr className="border-b border-market-border text-market-text-muted">
                    <th className="py-2 pr-3 font-semibold">Beneficiário</th>
                    <th className="py-2 px-2 font-semibold">Categoria</th>
                    <th className="py-2 px-2 text-right font-semibold">Valor</th>
                    <th className="py-2 px-2 font-semibold">Método</th>
                    <th className="py-2 px-2 font-semibold">Estado</th>
                    <th className="py-2 px-2 font-semibold">Data</th>
                    <th className="py-2 px-2 font-semibold">Referência</th>
                    <th className="py-2 px-2 font-semibold">Aprovador</th>
                    <th className="py-2 pl-2 text-right font-semibold">Controlo</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-market-border">
                  {filteredPayouts.map((p) => {
                    const awaitingSecond =
                      p.requiresDualApproval && Boolean(p.firstApproverId) && !p.secondApproverId;
                    const isSameAsFirst = p.firstApproverId === currentUserId;
                    return (
                      <tr key={p.id} className="hover:bg-market-card-lighter/40">
                        <td className="py-2.5 pr-3">
                          <div className="font-semibold text-white">{p.beneficiaryName}</div>
                          <div className="font-mono-kz text-[10px] text-market-text-muted">
                            {p.destinationProtected ?? p.destinationMasked}
                          </div>
                        </td>
                        <td className="py-2.5 px-2 text-market-text-main">
                          {p.category === 'LIQUIDITY_PROVIDER' ? 'Fornecedor' : 'Criador'}
                        </td>
                        <td className="py-2.5 px-2 text-right font-mono-kz font-bold text-white whitespace-nowrap">
                          {formatKz(p.amountKz)}
                          {p.requiresDualApproval && (
                            <span className="block text-[10px] text-amber-400 font-normal">
                              Dupla Aprov.
                            </span>
                          )}
                        </td>
                        <td className="py-2.5 px-2 text-market-text-main">{p.methodLabel}</td>
                        <td className="py-2.5 px-2 font-mono-kz text-market-text-main">
                          {PAYOUT_STATUS_LABEL[p.status] ?? p.status}
                          {awaitingSecond && (
                            <span className="block text-[10px] text-amber-400">1/2 aprov.</span>
                          )}
                        </td>
                        <td className="py-2.5 px-2 font-mono-kz text-[11px] text-market-text-muted whitespace-nowrap">
                          {new Date(p.createdAt).toLocaleDateString('pt-AO')}
                        </td>
                        <td className="py-2.5 px-2 font-mono-kz text-market-text-main">
                          {p.referenceCode}
                        </td>
                        <td className="py-2.5 px-2 font-mono-kz text-[11px] text-market-text-main">
                          {p.firstApproverId ? (
                            <>
                              1: {p.firstApproverId}
                              {p.secondApproverId && (
                                <span className="block text-market-green">
                                  2: {p.secondApproverId}
                                </span>
                              )}
                            </>
                          ) : (
                            '—'
                          )}
                        </td>
                        <td className="py-2.5 pl-2 text-right whitespace-nowrap space-x-1.5">
                          {(isMaster || isFinance || isOperational) && p.status === 'PENDING' && (
                            <button
                              type="button"
                              onClick={() => onVerifyPayout(p.id)}
                              className="text-sky-400 hover:underline font-semibold"
                            >
                              Verificar
                            </button>
                          )}
                          {(isMaster || isFinance || isOperational) &&
                            ['PENDING', 'UNDER_VERIFICATION'].includes(p.status) && (
                              <button
                                type="button"
                                disabled={isSameAsFirst}
                                onClick={() => onApprovePayout(p.id)}
                                className="text-market-green hover:underline disabled:opacity-40 font-bold"
                              >
                                {awaitingSecond ? '2.ª Aprov.' : 'Aprovar'}
                              </button>
                            )}
                          {(isMaster || isFinance) && p.status === 'APPROVED' && (
                            <button
                              type="button"
                              onClick={() => onSettlePayout(p.id)}
                              className="px-2 py-1 rounded bg-market-green text-market-bg font-bold"
                            >
                              Liquidar
                            </button>
                          )}
                          {(isMaster || isFinance || isOperational) &&
                            !['PAID', 'REJECTED', 'CANCELLED'].includes(p.status) && (
                              <button
                                type="button"
                                onClick={() => onRejectPayout(p.id, actionReason)}
                                className="text-market-red hover:underline"
                              >
                                Rejeitar
                              </button>
                            )}
                          {(p.receiptCode || p.receiptNote) && (
                            <button
                              type="button"
                              onClick={() => setSelectedReceiptPayout(p)}
                              className="text-market-text-muted hover:text-white underline"
                            >
                              Comprovativo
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

          {selectedReceiptPayout && (
            <div className="rounded-xl bg-market-bg border border-market-green/30 p-3.5 text-xs flex items-center justify-between gap-3">
              <div>
                <div className="font-bold text-market-green flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4" />
                  <span>
                    Comprovativo {selectedReceiptPayout.receiptCode} ·{' '}
                    {selectedReceiptPayout.referenceCode}
                  </span>
                </div>
                <p className="text-market-text-main mt-0.5">{selectedReceiptPayout.receiptNote}</p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedReceiptPayout(null)}
                className="text-market-text-muted hover:text-white"
              >
                Fechar
              </button>
            </div>
          )}
        </div>
      )}

      {/* Subtab 4: Fee Config & Prospective Audit History */}
      {subTab === 'fees' && (
        <div className="space-y-4">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              await onUpdateFees({
                tradingFeeRate: Number(tradingPct) / 100,
                earlySellFeeRate: Number(earlySellPct) / 100,
                lpFeeRate: Number(lpFeePct) / 100,
                defaultCreatorCommissionRate: Number(creatorCommPct) / 100,
                incentiveBudgetKz: Number(incentiveBudgetKz),
                minWithdrawalKz: Number(minWithdrawKz),
                maxWithdrawalKz: Number(maxWithdrawKz),
                dualApprovalThresholdKz: Number(dualThresholdKz),
                minLpCapitalKz: Number(minLpCapKz),
                reason: feeReason,
                scope: feeScope,
              });
              setFeeReason('');
            }}
            className="market-card p-5 space-y-4 text-xs"
          >
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-white">
                  Configuração Prospectiva de Taxas, Comissões e Limites
                </h3>
                <p className="text-market-text-muted">
                  Apenas o <strong className="text-white">MASTER_ADMIN</strong> pode alterar taxas
                  globais. Alterações aplicam-se apenas a operações futuras.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
              <div>
                <label className="block text-market-text-muted mb-1">Taxa Negociação (%)</label>
                <input
                  type="number"
                  step="0.1"
                  value={tradingPct}
                  onChange={(e) => setTradingPct(e.target.value)}
                  disabled={!isMaster}
                  className="market-input h-9 py-1.5 px-2.5 font-mono-kz"
                />
              </div>
              <div>
                <label className="block text-market-text-muted mb-1">Venda Antecipada (%)</label>
                <input
                  type="number"
                  step="0.1"
                  value={earlySellPct}
                  onChange={(e) => setEarlySellPct(e.target.value)}
                  disabled={!isMaster}
                  className="market-input h-9 py-1.5 px-2.5 font-mono-kz"
                />
              </div>
              <div>
                <label className="block text-market-text-muted mb-1">Taxa LP (%)</label>
                <input
                  type="number"
                  step="0.1"
                  value={lpFeePct}
                  onChange={(e) => setLpFeePct(e.target.value)}
                  disabled={!isMaster}
                  className="market-input h-9 py-1.5 px-2.5 font-mono-kz"
                />
              </div>
              <div>
                <label className="block text-market-text-muted mb-1">Comissão Criador (%)</label>
                <input
                  type="number"
                  step="1"
                  value={creatorCommPct}
                  onChange={(e) => setCreatorCommPct(e.target.value)}
                  disabled={!isMaster}
                  className="market-input h-9 py-1.5 px-2.5 font-mono-kz"
                />
              </div>
              <div>
                <label className="block text-market-text-muted mb-1">
                  Orçam. Incentivos (Kz)
                </label>
                <input
                  type="number"
                  value={incentiveBudgetKz}
                  onChange={(e) => setIncentiveBudgetKz(e.target.value)}
                  disabled={!isMaster}
                  className="market-input h-9 py-1.5 px-2.5 font-mono-kz"
                />
              </div>
              <div>
                <label className="block text-market-text-muted mb-1">Lev. Mínimo (Kz)</label>
                <input
                  type="number"
                  value={minWithdrawKz}
                  onChange={(e) => setMinWithdrawKz(e.target.value)}
                  disabled={!isMaster}
                  className="market-input h-9 py-1.5 px-2.5 font-mono-kz"
                />
              </div>
              <div>
                <label className="block text-market-text-muted mb-1">Lev. Máximo (Kz)</label>
                <input
                  type="number"
                  value={maxWithdrawKz}
                  onChange={(e) => setMaxWithdrawKz(e.target.value)}
                  disabled={!isMaster}
                  className="market-input h-9 py-1.5 px-2.5 font-mono-kz"
                />
              </div>
              <div>
                <label className="block text-market-text-muted mb-1">
                  Limite Dupla Aprov. (Kz)
                </label>
                <input
                  type="number"
                  value={dualThresholdKz}
                  onChange={(e) => setDualThresholdKz(e.target.value)}
                  disabled={!isMaster}
                  className="market-input h-9 py-1.5 px-2.5 font-mono-kz"
                />
              </div>
              <div>
                <label className="block text-market-text-muted mb-1">Cap. Mín. LP (Kz)</label>
                <input
                  type="number"
                  value={minLpCapKz}
                  onChange={(e) => setMinLpCapKz(e.target.value)}
                  disabled={!isMaster}
                  className="market-input h-9 py-1.5 px-2.5 font-mono-kz"
                />
              </div>
              <div>
                <label className="block text-market-text-muted mb-1">Mercados Abrangidos</label>
                <input
                  value={feeScope}
                  onChange={(e) => setFeeScope(e.target.value)}
                  disabled={!isMaster}
                  className="market-input h-9 py-1.5 px-2.5"
                />
              </div>
            </div>

            {isMaster && (
              <div className="flex flex-col sm:flex-row gap-2.5">
                <input
                  required
                  value={feeReason}
                  onChange={(e) => setFeeReason(e.target.value)}
                  placeholder="Motivo obrigatório da alteração (ex: Ajuste competitivo SANDBOX)"
                  className="market-input flex-1 h-9 py-1.5"
                />
                <button type="submit" className="market-button-primary h-9 px-4 text-xs">
                  Guardar Alterações Prospectivas
                </button>
              </div>
            )}
          </form>

          <div className="market-card p-5 space-y-3">
            <h3 className="text-sm font-bold text-white">
              Histórico de Alterações de Taxas e Limites ({feeChangeHistory.length})
            </h3>
            {feeChangeHistory.length === 0 ? (
              <p className="text-xs text-market-text-muted">
                Sem alterações registadas até ao momento.
              </p>
            ) : (
              <div className="market-table-container">
                <table className="market-table text-xs">
                  <thead>
                    <tr className="border-b border-market-border text-market-text-muted">
                      <th className="py-2 pr-3 font-semibold">Campo</th>
                      <th className="py-2 px-2 text-right font-semibold">Anterior</th>
                      <th className="py-2 px-2 text-right font-semibold">Novo</th>
                      <th className="py-2 px-2 font-semibold">Admin</th>
                      <th className="py-2 px-2 font-semibold">Motivo & Âmbito</th>
                      <th className="py-2 pl-2 text-right font-semibold">Entrada em Vigor</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-market-border font-mono-kz">
                    {feeChangeHistory.map((h) => (
                      <tr key={h.id} className="hover:bg-market-card-lighter/40">
                        <td className="py-2 pr-3 text-white">{h.field}</td>
                        <td className="py-2 px-2 text-right text-market-text-muted">
                          {h.previousValue}
                        </td>
                        <td className="py-2 px-2 text-right text-market-green font-bold">
                          {h.newValue}
                        </td>
                        <td className="py-2 px-2 text-market-text-main">
                          {h.adminId} ({h.adminRole})
                        </td>
                        <td className="py-2 px-2 font-sans text-market-text-main">
                          {h.reason} <span className="text-market-text-muted">· {h.scope}</span>
                        </td>
                        <td className="py-2 pl-2 text-right text-market-text-muted whitespace-nowrap">
                          {new Date(h.effectiveAt).toLocaleString('pt-AO')}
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
    </div>
  );
};
