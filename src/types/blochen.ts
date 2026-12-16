export const PLATFORM_MODE = 'SANDBOX' as const;

export const MissionCategory = {
  BUG_BOUNTY: 'BUG_BOUNTY',
  DESAFIOS_URBANOS: 'DESAFIOS_URBANOS',
  FISCALIZACAO_CIVICA: 'FISCALIZACAO_CIVICA',
  MARKETING_REDES: 'MARKETING_REDES',
  SERVICOS_GERAIS: 'SERVICOS_GERAIS',
} as const;
export type MissionCategory = (typeof MissionCategory)[keyof typeof MissionCategory];

export interface CategoryMeta {
  id: MissionCategory;
  label: string;
  shortLabel: string;
  archetype: string;
  accentHex: string;
  surfaceTint: string;
  borderTint: string;
}

export const CATEGORY_META: Record<MissionCategory, CategoryMeta> = {
  [MissionCategory.BUG_BOUNTY]: {
    id: MissionCategory.BUG_BOUNTY,
    label: 'Bug Bounty & Segurança Digital',
    shortLabel: 'Bug Bounty',
    archetype: 'Cyber-Reaper',
    accentHex: '#00FF88',
    surfaceTint: 'rgba(0, 255, 136, 0.10)',
    borderTint: 'rgba(0, 255, 136, 0.28)',
  },
  [MissionCategory.DESAFIOS_URBANOS]: {
    id: MissionCategory.DESAFIOS_URBANOS,
    label: 'Desafios Urbanos',
    shortLabel: 'Desafios Urbanos',
    archetype: 'Guardião Escarlate',
    accentHex: '#FF3B5C',
    surfaceTint: 'rgba(255, 59, 92, 0.10)',
    borderTint: 'rgba(255, 59, 92, 0.28)',
  },
  [MissionCategory.FISCALIZACAO_CIVICA]: {
    id: MissionCategory.FISCALIZACAO_CIVICA,
    label: 'Fiscalização Cívica & Segurança Comunitária',
    shortLabel: 'Fiscalização Cívica',
    archetype: 'Acólito Rúnico',
    accentHex: '#FFB800',
    surfaceTint: 'rgba(255, 184, 0, 0.10)',
    borderTint: 'rgba(255, 184, 0, 0.28)',
  },
  [MissionCategory.MARKETING_REDES]: {
    id: MissionCategory.MARKETING_REDES,
    label: 'Marketing & Redes Sociais',
    shortLabel: 'Marketing',
    archetype: 'Chama Azul',
    accentHex: '#00D1FF',
    surfaceTint: 'rgba(0, 209, 255, 0.10)',
    borderTint: 'rgba(0, 209, 255, 0.28)',
  },
  [MissionCategory.SERVICOS_GERAIS]: {
    id: MissionCategory.SERVICOS_GERAIS,
    label: 'Serviços Gerais',
    shortLabel: 'Serviços Gerais',
    archetype: 'Arcano Roxo',
    accentHex: '#B84DFF',
    surfaceTint: 'rgba(184, 77, 255, 0.10)',
    borderTint: 'rgba(184, 77, 255, 0.28)',
  },
};

export const UserRole = {
  USER: 'USER',
  OPERATIONAL_ADMIN: 'OPERATIONAL_ADMIN',
  FINANCE_VERIFIER: 'FINANCE_VERIFIER',
  MARKET_MANAGER: 'MARKET_MANAGER',
  RISK_MANAGER: 'RISK_MANAGER',
  MASTER_ADMIN: 'MASTER_ADMIN',
} as const;
export type UserRole = (typeof UserRole)[keyof typeof UserRole];

export interface UserProfile {
  id: string;
  name: string;
  email: string;
  avatarInitials: string;
  location: string;
  isLoggedIn: boolean;
  referralCode: string;
  role: UserRole;
}

export const ProofStatus = {
  PENDING: 'PENDING',
  APPROVED: 'APPROVED',
  REJECTED: 'REJECTED',
} as const;
export type ProofStatus = (typeof ProofStatus)[keyof typeof ProofStatus];

export interface MissionProof {
  id: string;
  missionId: string;
  missionTitle: string;
  participantName: string;
  participantId: string;
  evidenceSummary: string;
  evidenceUrl?: string;
  submittedAt: number;
  status: ProofStatus;
  grossAmountKz: number;
  feeRetainedKz: number;
  creatorCommissionKz?: number;
  netPaidKz: number;
  referredBy?: string;
  rulesCompletedCount?: number;
  totalRulesCount?: number;
  reviewedBy?: string;
  reviewedAt?: number;
  rejectionReason?: string;
}

export type ReferralStatus = 'REGISTERED' | 'PROOF_SUBMITTED' | 'RULES_COMPLETED';

export interface MissionReferral {
  id: string;
  missionId: string;
  referrerId: string;
  guestId: string;
  guestName: string;
  invitedAt: number;
  status: ReferralStatus;
  completedRules: boolean[];
  rewardEarnedKz: number;
}

export interface MissionCollaborator {
  userId: string;
  userName: string;
  role: 'CO_HOST' | 'REVIEWER';
  invitedAt: number;
  invitedBy: string;
}

export type MissionStatus = 'OPEN' | 'IN_REVIEW' | 'COMPLETED' | 'CANCELLED' | 'EXPIRED';

export interface Mission {
  id: string;
  title: string;
  category: MissionCategory;
  description: string;
  verificationRules: string;
  checklistRules?: string[];
  requirements?: string[];
  rewardPerSlotKz: number;
  totalSlots: number;
  remainingSlots: number;
  creatorId: string;
  creatorName: string;
  createdAt: number;
  deadlineAt?: number;
  deadlineLabel?: string;
  locationLabel: string;
  isFeatured?: boolean;
  optionalRewardDescription?: string;
  allowCommunityFunding?: boolean;
  fundingGoalKz?: number;
  communityFundedKz?: number;
  allowParticipantSubsidy?: boolean;
  subsidyRequestedKz?: number;
  subsidyPoolKz?: number;
  escrowRemainingKz?: number;
  collaborators?: MissionCollaborator[];
  status?: MissionStatus;
  likesCount?: number;
  commentsCount?: number;
  savesCount?: number;
  participantsCount?: number;
}

export interface MissionLike {
  id: string;
  missionId: string;
  userId: string;
  userName: string;
  createdAt: number;
}

export interface MissionComment {
  id: string;
  missionId: string;
  authorId: string;
  authorName: string;
  content: string;
  contentHash: string;
  createdAt: number;
  updatedAt?: number;
  isDeleted: boolean;
  deletedAt?: number;
  deletedBy?: string;
  isHidden: boolean;
  hiddenReason?: string;
  hiddenBy?: string;
}

export interface MissionCommentReply {
  id: string;
  missionId: string;
  commentId: string;
  authorId: string;
  authorName: string;
  content: string;
  contentHash: string;
  createdAt: number;
  isDeleted: boolean;
  deletedAt?: number;
  deletedBy?: string;
  isHidden: boolean;
  hiddenReason?: string;
  hiddenBy?: string;
}

export interface MissionCommentReport {
  id: string;
  missionId: string;
  targetType: 'COMMENT' | 'REPLY';
  targetId: string;
  commentId: string;
  reporterId: string;
  reporterName: string;
  authorId: string;
  reason: string;
  status: 'PENDING' | 'ACTION_TAKEN' | 'DISMISSED';
  createdAt: number;
  reviewedBy?: string;
  reviewedAt?: number;
  resolutionNote?: string;
}

export interface MissionSaved {
  id: string;
  missionId: string;
  userId: string;
  createdAt: number;
}

export interface MissionParticipant {
  id: string;
  missionId: string;
  userId: string;
  userName: string;
  joinedAt: number;
  subsidyRequested?: boolean;
  subsidyGrantedKz?: number;
  status: 'JOINED' | 'SUBMITTED' | 'APPROVED';
}

export interface MissionFunding {
  id: string;
  missionId: string;
  funderId: string;
  funderName: string;
  kind: 'PRIZE_CONTRIBUTION' | 'PARTICIPANT_SUBSIDY';
  amountKz: number;
  note?: string;
  createdAt: number;
}

export interface MissionNotification {
  id: string;
  userId: string;
  missionId: string;
  missionTitle: string;
  commentId: string;
  replyId: string;
  fromUserId: string;
  fromUserName: string;
  message: string;
  isRead: boolean;
  createdAt: number;
}

export type MarketSide = 'A' | 'B';
export type OrderAction = 'BUY' | 'SELL';
export type OrderKind = 'MARKET' | 'LIMIT';
export type OrderInputMode = 'CONTRACTS' | 'BUDGET_KZ';
export type MarketLifecycleStatus =
  | 'DRAFT'
  | 'PENDING_APPROVAL'
  | 'OPEN'
  | 'PAUSED'
  | 'CLOSED'
  | 'RESOLUTION_PENDING'
  | 'DISPUTED'
  | 'RESOLVED'
  | 'RESOLVING'
  | 'SETTLED'
  | 'CANCELLED';

export interface ProbPoint {
  timestamp: number;
  probA: number;
}

export interface ClobOrder {
  id: string;
  marketId: string;
  userId: string;
  userName: string;
  accountScope?: 'USER' | 'LP';
  side: MarketSide;
  action: OrderAction;
  priceKz: number; // 1..99 Kz per contract (settling at 100 Kz)
  quantity: number;
  remainingQty: number;
  reservedKz: number;
  createdAt: number;
}

export interface MarketTrade {
  id: string;
  orderId: string;
  escrowId: string;
  marketId: string;
  userId: string;
  userName: string;
  accountScope?: 'USER' | 'LP';
  side: MarketSide;
  action: OrderAction;
  contracts: number;
  avgPriceKz: number;
  grossKz: number;
  feeKz: number;
  changeRefundedKz: number;
  netKz: number;
  engine: 'CLOB' | 'LMSR' | 'CLOB+LMSR';
  clobContracts: number;
  lmsrContracts: number;
  probAAfter: number;
  timestamp: number;
}

export interface MarketPosition {
  marketId: string;
  userId: string;
  accountScope?: 'USER' | 'LP';
  sharesA: number;
  sharesB: number;
  reservedSharesA: number;
  reservedSharesB: number;
  investedKz: number;
  realizedPnlKz: number;
  costBasisAKz?: number;
  costBasisBKz?: number;
  realizedProfitKz?: number;
  realizedLossKz?: number;
  feesPaidKz?: number;
}

export interface MarketBookMetricsSnapshot {
  bestBidKz: number | null;
  bestAskKz: number | null;
  midpointKz: number | null;
  spreadKz: number | null;
  lastTradeKz: number | null;
  hasValidBookQuote: boolean;
  displayLabel: string;
}

export interface MarketOfficialPricing {
  probA: number;
  probB: number;
  probAPct: number;
  probBPct: number;
  priceAKz: number;
  priceBKz: number;
  sideA: MarketBookMetricsSnapshot;
  sideB: MarketBookMetricsSnapshot;
  availableLiquidityKz: number;
  updatedAt: number;
}

export interface MarketRealtimeEvent {
  type: 'market:updated' | 'market:created' | 'state:reset';
  marketId: string;
  outcome: 'SIM' | 'NÃO' | 'NONE';
  executionPriceKz: number | null;
  executedQuantity: number;
  volumeTradedKz: number;
  bestBidKz: number | null;
  bestAskKz: number | null;
  lastTradePriceKz: number | null;
  referencePriceKz: number;
  currentPercentA: number;
  currentPercentB: number;
  availableLiquidityKz: number;
  timestamp: number;
  version: number;
  market?: PredictionMarket;
  risk?: RiskSnapshot;
}

export interface AccountWallet {
  userId: string;
  userName: string;
  role: UserRole;
  walletBalanceKz: number;
  reservedBalanceKz: number;
  pendingWithdrawalsKz: number;
  investedCapitalKz: number;
  isSuspended?: boolean;
  suspensionReason?: string;
}

export interface PredictionMarket {
  id: string;
  escrowId: string;
  version: number;
  question: string;
  description?: string;
  category?: string;
  openingDate?: string;
  resolutionRules?: string;
  officialSource?: string;
  references?: string;
  optionALabel: string;
  optionBLabel: string;
  closingDate: string;
  status: MarketLifecycleStatus;
  isEnterpriseMarket?: boolean;
  enterpriseAllocationKz?: number;
  allowLpLiquidity?: boolean;
  lpAuthorizedBy?: 'CREATOR' | 'ADMIN' | 'BOTH';
  initialCreatorDepositKz?: number;
  creatorSettledReturnKz?: number;
  isCreatorSubmitted?: boolean;
  creatorProgramId?: string;
  creatorCommissionRate?: number;
  creatorCommissionSuspended?: boolean;
  creatorSuspensionReason?: string;
  creatorSuspensionEvidence?: string;
  approvedBy?: string;
  approvedAt?: number;
  rejectionReason?: string;
  feesGeneratedKz?: number;
  creatorCommissionTotalKz?: number;
  proposedOutcome?: MarketSide | null;
  disputeReason?: string;
  resolutionEvidence?: string;
  disputeWindowHours?: number;
  // Exact 100 Kz pair conservation & pool inventory
  activePairs: number;
  marketEscrowKz: number; // Always === activePairs * 100 Kz
  poolSharesA: number;
  poolSharesB: number;
  poolCashKz: number;
  // LMSR / Pool curve accounting
  poolA: number;
  poolB: number;
  lmsrQ_A: number;
  lmsrQ_B: number;
  lmsrB: number;
  totalLiquidityKz: number;
  totalVolumeKz: number;
  creatorId: string;
  isResolved: boolean;
  winningSide: MarketSide | null;
  reconciliationStatus?: 'RECONCILED' | 'PENDING_RECONCILIATION';
  officialPricing?: MarketOfficialPricing;
  history: ProbPoint[];
  orderBook: ClobOrder[];
  trades: MarketTrade[];
}

export const PaymentMethod = {
  MULTICAIXA_EXPRESS: 'MULTICAIXA_EXPRESS',
  REFERENCIA_MULTICAIXA: 'REFERENCIA_MULTICAIXA',
  TRANSFERENCIA_IBAN: 'TRANSFERENCIA_IBAN',
  UNITEL_MONEY: 'UNITEL_MONEY',
  AFRIMONEY: 'AFRIMONEY',
  KWIK: 'KWIK',
  PAYPAY: 'PAYPAY',
} as const;
export type PaymentMethod = (typeof PaymentMethod)[keyof typeof PaymentMethod];

export const TransactionType = {
  DEPOSIT: 'DEPOSIT',
  WITHDRAWAL: 'WITHDRAWAL',
  ESCROW_LOCK: 'ESCROW_LOCK',
  MISSION_PAYOUT: 'MISSION_PAYOUT',
  MISSION_CREATOR_REWARD: 'MISSION_CREATOR_REWARD',
  MISSION_FUNDING: 'MISSION_FUNDING',
  MISSION_SUBSIDY: 'MISSION_SUBSIDY',
  MARKET_BUY: 'MARKET_BUY',
  MARKET_SELL: 'MARKET_SELL',
  MARKET_MINT: 'MARKET_MINT',
  MARKET_REDEEM: 'MARKET_REDEEM',
  MARKET_ORDER_RESERVE: 'MARKET_ORDER_RESERVE',
  MARKET_ORDER_CANCEL: 'MARKET_ORDER_CANCEL',
  MARKET_LIQUIDITY: 'MARKET_LIQUIDITY',
  MARKET_PAYOUT: 'MARKET_PAYOUT',
  REFERRAL_BONUS: 'REFERRAL_BONUS',
  LP_CAPITAL_DEPOSIT: 'LP_CAPITAL_DEPOSIT',
  LP_CAPITAL_WITHDRAWAL: 'LP_CAPITAL_WITHDRAWAL',
  LP_INCENTIVE: 'LP_INCENTIVE',
  CREATOR_COMMISSION_PAYOUT: 'CREATOR_COMMISSION_PAYOUT',
} as const;
export type TransactionType = (typeof TransactionType)[keyof typeof TransactionType];

export type SandboxTransferStatus = 'PENDING_VALIDATION' | 'PROCESSING' | 'CONFIRMED';

export interface SandboxTransfer {
  id: string;
  kind: 'DEPOSIT' | 'WITHDRAWAL';
  method: PaymentMethod;
  methodLabel: string;
  referenceCode: string;
  destination?: string;
  grossAmountKz: number;
  feeKz: number;
  netAmountKz: number;
  status: SandboxTransferStatus;
  createdAt: number;
  confirmedAt?: number;
}

export interface LedgerEntry {
  id: string;
  timestamp: number;
  debitAccount: string;
  creditAccount: string;
  amountKz: number;
  description: string;
  referenceId: string;
}

export interface WalletTransaction {
  id: string;
  type: TransactionType;
  title: string;
  amountKz: number;
  feeKz: number;
  timestamp: number;
  methodLabel?: string;
}

export interface EnterpriseTreasury {
  totalTreasuryKz: number; // 250.000 Kz
  maxAllocatableKz: number; // 200.000 Kz
  protectedReserveKz: number; // 50.000 Kz inviolável
  allocatedLiquidityKz: number;
  realizedCorporateLossKz: number;
  maxLossLimitRate: number; // 0.05 (5% of maxAllocatableKz = 10.000 Kz)
}

export type RiskStatus = 'NORMAL' | 'WARNING' | 'PROTECTION' | 'HALTED';

export interface RiskSnapshot {
  level: 1 | 2 | 3 | 4 | 5;
  status: RiskStatus;
  corporateLossPct: number;
  treasuryUtilizationPct: number;
  maxLiabilityKz: number;
  coveredEscrowKz: number;
  haltedReason?: string;
}

export interface AuditLogEntry {
  id: string;
  timestamp: number;
  actorId: string;
  actorRole: UserRole;
  action: string;
  targetId: string;
  details: string;
}

// ── Liquidity Providers, Market Creators, Fees & Payouts ──────────────────────

export type ProgramApplicationStatus =
  | 'PENDING'
  | 'UNDER_REVIEW'
  | 'APPROVED'
  | 'REJECTED'
  | 'SUSPENDED'
  | 'CLOSED';

export type LpEntityType = 'INDIVIDUAL' | 'COMPANY';

export interface LiquidityProviderProfile {
  id: string;
  userId: string;
  entityType: LpEntityType;
  legalName: string;
  taxIdOrBi: string;
  contactPhone: string;
  contactEmail: string;
  bankMethod: PaymentMethod;
  bankDestinationMasked: string;
  bankDestinationProtected?: string;
  termsAccepted: boolean;
  contractVersion: string;
  status: ProgramApplicationStatus;
  statusReason?: string;
  reviewedBy?: string;
  reviewedAt?: number;
  // Strictly isolated LP capital & PnL accounting
  totalDepositedKz: number;
  totalWithdrawnKz: number;
  availableCapitalKz: number;
  reservedCapitalKz: number;
  inPositionsKz: number;
  pendingPayoutsKz: number;
  realizedProfitKz: number;
  realizedLossKz: number;
  feesPaidKz: number;
  incentivesEarnedKz: number;
  // Risk & exposure controls
  maxMarketExposureKz: number;
  maxCommittedCapitalKz: number;
  allowedMarketIds: 'ALL' | string[];
  lpTakerExempt?: boolean;
  riskAlerts: string[];
  createdAt: number;
  updatedAt: number;
}

export interface LpOperationLog {
  id: string;
  lpUserId: string;
  marketId?: string;
  orderId?: string;
  operationType:
    | 'DEPOSIT'
    | 'WITHDRAWAL'
    | 'ORDER_CREATE'
    | 'ORDER_MODIFY'
    | 'ORDER_CANCEL'
    | 'TRADE_FILL'
    | 'RESOLUTION_SETTLE'
    | 'INCENTIVE'
    | 'LIMIT_ALERT';
  side?: MarketSide;
  action?: OrderAction;
  quantity?: number;
  priceKz?: number;
  amountKz: number;
  feeKz: number;
  realizedPnlDeltaKz: number;
  details: string;
  timestamp: number;
}

export interface MarketCreatorProfile {
  id: string;
  userId: string;
  fullName: string;
  taxIdOrBi: string;
  contactPhone: string;
  contactEmail: string;
  bio: string;
  expertise: string;
  termsAccepted: boolean;
  contractVersion: string;
  status: ProgramApplicationStatus;
  statusReason?: string;
  commissionRate: number; // default 0.20 (20% of eligible net trading fees)
  commissionSuspended: boolean;
  suspensionReason?: string;
  suspensionEvidence?: string;
  reviewedBy?: string;
  reviewedAt?: number;
  totalFeesGeneratedKz: number;
  totalCommissionAccruedKz: number;
  availableCommissionKz: number;
  pendingPayoutCommissionKz: number;
  paidCommissionKz: number;
  createdAt: number;
  updatedAt: number;
}

export interface CommissionRecord {
  id: string;
  tradeId: string;
  marketId: string;
  marketQuestion: string;
  creatorUserId: string;
  grossTradeKz: number;
  tradingFeeKz: number;
  eligibleNetFeeKz: number;
  commissionRate: number;
  commissionKz: number;
  platformRetainedKz: number;
  status: 'ACCRUED' | 'APPROVED' | 'PAID' | 'SUSPENDED';
  timestamp: number;
}

export interface PlatformFeeConfig {
  tradingFeeRate: number; // 0.01 (1% SANDBOX default)
  earlySellFeeRate: number; // 0.02 (2% early sell default)
  lpFeeRate: number; // 0 (configurable if terms cover)
  minTradingFeeKz: number; // 1 Kz
  defaultCreatorCommissionRate: number; // 0.20 (20%)
  incentiveBudgetKz: number; // Admin-approved LP incentive budget
  incentiveSpentKz: number;
  minWithdrawalKz: number; // 1000 Kz
  maxWithdrawalKz: number; // 500000 Kz
  dualApprovalThresholdKz: number; // 25000 Kz
  minLpCapitalKz: number; // 5000 Kz
  defaultLpMarketExposureKz: number; // 100000 Kz
  defaultLpCommittedLimitKz: number; // 150000 Kz
  updatedAt: number;
}

export interface FeeChangeHistoryEntry {
  id: string;
  field: string;
  previousValue: number;
  newValue: number;
  adminId: string;
  adminRole: UserRole;
  reason: string;
  scope: string;
  effectiveAt: number;
  timestamp: number;
}

export type PayoutStatus =
  | 'PENDING'
  | 'UNDER_VERIFICATION'
  | 'APPROVED'
  | 'PROCESSING'
  | 'PAID'
  | 'REJECTED'
  | 'FAILED'
  | 'CANCELLED';

export type PayoutCategory = 'LIQUIDITY_PROVIDER' | 'MARKET_CREATOR';
export type PayoutType = 'LP_CAPITAL_WITHDRAWAL' | 'LP_INCENTIVE' | 'CREATOR_COMMISSION';

export interface ProgramPayout {
  id: string;
  beneficiaryUserId: string;
  beneficiaryName: string;
  category: PayoutCategory;
  payoutType: PayoutType;
  amountKz: number;
  method: PaymentMethod;
  methodLabel: string;
  destinationMasked: string;
  destinationProtected?: string;
  referenceCode: string;
  status: PayoutStatus;
  requiresDualApproval: boolean;
  initiatedBy: string;
  verifiedBy?: string;
  verifiedAt?: number;
  firstApproverId?: string;
  firstApproverRole?: UserRole;
  firstApprovedAt?: number;
  secondApproverId?: string;
  secondApproverRole?: UserRole;
  secondApprovedAt?: number;
  rejectedBy?: string;
  rejectedReason?: string;
  receiptCode?: string;
  receiptNote?: string;
  createdAt: number;
  settledAt?: number;
}

export interface SeedAuditFinding {
  tradeId: string;
  marketId: string;
  buyerUserId: string;
  buyerUserName: string;
  side: MarketSide;
  contracts: number;
  grossKz: number;
  feeKz: number;
  status: 'PENDING_AUDIT' | 'RESTORED_TO_OWNER' | 'PENDING_OWNERSHIP';
  evidence: string;
  reconciledAt?: number;
}

export interface MarketReconciliationReport {
  marketId: string;
  escrowId: string;
  status: 'RECONCILED' | 'PENDING_RECONCILIATION';
  checkedAt: number;
  activePairs: number;
  expectedEscrowKz: number;
  actualEscrowKz: number;
  escrowDiffKz: number;
  poolSharesA: number;
  poolSharesB: number;
  walletSharesA: number;
  walletSharesB: number;
  reservedSharesA: number;
  reservedSharesB: number;
  openSellOrdersA: number;
  openSellOrdersB: number;
  pendingReconciliationSharesA: number;
  pendingReconciliationSharesB: number;
  diffA: number;
  diffB: number;
  unbackedSellOrdersCount: number;
  canSettle: boolean;
  issues: string[];
  seedAuditFindings: SeedAuditFinding[];
}

export interface MarketSettlementItem {
  itemKey: string;
  recipientType: 'USER' | 'LP' | 'CREATOR_POOL' | 'ENTERPRISE_POOL' | 'CREATOR_COMMISSION';
  userId: string;
  userName: string;
  winningShares: number;
  losingShares: number;
  grossPayoutKz: number;
  costBasisKz: number;
  netPnlKz: number;
  paid: boolean;
  paidAt?: number;
}

export interface MarketSettlementRecord {
  id: string;
  marketId: string;
  escrowId: string;
  winningSide: MarketSide;
  status: 'RESOLVING' | 'SETTLED' | 'FAILED_PARTIAL';
  startedAt: number;
  completedAt?: number;
  winningSharesPaidTotal: number;
  losingSharesExpiredTotal: number;
  userPayoutTotalKz: number;
  lpPayoutTotalKz: number;
  poolWinningSharesRemaining: number;
  poolCashReturnedKz: number;
  creatorReturnKz: number;
  creatorInitialCapitalKz: number;
  creatorCommissionsKz: number;
  creatorNetPnlKz: number;
  enterpriseAllocationKz: number;
  enterpriseNetResultKz: number;
  totalEscrowSettledKz: number;
  items: MarketSettlementItem[];
  notes: string;
}

export interface AppState {
  platformMode: typeof PLATFORM_MODE;
  user: UserProfile;
  walletBalanceKz: number;
  reservedBalanceKz: number;
  pendingWithdrawalsKz: number;
  escrowLockedKz: number;
  investedCapitalKz: number;
  platformRevenueKz: number;
  wallets?: Record<string, AccountWallet>;
  treasury: EnterpriseTreasury;
  risk: RiskSnapshot;
  missions: Mission[];
  proofs: MissionProof[];
  referrals: MissionReferral[];
  mission_likes: MissionLike[];
  mission_comments: MissionComment[];
  mission_comment_replies: MissionCommentReply[];
  mission_comment_reports: MissionCommentReport[];
  mission_saved: MissionSaved[];
  mission_participants: MissionParticipant[];
  mission_fundings: MissionFunding[];
  mission_notifications: MissionNotification[];
  markets: PredictionMarket[];
  positions: MarketPosition[];
  transactions: WalletTransaction[];
  sandboxTransfers: SandboxTransfer[];
  ledgerEntries: LedgerEntry[];
  auditLogs: AuditLogEntry[];
  // LP, Creator, Fee & Payout Program State
  feeConfig: PlatformFeeConfig;
  feeChangeHistory: FeeChangeHistoryEntry[];
  liquidityProviders: LiquidityProviderProfile[];
  lpOperations: LpOperationLog[];
  marketCreators: MarketCreatorProfile[];
  commissionRecords: CommissionRecord[];
  programPayouts: ProgramPayout[];
  reconciliations?: Record<string, MarketReconciliationReport>;
  settlements?: MarketSettlementRecord[];
}
