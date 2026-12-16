import React, { useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  CheckCircle2,
  Clock,
  FileCheck2,
  LogOut,
  Send,
  XCircle,
  Code2,
  Wallet,
  BookText,
  ArrowRight,
  RotateCcw,
  ShieldCheck,
  ShieldAlert,
  Building2,
} from 'lucide-react';
import {
  AuditLogEntry,
  CATEGORY_META,
  CommissionRecord,
  EnterpriseTreasury,
  FeeChangeHistoryEntry,
  LedgerEntry,
  LiquidityProviderProfile,
  LpEntityType,
  LpOperationLog,
  MarketCreatorProfile,
  MarketPosition,
  MarketSide,
  Mission,
  MissionProof,
  OrderAction,
  PaymentMethod,
  PLATFORM_MODE,
  PlatformFeeConfig,
  PredictionMarket,
  ProgramApplicationStatus,
  ProgramPayout,
  ProofStatus,
  RiskSnapshot,
  SandboxTransfer,
  UserProfile,
  UserRole,
  WalletTransaction,
} from '../types/blochen';
import { formatKz } from '../domain/ammEngine';
import { CategoryEmblem } from './CategoryEmblem';
import { AnimatedKz } from './AnimatedNumber';
import { LiquidityProviderPanel } from './LiquidityProviderPanel';
import { MarketCreatorPanel } from './MarketCreatorPanel';
import { AdminGovernancePanel } from './AdminGovernancePanel';

interface ProfileScreenProps {
  user: UserProfile;
  walletBalanceKz: number;
  reservedBalanceKz: number;
  pendingWithdrawalsKz: number;
  escrowLockedKz: number;
  investedCapitalKz: number;
  platformRevenueKz: number;
  treasury: EnterpriseTreasury;
  risk: RiskSnapshot;
  missions: Mission[];
  markets: PredictionMarket[];
  positions: MarketPosition[];
  proofs: MissionProof[];
  transactions: WalletTransaction[];
  sandboxTransfers: SandboxTransfer[];
  ledgerEntries: LedgerEntry[];
  auditLogs: AuditLogEntry[];
  feeConfig: PlatformFeeConfig;
  feeChangeHistory: FeeChangeHistoryEntry[];
  liquidityProviders: LiquidityProviderProfile[];
  lpOperations: LpOperationLog[];
  marketCreators: MarketCreatorProfile[];
  commissionRecords: CommissionRecord[];
  programPayouts: ProgramPayout[];
  onOpenAuth: () => void;
  onLogout: () => void;
  onSwitchRole: (role: UserRole) => void;
  onAllocateTreasury: (marketId: string, amountKz: number) => void;
  onOpenDeposit: () => void;
  onSimulateProof: (missionId: string) => void;
  onApproveProof: (proofId: string) => void;
  onRejectProof: (proofId: string) => void;
  onAdvanceTransfer: (transferId: string) => void;
  onResetSandbox: () => void;
  onOpenAndroidExporter: () => void;
  onApplyLp: (payload: {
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
  onApplyCreator: (payload: {
    fullName: string;
    taxIdOrBi: string;
    contactPhone: string;
    contactEmail: string;
    bio: string;
    expertise: string;
    termsAccepted: boolean;
  }) => Promise<boolean>;
  onSubmitCreatorMarket: (payload: {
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
  onRequestPayout: (payload: {
    category: 'LIQUIDITY_PROVIDER' | 'MARKET_CREATOR';
    method: PaymentMethod;
    destination: string;
    amountKz: number;
  }) => Promise<boolean>;
  onVerifyPayout: (id: string) => Promise<boolean>;
  onApprovePayout: (id: string) => Promise<boolean>;
  onSettlePayout: (id: string, receiptNote?: string) => Promise<boolean>;
  onRejectPayout: (id: string, reason: string) => Promise<boolean>;
  onCancelPayout: (id: string) => Promise<boolean>;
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
  onUpdateFees: (payload: Partial<PlatformFeeConfig> & { reason: string; scope: string }) => Promise<boolean>;
}

type ProfileTab =
  | 'open'
  | 'approval'
  | 'completed'
  | 'lp'
  | 'creator'
  | 'governance'
  | 'transfers'
  | 'ledger'
  | 'audit';

export const ProfileScreen: React.FC<ProfileScreenProps> = ({
  user,
  walletBalanceKz,
  reservedBalanceKz,
  pendingWithdrawalsKz,
  escrowLockedKz,
  investedCapitalKz,
  platformRevenueKz,
  treasury,
  risk,
  missions,
  markets,
  positions,
  proofs,
  transactions,
  sandboxTransfers,
  ledgerEntries,
  auditLogs,
  feeConfig,
  feeChangeHistory,
  liquidityProviders,
  lpOperations,
  marketCreators,
  commissionRecords,
  programPayouts,
  onOpenAuth,
  onLogout,
  onSwitchRole,
  onAllocateTreasury,
  onOpenDeposit,
  onSimulateProof,
  onApproveProof,
  onRejectProof,
  onAdvanceTransfer,
  onResetSandbox,
  onOpenAndroidExporter,
  onApplyLp,
  onDepositLpCapital,
  onPlaceLpOrder,
  onModifyLpOrder,
  onCancelLpOrder,
  onApplyCreator,
  onSubmitCreatorMarket,
  onRequestPayout,
  onVerifyPayout,
  onApprovePayout,
  onSettlePayout,
  onRejectPayout,
  onCancelPayout,
  onUpdateLpStatus,
  onUpdateLpLimits,
  onGrantLpIncentive,
  onUpdateCreatorStatus,
  onUpdateCreatorCommission,
  onReviewCreatorMarket,
  onUpdateFees,
}) => {
  const [activeSubTab, setActiveSubTab] = useState<ProfileTab>('open');
  const enterpriseMarkets = markets.filter((m) => m.isEnterpriseMarket && m.status === 'OPEN');
  const [allocMarketId, setAllocMarketId] = useState<string>(enterpriseMarkets[0]?.id ?? markets[0]?.id ?? '');
  const [allocAmountInput, setAllocAmountInput] = useState<string>('5000');

  const myLpProfile = liquidityProviders.find((lp) => lp.userId === user.id) ?? null;
  const myCreatorProfile = marketCreators.find((c) => c.userId === user.id) ?? null;
  const myLpOperations = lpOperations.filter((op) => op.lpUserId === user.id);
  const myLpPayouts = programPayouts.filter(
    (p) => p.beneficiaryUserId === user.id && p.category === 'LIQUIDITY_PROVIDER'
  );
  const myCreatorCommissions = commissionRecords.filter((c) => c.creatorUserId === user.id);
  const myCreatorPayouts = programPayouts.filter(
    (p) => p.beneficiaryUserId === user.id && p.category === 'MARKET_CREATOR'
  );
  const myLpOpenOrdersCount = markets.reduce(
    (sum, m) =>
      sum +
      m.orderBook.filter(
        (o) => o.userId === user.id && o.accountScope === 'LP' && o.remainingQty > 0
      ).length,
    0
  );
  const myCreatorMarketsCount = markets.filter(
    (m) => m.isCreatorSubmitted && m.creatorId === user.id
  ).length;
  const pendingGovCount =
    liquidityProviders.filter((lp) => lp.status === 'PENDING' || lp.status === 'UNDER_REVIEW').length +
    marketCreators.filter((c) => c.status === 'PENDING' || c.status === 'UNDER_REVIEW').length +
    markets.filter((m) => m.status === 'PENDING_APPROVAL').length +
    programPayouts.filter((p) => ['PENDING', 'UNDER_VERIFICATION', 'APPROVED'].includes(p.status)).length;

  const userCreatedOpen = missions.filter(
    (m) => m.creatorId === user.id && m.remainingSlots > 0
  );
  const openMissionsForTab =
    userCreatedOpen.length > 0
      ? userCreatedOpen
      : missions.filter((m) => m.remainingSlots > 0).slice(0, 6);

  const pendingProofs = proofs.filter((p) => p.status === ProofStatus.PENDING);
  const completedProofs = proofs.filter((p) => p.status === ProofStatus.APPROVED);
  const totalNetEarnedKz = completedProofs.reduce((acc, p) => acc + p.netPaidKz, 0);

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-6 pb-28 md:pb-16 space-y-6">
      {/* Portfolio Two-Column Header */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.25, ease: [0.16, 1, 0.3, 1] }}
          className="lg:col-span-8 market-card p-5 sm:p-6 flex flex-col justify-between gap-5"
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-center gap-3.5">
              <div className="w-12 h-12 rounded-xl bg-market-green/10 border border-market-green/30 flex items-center justify-center text-lg font-bold text-market-green shrink-0">
                {user.avatarInitials}
              </div>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h1 className="text-lg sm:text-xl font-bold text-white">{user.name}</h1>
                  <span className="text-[11px] font-mono-kz font-semibold text-amber-400">
                    · {PLATFORM_MODE}
                  </span>
                </div>
                <p className="text-xs text-market-text-muted mt-0.5">
                  {user.isLoggedIn ? user.email : 'Sessão local sem login Google'} · {user.location} ·
                  Código:{' '}
                  <span className="font-mono-kz text-white">{user.referralCode}</span>
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={onOpenDeposit}
                className="market-button-primary h-9 px-3 text-xs inline-flex items-center gap-1.5"
              >
                <Wallet className="w-3.5 h-3.5" />
                <span>Depositar / Levantar</span>
              </button>

              <button
                type="button"
                onClick={onOpenAndroidExporter}
                className="market-button-outline h-9 px-3 text-xs inline-flex items-center gap-1.5"
              >
                <Code2 className="w-3.5 h-3.5 text-market-green" />
                <span>Android (.kt)</span>
              </button>

              <button
                type="button"
                onClick={onResetSandbox}
                title="Repor estado inicial SANDBOX"
                className="market-button-outline h-9 px-2.5 text-xs inline-flex items-center gap-1.5"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Reiniciar</span>
              </button>

              {user.isLoggedIn ? (
                <button
                  type="button"
                  onClick={onLogout}
                  className="h-9 px-3 rounded-lg bg-market-red/10 hover:bg-market-red/20 border border-market-red/30 text-xs font-semibold text-market-red inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span>Sair</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={onOpenAuth}
                  className="market-button-outline h-9 px-3.5 text-xs text-white"
                >
                  Entrar com Google
                </button>
              )}
            </div>
          </div>

          {/* Double-Entry 5-Bucket Wallet Reconciliation */}
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-4 pt-4 border-t border-market-border">
            <div>
              <span className="text-[11px] text-market-text-muted block">Disponível</span>
              <AnimatedKz
                value={walletBalanceKz}
                className="text-base sm:text-lg font-bold text-market-green mt-0.5 block"
              />
            </div>
            <div>
              <span className="text-[11px] text-market-text-muted block">Reservado (Ordens)</span>
              <AnimatedKz
                value={reservedBalanceKz}
                className="text-base sm:text-lg font-bold text-amber-400 mt-0.5 block"
              />
            </div>
            <div>
              <span className="text-[11px] text-market-text-muted block">Garantia (Escrow)</span>
              <AnimatedKz
                value={escrowLockedKz}
                className="text-base sm:text-lg font-bold text-sky-400 mt-0.5 block"
              />
            </div>
            <div>
              <span className="text-[11px] text-market-text-muted block">Lev. Pendente</span>
              <AnimatedKz
                value={pendingWithdrawalsKz}
                className="text-base sm:text-lg font-bold text-market-red mt-0.5 block"
              />
            </div>
            <div>
              <span className="text-[11px] text-market-text-muted block">Capital Investido</span>
              <AnimatedKz
                value={investedCapitalKz}
                className="text-base sm:text-lg font-bold text-white mt-0.5 block"
              />
            </div>
          </div>
        </motion.div>

        {/* Right Card: Settlement, Risk & RBAC Summary */}
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.25, delay: 0.04, ease: [0.16, 1, 0.3, 1] }}
          className="lg:col-span-4 market-card p-5 sm:p-6 flex flex-col justify-between gap-4"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-market-text-muted">
              Reconciliação & RBAC ({PLATFORM_MODE})
            </span>
            <span
              className={`text-xs font-mono-kz font-bold inline-flex items-center gap-1 ${
                risk.level >= 5
                  ? 'text-market-red'
                  : risk.level >= 3
                    ? 'text-amber-400'
                    : 'text-market-green'
              }`}
            >
              <ShieldAlert className="w-3.5 h-3.5" />
              Risco {risk.level}/5 · {risk.status}
            </span>
          </div>

          <div className="space-y-2 text-xs font-mono-kz">
            <div className="flex justify-between text-market-text-muted">
              <span>Total Reconciliado Carteira</span>
              <span className="text-white font-bold">
                {formatKz(
                  walletBalanceKz +
                    reservedBalanceKz +
                    escrowLockedKz +
                    pendingWithdrawalsKz
                )}
              </span>
            </div>
            <div className="flex justify-between text-market-text-muted">
              <span>Receita Plataforma (Taxas)</span>
              <span className="text-amber-400 font-bold">{formatKz(platformRevenueKz)}</span>
            </div>
            <div className="flex justify-between text-market-text-muted">
              <span>Ganhos Líquidos Missões</span>
              <span className="text-market-green font-bold">{formatKz(totalNetEarnedKz)}</span>
            </div>
          </div>

          <div className="pt-2 border-t border-market-border space-y-1.5">
            <label className="block text-[11px] font-semibold text-market-text-muted">
              Função RBAC Ativa (Teste SANDBOX)
            </label>
            <select
              value={user.role}
              onChange={(e) => onSwitchRole(e.target.value as UserRole)}
              className="market-input h-9 py-1.5 px-2.5 font-mono-kz text-xs"
            >
              {Object.values(UserRole).map((role) => (
                <option key={role} value={role}>
                  {role}
                </option>
              ))}
            </select>
          </div>
        </motion.div>
      </div>

      {/* Enterprise Treasury & Risk Guard Panel */}
      <div className="market-card p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Building2 className="w-5 h-5 text-market-green shrink-0" />
            <div>
              <h2 className="text-sm sm:text-base font-bold text-white">
                Tesouraria Empresarial & Reserva Protegida Inviolável
              </h2>
              <p className="text-xs text-market-text-muted">
                A reserva de 50.000 Kz nunca pode ser utilizada por AMM, bots ou administradores
                operacionais.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3 text-xs font-mono-kz">
            <span className="text-market-text-muted">
              Total: <strong className="text-white">{formatKz(treasury.totalTreasuryKz)}</strong>
            </span>
            <span aria-hidden="true" className="text-market-border">
              ·
            </span>
            <span className="text-sky-400">
              Alocável: <strong>{formatKz(treasury.maxAllocatableKz)}</strong>
            </span>
            <span aria-hidden="true" className="text-market-border">
              ·
            </span>
            <span className="text-market-green">
              Reserva Protegida: <strong>{formatKz(treasury.protectedReserveKz)}</strong>
            </span>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-center pt-3 border-t border-market-border">
          <div className="md:col-span-6 grid grid-cols-3 gap-3 text-xs font-mono-kz">
            <div>
              <span className="text-[11px] text-market-text-muted block font-sans">Alocado</span>
              <span className="text-white font-bold">
                {formatKz(treasury.allocatedLiquidityKz)} ({risk.treasuryUtilizationPct}%)
              </span>
            </div>
            <div>
              <span className="text-[11px] text-market-text-muted block font-sans">
                Perda Corp. (Máx 5%)
              </span>
              <span className="text-amber-400 font-bold">
                {formatKz(treasury.realizedCorporateLossKz)} ({risk.corporateLossPct}%)
              </span>
            </div>
            <div>
              <span className="text-[11px] text-market-text-muted block font-sans">
                Passivo / Cofre
              </span>
              <span className="text-market-green font-bold">
                {formatKz(risk.coveredEscrowKz)}
              </span>
            </div>
          </div>

          <div className="md:col-span-6 flex flex-wrap sm:flex-nowrap items-center gap-2">
            <select
              value={allocMarketId}
              onChange={(e) => setAllocMarketId(e.target.value)}
              className="flex-1 min-w-[160px] h-9 px-2.5 rounded-lg bg-market-bg border border-market-border text-xs text-white focus:outline-none focus:border-market-green"
            >
              {markets.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.isEnterpriseMarket ? '[Empresa] ' : '[Utilizador] '}
                  {m.question.slice(0, 42)}
                </option>
              ))}
            </select>
            <input
              type="number"
              min={100}
              step={1000}
              value={allocAmountInput}
              onChange={(e) => setAllocAmountInput(e.target.value)}
              className="w-24 h-9 px-2.5 rounded-lg bg-market-bg border border-market-border font-mono-kz text-xs text-white focus:outline-none focus:border-market-green"
            />
            <button
              type="button"
              onClick={() =>
                onAllocateTreasury(
                  allocMarketId,
                  Math.max(100, Math.round(Number(allocAmountInput) || 0))
                )
              }
              className="market-button-primary h-9 px-3 text-xs"
            >
              Alocar Liquidez
            </button>
          </div>
        </div>
      </div>

      {/* CASSOMASLIME Underline Tabs */}
      <div className="border-b border-market-border flex items-center gap-1 overflow-x-auto no-scrollbar">
        {(
          [
            { id: 'open' as ProfileTab, label: 'Em Aberto', count: openMissionsForTab.length },
            { id: 'approval' as ProfileTab, label: 'Em Aprovação', count: pendingProofs.length },
            { id: 'completed' as ProfileTab, label: 'Concluídas', count: completedProofs.length },
            { id: 'lp' as ProfileTab, label: 'Fornecedor LP', count: myLpOpenOrdersCount },
            { id: 'creator' as ProfileTab, label: 'Criador', count: myCreatorMarketsCount },
            { id: 'governance' as ProfileTab, label: 'Gestão LP & Criadores', count: pendingGovCount },
            { id: 'transfers' as ProfileTab, label: 'Movimentos SANDBOX', count: sandboxTransfers.length },
            { id: 'ledger' as ProfileTab, label: 'Livro-Razão (Kz)', count: ledgerEntries.length },
            { id: 'audit' as ProfileTab, label: 'Registos de Auditoria', count: auditLogs.length },
          ] as const
        ).map((tab) => {
          const active = activeSubTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveSubTab(tab.id)}
              className={`relative px-3.5 py-3 text-xs sm:text-sm font-semibold whitespace-nowrap border-b-2 transition-colors flex items-center gap-1.5 ${
                active
                  ? 'text-white border-market-green'
                  : 'text-market-text-muted border-transparent hover:text-white'
              }`}
            >
              <span>{tab.label}</span>
              <span className="font-mono-kz text-xs text-market-text-muted">({tab.count})</span>
            </button>
          );
        })}
      </div>

      {/* Tab Content */}
      <AnimatePresence mode="wait">
        {activeSubTab === 'open' && (
          <motion.div
            key="open-tab"
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.18 }}
            className="space-y-3"
          >
            <div className="text-xs text-market-text-muted">
              {userCreatedOpen.length > 0
                ? 'Missões criadas por si com vagas restantes'
                : 'Missões abertas disponíveis para simular envio de prova'}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {openMissionsForTab.map((m) => {
                const meta = CATEGORY_META[m.category];
                return (
                  <div
                    key={m.id}
                    className="market-card p-4 flex flex-col justify-between gap-4 hover:border-market-text-muted/30"
                  >
                    <div className="flex items-start gap-3">
                      <CategoryEmblem category={m.category} size={40} />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5 text-[11px] text-market-text-muted">
                          <span style={{ color: meta.accentHex }}>Aberto</span>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono-kz">
                            {m.remainingSlots}/{m.totalSlots} vagas
                          </span>
                        </div>
                        <h3 className="text-sm sm:text-base font-bold text-white mt-0.5 leading-snug">
                          {m.title}
                        </h3>
                      </div>
                    </div>

                    <div className="flex items-center justify-between gap-3 pt-3 border-t border-market-border">
                      <span className="font-mono-kz text-sm font-bold text-white">
                        {formatKz(m.rewardPerSlotKz)}
                      </span>

                      <button
                        type="button"
                        onClick={() => {
                          onSimulateProof(m.id);
                          setActiveSubTab('approval');
                        }}
                        className="h-9 px-3.5 rounded-lg bg-market-green/10 hover:bg-market-green text-market-green hover:text-market-bg border border-market-green/30 text-xs font-bold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
                      >
                        <Send className="w-3.5 h-3.5" />
                        <span>Simular Envio de Prova</span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </motion.div>
        )}

        {activeSubTab === 'approval' && (
          <motion.div
            key="approval-tab"
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.18 }}
            className="space-y-3"
          >
            {pendingProofs.length === 0 ? (
              <div className="market-card p-8 text-center space-y-2">
                <Clock className="w-8 h-8 text-market-text-muted mx-auto" />
                <p className="text-sm font-semibold text-white">
                  Sem provas pendentes de aprovação.
                </p>
                <p className="text-xs text-market-text-muted">
                  Envie uma prova em qualquer missão ou use "Simular Envio de Prova" na aba Em
                  Aberto.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {pendingProofs.map((proof) => {
                  const net95 = Math.round(proof.grossAmountKz * 0.95);
                  const fee5 = proof.grossAmountKz - net95;
                  return (
                    <div key={proof.id} className="market-card p-4 space-y-4">
                      <div className="space-y-1">
                        <div className="flex items-center justify-between text-xs">
                          <span className="text-amber-400 font-semibold">Em Aprovação</span>
                          <span className="font-mono-kz text-market-text-muted">
                            {proof.participantName}
                          </span>
                        </div>
                        <h3 className="text-sm sm:text-base font-bold text-white">
                          {proof.missionTitle}
                        </h3>
                        <p className="text-xs text-market-text-main bg-market-bg rounded-lg p-3 border border-market-border mt-2">
                          {proof.evidenceSummary}
                        </p>
                      </div>

                      <div className="text-xs space-y-1 font-mono-kz bg-market-bg rounded-lg p-3 border border-market-border">
                        <div className="flex justify-between text-market-text-muted">
                          <span>Valor Bruto (100%)</span>
                          <span className="text-white">{formatKz(proof.grossAmountKz)}</span>
                        </div>
                        <div className="flex justify-between text-market-text-muted">
                          <span>Taxa Plataforma (5%)</span>
                          <span className="text-amber-400">-{formatKz(fee5)}</span>
                        </div>
                        <div className="flex justify-between text-market-green font-bold pt-1 border-t border-market-border">
                          <span>Líquido para Vencedor (95%)</span>
                          <span>{formatKz(net95)}</span>
                        </div>
                      </div>

                      <div className="grid grid-cols-2 gap-2.5">
                        <button
                          type="button"
                          onClick={() => onRejectProof(proof.id)}
                          className="h-10 rounded-lg bg-market-red/10 hover:bg-market-red border border-market-red/30 text-market-red hover:text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-colors"
                        >
                          <XCircle className="w-4 h-4" />
                          <span>Rejeitar</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => {
                            onApproveProof(proof.id);
                            setActiveSubTab('completed');
                          }}
                          className="market-button-primary h-10 text-xs inline-flex items-center justify-center gap-1.5"
                        >
                          <CheckCircle2 className="w-4 h-4" />
                          <span>Aprovar · 95%</span>
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </motion.div>
        )}

        {activeSubTab === 'completed' && (
          <motion.div
            key="completed-tab"
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.18 }}
            className="space-y-3"
          >
            {completedProofs.length === 0 ? (
              <div className="market-card p-8 text-center space-y-2">
                <FileCheck2 className="w-8 h-8 text-market-text-muted mx-auto" />
                <p className="text-sm font-semibold text-white">
                  Nenhuma missão concluída ainda.
                </p>
              </div>
            ) : (
              <div className="market-card divide-y divide-market-border">
                {completedProofs.map((item) => (
                  <div
                    key={item.id}
                    className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="space-y-1">
                      <div className="flex items-center gap-2 text-xs">
                        <span className="text-market-green font-semibold">Concluído</span>
                        <span aria-hidden="true" className="text-market-border">
                          ·
                        </span>
                        <span className="text-market-text-muted">{item.participantName}</span>
                      </div>
                      <h4 className="text-sm font-bold text-white">{item.missionTitle}</h4>
                    </div>

                    <div className="grid grid-cols-3 gap-4 sm:text-right font-mono-kz text-xs shrink-0">
                      <div>
                        <span className="text-market-text-muted block text-[10px]">
                          Bruto (100%)
                        </span>
                        <span className="text-white font-semibold">
                          {formatKz(item.grossAmountKz)}
                        </span>
                      </div>
                      <div>
                        <span className="text-market-text-muted block text-[10px]">Taxa (5%)</span>
                        <span className="text-amber-400 font-semibold">
                          -{formatKz(item.feeRetainedKz)}
                        </span>
                      </div>
                      <div>
                        <span className="text-market-text-muted block text-[10px]">
                          Líquido (95%)
                        </span>
                        <span className="text-market-green font-bold">
                          {formatKz(item.netPaidKz)}
                        </span>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </motion.div>
        )}

        {activeSubTab === 'transfers' && (
          <motion.div
            key="transfers-tab"
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.18 }}
            className="space-y-4"
          >
            <div className="market-card p-5 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-sm font-bold text-white">
                  Depósitos e Levantamentos (SANDBOX)
                </span>
                <button
                  type="button"
                  onClick={onOpenDeposit}
                  className="market-button-primary h-8 px-3 text-xs"
                >
                  Novo Movimento
                </button>
              </div>

              {sandboxTransfers.length === 0 ? (
                <p className="text-xs text-market-text-muted py-4 text-center">
                  Sem movimentos SANDBOX pendentes. Abra "Depositar / Levantar" para testar
                  Multicaixa Express, Referência, IBAN, Unitel Money, Afrimoney, Kwik ou PayPay.
                </p>
              ) : (
                <div className="divide-y divide-market-border">
                  {sandboxTransfers.map((trf) => (
                    <div
                      key={trf.id}
                      className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
                    >
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="font-mono-kz font-bold text-white">
                            {trf.referenceCode}
                          </span>
                          <span className="text-market-text-muted">·</span>
                          <span className="text-market-text-main">{trf.methodLabel}</span>
                          {trf.destination && (
                            <span className="font-mono-kz text-market-text-muted">
                              → {trf.destination}
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] text-market-text-muted mt-0.5 font-mono-kz">
                          {trf.kind === 'DEPOSIT' ? 'Depósito' : 'Levantamento'} · Bruto{' '}
                          {formatKz(trf.grossAmountKz)} · Taxa {formatKz(trf.feeKz)} · Líquido{' '}
                          <strong className="text-white">{formatKz(trf.netAmountKz)}</strong>
                        </p>
                      </div>

                      <div className="flex items-center gap-2">
                        <span
                          className={`text-[11px] font-bold ${
                            trf.status === 'CONFIRMED'
                              ? 'text-market-green'
                              : trf.status === 'PROCESSING'
                                ? 'text-sky-400'
                                : 'text-amber-400'
                          }`}
                        >
                          {trf.status === 'CONFIRMED'
                            ? 'Confirmado'
                            : trf.status === 'PROCESSING'
                              ? 'Em Processamento'
                              : 'Pendente Validação'}
                        </span>
                        {trf.status !== 'CONFIRMED' && (
                          <button
                            type="button"
                            onClick={() => onAdvanceTransfer(trf.id)}
                            className="h-8 px-2.5 rounded-lg bg-market-green/10 hover:bg-market-green text-market-green hover:text-market-bg border border-market-green/30 text-[11px] font-bold inline-flex items-center gap-1 transition-colors"
                          >
                            <span>
                              {trf.status === 'PENDING_VALIDATION' ? 'Validar' : 'Confirmar'}
                            </span>
                            <ArrowRight className="w-3 h-3" />
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </motion.div>
        )}

        {activeSubTab === 'ledger' && (
          <motion.div
            key="ledger-tab"
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.18 }}
            className="market-card p-5 space-y-3"
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-sm font-bold text-white">
                <BookText className="w-4 h-4 text-market-green" />
                <span>Livro Contabilístico de Dupla Entrada (Imutável em Kz)</span>
              </div>
              <span className="text-[11px] font-mono-kz text-market-text-muted">
                Sem arredondamentos flutuantes
              </span>
            </div>

            <div className="market-table-container">
              <table className="market-table text-xs">
                <thead>
                  <tr className="border-b border-market-border text-market-text-muted">
                    <th className="py-2.5 pr-3 font-semibold">Conta Débito</th>
                    <th className="py-2.5 px-3 font-semibold">Conta Crédito</th>
                    <th className="py-2.5 px-3 font-semibold">Descrição</th>
                    <th className="py-2.5 pl-3 text-right font-semibold">Montante</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-market-border">
                  {ledgerEntries.map((entry) => (
                    <tr key={entry.id} className="hover:bg-market-card-lighter/40">
                      <td className="py-2.5 pr-3 font-mono-kz text-market-red whitespace-nowrap">
                        {entry.debitAccount}
                      </td>
                      <td className="py-2.5 px-3 font-mono-kz text-market-green whitespace-nowrap">
                        {entry.creditAccount}
                      </td>
                      <td className="py-2.5 px-3 text-market-text-main">{entry.description}</td>
                      <td className="py-2.5 pl-3 text-right font-mono-kz font-bold text-white whitespace-nowrap">
                        {formatKz(entry.amountKz)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </motion.div>
        )}

        {activeSubTab === 'lp' && (
          <motion.div
            key="lp-tab"
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.18 }}
          >
            <LiquidityProviderPanel
              currentUserId={user.id}
              isLoggedIn={user.isLoggedIn}
              userEmail={user.email}
              userName={user.name}
              walletBalanceKz={walletBalanceKz}
              profile={myLpProfile}
              markets={markets}
              positions={positions}
              operations={myLpOperations}
              payouts={myLpPayouts}
              feeConfig={feeConfig}
              onApplyLp={onApplyLp}
              onDepositLpCapital={onDepositLpCapital}
              onPlaceLpOrder={onPlaceLpOrder}
              onModifyLpOrder={onModifyLpOrder}
              onCancelLpOrder={onCancelLpOrder}
              onRequestPayout={onRequestPayout}
              onCancelPayout={onCancelPayout}
            />
          </motion.div>
        )}

        {activeSubTab === 'creator' && (
          <motion.div
            key="creator-tab"
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.18 }}
          >
            <MarketCreatorPanel
              currentUserId={user.id}
              isLoggedIn={user.isLoggedIn}
              userEmail={user.email}
              userName={user.name}
              profile={myCreatorProfile}
              markets={markets}
              positions={positions}
              commissions={myCreatorCommissions}
              payouts={myCreatorPayouts}
              feeConfig={feeConfig}
              onApplyCreator={onApplyCreator}
              onSubmitCreatorMarket={onSubmitCreatorMarket}
              onToggleMarketLpAuth={async () => false}
              onRequestPayout={onRequestPayout}
              onCancelPayout={onCancelPayout}
            />
          </motion.div>
        )}

        {activeSubTab === 'governance' && (
          <motion.div
            key="governance-tab"
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.18 }}
          >
            <AdminGovernancePanel
              currentUserId={user.id}
              userRole={user.role}
              liquidityProviders={liquidityProviders}
              marketCreators={marketCreators}
              markets={markets}
              programPayouts={programPayouts}
              feeConfig={feeConfig}
              feeChangeHistory={feeChangeHistory}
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
          </motion.div>
        )}

        {activeSubTab === 'audit' && (
          <motion.div
            key="audit-tab"
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.18 }}
            className="market-card p-5 space-y-3"
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-sm font-bold text-white">
                <ShieldCheck className="w-4 h-4 text-market-green" />
                <span>Registos de Auditoria Imutáveis (audit_logs)</span>
              </div>
              <span className="text-[11px] font-mono-kz text-market-text-muted">
                RBAC · Operações Críticas
              </span>
            </div>

            <div className="divide-y divide-market-border">
              {auditLogs.map((log) => (
                <div
                  key={log.id}
                  className="py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                >
                  <div className="space-y-0.5">
                    <div className="flex items-center gap-2 font-mono-kz">
                      <span
                        className={`font-bold ${
                          log.action.includes('DENIED') || log.action.includes('BLOCK')
                            ? 'text-market-red'
                            : 'text-sky-400'
                        }`}
                      >
                        {log.action}
                      </span>
                      <span className="text-market-border">·</span>
                      <span className="text-market-text-main">{log.actorRole}</span>
                      <span className="text-market-border">·</span>
                      <span className="text-market-text-muted">{log.targetId}</span>
                    </div>
                    <p className="text-market-text-main">{log.details}</p>
                  </div>
                  <span className="font-mono-kz text-[11px] text-market-text-muted shrink-0">
                    {new Date(log.timestamp).toLocaleString('pt-AO')}
                  </span>
                </div>
              ))}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Recent Wallet Activity */}
      <div className="market-card p-5 space-y-3">
        <div className="flex items-center gap-2 text-sm font-bold text-white">
          <Wallet className="w-4 h-4 text-market-green" />
          <span>Histórico Recente de Carteira</span>
        </div>
        <div className="divide-y divide-market-border">
          {transactions.slice(0, 8).map((tx) => (
            <div key={tx.id} className="py-2.5 flex items-center justify-between gap-3 text-xs">
              <div className="min-w-0">
                <p className="font-medium text-white truncate">{tx.title}</p>
                <p className="text-market-text-muted">
                  {tx.methodLabel ?? tx.type} ·{' '}
                  {new Date(tx.timestamp).toLocaleTimeString('pt-AO', {
                    hour: '2-digit',
                    minute: '2-digit',
                  })}
                </p>
              </div>
              <span
                className={`font-mono-kz font-bold shrink-0 ${
                  tx.amountKz >= 0 ? 'text-market-green' : 'text-market-text-main'
                }`}
              >
                {tx.amountKz >= 0 ? `+${formatKz(tx.amountKz)}` : formatKz(tx.amountKz)}
              </span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
