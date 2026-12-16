import express from 'express';
import http from 'http';
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { fileURLToPath } from 'url';
import { WebSocketServer, WebSocket } from 'ws';
import type {
  AccountWallet,
  AppState,
  AuditLogEntry,
  CommissionRecord,
  FeeChangeHistoryEntry,
  LedgerEntry,
  LiquidityProviderProfile,
  LpEntityType,
  LpOperationLog,
  MarketCreatorProfile,
  MarketPosition,
  MarketRealtimeEvent,
  MarketReconciliationReport,
  MarketSettlementItem,
  MarketSettlementRecord,
  MarketSide,
  Mission,
  MissionCategory,
  MissionCollaborator,
  MissionComment,
  MissionCommentReply,
  MissionCommentReport,
  MissionFunding,
  MissionLike,
  MissionNotification,
  MissionParticipant,
  MissionProof,
  MissionReferral,
  MissionSaved,
  OrderAction,
  OrderKind,
  PlatformFeeConfig,
  PredictionMarket,
  ProgramApplicationStatus,
  ProgramPayout,
  SandboxTransfer,
  SeedAuditFinding,
} from './src/types/blochen.ts';
import {
  PaymentMethod,
  PLATFORM_MODE,
  ProofStatus,
  TransactionType,
  UserRole,
} from './src/types/blochen.ts';
import {
  applyHybridOrderToMarket,
  computeMissionPayoutBreakdown,
  computeOfficialMarketPricing,
  computeRiskSnapshot,
  CONTRACT_PAYOUT_KZ,
  DEFAULT_FEE_CONFIG,
  getMarketBookMetrics,
  getProbA,
  getSidePriceKz,
  MIN_MARKET_CREATION_KZ,
  MIN_MISSION_REWARD_KZ,
  PROTECTED_TREASURY_RESERVE_KZ,
  WITHDRAWAL_FEE_RATE,
} from './src/domain/ammEngine.ts';
import { INITIAL_STATE } from './src/data/seedData.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DB_PATH = path.resolve(__dirname, '.blochen_sandbox_db.json');
const DB_TMP_PATH = path.resolve(__dirname, '.blochen_sandbox_db.json.tmp');

const PAYMENT_LABELS: Record<PaymentMethod, string> = {
  [PaymentMethod.MULTICAIXA_EXPRESS]: 'Multicaixa Express',
  [PaymentMethod.REFERENCIA_MULTICAIXA]: 'Referência Multicaixa',
  [PaymentMethod.TRANSFERENCIA_IBAN]: 'Transferência Bancária',
  [PaymentMethod.UNITEL_MONEY]: 'Unitel Money',
  [PaymentMethod.AFRIMONEY]: 'Afrimoney',
  [PaymentMethod.KWIK]: 'Kwik',
  [PaymentMethod.PAYPAY]: 'PayPay',
};

const VALID_ROLES = new Set<UserRole>(Object.values(UserRole));

function cloneInitialState(): AppState {
  const cloned = JSON.parse(JSON.stringify(INITIAL_STATE)) as AppState;
  cloned.reconciliations = cloned.reconciliations ?? {};
  cloned.settlements = cloned.settlements ?? [];
  cloned.mission_likes = cloned.mission_likes ?? [];
  cloned.mission_comments = cloned.mission_comments ?? [];
  cloned.mission_comment_replies = cloned.mission_comment_replies ?? [];
  cloned.mission_comment_reports = cloned.mission_comment_reports ?? [];
  cloned.mission_saved = cloned.mission_saved ?? [];
  cloned.mission_participants = cloned.mission_participants ?? [];
  cloned.mission_fundings = cloned.mission_fundings ?? [];
  cloned.mission_notifications = cloned.mission_notifications ?? [];
  return cloned;
}

function normalizeMissionItem(m: Mission, targetState: AppState): Mission {
  const likesCount = (targetState.mission_likes ?? []).filter((l) => l.missionId === m.id).length;
  const savesCount = (targetState.mission_saved ?? []).filter((s) => s.missionId === m.id).length;
  const participantsCount = (targetState.mission_participants ?? []).filter(
    (p) => p.missionId === m.id
  ).length;
  const activeCommentIds = new Set(
    (targetState.mission_comments ?? [])
      .filter((c) => c.missionId === m.id && !c.isDeleted && !c.isHidden)
      .map((c) => c.id)
  );
  const activeRepliesCount = (targetState.mission_comment_replies ?? []).filter(
    (r) => r.missionId === m.id && activeCommentIds.has(r.commentId) && !r.isDeleted && !r.isHidden
  ).length;
  const isExpired = typeof m.deadlineAt === 'number' && m.deadlineAt > 0 && Date.now() > m.deadlineAt;
  const derivedStatus: Mission['status'] =
    m.status === 'CANCELLED'
      ? 'CANCELLED'
      : m.remainingSlots <= 0
        ? 'COMPLETED'
        : isExpired
          ? 'EXPIRED'
          : 'OPEN';

  return {
    ...m,
    requirements:
      Array.isArray(m.requirements) && m.requirements.length > 0
        ? m.requirements
        : (m.checklistRules ?? [m.verificationRules]),
    allowCommunityFunding: m.allowCommunityFunding ?? true,
    fundingGoalKz: m.fundingGoalKz ?? m.rewardPerSlotKz * m.totalSlots,
    communityFundedKz: m.communityFundedKz ?? 0,
    allowParticipantSubsidy: m.allowParticipantSubsidy ?? false,
    subsidyRequestedKz: m.subsidyRequestedKz ?? 0,
    subsidyPoolKz: m.subsidyPoolKz ?? 0,
    escrowRemainingKz:
      typeof m.escrowRemainingKz === 'number'
        ? m.escrowRemainingKz
        : m.rewardPerSlotKz * m.remainingSlots + (m.communityFundedKz ?? 0),
    collaborators: Array.isArray(m.collaborators) ? m.collaborators : [],
    status: derivedStatus,
    likesCount,
    commentsCount: activeCommentIds.size + activeRepliesCount,
    savesCount,
    participantsCount,
  };
}

function normalizeMarket(m: PredictionMarket, idx: number, fallback?: PredictionMarket): PredictionMarket {
  const baseMarket: PredictionMarket = {
    ...(fallback ?? {}),
    ...m,
    version: typeof m.version === 'number' && m.version >= 1 ? m.version : 1,
    escrowId: m.escrowId || `ESCROW-${String(idx + 1).padStart(3, '0')}`,
    activePairs:
      typeof m.activePairs === 'number'
        ? m.activePairs
        : Math.round((m.marketEscrowKz ?? m.totalLiquidityKz ?? 0) / CONTRACT_PAYOUT_KZ),
    marketEscrowKz:
      typeof m.marketEscrowKz === 'number'
        ? m.marketEscrowKz
        : m.totalLiquidityKz ?? 0,
    isEnterpriseMarket: m.isEnterpriseMarket ?? false,
    allowLpLiquidity: typeof m.allowLpLiquidity === 'boolean' ? m.allowLpLiquidity : true,
    lpAuthorizedBy: m.lpAuthorizedBy ?? (m.isEnterpriseMarket ? 'ADMIN' : 'CREATOR'),
    initialCreatorDepositKz:
      typeof m.initialCreatorDepositKz === 'number'
        ? m.initialCreatorDepositKz
        : m.isEnterpriseMarket
          ? (m.enterpriseAllocationKz ?? m.marketEscrowKz ?? 0)
          : m.isCreatorSubmitted
            ? 0
            : m.marketEscrowKz ?? m.totalLiquidityKz ?? 0,
    orderBook: Array.isArray(m.orderBook) ? m.orderBook : [],
    trades: Array.isArray(m.trades) ? m.trades : [],
    history: Array.isArray(m.history) ? m.history : [{ timestamp: Date.now(), probA: 0.5 }],
  };
  return {
    ...baseMarket,
    officialPricing: computeOfficialMarketPricing(baseMarket),
  };
}

function loadServerDb(): AppState {
  const base = cloneInitialState();
  try {
    if (fs.existsSync(DB_PATH)) {
      const raw = fs.readFileSync(DB_PATH, 'utf-8');
      const parsed = JSON.parse(raw) as Partial<AppState>;
      if (parsed && Array.isArray(parsed.missions) && Array.isArray(parsed.markets)) {
        const mergedMarkets = parsed.markets.map((m, idx) =>
          normalizeMarket(m, idx, base.markets[idx])
        );

        const activeUser = {
          ...base.user,
          ...(parsed.user ?? {}),
          role: VALID_ROLES.has(parsed.user?.role as UserRole)
            ? (parsed.user!.role as UserRole)
            : UserRole.USER,
        };

        const wallets: Record<string, AccountWallet> = {
          ...(base.wallets ?? {}),
          ...((parsed.wallets && typeof parsed.wallets === 'object') ? parsed.wallets : {}),
        };
        wallets[activeUser.id] = {
          userId: activeUser.id,
          userName: activeUser.name,
          role: activeUser.role,
          walletBalanceKz:
            typeof parsed.walletBalanceKz === 'number' ? parsed.walletBalanceKz : base.walletBalanceKz,
          reservedBalanceKz:
            typeof parsed.reservedBalanceKz === 'number' ? parsed.reservedBalanceKz : base.reservedBalanceKz,
          pendingWithdrawalsKz:
            typeof parsed.pendingWithdrawalsKz === 'number' ? parsed.pendingWithdrawalsKz : 0,
          investedCapitalKz:
            typeof parsed.investedCapitalKz === 'number' ? parsed.investedCapitalKz : base.investedCapitalKz,
        };

        const merged: AppState = {
          ...base,
          ...parsed,
          platformMode: PLATFORM_MODE,
          user: activeUser,
          wallets,
          pendingWithdrawalsKz:
            typeof parsed.pendingWithdrawalsKz === 'number' ? parsed.pendingWithdrawalsKz : 0,
          treasury: {
            ...base.treasury,
            ...(parsed.treasury ?? {}),
            protectedReserveKz: PROTECTED_TREASURY_RESERVE_KZ,
          },
          markets: mergedMarkets,
          auditLogs: Array.isArray(parsed.auditLogs) ? parsed.auditLogs : base.auditLogs,
          feeConfig: {
            ...DEFAULT_FEE_CONFIG,
            ...(parsed.feeConfig ?? {}),
          },
          feeChangeHistory: Array.isArray(parsed.feeChangeHistory) ? parsed.feeChangeHistory : [],
          liquidityProviders: Array.isArray(parsed.liquidityProviders) ? parsed.liquidityProviders : [],
          lpOperations: Array.isArray(parsed.lpOperations) ? parsed.lpOperations : [],
          marketCreators: Array.isArray(parsed.marketCreators) ? parsed.marketCreators : [],
          commissionRecords: Array.isArray(parsed.commissionRecords) ? parsed.commissionRecords : [],
          programPayouts: Array.isArray(parsed.programPayouts) ? parsed.programPayouts : [],
          mission_likes: Array.isArray(parsed.mission_likes) ? parsed.mission_likes : [],
          mission_comments: Array.isArray(parsed.mission_comments) ? parsed.mission_comments : [],
          mission_comment_replies: Array.isArray(parsed.mission_comment_replies)
            ? parsed.mission_comment_replies
            : [],
          mission_comment_reports: Array.isArray(parsed.mission_comment_reports)
            ? parsed.mission_comment_reports
            : [],
          mission_saved: Array.isArray(parsed.mission_saved) ? parsed.mission_saved : [],
          mission_participants: Array.isArray(parsed.mission_participants)
            ? parsed.mission_participants
            : [],
          mission_fundings: Array.isArray(parsed.mission_fundings) ? parsed.mission_fundings : [],
          mission_notifications: Array.isArray(parsed.mission_notifications)
            ? parsed.mission_notifications
            : [],
          reconciliations:
            parsed.reconciliations && typeof parsed.reconciliations === 'object'
              ? parsed.reconciliations
              : {},
          settlements: Array.isArray(parsed.settlements) ? parsed.settlements : [],
        };
        merged.missions = merged.missions.map((m) => normalizeMissionItem(m, merged));
        merged.risk = computeRiskSnapshot(merged.markets, merged.treasury);
        if (merged.user.isLoggedIn) {
          ensureProgramProfilesOnState(merged, merged.user.id, merged.user.name, merged.user.email);
        }
        return merged;
      }
    }
  } catch {
    // Fallback to clean seed state
  }
  base.markets = base.markets.map((m, idx) => normalizeMarket(m, idx));
  base.missions = base.missions.map((m) => normalizeMissionItem(m, base));
  base.risk = computeRiskSnapshot(base.markets, base.treasury);
  return base;
}

function ensureProgramProfilesOnState(
  targetState: AppState,
  userId: string,
  userName: string,
  userEmail = ''
): { lp: LiquidityProviderProfile; creator: MarketCreatorProfile } {
  const now = Date.now();
  let lp = (targetState.liquidityProviders ?? []).find((l) => l.userId === userId);
  if (!lp) {
    lp = {
      id: `lp-${userId}`,
      userId,
      entityType: 'INDIVIDUAL',
      legalName: userName || 'Trader MarketPay',
      taxIdOrBi: 'CONTA-VERIFICADA',
      contactPhone: '+244',
      contactEmail: userEmail || `${userId}@marketpay.ao`,
      bankMethod: PaymentMethod.MULTICAIXA_EXPRESS,
      bankDestinationMasked: 'Carteira Pessoal',
      termsAccepted: true,
      contractVersion: 'v1.0-MKTPAY-LP',
      status: 'APPROVED',
      statusReason: 'Conta Provedor LP ativada automaticamente via conta MarketPay.',
      reviewedBy: 'sys-auto',
      reviewedAt: now,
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
      maxMarketExposureKz: targetState.feeConfig.defaultLpMarketExposureKz,
      maxCommittedCapitalKz: targetState.feeConfig.defaultLpCommittedLimitKz,
      allowedMarketIds: 'ALL',
      riskAlerts: [],
      createdAt: now,
      updatedAt: now,
    };
    targetState.liquidityProviders = [lp, ...(targetState.liquidityProviders ?? [])];
  }

  let creator = (targetState.marketCreators ?? []).find((c) => c.userId === userId);
  if (!creator) {
    creator = {
      id: `crt-${userId}`,
      userId,
      fullName: userName || 'Criador MarketPay',
      taxIdOrBi: 'CONTA-VERIFICADA',
      contactPhone: '+244',
      contactEmail: userEmail || `${userId}@marketpay.ao`,
      bio: 'Criador de mercados preditivos MarketPay',
      expertise: 'Mercados Preditivos Angola',
      termsAccepted: true,
      contractVersion: 'v1.0-MKTPAY-CREATOR',
      status: 'APPROVED',
      statusReason: 'Conta Criador ativada automaticamente via conta MarketPay.',
      commissionRate: targetState.feeConfig.defaultCreatorCommissionRate,
      commissionSuspended: false,
      reviewedBy: 'sys-auto',
      reviewedAt: now,
      totalFeesGeneratedKz: 0,
      totalCommissionAccruedKz: 0,
      availableCommissionKz: 0,
      pendingPayoutCommissionKz: 0,
      paidCommissionKz: 0,
      createdAt: now,
      updatedAt: now,
    };
    targetState.marketCreators = [creator, ...(targetState.marketCreators ?? [])];
  }

  return { lp, creator };
}

function isUserAuthenticatedForPrograms(userId: string): boolean {
  return (userId === db.user.id && db.user.isLoggedIn) || (userId !== db.user.id && userId !== 'guest-luanda');
}

function ensureProgramProfilesIfLoggedIn(
  userId: string,
  userName?: string,
  userEmail?: string
): { lp?: LiquidityProviderProfile; creator?: MarketCreatorProfile } {
  if (!isUserAuthenticatedForPrograms(userId)) {
    return {
      lp: db.liquidityProviders.find((l) => l.userId === userId),
      creator: db.marketCreators.find((c) => c.userId === userId),
    };
  }
  const resolvedName =
    userName ||
    (userId === db.user.id ? db.user.name : db.wallets?.[userId]?.userName) ||
    'Utilizador MarketPay';
  const resolvedEmail = userEmail || (userId === db.user.id ? db.user.email : '');
  return ensureProgramProfilesOnState(db, userId, resolvedName, resolvedEmail);
}

let db: AppState = loadServerDb();
refreshAllReconciliations();

// Serialized async transaction queue for atomic financial & market execution
let stateMutexChain: Promise<void> = Promise.resolve();
function withStateLock<T>(task: () => Promise<T> | T): Promise<T> {
  const next = stateMutexChain.then(() => task());
  stateMutexChain = next.then(
    () => undefined,
    () => undefined
  );
  return next;
}

// Real-time event subscribers (WebSocket + SSE)
const wsClients = new Set<WebSocket>();
const sseClients = new Set<express.Response>();

function buildMarketRealtimeEvent(
  type: MarketRealtimeEvent['type'],
  market: PredictionMarket,
  opts?: {
    outcome?: MarketRealtimeEvent['outcome'];
    executionPriceKz?: number | null;
    executedQuantity?: number;
  }
): MarketRealtimeEvent {
  const pricing = computeOfficialMarketPricing(market);
  return {
    type,
    marketId: market.id,
    outcome: opts?.outcome ?? 'NONE',
    executionPriceKz: opts?.executionPriceKz ?? null,
    executedQuantity: opts?.executedQuantity ?? 0,
    volumeTradedKz: market.totalVolumeKz,
    bestBidKz: pricing.sideA.bestBidKz,
    bestAskKz: pricing.sideA.bestAskKz,
    lastTradePriceKz: pricing.sideA.lastTradeKz,
    referencePriceKz: pricing.priceAKz,
    currentPercentA: pricing.probAPct,
    currentPercentB: pricing.probBPct,
    availableLiquidityKz: pricing.availableLiquidityKz,
    timestamp: Date.now(),
    version: market.version,
    market: { ...market, officialPricing: pricing },
    risk: db.risk,
  };
}

function broadcastRealtimeEvent(event: MarketRealtimeEvent): void {
  const serialized = JSON.stringify(event);
  for (const client of wsClients) {
    if (client.readyState === WebSocket.OPEN) {
      try {
        client.send(serialized);
      } catch {
        // Ignore broken sockets
      }
    }
  }
  for (const res of sseClients) {
    try {
      res.write(`data: ${serialized}\n\n`);
    } catch {
      sseClients.delete(res);
    }
  }
}

function sanitizeActorId(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 64) return null;
  if (!/^[a-zA-Z0-9._@-]+$/.test(trimmed)) return null;
  if (trimmed === '__proto__' || trimmed === 'constructor' || trimmed === 'prototype') return null;
  return trimmed;
}

function resolveActor(req?: express.Request): AccountWallet {
  if (!db.wallets) db.wallets = {};
  const headerId = req ? sanitizeActorId(req.header('X-User-Id')) : null;
  const bodyId =
    req && req.body && typeof req.body === 'object' ? sanitizeActorId(req.body.userId) : null;
  const requestedId = PLATFORM_MODE === 'SANDBOX' ? headerId || bodyId : null;
  const actorId = requestedId || db.user.id;

  if (actorId === db.user.id) {
    const existing = db.wallets[actorId];
    const synced: AccountWallet = {
      userId: db.user.id,
      userName: db.user.name,
      role: db.user.role,
      walletBalanceKz: db.walletBalanceKz,
      reservedBalanceKz: db.reservedBalanceKz,
      pendingWithdrawalsKz: db.pendingWithdrawalsKz,
      investedCapitalKz: db.investedCapitalKz,
      isSuspended: existing?.isSuspended ?? false,
      suspensionReason: existing?.suspensionReason,
    };
    db.wallets[actorId] = synced;
    return synced;
  }

  if (!Object.prototype.hasOwnProperty.call(db.wallets, actorId)) {
    const rawName = req?.header('X-User-Name') || req?.body?.userName;
    const userName =
      typeof rawName === 'string' && rawName.trim().length > 0
        ? rawName.trim().slice(0, 60)
        : `Trader ${actorId}`;
    db.wallets[actorId] = {
      userId: actorId,
      userName,
      role: UserRole.USER,
      walletBalanceKz: 50000,
      reservedBalanceKz: 0,
      pendingWithdrawalsKz: 0,
      investedCapitalKz: 0,
      isSuspended: false,
    };
  }
  return db.wallets[actorId];
}

function getOrCreateWalletById(userId: string, fallbackName = userId): AccountWallet {
  if (!db.wallets) db.wallets = {};
  if (userId === db.user.id) {
    const existing = db.wallets[userId];
    const synced: AccountWallet = {
      userId: db.user.id,
      userName: db.user.name,
      role: db.user.role,
      walletBalanceKz: db.walletBalanceKz,
      reservedBalanceKz: db.reservedBalanceKz,
      pendingWithdrawalsKz: db.pendingWithdrawalsKz,
      investedCapitalKz: db.investedCapitalKz,
      isSuspended: existing?.isSuspended ?? false,
      suspensionReason: existing?.suspensionReason,
    };
    db.wallets[userId] = synced;
    return synced;
  }
  if (!Object.prototype.hasOwnProperty.call(db.wallets, userId)) {
    db.wallets[userId] = {
      userId,
      userName: fallbackName,
      role: UserRole.USER,
      walletBalanceKz: 50000,
      reservedBalanceKz: 0,
      pendingWithdrawalsKz: 0,
      investedCapitalKz: 0,
      isSuspended: false,
    };
  }
  return db.wallets[userId];
}

function syncPrimaryUserFromWallet(): void {
  if (!db.wallets) return;
  const primary = db.wallets[db.user.id];
  if (primary) {
    db.walletBalanceKz = primary.walletBalanceKz;
    db.reservedBalanceKz = primary.reservedBalanceKz;
    db.pendingWithdrawalsKz = primary.pendingWithdrawalsKz;
    db.investedCapitalKz = primary.investedCapitalKz;
  }
}

// In-memory idempotency cache for financial endpoints (prevents duplicate replay execution)
interface CachedResponse {
  status: number;
  body: unknown;
  createdAt: number;
}
const idempotencyCache = new Map<string, CachedResponse>();

function getIdempotencyKey(req: express.Request): string | null {
  const headerKey = req.header('Idempotency-Key') || req.header('X-Idempotency-Key');
  const bodyKey =
    typeof req.body?.idempotencyKey === 'string' ? req.body.idempotencyKey : undefined;
  const key = (headerKey || bodyKey || '').trim();
  return key.length > 0 ? key : null;
}

async function sendWithIdempotency(
  req: express.Request,
  res: express.Response,
  handler: () => { status: number; body: unknown; afterCommit?: () => void }
) {
  return withStateLock(() => {
    const actor = resolveActor(req);
    const key = getIdempotencyKey(req);
    const scopedKey = key ? `${actor.userId}:${req.method}:${req.path}:${key}` : null;
    if (scopedKey && idempotencyCache.has(scopedKey)) {
      const cached = idempotencyCache.get(scopedKey)!;
      res.setHeader('X-Idempotent-Replay', 'true');
      return res.status(cached.status).json(cached.body);
    }

    const result = handler();
    if (scopedKey && result.status >= 200 && result.status < 300) {
      idempotencyCache.set(scopedKey, {
        status: result.status,
        body: result.body,
        createdAt: Date.now(),
      });
      if (idempotencyCache.size > 2000) {
        const oldestKey = idempotencyCache.keys().next().value;
        if (oldestKey) idempotencyCache.delete(oldestKey);
      }
    }
    if (result.status >= 200 && result.status < 300 && result.afterCommit) {
      result.afterCommit();
    }
    return res.status(result.status).json(result.body);
  });
}

function persistServerDb() {
  syncPrimaryUserFromWallet();
  db.missions = db.missions.map((m) => normalizeMissionItem(m, db));
  db.markets = db.markets.map((m) => ({
    ...m,
    version: m.version ?? 1,
    officialPricing: computeOfficialMarketPricing(m),
  }));
  refreshAllReconciliations();
  db.risk = computeRiskSnapshot(db.markets, db.treasury);
  try {
    fs.writeFileSync(DB_TMP_PATH, JSON.stringify(db, null, 2), 'utf-8');
    fs.renameSync(DB_TMP_PATH, DB_PATH);
  } catch {
    // Ignore disk write failures in read-only environments
  }
}

function pushLedger(entry: Omit<LedgerEntry, 'id' | 'timestamp'>) {
  if (entry.amountKz <= 0) return;
  db.ledgerEntries = [
    {
      id: `ldg-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      timestamp: Date.now(),
      ...entry,
      amountKz: Math.round(entry.amountKz),
    },
    ...db.ledgerEntries,
  ].slice(0, 200);
}

function pushTransaction(tx: Omit<AppState['transactions'][number], 'id' | 'timestamp'>) {
  db.transactions = [
    {
      id: `tx-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      timestamp: Date.now(),
      ...tx,
      amountKz: Math.round(tx.amountKz),
      feeKz: Math.round(tx.feeKz),
    },
    ...db.transactions,
  ].slice(0, 200);
}

function pushAudit(
  action: string,
  targetId: string,
  details: string,
  actorId = db.user.id,
  actorRole: UserRole = db.user.role
) {
  const entry: AuditLogEntry = {
    id: `aud-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
    timestamp: Date.now(),
    actorId,
    actorRole,
    action,
    targetId,
    details,
  };
  db.auditLogs = [entry, ...db.auditLogs].slice(0, 250);
}

function maskBankDestination(raw: string): string {
  const clean = raw.trim();
  if (clean.length <= 4) return '••••';
  if (clean.length <= 9) {
    return `${clean.slice(0, 2)}••••${clean.slice(-2)}`;
  }
  return `${clean.slice(0, 4)} •••• ${clean.slice(-4)}`;
}

function sanitizeStateForActor(state: AppState, actor: AccountWallet): AppState {
  const canSeeAllBankDetails =
    actor.role === UserRole.MASTER_ADMIN || actor.role === UserRole.FINANCE_VERIFIER;

  return {
    ...state,
    liquidityProviders: (state.liquidityProviders ?? []).map((lp) => ({
      ...lp,
      bankDestinationProtected:
        canSeeAllBankDetails || lp.userId === actor.userId
          ? lp.bankDestinationProtected
          : undefined,
    })),
    programPayouts: (state.programPayouts ?? []).map((p) => ({
      ...p,
      destinationProtected:
        canSeeAllBankDetails || p.beneficiaryUserId === actor.userId
          ? p.destinationProtected
          : undefined,
    })),
  };
}

function checkRoles(
  actor: AccountWallet,
  allowedRoles: UserRole[],
  actionName: string,
  targetId: string
): { allowed: boolean; error?: string } {
  if (allowedRoles.includes(actor.role)) {
    return { allowed: true };
  }
  const msg = `Acesso negado para função ${actor.role}. Requer: ${allowedRoles.join(', ')}.`;
  pushAudit('RBAC_DENIED', targetId, `${actionName} recusado para ${actor.role}`, actor.userId, actor.role);
  persistServerDb();
  return { allowed: false, error: msg };
}

function pushLpOperation(op: Omit<LpOperationLog, 'id' | 'timestamp'>): void {
  const entry: LpOperationLog = {
    id: `lpop-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
    timestamp: Date.now(),
    ...op,
  };
  db.lpOperations = [entry, ...(db.lpOperations ?? [])].slice(0, 300);
}

function getScopedPosition(
  marketId: string,
  userId: string,
  accountScope: 'USER' | 'LP' = 'USER'
): MarketPosition | undefined {
  return db.positions.find(
    (p) =>
      p.marketId === marketId &&
      p.userId === userId &&
      (p.accountScope ?? 'USER') === accountScope
  );
}

function applyBuyFillToAccount(params: {
  userId: string;
  userName: string;
  accountScope: 'USER' | 'LP';
  market: PredictionMarket;
  side: MarketSide;
  qty: number;
  grossCostKz: number;
  feeKz: number;
  reservedReleasedKz: number;
  refId: string;
}): void {
  const { userId, userName, accountScope, market, side, qty, grossCostKz, feeKz, reservedReleasedKz, refId } = params;
  const pos = getScopedPosition(market.id, userId, accountScope);
  if (pos) {
    if (side === 'A') {
      pos.sharesA += qty;
      pos.costBasisAKz = (pos.costBasisAKz ?? 0) + grossCostKz;
    } else {
      pos.sharesB += qty;
      pos.costBasisBKz = (pos.costBasisBKz ?? 0) + grossCostKz;
    }
    pos.investedKz += grossCostKz;
    pos.feesPaidKz = (pos.feesPaidKz ?? 0) + feeKz;
  } else {
    db.positions.push({
      marketId: market.id,
      userId,
      accountScope,
      sharesA: side === 'A' ? qty : 0,
      sharesB: side === 'B' ? qty : 0,
      reservedSharesA: 0,
      reservedSharesB: 0,
      investedKz: grossCostKz,
      realizedPnlKz: 0,
      costBasisAKz: side === 'A' ? grossCostKz : 0,
      costBasisBKz: side === 'B' ? grossCostKz : 0,
      realizedProfitKz: 0,
      realizedLossKz: 0,
      feesPaidKz: feeKz,
    });
  }

  if (accountScope === 'LP') {
    const lp = db.liquidityProviders.find((l) => l.userId === userId);
    if (lp) {
      if (reservedReleasedKz > 0) {
        lp.reservedCapitalKz = Math.max(0, lp.reservedCapitalKz - reservedReleasedKz);
      }
      if (feeKz > 0) {
        lp.availableCapitalKz = Math.max(0, lp.availableCapitalKz - feeKz);
        lp.feesPaidKz += feeKz;
      }
      lp.inPositionsKz += grossCostKz;
      lp.updatedAt = Date.now();
      pushLpOperation({
        lpUserId: userId,
        marketId: market.id,
        orderId: refId,
        operationType: 'TRADE_FILL',
        side,
        action: 'BUY',
        quantity: qty,
        priceKz: qty > 0 ? Math.round(grossCostKz / qty) : 0,
        amountKz: grossCostKz,
        feeKz,
        realizedPnlDeltaKz: 0,
        details: `Execução LP Compra ${qty}× ${side === 'A' ? market.optionALabel : market.optionBLabel}`,
      });
    }
  } else {
    const w = getOrCreateWalletById(userId, userName);
    if (reservedReleasedKz > 0) {
      w.reservedBalanceKz = Math.max(0, w.reservedBalanceKz - reservedReleasedKz);
    }
    w.investedCapitalKz += grossCostKz;
  }
}

function applySellFillToAccount(params: {
  userId: string;
  userName: string;
  accountScope: 'USER' | 'LP';
  market: PredictionMarket;
  side: MarketSide;
  qty: number;
  grossProceedsKz: number;
  feeKz: number;
  isMakerOrder: boolean;
  refId: string;
}): void {
  const { userId, userName, accountScope, market, side, qty, grossProceedsKz, feeKz, isMakerOrder, refId } = params;
  const netProceeds = Math.max(0, grossProceedsKz - feeKz);
  const pos = getScopedPosition(market.id, userId, accountScope);

  let costRemoved = 0;
  let pnlDelta = netProceeds;

  if (pos) {
    const priorShares = side === 'A' ? pos.sharesA : pos.sharesB;
    const priorCost = side === 'A' ? (pos.costBasisAKz ?? pos.investedKz) : (pos.costBasisBKz ?? pos.investedKz);
    costRemoved =
      priorShares > 0
        ? Math.min(priorCost, Math.round((priorCost * qty) / priorShares))
        : 0;
    pnlDelta = netProceeds - costRemoved;

    if (side === 'A') {
      pos.sharesA = Math.max(0, pos.sharesA - qty);
      if (isMakerOrder) pos.reservedSharesA = Math.max(0, pos.reservedSharesA - qty);
      pos.costBasisAKz = Math.max(0, (pos.costBasisAKz ?? pos.investedKz) - costRemoved);
    } else {
      pos.sharesB = Math.max(0, pos.sharesB - qty);
      if (isMakerOrder) pos.reservedSharesB = Math.max(0, pos.reservedSharesB - qty);
      pos.costBasisBKz = Math.max(0, (pos.costBasisBKz ?? pos.investedKz) - costRemoved);
    }
    pos.investedKz = Math.max(0, pos.investedKz - costRemoved);
    pos.realizedPnlKz += pnlDelta;
    if (pnlDelta >= 0) pos.realizedProfitKz = (pos.realizedProfitKz ?? 0) + pnlDelta;
    else pos.realizedLossKz = (pos.realizedLossKz ?? 0) + Math.abs(pnlDelta);
    pos.feesPaidKz = (pos.feesPaidKz ?? 0) + feeKz;
  }

  if (accountScope === 'LP') {
    const lp = db.liquidityProviders.find((l) => l.userId === userId);
    if (lp) {
      lp.availableCapitalKz += netProceeds;
      lp.inPositionsKz = Math.max(0, lp.inPositionsKz - costRemoved);
      lp.feesPaidKz += feeKz;
      if (pnlDelta >= 0) lp.realizedProfitKz += pnlDelta;
      else lp.realizedLossKz += Math.abs(pnlDelta);
      lp.updatedAt = Date.now();
      pushLpOperation({
        lpUserId: userId,
        marketId: market.id,
        orderId: refId,
        operationType: 'TRADE_FILL',
        side,
        action: 'SELL',
        quantity: qty,
        priceKz: qty > 0 ? Math.round(grossProceedsKz / qty) : 0,
        amountKz: grossProceedsKz,
        feeKz,
        realizedPnlDeltaKz: pnlDelta,
        details: `Execução LP Venda ${qty}× ${side === 'A' ? market.optionALabel : market.optionBLabel} (P&L ${pnlDelta >= 0 ? '+' : ''}${pnlDelta} Kz)`,
      });
    }
  } else {
    const w = getOrCreateWalletById(userId, userName);
    w.walletBalanceKz += netProceeds;
    w.investedCapitalKz = Math.max(0, w.investedCapitalKz - costRemoved);
  }
}

function recordEligibleTradingFeeAndCreatorCommission(params: {
  market: PredictionMarket;
  tradeId: string;
  grossTradeKz: number;
  totalFeeKz: number;
  debitAccount: string;
  description: string;
}): void {
  const { market, tradeId, grossTradeKz, totalFeeKz, debitAccount, description } = params;
  if (totalFeeKz <= 0) return;

  const creator = db.marketCreators.find(
    (c) => c.userId === market.creatorId || c.id === market.creatorProgramId
  );
  const isCreatorMarket = Boolean(creator && !market.isEnterpriseMarket);
  const isCreatorApproved = creator?.status === 'APPROVED';
  const isSuspended = Boolean(creator?.commissionSuspended || market.creatorCommissionSuspended);

  if (isCreatorMarket && creator && isCreatorApproved && !isSuspended) {
    const configuredRate =
      typeof market.creatorCommissionRate === 'number'
        ? market.creatorCommissionRate
        : creator.commissionRate ?? db.feeConfig.defaultCreatorCommissionRate;
    const safeRate = Math.min(0.8, Math.max(0, configuredRate));
    const commissionKz = Math.min(totalFeeKz, Math.floor(totalFeeKz * safeRate));
    const platformRetainedKz = totalFeeKz - commissionKz;

    db.platformRevenueKz += platformRetainedKz;
    creator.totalFeesGeneratedKz += totalFeeKz;
    creator.totalCommissionAccruedKz += commissionKz;
    creator.availableCommissionKz += commissionKz;
    creator.updatedAt = Date.now();

    market.feesGeneratedKz = (market.feesGeneratedKz ?? 0) + totalFeeKz;
    market.creatorCommissionTotalKz = (market.creatorCommissionTotalKz ?? 0) + commissionKz;

    const record: CommissionRecord = {
      id: `com-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      tradeId,
      marketId: market.id,
      marketQuestion: market.question,
      creatorUserId: creator.userId,
      grossTradeKz,
      tradingFeeKz: totalFeeKz,
      eligibleNetFeeKz: totalFeeKz,
      commissionRate: safeRate,
      commissionKz,
      platformRetainedKz,
      status: 'ACCRUED',
      timestamp: Date.now(),
    };
    db.commissionRecords = [record, ...(db.commissionRecords ?? [])].slice(0, 400);

    if (platformRetainedKz > 0) {
      pushLedger({
        debitAccount,
        creditAccount: 'PLATFORM_REVENUE',
        amountKz: platformRetainedKz,
        description: `${description} (Receita MarketPay ${(100 - safeRate * 100).toFixed(0)}%)`,
        referenceId: tradeId,
      });
    }
    if (commissionKz > 0) {
      pushLedger({
        debitAccount,
        creditAccount: `CREATOR_COMMISSION_PAYABLE:${creator.userId}`,
        amountKz: commissionKz,
        description: `Comissão Criador ${(safeRate * 100).toFixed(0)}% s/ taxa elegível (${market.id})`,
        referenceId: tradeId,
      });
    }
    return;
  }

  db.platformRevenueKz += totalFeeKz;
  if (isCreatorMarket && creator) {
    creator.totalFeesGeneratedKz += totalFeeKz;
    market.feesGeneratedKz = (market.feesGeneratedKz ?? 0) + totalFeeKz;
    if (isSuspended) {
      const suspRecord: CommissionRecord = {
        id: `com-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
        tradeId,
        marketId: market.id,
        marketQuestion: market.question,
        creatorUserId: creator.userId,
        grossTradeKz,
        tradingFeeKz: totalFeeKz,
        eligibleNetFeeKz: totalFeeKz,
        commissionRate: 0,
        commissionKz: 0,
        platformRetainedKz: totalFeeKz,
        status: 'SUSPENDED',
        timestamp: Date.now(),
      };
      db.commissionRecords = [suspRecord, ...(db.commissionRecords ?? [])].slice(0, 400);
    }
  }
  pushLedger({
    debitAccount,
    creditAccount: 'PLATFORM_REVENUE',
    amountKz: totalFeeKz,
    description,
    referenceId: tradeId,
  });
}

function getLpExposureMetrics(lp: LiquidityProviderProfile, marketId: string) {
  const openOrdersExposureKz = db.markets.reduce((sum, m) => {
    const orders = m.orderBook.filter(
      (o) => o.userId === lp.userId && o.accountScope === 'LP' && o.remainingQty > 0
    );
    return (
      sum +
      orders.reduce(
        (s, o) => s + (o.action === 'BUY' ? o.reservedKz : o.remainingQty * o.priceKz),
        0
      )
    );
  }, 0);

  const market = db.markets.find((m) => m.id === marketId);
  const marketOpenExposureKz = market
    ? market.orderBook
        .filter((o) => o.userId === lp.userId && o.accountScope === 'LP' && o.remainingQty > 0)
        .reduce((s, o) => s + (o.action === 'BUY' ? o.reservedKz : o.remainingQty * o.priceKz), 0)
    : 0;
  const lpPos = getScopedPosition(marketId, lp.userId, 'LP');
  const marketPosExposureKz = lpPos ? lpPos.investedKz : 0;

  return {
    totalCommittedCapitalKz: lp.reservedCapitalKz + lp.inPositionsKz,
    openOrdersExposureKz,
    marketExposureKz: marketOpenExposureKz + marketPosExposureKz,
  };
}

function buildWalletSummary(req?: express.Request) {
  const actor = resolveActor(req);
  const userEscrowPairsKz = db.positions
    .filter((p) => p.userId === actor.userId)
    .reduce((sum, p) => sum + Math.min(p.sharesA, p.sharesB) * CONTRACT_PAYOUT_KZ, 0);

  return {
    userId: actor.userId,
    role: actor.role,
    platformMode: db.platformMode,
    availableKz: actor.walletBalanceKz,
    reservedKz: actor.reservedBalanceKz,
    pendingWithdrawalsKz: actor.pendingWithdrawalsKz,
    escrowLockedKz: actor.userId === db.user.id ? db.escrowLockedKz : 0,
    marketPairsCollateralKz: userEscrowPairsKz,
    investedCapitalKz: actor.investedCapitalKz,
    platformRevenueKz: db.platformRevenueKz,
    totalReconciledKz:
      actor.walletBalanceKz +
      actor.reservedBalanceKz +
      actor.pendingWithdrawalsKz +
      (actor.userId === db.user.id ? db.escrowLockedKz : 0),
  };
}

function releaseOpenBookReserves(market: PredictionMarket, reasonPrefix: string): number {
  let releasedOrders = 0;
  for (const ord of market.orderBook) {
    const scope: 'USER' | 'LP' = ord.accountScope === 'LP' ? 'LP' : 'USER';
    if (ord.action === 'BUY' && ord.reservedKz > 0) {
      if (scope === 'LP') {
        const lp = db.liquidityProviders.find((l) => l.userId === ord.userId);
        if (lp) {
          const unlock = Math.min(lp.reservedCapitalKz, ord.reservedKz);
          lp.reservedCapitalKz -= unlock;
          lp.availableCapitalKz += unlock;
          if (unlock > 0) {
            pushLedger({
              debitAccount: `LP_RESERVED:${ord.userId}`,
              creditAccount: `LP_AVAILABLE:${ord.userId}`,
              amountKz: unlock,
              description: `${reasonPrefix}: devolução oferta LP ${ord.id}`,
              referenceId: ord.id,
            });
            pushLpOperation({
              lpUserId: ord.userId,
              marketId: market.id,
              orderId: ord.id,
              operationType: 'ORDER_CANCEL',
              side: ord.side,
              action: 'BUY',
              quantity: ord.remainingQty,
              priceKz: ord.priceKz,
              amountKz: unlock,
              feeKz: 0,
              realizedPnlDeltaKz: 0,
              details: `${reasonPrefix}: oferta LP ${ord.id} cancelada (+${unlock} Kz)`,
            });
          }
        }
      } else {
        const makerWallet = getOrCreateWalletById(ord.userId, ord.userName);
        const unlock = Math.min(makerWallet.reservedBalanceKz, ord.reservedKz);
        makerWallet.reservedBalanceKz -= unlock;
        makerWallet.walletBalanceKz += unlock;
        if (unlock > 0) {
          pushLedger({
            debitAccount: `USER_RESERVED:${ord.userId}`,
            creditAccount: `USER_AVAILABLE:${ord.userId}`,
            amountKz: unlock,
            description: `${reasonPrefix}: devolução ordem ${ord.id}`,
            referenceId: ord.id,
          });
        }
      }
      releasedOrders += 1;
    } else if (ord.action === 'SELL' && ord.remainingQty > 0) {
      const pos = getScopedPosition(market.id, ord.userId, scope);
      if (pos) {
        if (ord.side === 'A') {
          pos.reservedSharesA = Math.max(0, pos.reservedSharesA - ord.remainingQty);
        } else {
          pos.reservedSharesB = Math.max(0, pos.reservedSharesB - ord.remainingQty);
        }
      }
      if (scope === 'LP') {
        pushLpOperation({
          lpUserId: ord.userId,
          marketId: market.id,
          orderId: ord.id,
          operationType: 'ORDER_CANCEL',
          side: ord.side,
          action: 'SELL',
          quantity: ord.remainingQty,
          priceKz: ord.priceKz,
          amountKz: 0,
          feeKz: 0,
          realizedPnlDeltaKz: 0,
          details: `${reasonPrefix}: oferta LP venda ${ord.id} cancelada (${ord.remainingQty} shares libertadas)`,
        });
      }
      releasedOrders += 1;
    }
  }
  market.orderBook = [];
  return releasedOrders;
}

function buildMarketReconciliationReport(market: PredictionMarket): MarketReconciliationReport {
  const checkedAt = Date.now();
  const marketPositions = db.positions.filter((p) => p.marketId === market.id);
  const walletSharesA = marketPositions.reduce((s, p) => s + Math.max(0, p.sharesA), 0);
  const walletSharesB = marketPositions.reduce((s, p) => s + Math.max(0, p.sharesB), 0);
  const reservedSharesA = marketPositions.reduce((s, p) => s + Math.max(0, p.reservedSharesA), 0);
  const reservedSharesB = marketPositions.reduce((s, p) => s + Math.max(0, p.reservedSharesB), 0);

  const openSellOrdersA = market.orderBook
    .filter((o) => o.action === 'SELL' && o.side === 'A' && o.remainingQty > 0)
    .reduce((s, o) => s + o.remainingQty, 0);
  const openSellOrdersB = market.orderBook
    .filter((o) => o.action === 'SELL' && o.side === 'B' && o.remainingQty > 0)
    .reduce((s, o) => s + o.remainingQty, 0);

  const expectedEscrowKz = market.activePairs * CONTRACT_PAYOUT_KZ;
  const actualEscrowKz = market.marketEscrowKz;
  const escrowDiffKz = actualEscrowKz - expectedEscrowKz;

  const isTerminated = market.status === 'SETTLED' || market.status === 'CANCELLED';
  const diffA = isTerminated ? 0 : market.activePairs - (market.poolSharesA + walletSharesA);
  const diffB = isTerminated ? 0 : market.activePairs - (market.poolSharesB + walletSharesB);

  const issues: string[] = [];
  if (escrowDiffKz !== 0) {
    issues.push(
      `Desfasamento de Escrow: ${actualEscrowKz} Kz efetivos vs ${expectedEscrowKz} Kz esperados (${market.activePairs} pares × 100 Kz).`
    );
  }
  if (isTerminated && (actualEscrowKz !== 0 || market.activePairs !== 0)) {
    issues.push(`Mercado ${market.status} ainda possui saldo/pares em Escrow (${actualEscrowKz} Kz).`);
  }

  // Check unbacked open SELL orders against seller positions
  const sellBySellerKey = new Map<string, { userId: string; scope: 'USER' | 'LP'; side: MarketSide; qty: number; orderIds: string[] }>();
  for (const ord of market.orderBook) {
    if (ord.action !== 'SELL' || ord.remainingQty <= 0) continue;
    const scope: 'USER' | 'LP' = ord.accountScope === 'LP' ? 'LP' : 'USER';
    const key = `${ord.userId}::${scope}::${ord.side}`;
    const prev = sellBySellerKey.get(key) ?? { userId: ord.userId, scope, side: ord.side, qty: 0, orderIds: [] };
    prev.qty += ord.remainingQty;
    prev.orderIds.push(ord.id);
    sellBySellerKey.set(key, prev);
  }

  let unbackedSellOrdersCount = 0;
  for (const entry of sellBySellerKey.values()) {
    const pos = getScopedPosition(market.id, entry.userId, entry.scope);
    const owned = pos ? (entry.side === 'A' ? pos.sharesA : pos.sharesB) : 0;
    const reserved = pos ? (entry.side === 'A' ? pos.reservedSharesA : pos.reservedSharesB) : 0;
    if (owned < entry.qty || reserved < entry.qty) {
      unbackedSellOrdersCount += entry.orderIds.length;
      issues.push(
        `Ordens de venda sem lastro/reserva completa (${entry.orderIds.join(', ')}): ${entry.userId} tem ${owned} shares (${reserved} reservadas) vs ${entry.qty} no livro.`
      );
    }
  }

  // Audit historical seed trades (such as TRD-SEED-001) against missing pool shares
  const seedAuditFindings: SeedAuditFinding[] = [];
  let accountedMissingA = 0;
  let accountedMissingB = 0;

  for (const tr of market.trades) {
    if (tr.action !== 'BUY' || tr.contracts <= 0) continue;
    const scope: 'USER' | 'LP' = tr.accountScope === 'LP' ? 'LP' : 'USER';
    const buyerPos = getScopedPosition(market.id, tr.userId, scope);
    const buyerSideShares = buyerPos ? (tr.side === 'A' ? buyerPos.sharesA : buyerPos.sharesB) : 0;
    const relevantDiff = tr.side === 'A' ? diffA : diffB;

    if (relevantDiff > 0 && buyerSideShares === 0 && tr.contracts <= relevantDiff) {
      seedAuditFindings.push({
        tradeId: tr.id,
        marketId: market.id,
        buyerUserId: tr.userId,
        buyerUserName: tr.userName,
        side: tr.side,
        contracts: tr.contracts,
        grossKz: tr.grossKz,
        feeKz: tr.feeKz,
        status: 'PENDING_AUDIT',
        evidence: `${tr.id}: compra de ${tr.contracts} shares ${tr.side === 'A' ? market.optionALabel : market.optionBLabel} @ ${tr.avgPriceKz} Kz (${tr.grossKz} Kz · poolCash=${market.poolCashKz} Kz) por ${tr.userName} (${tr.userId}) ausente de positions.`,
      });
      if (tr.side === 'A') accountedMissingA += tr.contracts;
      else accountedMissingB += tr.contracts;
    } else if (tr.id.startsWith('TRD-SEED') && buyerSideShares >= tr.contracts && relevantDiff === 0) {
      seedAuditFindings.push({
        tradeId: tr.id,
        marketId: market.id,
        buyerUserId: tr.userId,
        buyerUserName: tr.userName,
        side: tr.side,
        contracts: tr.contracts,
        grossKz: tr.grossKz,
        feeKz: tr.feeKz,
        status: 'RESTORED_TO_OWNER',
        evidence: `${tr.id}: ${tr.contracts} shares ${tr.side === 'A' ? market.optionALabel : market.optionBLabel} reconciliadas e atribuídas a ${tr.userName} (${tr.userId}).`,
        reconciledAt: checkedAt,
      });
    }
  }

  const pendingReconciliationSharesA = Math.max(0, diffA);
  const pendingReconciliationSharesB = Math.max(0, diffB);

  if (diffA !== 0) {
    issues.push(
      `Diferença SIM: ${market.activePairs} emitidas vs ${market.poolSharesA} piscina + ${walletSharesA} carteiras (falta/excesso: ${diffA}).`
    );
  }
  if (diffB !== 0) {
    issues.push(
      `Diferença NÃO: ${market.activePairs} emitidas vs ${market.poolSharesB} piscina + ${walletSharesB} carteiras (falta/excesso: ${diffB}).`
    );
  }
  if (diffA > accountedMissingA || diffB > accountedMissingB) {
    issues.push(
      'Existem shares em diferença sem prova contabilística de comprador identificado; liquidação definitiva permanece bloqueada.'
    );
  }

  const canSettle =
    !isTerminated &&
    escrowDiffKz === 0 &&
    diffA === 0 &&
    diffB === 0 &&
    unbackedSellOrdersCount === 0 &&
    pendingReconciliationSharesA === 0 &&
    pendingReconciliationSharesB === 0;

  return {
    marketId: market.id,
    escrowId: market.escrowId,
    status:
      escrowDiffKz === 0 &&
      diffA === 0 &&
      diffB === 0 &&
      unbackedSellOrdersCount === 0
        ? 'RECONCILED'
        : 'PENDING_RECONCILIATION',
    checkedAt,
    activePairs: market.activePairs,
    expectedEscrowKz,
    actualEscrowKz,
    escrowDiffKz,
    poolSharesA: market.poolSharesA,
    poolSharesB: market.poolSharesB,
    walletSharesA,
    walletSharesB,
    reservedSharesA,
    reservedSharesB,
    openSellOrdersA,
    openSellOrdersB,
    pendingReconciliationSharesA,
    pendingReconciliationSharesB,
    diffA,
    diffB,
    unbackedSellOrdersCount,
    canSettle,
    issues,
    seedAuditFindings,
  };
}

function refreshAllReconciliations(): void {
  const reports: Record<string, MarketReconciliationReport> = {};
  db.markets = db.markets.map((m) => {
    const rep = buildMarketReconciliationReport(m);
    reports[m.id] = rep;
    return {
      ...m,
      reconciliationStatus: rep.status,
    };
  });
  db.reconciliations = reports;
}

function reconcileMarketSharesAndEscrow(
  market: PredictionMarket,
  actor: AccountWallet,
  options?: { backUnbackedSellOrders?: boolean }
): { reportBefore: MarketReconciliationReport; reportAfter: MarketReconciliationReport; restoredShares: number; backedPairs: number } {
  const reportBefore = buildMarketReconciliationReport(market);
  let restoredShares = 0;
  let backedPairs = 0;

  // 1. Restore proved missing positions from trade history (e.g. TRD-SEED-001 -> mm-luanda-3)
  for (const finding of reportBefore.seedAuditFindings) {
    if (finding.status !== 'PENDING_AUDIT') continue;
    const trade = market.trades.find((t) => t.id === finding.tradeId);
    if (!trade) continue;
    const scope: 'USER' | 'LP' = trade.accountScope === 'LP' ? 'LP' : 'USER';
    let pos = getScopedPosition(market.id, trade.userId, scope);
    if (!pos) {
      pos = {
        marketId: market.id,
        userId: trade.userId,
        accountScope: scope,
        sharesA: 0,
        sharesB: 0,
        reservedSharesA: 0,
        reservedSharesB: 0,
        investedKz: 0,
        realizedPnlKz: 0,
        costBasisAKz: 0,
        costBasisBKz: 0,
        realizedProfitKz: 0,
        realizedLossKz: 0,
        feesPaidKz: 0,
      };
      db.positions.push(pos);
    }
    if (trade.side === 'A') {
      pos.sharesA += trade.contracts;
      pos.costBasisAKz = (pos.costBasisAKz ?? 0) + trade.grossKz;
    } else {
      pos.sharesB += trade.contracts;
      pos.costBasisBKz = (pos.costBasisBKz ?? 0) + trade.grossKz;
    }
    pos.investedKz += trade.grossKz;
    pos.feesPaidKz = (pos.feesPaidKz ?? 0) + trade.feeKz;

    if (scope === 'USER') {
      const w = getOrCreateWalletById(trade.userId, trade.userName);
      w.investedCapitalKz += trade.grossKz;
    }
    restoredShares += trade.contracts;

    pushLedger({
      debitAccount: `RECONCILIATION_AUDIT:${market.id}`,
      creditAccount: `POSITION_CUSTODY:${trade.userId}`,
      amountKz: trade.grossKz,
      description: `Reconciliação ${trade.id}: restauradas ${trade.contracts} shares ${trade.side === 'A' ? market.optionALabel : market.optionBLabel} para ${trade.userName} (${trade.userId})`,
      referenceId: trade.id,
    });
    pushAudit(
      'SEED_POSITION_RECONCILED',
      market.id,
      `Auditado ${trade.id}: ${trade.contracts} shares restauradas para ${trade.userId} (custo ${trade.grossKz} Kz, poolCashKz=${market.poolCashKz} Kz).`,
      actor.userId,
      actor.role
    );
  }

  // 2. Back or cancel any unbacked SELL orders on the CLOB book so sum(reservedShares) === openSellBook
  const backUnbacked = options?.backUnbackedSellOrders !== false;
  const sellBySeller = new Map<string, { userId: string; userName: string; scope: 'USER' | 'LP'; qtyA: number; qtyB: number }>();
  for (const ord of market.orderBook) {
    if (ord.action !== 'SELL' || ord.remainingQty <= 0) continue;
    const scope: 'USER' | 'LP' = ord.accountScope === 'LP' ? 'LP' : 'USER';
    const key = `${ord.userId}::${scope}`;
    const prev = sellBySeller.get(key) ?? {
      userId: ord.userId,
      userName: ord.userName,
      scope,
      qtyA: 0,
      qtyB: 0,
    };
    if (ord.side === 'A') prev.qtyA += ord.remainingQty;
    else prev.qtyB += ord.remainingQty;
    sellBySeller.set(key, prev);
  }

  for (const seller of sellBySeller.values()) {
    let pos = getScopedPosition(market.id, seller.userId, seller.scope);
    const ownedA = pos?.sharesA ?? 0;
    const ownedB = pos?.sharesB ?? 0;
    const missingA = Math.max(0, seller.qtyA - ownedA);
    const missingB = Math.max(0, seller.qtyB - ownedB);
    const pairsToMint = Math.max(missingA, missingB);

    if (pairsToMint > 0) {
      if (backUnbacked) {
        const mintCostKz = pairsToMint * CONTRACT_PAYOUT_KZ;
        if (seller.scope === 'USER') {
          const sellerWallet = getOrCreateWalletById(seller.userId, seller.userName);
          if (sellerWallet.walletBalanceKz < mintCostKz && PLATFORM_MODE === 'SANDBOX' && seller.userId.startsWith('mm-')) {
            sellerWallet.walletBalanceKz += mintCostKz;
          }
          if (sellerWallet.walletBalanceKz >= mintCostKz) {
            sellerWallet.walletBalanceKz -= mintCostKz;
            sellerWallet.investedCapitalKz += mintCostKz;
            if (!pos) {
              pos = {
                marketId: market.id,
                userId: seller.userId,
                accountScope: 'USER',
                sharesA: 0,
                sharesB: 0,
                reservedSharesA: 0,
                reservedSharesB: 0,
                investedKz: 0,
                realizedPnlKz: 0,
                costBasisAKz: 0,
                costBasisBKz: 0,
                realizedProfitKz: 0,
                realizedLossKz: 0,
                feesPaidKz: 0,
              };
              db.positions.push(pos);
            }
            pos.sharesA += pairsToMint;
            pos.sharesB += pairsToMint;
            pos.costBasisAKz = (pos.costBasisAKz ?? 0) + Math.round(mintCostKz / 2);
            pos.costBasisBKz = (pos.costBasisBKz ?? 0) + (mintCostKz - Math.round(mintCostKz / 2));
            pos.investedKz += mintCostKz;
            market.activePairs += pairsToMint;
            market.marketEscrowKz = market.activePairs * CONTRACT_PAYOUT_KZ;
            market.totalLiquidityKz = Math.max(market.marketEscrowKz, market.marketEscrowKz + market.poolCashKz);
            backedPairs += pairsToMint;

            pushLedger({
              debitAccount: `USER_AVAILABLE:${seller.userId}`,
              creditAccount: market.escrowId,
              amountKz: mintCostKz,
              description: `Reconciliação lastro CLOB ${seller.userId}: ${pairsToMint} pares completos (${mintCostKz} Kz)`,
              referenceId: market.id,
            });
          } else {
            market.orderBook = market.orderBook.filter(
              (o) => !(o.action === 'SELL' && o.userId === seller.userId && (o.accountScope ?? 'USER') === seller.scope)
            );
          }
        }
      } else {
        market.orderBook = market.orderBook.filter(
          (o) => !(o.action === 'SELL' && o.userId === seller.userId && (o.accountScope ?? 'USER') === seller.scope)
        );
      }
    }

    // Align reservedSharesA / reservedSharesB with actual remaining SELL quantities in book
    const refreshedPos = getScopedPosition(market.id, seller.userId, seller.scope);
    if (refreshedPos) {
      refreshedPos.reservedSharesA = Math.min(refreshedPos.sharesA, seller.qtyA);
      refreshedPos.reservedSharesB = Math.min(refreshedPos.sharesB, seller.qtyB);
    }
  }

  refreshAllReconciliations();
  const reportAfter = db.reconciliations?.[market.id] ?? buildMarketReconciliationReport(market);
  return { reportBefore, reportAfter, restoredShares, backedPairs };
}

function settleResolvedMarket(
  market: PredictionMarket,
  options?: { simulateFailureAfterFirstItem?: boolean }
): {
  payoutCurrentUserKz: number;
  winningContractsCurrentUser: number;
  creatorReturnKz: number;
  totalEscrowSettledKz: number;
  settlement: MarketSettlementRecord;
  simulatedFailure?: boolean;
} {
  const winningSide = market.winningSide!;
  const report = buildMarketReconciliationReport(market);
  if (!report.canSettle) {
    throw new Error(
      `Liquidação bloqueada: mercado ${market.id} possui pendências de reconciliação (${report.issues.join(' ')})`
    );
  }

  // Phase 1: RESOLVING lock & Phase 2: cancel any remaining open CLOB orders cleanly
  market.status = 'RESOLVING';
  releaseOpenBookReserves(market, 'Liquidação');

  const now = Date.now();
  db.settlements = db.settlements ?? [];
  let settlement = db.settlements.find(
    (s) => s.marketId === market.id && (s.status === 'RESOLVING' || s.status === 'FAILED_PARTIAL')
  );

  if (!settlement) {
    const items: MarketSettlementItem[] = [];
    for (const pos of db.positions) {
      if (pos.marketId !== market.id) continue;
      const scope: 'USER' | 'LP' = pos.accountScope === 'LP' ? 'LP' : 'USER';
      const winShares = winningSide === 'A' ? pos.sharesA : pos.sharesB;
      const loseShares = winningSide === 'A' ? pos.sharesB : pos.sharesA;
      const posPayout = Math.round(winShares * CONTRACT_PAYOUT_KZ);
      const totalCost =
        (pos.costBasisAKz ?? 0) + (pos.costBasisBKz ?? 0) > 0
          ? (pos.costBasisAKz ?? 0) + (pos.costBasisBKz ?? 0)
          : pos.investedKz;
      const walletRef = db.wallets?.[pos.userId];
      const lpRef = scope === 'LP' ? db.liquidityProviders.find((l) => l.userId === pos.userId) : undefined;
      items.push({
        itemKey: `${market.id}:${scope}:${pos.userId}`,
        recipientType: scope,
        userId: pos.userId,
        userName: lpRef?.legalName ?? walletRef?.userName ?? pos.userId,
        winningShares: winShares,
        losingShares: loseShares,
        grossPayoutKz: posPayout,
        costBasisKz: totalCost,
        netPnlKz: posPayout - totalCost,
        paid: false,
      });
    }

    const remainingWinningPoolShares =
      winningSide === 'A' ? market.poolSharesA : market.poolSharesB;
    const poolWinningEscrowReturnKz = remainingWinningPoolShares * CONTRACT_PAYOUT_KZ;
    const poolCashReturnKz = Math.max(0, market.poolCashKz);
    const creatorReturnKz = poolWinningEscrowReturnKz + poolCashReturnKz;
    const creatorInitialCapitalKz = market.isEnterpriseMarket
      ? (market.enterpriseAllocationKz ?? 0)
      : (market.initialCreatorDepositKz ?? market.marketEscrowKz);
    const creatorCommissionsKz = market.isEnterpriseMarket ? 0 : (market.creatorCommissionTotalKz ?? 0);

    items.push({
      itemKey: `${market.id}:${market.isEnterpriseMarket ? 'ENTERPRISE_POOL' : 'CREATOR_POOL'}:${market.creatorId}`,
      recipientType: market.isEnterpriseMarket ? 'ENTERPRISE_POOL' : 'CREATOR_POOL',
      userId: market.creatorId,
      userName: market.isEnterpriseMarket ? 'Tesouraria Empresarial' : market.creatorId,
      winningShares: remainingWinningPoolShares,
      losingShares: winningSide === 'A' ? market.poolSharesB : market.poolSharesA,
      grossPayoutKz: creatorReturnKz,
      costBasisKz: creatorInitialCapitalKz,
      netPnlKz: creatorReturnKz - creatorInitialCapitalKz + creatorCommissionsKz,
      paid: false,
    });

    settlement = {
      id: `STL-${now}-${Math.floor(Math.random() * 900 + 100)}`,
      marketId: market.id,
      escrowId: market.escrowId,
      winningSide,
      status: 'RESOLVING',
      startedAt: now,
      winningSharesPaidTotal: items.reduce((s, i) => s + i.winningShares, 0),
      losingSharesExpiredTotal: items.reduce((s, i) => s + i.losingShares, 0),
      userPayoutTotalKz: items
        .filter((i) => i.recipientType === 'USER')
        .reduce((s, i) => s + i.grossPayoutKz, 0),
      lpPayoutTotalKz: items
        .filter((i) => i.recipientType === 'LP')
        .reduce((s, i) => s + i.grossPayoutKz, 0),
      poolWinningSharesRemaining: remainingWinningPoolShares,
      poolCashReturnedKz: poolCashReturnKz,
      creatorReturnKz,
      creatorInitialCapitalKz,
      creatorCommissionsKz,
      creatorNetPnlKz: creatorReturnKz - creatorInitialCapitalKz + creatorCommissionsKz,
      enterpriseAllocationKz: market.isEnterpriseMarket ? (market.enterpriseAllocationKz ?? 0) : 0,
      enterpriseNetResultKz: market.isEnterpriseMarket
        ? creatorReturnKz - (market.enterpriseAllocationKz ?? 0)
        : 0,
      totalEscrowSettledKz:
        items
          .filter((i) => i.recipientType === 'USER' || i.recipientType === 'LP')
          .reduce((s, i) => s + i.grossPayoutKz, 0) + poolWinningEscrowReturnKz,
      items,
      notes: `Liquidação atómica ${market.escrowId} · Vencedor ${winningSide === 'A' ? market.optionALabel : market.optionBLabel}`,
    };
    db.settlements = [settlement, ...db.settlements].slice(0, 200);
  }

  let payoutCurrentUserKz = 0;
  let winningContractsCurrentUser = 0;
  let paidThisRun = 0;

  // Phase 4 & 5: Idempotent item-by-item settlement (prevents duplicate payouts on retry)
  for (const item of settlement.items) {
    if (item.paid) {
      if (item.recipientType === 'USER' && item.userId === db.user.id) {
        payoutCurrentUserKz = item.grossPayoutKz;
        winningContractsCurrentUser = item.winningShares;
      }
      continue;
    }

    if (item.recipientType === 'USER' || item.recipientType === 'LP') {
      const scope: 'USER' | 'LP' = item.recipientType === 'LP' ? 'LP' : 'USER';
      const pos = getScopedPosition(market.id, item.userId, scope);
      const posPayout = item.grossPayoutKz;
      const totalCost = item.costBasisKz;
      const pnlDelta = item.netPnlKz;

      if (pos) {
        pos.realizedPnlKz += pnlDelta;
        if (pnlDelta >= 0) pos.realizedProfitKz = (pos.realizedProfitKz ?? 0) + pnlDelta;
        else pos.realizedLossKz = (pos.realizedLossKz ?? 0) + Math.abs(pnlDelta);
        pos.reservedSharesA = 0;
        pos.reservedSharesB = 0;
        pos.costBasisAKz = 0;
        pos.costBasisBKz = 0;
      }

      if (scope === 'LP') {
        const lp = db.liquidityProviders.find((l) => l.userId === item.userId);
        if (lp) {
          lp.availableCapitalKz += posPayout;
          lp.inPositionsKz = Math.max(0, lp.inPositionsKz - totalCost);
          if (pnlDelta >= 0) lp.realizedProfitKz += pnlDelta;
          else lp.realizedLossKz += Math.abs(pnlDelta);
          lp.updatedAt = Date.now();
          pushLpOperation({
            lpUserId: item.userId,
            marketId: market.id,
            operationType: 'RESOLUTION_SETTLE',
            quantity: item.winningShares,
            amountKz: posPayout,
            feeKz: 0,
            realizedPnlDeltaKz: pnlDelta,
            details: `Liquidação Resolução (${item.winningShares}× 100 Kz · Resultado ${
              winningSide === 'A' ? market.optionALabel : market.optionBLabel
            } · P&L ${pnlDelta >= 0 ? '+' : ''}${pnlDelta} Kz)`,
          });
        }
        if (posPayout > 0) {
          pushLedger({
            debitAccount: market.escrowId,
            creditAccount: `LP_AVAILABLE:${item.userId}`,
            amountKz: posPayout,
            description: `Liquidação LP ${item.winningShares}× ${CONTRACT_PAYOUT_KZ} Kz (${
              winningSide === 'A' ? market.optionALabel : market.optionBLabel
            })`,
            referenceId: settlement.id,
          });
        }
      } else {
        const holderWallet = getOrCreateWalletById(item.userId);
        holderWallet.investedCapitalKz = Math.max(0, holderWallet.investedCapitalKz - (pos?.investedKz ?? totalCost));
        if (posPayout > 0) {
          holderWallet.walletBalanceKz += posPayout;
          pushLedger({
            debitAccount: market.escrowId,
            creditAccount: `USER_AVAILABLE:${item.userId}`,
            amountKz: posPayout,
            description: `Liquidação ${item.winningShares}× ${CONTRACT_PAYOUT_KZ} Kz (${
              winningSide === 'A' ? market.optionALabel : market.optionBLabel
            })`,
            referenceId: settlement.id,
          });
        }
        if (item.userId === db.user.id) {
          payoutCurrentUserKz = posPayout;
          winningContractsCurrentUser = item.winningShares;
          if (posPayout > 0) {
            pushTransaction({
              type: TransactionType.MARKET_PAYOUT,
              title: `Liquidação Mercado (${item.winningShares}× 100 Kz): ${
                winningSide === 'A' ? market.optionALabel : market.optionBLabel
              }`,
              amountKz: posPayout,
              feeKz: 0,
              methodLabel: `Resolução ${market.escrowId}`,
            });
          }
        }
      }
    } else {
      // Pool settlement item (CREATOR_POOL or ENTERPRISE_POOL)
      const poolWinningEscrowReturnKz = settlement.poolWinningSharesRemaining * CONTRACT_PAYOUT_KZ;
      const poolCashReturnKz = settlement.poolCashReturnedKz;
      const creatorReturnKz = item.grossPayoutKz;

      if (creatorReturnKz > 0 && !market.isEnterpriseMarket) {
        const creatorWallet = getOrCreateWalletById(market.creatorId);
        const creatorOrigDeposit = market.initialCreatorDepositKz ?? market.marketEscrowKz;
        creatorWallet.walletBalanceKz += creatorReturnKz;
        creatorWallet.investedCapitalKz = Math.max(
          0,
          creatorWallet.investedCapitalKz - creatorOrigDeposit
        );
      }
      market.creatorSettledReturnKz = creatorReturnKz;

      if (market.isEnterpriseMarket && (market.enterpriseAllocationKz ?? 0) > 0) {
        const corpAlloc = market.enterpriseAllocationKz ?? 0;
        const loss = Math.max(0, corpAlloc - creatorReturnKz);
        if (loss > 0) {
          db.treasury.realizedCorporateLossKz += loss;
        }
        db.treasury.allocatedLiquidityKz = Math.max(0, db.treasury.allocatedLiquidityKz - corpAlloc);
      }

      if (poolWinningEscrowReturnKz > 0) {
        pushLedger({
          debitAccount: market.escrowId,
          creditAccount: market.isEnterpriseMarket ? 'ENTERPRISE_TREASURY_RETURN' : `USER_AVAILABLE:${market.creatorId}`,
          amountKz: poolWinningEscrowReturnKz,
          description: `Liquidação Pool (${settlement.poolWinningSharesRemaining} shares vencedoras restantes × 100 Kz)`,
          referenceId: settlement.id,
        });
      }
      if (poolCashReturnKz > 0) {
        pushLedger({
          debitAccount: `MARKET_POOL_CASH:${market.escrowId}`,
          creditAccount: market.isEnterpriseMarket ? 'ENTERPRISE_TREASURY_RETURN' : `USER_AVAILABLE:${market.creatorId}`,
          amountKz: poolCashReturnKz,
          description: `Retorno caixa líquido da piscina LMSR (${market.escrowId})`,
          referenceId: settlement.id,
        });
      }
    }

    item.paid = true;
    item.paidAt = Date.now();
    paidThisRun += 1;

    if (
      options?.simulateFailureAfterFirstItem &&
      PLATFORM_MODE === 'SANDBOX' &&
      paidThisRun === 1 &&
      settlement.items.some((it) => !it.paid)
    ) {
      settlement.status = 'FAILED_PARTIAL';
      market.status = 'RESOLVING';
      market.version = (market.version ?? 1) + 1;
      syncPrimaryUserFromWallet();
      return {
        payoutCurrentUserKz,
        winningContractsCurrentUser,
        creatorReturnKz: settlement.creatorReturnKz,
        totalEscrowSettledKz: settlement.totalEscrowSettledKz,
        settlement,
        simulatedFailure: true,
      };
    }
  }

  settlement.status = 'SETTLED';
  settlement.completedAt = Date.now();

  market.marketEscrowKz = 0;
  market.activePairs = 0;
  market.poolSharesA = 0;
  market.poolSharesB = 0;
  market.poolCashKz = 0;
  market.status = 'SETTLED';
  market.isResolved = true;
  market.version = (market.version ?? 1) + 1;
  market.officialPricing = computeOfficialMarketPricing(market);
  syncPrimaryUserFromWallet();

  return {
    payoutCurrentUserKz,
    winningContractsCurrentUser,
    creatorReturnKz: settlement.creatorReturnKz,
    totalEscrowSettledKz: settlement.totalEscrowSettledKz,
    settlement,
  };
}

function executeOrderRequest(
  marketId: string,
  req: express.Request,
  accountScope: 'USER' | 'LP' = 'USER'
): { status: number; body: unknown; afterCommit?: () => void } {
  const actor = resolveActor(req);
  const market = db.markets.find((m) => m.id === marketId);
  if (!market) {
    return { status: 404, body: { error: 'Mercado não encontrado.' } };
  }

  const expectedVersionRaw = req.body?.expectedVersion;
  const rejectStale = req.body?.rejectStale === true;
  if (
    expectedVersionRaw !== undefined &&
    expectedVersionRaw !== null &&
    rejectStale &&
    Number(expectedVersionRaw) !== market.version
  ) {
    return {
      status: 409,
      body: {
        error: `Conflito de versão: mercado atualizado para v${market.version} antes da confirmação.`,
        currentVersion: market.version,
        market,
      },
    };
  }

  const action = req.body?.action as OrderAction;
  const orderKind = (accountScope === 'LP' ? 'LIMIT' : req.body?.orderKind) as OrderKind;
  const side = req.body?.side as MarketSide;
  const contracts = Math.floor(Number(req.body?.contracts ?? 0));
  const budgetKz =
    accountScope === 'USER' && req.body?.budgetKz !== undefined && Number(req.body.budgetKz) > 0
      ? Math.floor(Number(req.body.budgetKz))
      : undefined;
  const limitPriceKz = req.body?.limitPriceKz
    ? Math.round(Number(req.body.limitPriceKz))
    : undefined;

  if (
    !['BUY', 'SELL'].includes(action) ||
    !['MARKET', 'LIMIT'].includes(orderKind) ||
    !['A', 'B'].includes(side)
  ) {
    return { status: 400, body: { error: 'Parâmetros de ordem inválidos.' } };
  }

  if (accountScope === 'LP' && (!limitPriceKz || limitPriceKz < 1 || limitPriceKz > 99)) {
    return { status: 400, body: { error: 'Ofertas LP devem ter preço entre 1 Kz e 99 Kz.' } };
  }

  // Risk Halt protection: Level 5 blocks risk-increasing BUY orders (only SELL reduction allowed)
  if (db.risk.level >= 5 && action === 'BUY') {
    return {
      status: 400,
      body: {
        error:
          db.risk.haltedReason ||
          'Operações de compra suspensas pelo Controlo de Risco (Nível 5 · HALTED). Apenas redução de posição é permitida.',
      },
    };
  }

  let lpProfile: LiquidityProviderProfile | undefined;
  if (accountScope === 'LP') {
    lpProfile = ensureProgramProfilesIfLoggedIn(actor.userId, actor.userName).lp;
    if (!lpProfile) {
      return {
        status: 403,
        body: { error: 'Inicie sessão na sua conta para operar como Provedor LP.' },
      };
    }
    if (lpProfile.status !== 'APPROVED') {
      return {
        status: 403,
        body: { error: `Fornecedor não aprovado (estado atual: ${lpProfile.status}).` },
      };
    }
    if (market.allowLpLiquidity === false) {
      return {
        status: 403,
        body: { error: 'O criador ou administração não autorizou Provedores LP neste mercado.' },
      };
    }
    if (
      lpProfile.allowedMarketIds !== 'ALL' &&
      !lpProfile.allowedMarketIds.includes(market.id)
    ) {
      return {
        status: 403,
        body: { error: 'Fornecedor não autorizado para negociar neste mercado.' },
      };
    }
  }

  const existingPos = getScopedPosition(market.id, actor.userId, accountScope);
  const availableBudgetKz =
    accountScope === 'LP' ? lpProfile!.availableCapitalKz : actor.walletBalanceKz;

  const { updatedMarket, quote, restingOrder, orderId, tradeId } =
    applyHybridOrderToMarket(market, {
      userId: actor.userId,
      userName: accountScope === 'LP' ? lpProfile!.legalName : actor.userName,
      accountScope,
      action,
      orderKind,
      side,
      contracts,
      budgetKz,
      limitPriceKz,
      walletBalanceKz: availableBudgetKz,
      position: existingPos,
      feeConfig: {
        ...db.feeConfig,
        lpTakerExempt: lpProfile?.lpTakerExempt ?? false,
      },
    });

  if (!quote.isAllowed) {
    return { status: 400, body: { error: quote.blockReason ?? 'Ordem rejeitada.' } };
  }

  // Enforce strict share custody on any CLOB fill where maker is selling shares
  for (const fill of quote.fills) {
    if (
      (action === 'BUY' && fill.matchType === 'SAME_SIDE') ||
      (action === 'SELL' && fill.matchType === 'CROSS_MERGE')
    ) {
      const makerPos = getScopedPosition(market.id, fill.makerUserId, fill.makerAccountScope);
      const makerOwned = makerPos ? (fill.makerSide === 'A' ? makerPos.sharesA : makerPos.sharesB) : 0;
      if (makerOwned < fill.contracts) {
        return {
          status: 400,
          body: {
            error: `Ordem ${fill.orderId} de ${fill.makerUserName} sem lastro reconciliado no Escrow (${makerOwned}/${fill.contracts} shares). Execute a reconciliação do mercado antes de negociar contra esta oferta.`,
          },
        };
      }
    }
  }

  const executedQty = quote.clobContracts + quote.lmsrContracts;
  const executedBase = quote.clobValueKz + quote.lmsrValueKz;

  // Enforce LP risk & capital commitment limits before committing
  if (accountScope === 'LP' && lpProfile) {
    const exp = getLpExposureMetrics(lpProfile, market.id);
    const additionalCommitKz =
      action === 'BUY' ? quote.baseAmountKz : quote.restingContracts * quote.limitPriceKz;
    if (action === 'BUY' && exp.totalCommittedCapitalKz + quote.baseAmountKz > lpProfile.maxCommittedCapitalKz) {
      const alertMsg = `Limite global de capital comprometido (${lpProfile.maxCommittedCapitalKz} Kz) excedido em ${market.id}.`;
      lpProfile.riskAlerts = [alertMsg, ...lpProfile.riskAlerts].slice(0, 12);
      pushLpOperation({
        lpUserId: lpProfile.userId,
        marketId: market.id,
        operationType: 'LIMIT_ALERT',
        amountKz: quote.baseAmountKz,
        feeKz: 0,
        realizedPnlDeltaKz: 0,
        details: alertMsg,
      });
      pushAudit('LP_LIMIT_BREACH', lpProfile.id, alertMsg, actor.userId, actor.role);
      persistServerDb();
      return { status: 400, body: { error: `Suspensão de oferta: ${alertMsg}` } };
    }
    if (exp.marketExposureKz + additionalCommitKz > lpProfile.maxMarketExposureKz) {
      const alertMsg = `Limite de exposição por mercado (${lpProfile.maxMarketExposureKz} Kz) excedido em ${market.id}.`;
      lpProfile.riskAlerts = [alertMsg, ...lpProfile.riskAlerts].slice(0, 12);
      pushLpOperation({
        lpUserId: lpProfile.userId,
        marketId: market.id,
        operationType: 'LIMIT_ALERT',
        amountKz: additionalCommitKz,
        feeKz: 0,
        realizedPnlDeltaKz: 0,
        details: alertMsg,
      });
      pushAudit('LP_EXPOSURE_BREACH', lpProfile.id, alertMsg, actor.userId, actor.role);
      persistServerDb();
      return { status: 400, body: { error: `Suspensão de oferta: ${alertMsg}` } };
    }
  }

  const actorDebitAcct =
    accountScope === 'LP' ? `LP_AVAILABLE:${actor.userId}` : `USER_AVAILABLE:${actor.userId}`;
  const actorReserveAcct =
    accountScope === 'LP' ? `LP_RESERVED:${actor.userId}` : `USER_RESERVED:${actor.userId}`;
  const actorNameDisplay = accountScope === 'LP' && lpProfile ? lpProfile.legalName : actor.userName;

  if (action === 'BUY') {
    const totalDebit = quote.baseAmountKz + quote.feeKz;
    if (totalDebit > availableBudgetKz) {
      return { status: 400, body: { error: 'Saldo disponível insuficiente no backend.' } };
    }

    const restingReserve = restingOrder?.reservedKz ?? 0;
    if (accountScope === 'LP' && lpProfile) {
      lpProfile.availableCapitalKz -= totalDebit;
      lpProfile.reservedCapitalKz += restingReserve;
      lpProfile.feesPaidKz += quote.executedFeeKz;
      lpProfile.updatedAt = Date.now();
    } else {
      actor.walletBalanceKz -= totalDebit;
      actor.reservedBalanceKz += restingReserve;
    }

    for (const fill of quote.fills) {
      const makerAcctAvail =
        fill.makerAccountScope === 'LP'
          ? `LP_AVAILABLE:${fill.makerUserId}`
          : `USER_AVAILABLE:${fill.makerUserId}`;
      const makerAcctRes =
        fill.makerAccountScope === 'LP'
          ? `LP_RESERVED:${fill.makerUserId}`
          : `USER_RESERVED:${fill.makerUserId}`;

      if (fill.matchType === 'CROSS_MINT') {
        applyBuyFillToAccount({
          userId: fill.makerUserId,
          userName: fill.makerUserName,
          accountScope: fill.makerAccountScope,
          market,
          side: fill.makerSide,
          qty: fill.contracts,
          grossCostKz: fill.makerGrossKz,
          feeKz: fill.makerFeeKz,
          reservedReleasedKz: fill.makerReservedReleasedKz,
          refId: tradeId ?? orderId,
        });

        pushLedger({
          debitAccount: makerAcctRes,
          creditAccount: market.escrowId,
          amountKz: fill.makerGrossKz,
          description: `Cruzamento CLOB ${fill.orderId}: ${fill.contracts}× ${
            fill.makerSide === 'A' ? market.optionALabel : market.optionBLabel
          } @ ${fill.makerPriceKz} Kz`,
          referenceId: tradeId ?? orderId,
        });
        pushLedger({
          debitAccount: actorDebitAcct,
          creditAccount: market.escrowId,
          amountKz: fill.contracts * fill.takerPriceKz,
          description: `Emissão Par Atómico ${tradeId ?? orderId}: ${fill.contracts}× ${
            side === 'A' ? market.optionALabel : market.optionBLabel
          } @ ${fill.takerPriceKz} Kz`,
          referenceId: tradeId ?? orderId,
        });
        if (fill.makerFeeKz > 0) {
          recordEligibleTradingFeeAndCreatorCommission({
            market: updatedMarket,
            tradeId: tradeId ?? orderId,
            grossTradeKz: fill.makerGrossKz,
            totalFeeKz: fill.makerFeeKz,
            debitAccount: makerAcctAvail,
            description: `Taxa Maker LP (${fill.orderId})`,
          });
        }
      } else if (fill.matchType === 'SAME_SIDE') {
        const sellerProceeds = fill.contracts * fill.takerPriceKz;
        applySellFillToAccount({
          userId: fill.makerUserId,
          userName: fill.makerUserName,
          accountScope: fill.makerAccountScope,
          market,
          side: fill.makerSide,
          qty: fill.contracts,
          grossProceedsKz: sellerProceeds,
          feeKz: fill.makerFeeKz,
          isMakerOrder: true,
          refId: tradeId ?? orderId,
        });

        pushLedger({
          debitAccount: actorDebitAcct,
          creditAccount: makerAcctAvail,
          amountKz: sellerProceeds,
          description: `Troca direta CLOB ${tradeId ?? orderId} (${fill.orderId})`,
          referenceId: tradeId ?? orderId,
        });
        if (fill.makerFeeKz > 0) {
          recordEligibleTradingFeeAndCreatorCommission({
            market: updatedMarket,
            tradeId: tradeId ?? orderId,
            grossTradeKz: sellerProceeds,
            totalFeeKz: fill.makerFeeKz,
            debitAccount: makerAcctAvail,
            description: `Taxa Maker LP venda (${fill.orderId})`,
          });
        }
      }
    }

    if (quote.lmsrValueKz > 0) {
      pushLedger({
        debitAccount: actorDebitAcct,
        creditAccount: `MARKET_POOL_CASH:${market.escrowId}`,
        amountKz: quote.lmsrValueKz,
        description: `Compra LMSR ${quote.lmsrContracts}× ${
          side === 'A' ? market.optionALabel : market.optionBLabel
        } (${tradeId ?? orderId})`,
        referenceId: tradeId ?? orderId,
      });
      const poolAvailBefore = side === 'A' ? market.poolSharesA : market.poolSharesB;
      const lmsrExtraMint = Math.max(0, quote.lmsrContracts - poolAvailBefore);
      if (lmsrExtraMint > 0) {
        pushLedger({
          debitAccount: `MARKET_POOL_CASH:${market.escrowId}`,
          creditAccount: market.escrowId,
          amountKz: lmsrExtraMint * CONTRACT_PAYOUT_KZ,
          description: `Emissão LMSR ${lmsrExtraMint} novos pares garantidos (${lmsrExtraMint * CONTRACT_PAYOUT_KZ} Kz)`,
          referenceId: tradeId ?? orderId,
        });
      }
    }

    if (executedQty > 0) {
      applyBuyFillToAccount({
        userId: actor.userId,
        userName: actorNameDisplay,
        accountScope,
        market,
        side,
        qty: executedQty,
        grossCostKz: executedBase,
        feeKz: 0, // already debited above from actor available balance
        reservedReleasedKz: 0,
        refId: tradeId ?? orderId,
      });
    } else if (restingOrder) {
      // Ensure position row exists if resting limit order reserves capital
      if (accountScope === 'LP' && lpProfile) {
        pushLpOperation({
          lpUserId: actor.userId,
          marketId: market.id,
          orderId: restingOrder.id,
          operationType: 'ORDER_CREATE',
          side,
          action: 'BUY',
          quantity: restingOrder.quantity,
          priceKz: restingOrder.priceKz,
          amountKz: restingReserve,
          feeKz: 0,
          realizedPnlDeltaKz: 0,
          details: `Oferta LP Compra ${restingOrder.quantity}× @ ${restingOrder.priceKz} Kz colocada no CLOB`,
        });
      }
    }

    if (quote.executedFeeKz > 0) {
      recordEligibleTradingFeeAndCreatorCommission({
        market: updatedMarket,
        tradeId: tradeId ?? orderId,
        grossTradeKz: executedBase,
        totalFeeKz: quote.executedFeeKz,
        debitAccount: actorDebitAcct,
        description: `Comissão Taker compra (${orderId})`,
      });
    }

    if (restingReserve > 0 && restingOrder) {
      pushLedger({
        debitAccount: actorDebitAcct,
        creditAccount: actorReserveAcct,
        amountKz: restingReserve,
        description: `Reserva Ordem Limitada ${restingOrder.id} (${restingOrder.quantity}× @ ${restingOrder.priceKz} Kz · Maker)`,
        referenceId: restingOrder.id,
      });
    }
  } else {
    const owned = existingPos ? (side === 'A' ? existingPos.sharesA : existingPos.sharesB) : 0;
    const locked = existingPos
      ? side === 'A'
        ? existingPos.reservedSharesA
        : existingPos.reservedSharesB
      : 0;
    if (quote.contractsRequested > Math.max(0, owned - locked)) {
      return {
        status: 400,
        body: { error: 'Contratos disponíveis insuficientes para venda.' },
      };
    }

    for (const fill of quote.fills) {
      const makerAcctAvail =
        fill.makerAccountScope === 'LP'
          ? `LP_AVAILABLE:${fill.makerUserId}`
          : `USER_AVAILABLE:${fill.makerUserId}`;
      const makerAcctRes =
        fill.makerAccountScope === 'LP'
          ? `LP_RESERVED:${fill.makerUserId}`
          : `USER_RESERVED:${fill.makerUserId}`;

      if (fill.matchType === 'SAME_SIDE') {
        applyBuyFillToAccount({
          userId: fill.makerUserId,
          userName: fill.makerUserName,
          accountScope: fill.makerAccountScope,
          market,
          side: fill.makerSide,
          qty: fill.contracts,
          grossCostKz: fill.makerGrossKz,
          feeKz: fill.makerFeeKz,
          reservedReleasedKz: fill.makerReservedReleasedKz,
          refId: tradeId ?? orderId,
        });
        pushLedger({
          debitAccount: makerAcctRes,
          creditAccount: actorDebitAcct,
          amountKz: fill.contracts * fill.takerPriceKz,
          description: `Venda CLOB ${tradeId ?? orderId} contra ${fill.orderId}`,
          referenceId: tradeId ?? orderId,
        });
        if (fill.makerFeeKz > 0) {
          recordEligibleTradingFeeAndCreatorCommission({
            market: updatedMarket,
            tradeId: tradeId ?? orderId,
            grossTradeKz: fill.makerGrossKz,
            totalFeeKz: fill.makerFeeKz,
            debitAccount: makerAcctAvail,
            description: `Taxa Maker LP compra (${fill.orderId})`,
          });
        }
      } else if (fill.matchType === 'CROSS_MERGE') {
        const counterProceeds = fill.contracts * fill.makerPriceKz;
        applySellFillToAccount({
          userId: fill.makerUserId,
          userName: fill.makerUserName,
          accountScope: fill.makerAccountScope,
          market,
          side: fill.makerSide,
          qty: fill.contracts,
          grossProceedsKz: counterProceeds,
          feeKz: fill.makerFeeKz,
          isMakerOrder: true,
          refId: tradeId ?? orderId,
        });
        pushLedger({
          debitAccount: market.escrowId,
          creditAccount: makerAcctAvail,
          amountKz: counterProceeds,
          description: `Fusão Par CLOB ${tradeId ?? orderId}: retorno Maker ${fill.orderId}`,
          referenceId: tradeId ?? orderId,
        });
        pushLedger({
          debitAccount: market.escrowId,
          creditAccount: actorDebitAcct,
          amountKz: fill.contracts * fill.takerPriceKz,
          description: `Fusão Par CLOB ${tradeId ?? orderId}: retorno Taker ${orderId}`,
          referenceId: tradeId ?? orderId,
        });
        if (fill.makerFeeKz > 0) {
          recordEligibleTradingFeeAndCreatorCommission({
            market: updatedMarket,
            tradeId: tradeId ?? orderId,
            grossTradeKz: counterProceeds,
            totalFeeKz: fill.makerFeeKz,
            debitAccount: makerAcctAvail,
            description: `Taxa Maker LP fusão (${fill.orderId})`,
          });
        }
      }
    }

    if (quote.lmsrValueKz > 0) {
      pushLedger({
        debitAccount: `MARKET_POOL_CASH:${market.escrowId}`,
        creditAccount: actorDebitAcct,
        amountKz: quote.lmsrValueKz,
        description: `Venda antecipada LMSR ${quote.lmsrContracts}× ${
          side === 'A' ? market.optionALabel : market.optionBLabel
        } (${tradeId ?? orderId})`,
        referenceId: tradeId ?? orderId,
      });
    }

    if (executedQty > 0) {
      applySellFillToAccount({
        userId: actor.userId,
        userName: actorNameDisplay,
        accountScope,
        market,
        side,
        qty: executedQty,
        grossProceedsKz: executedBase,
        feeKz: quote.executedFeeKz,
        isMakerOrder: false,
        refId: tradeId ?? orderId,
      });

      if (quote.executedFeeKz > 0) {
        recordEligibleTradingFeeAndCreatorCommission({
          market: updatedMarket,
          tradeId: tradeId ?? orderId,
          grossTradeKz: executedBase,
          totalFeeKz: quote.executedFeeKz,
          debitAccount: actorDebitAcct,
          description: `Taxa Venda Antecipada (${orderId})`,
        });
      }
    }

    // Reserve shares for unexecuted resting SELL portion
    if (quote.restingContracts > 0) {
      const targetPos = getScopedPosition(market.id, actor.userId, accountScope);
      if (targetPos) {
        if (side === 'A') targetPos.reservedSharesA += quote.restingContracts;
        else targetPos.reservedSharesB += quote.restingContracts;
      }
      if (accountScope === 'LP' && restingOrder) {
        pushLpOperation({
          lpUserId: actor.userId,
          marketId: market.id,
          orderId: restingOrder.id,
          operationType: 'ORDER_CREATE',
          side,
          action: 'SELL',
          quantity: restingOrder.quantity,
          priceKz: restingOrder.priceKz,
          amountKz: restingOrder.quantity * restingOrder.priceKz,
          feeKz: 0,
          realizedPnlDeltaKz: 0,
          details: `Oferta LP Venda ${restingOrder.quantity}× @ ${restingOrder.priceKz} Kz colocada no CLOB`,
        });
      }
    }
  }

  db.markets = db.markets.map((m) => (m.id === market.id ? updatedMarket : m));

  const sideLabel = side === 'A' ? market.optionALabel : market.optionBLabel;
  if (accountScope === 'USER' && actor.userId === db.user.id) {
    pushTransaction({
      type:
        action === 'BUY'
          ? restingOrder && executedQty === 0
            ? TransactionType.MARKET_ORDER_RESERVE
            : TransactionType.MARKET_BUY
          : TransactionType.MARKET_SELL,
      title: `${action === 'BUY' ? 'Compra' : 'Venda'} ${quote.contractsRequested}× ${sideLabel} @ ${quote.avgPriceKz} Kz`,
      amountKz: quote.totalWalletImpactKz,
      feeKz: quote.feeKz,
      methodLabel:
        quote.changeRefundedKz > 0
          ? `${quote.engineLabel} · Troco ${quote.changeRefundedKz} Kz`
          : quote.engineLabel,
    });
  }
  pushAudit(
    `${accountScope === 'LP' ? 'LP_' : ''}ORDER_${action}`,
    orderId,
    `${quote.contractsRequested}× ${sideLabel} (${orderKind}) · Executado ${executedQty}, Livro ${quote.restingContracts}, Taxa ${quote.executedFeeKz} Kz`,
    actor.userId,
    actor.role
  );

  persistServerDb();
  const committedMarket = db.markets.find((m) => m.id === market.id) ?? updatedMarket;

  const trocoMsg =
    quote.changeRefundedKz > 0
      ? ` Troco não executado de ${quote.changeRefundedKz} Kz mantido no saldo.`
      : '';

  const outcomeSide: MarketRealtimeEvent['outcome'] =
    executedQty > 0 ? (side === 'A' ? 'SIM' : 'NÃO') : 'NONE';

  return {
    status: 200,
    body: {
      state: sanitizeStateForActor(db, actor),
      wallet: buildWalletSummary(req),
      market: committedMarket,
      quote,
      orderId,
      tradeId,
      message:
        executedQty > 0 && quote.restingContracts > 0
          ? `${executedQty} executados (${quote.engineLabel}) + ${quote.restingContracts} no Livro (${orderId}).${trocoMsg}`
          : executedQty > 0
            ? `Ordem ${orderId} (${quote.engineLabel}): ${executedQty}× ${sideLabel} @ ${quote.avgPriceKz} Kz (Taxa ${quote.executedFeeKz} Kz).${trocoMsg}`
            : `Ordem Limitada ${orderId} registada no Livro: ${quote.restingContracts}× @ ${quote.limitPriceKz} Kz.`,
    },
    afterCommit: () =>
      broadcastRealtimeEvent(
        buildMarketRealtimeEvent('market:updated', committedMarket, {
          outcome: outcomeSide,
          executionPriceKz: executedQty > 0 ? quote.avgPriceKz : null,
          executedQuantity: executedQty,
        })
      ),
  };
}

function cancelOrderById(
  orderId: string,
  req: express.Request,
  scopedMarketId?: string,
  requiredScope?: 'USER' | 'LP'
): Promise<{ status: number; body: unknown }> {
  return withStateLock(() => {
    const actor = resolveActor(req);
    const market = scopedMarketId
      ? db.markets.find((m) => m.id === scopedMarketId)
      : db.markets.find((m) => m.orderBook.some((o) => o.id === orderId));

    if (!market) {
      return { status: 404, body: { error: 'Mercado ou ordem não encontrada.' } };
    }
    const order = market.orderBook.find(
      (o) =>
        o.id === orderId &&
        o.userId === actor.userId &&
        (!requiredScope || (o.accountScope ?? 'USER') === requiredScope)
    );
    if (!order) {
      return { status: 404, body: { error: 'Ordem aberta não encontrada.' } };
    }

    const scope: 'USER' | 'LP' = order.accountScope === 'LP' ? 'LP' : 'USER';
    market.orderBook = market.orderBook.filter((o) => o.id !== order.id);
    market.version = (market.version ?? 1) + 1;

    if (order.action === 'BUY' && order.reservedKz > 0) {
      if (scope === 'LP') {
        const lp = db.liquidityProviders.find((l) => l.userId === actor.userId);
        if (lp) {
          const unlock = Math.min(lp.reservedCapitalKz, order.reservedKz);
          lp.reservedCapitalKz -= unlock;
          lp.availableCapitalKz += unlock;
          lp.updatedAt = Date.now();
          pushLedger({
            debitAccount: `LP_RESERVED:${actor.userId}`,
            creditAccount: `LP_AVAILABLE:${actor.userId}`,
            amountKz: unlock,
            description: `Cancelamento Oferta LP ${order.id}`,
            referenceId: order.id,
          });
          pushLpOperation({
            lpUserId: actor.userId,
            marketId: market.id,
            orderId: order.id,
            operationType: 'ORDER_CANCEL',
            side: order.side,
            action: 'BUY',
            quantity: order.remainingQty,
            priceKz: order.priceKz,
            amountKz: unlock,
            feeKz: 0,
            realizedPnlDeltaKz: 0,
            details: `Oferta LP Compra ${order.id} cancelada (+${unlock} Kz libertados)`,
          });
        }
      } else {
        const unlock = Math.min(actor.reservedBalanceKz, order.reservedKz);
        actor.reservedBalanceKz -= unlock;
        actor.walletBalanceKz += unlock;
        pushLedger({
          debitAccount: `USER_RESERVED:${actor.userId}`,
          creditAccount: `USER_AVAILABLE:${actor.userId}`,
          amountKz: unlock,
          description: `Cancelamento Ordem Limitada ${order.id}`,
          referenceId: order.id,
        });
        if (actor.userId === db.user.id) {
          pushTransaction({
            type: TransactionType.MARKET_ORDER_CANCEL,
            title: `Ordem Limitada Cancelada (${order.remainingQty} contratos)`,
            amountKz: unlock,
            feeKz: 0,
            methodLabel: 'CLOB Cancelamento',
          });
        }
      }
    } else if (order.action === 'SELL') {
      db.positions = db.positions.map((p) =>
        p.marketId === market.id &&
        p.userId === actor.userId &&
        (p.accountScope ?? 'USER') === scope
          ? {
              ...p,
              reservedSharesA:
                order.side === 'A'
                  ? Math.max(0, p.reservedSharesA - order.remainingQty)
                  : p.reservedSharesA,
              reservedSharesB:
                order.side === 'B'
                  ? Math.max(0, p.reservedSharesB - order.remainingQty)
                  : p.reservedSharesB,
            }
          : p
      );
      if (scope === 'LP') {
        pushLpOperation({
          lpUserId: actor.userId,
          marketId: market.id,
          orderId: order.id,
          operationType: 'ORDER_CANCEL',
          side: order.side,
          action: 'SELL',
          quantity: order.remainingQty,
          priceKz: order.priceKz,
          amountKz: 0,
          feeKz: 0,
          realizedPnlDeltaKz: 0,
          details: `Oferta LP Venda ${order.id} cancelada (${order.remainingQty} shares libertadas)`,
        });
      }
    }

    pushAudit(
      scope === 'LP' ? 'LP_ORDER_CANCEL' : 'ORDER_CANCEL',
      order.id,
      `Ordem ${order.id} cancelada no mercado ${market.id}`,
      actor.userId,
      actor.role
    );
    persistServerDb();
    const committedMarket = db.markets.find((m) => m.id === market.id) ?? market;
    broadcastRealtimeEvent(buildMarketRealtimeEvent('market:updated', committedMarket));
    return {
      status: 200,
      body: {
        state: sanitizeStateForActor(db, actor),
        market: committedMarket,
        message: 'Ordem cancelada e saldo/contratos libertados.',
      },
    };
  });
}

async function startServer() {
  const app = express();
  app.use(express.json());

  // ── GET Authoritative State ─────────────────────────────────────────────────
  app.get('/api/state', (req, res) => {
    const actor = resolveActor(req);
    ensureProgramProfilesIfLoggedIn(actor.userId, actor.userName);
    db.risk = computeRiskSnapshot(db.markets, db.treasury);
    res.json(sanitizeStateForActor(db, actor));
  });

  // ── Auth & SANDBOX RBAC Role Management ─────────────────────────────────────
  app.post('/api/auth/login', (req, res) => {
    const name = String(req.body?.name ?? '').trim();
    const email = String(req.body?.email ?? '').trim();
    if (!name || !email) {
      return res.status(400).json({ error: 'Nome e email são obrigatórios.' });
    }
    const parts = name.split(/\s+/);
    const initials =
      parts
        .slice(0, 2)
        .map((p) => p[0]?.toUpperCase() ?? '')
        .join('') || 'BM';
    const cleanCode = `BLC-${initials}${(Math.abs(email.length * 137) % 900) + 100}`;

    const prevUserId = db.user.id;
    const nextUserId = `google-${email.toLowerCase()}`;

    if (prevUserId === 'guest-luanda' && nextUserId !== prevUserId) {
      db.positions = db.positions.map((p) =>
        p.userId === prevUserId ? { ...p, userId: nextUserId } : p
      );
      db.markets = db.markets.map((m) => ({
        ...m,
        orderBook: m.orderBook.map((o) =>
          o.userId === prevUserId ? { ...o, userId: nextUserId, userName: name } : o
        ),
      }));
      db.liquidityProviders = db.liquidityProviders.map((lp) =>
        lp.userId === prevUserId ? { ...lp, userId: nextUserId } : lp
      );
      db.marketCreators = db.marketCreators.map((c) =>
        c.userId === prevUserId ? { ...c, userId: nextUserId } : c
      );
    }

    const requestedRole = req.body?.role as UserRole | undefined;
    db.user = {
      id: nextUserId,
      name,
      email,
      avatarInitials: initials,
      location: 'Luanda, AO',
      isLoggedIn: true,
      referralCode: cleanCode,
      role:
        requestedRole && VALID_ROLES.has(requestedRole)
          ? requestedRole
          : db.user.role ?? UserRole.USER,
    };
    const w = getOrCreateWalletById(db.user.id, name);
    w.role = db.user.role;
    ensureProgramProfilesOnState(db, db.user.id, name, email);
    pushAudit('AUTH_LOGIN', db.user.id, `Sessão iniciada como ${db.user.role}`);
    persistServerDb();
    return res.json({ state: sanitizeStateForActor(db, w), message: `Bem-vindo, ${name}!` });
  });

  app.post('/api/auth/logout', (_req, res) => {
    pushAudit('AUTH_LOGOUT', db.user.id, 'Sessão terminada');
    db.user = cloneInitialState().user;
    persistServerDb();
    return res.json({ state: db, message: 'Sessão terminada.' });
  });

  app.post('/api/auth/role', (req, res) => {
    if (PLATFORM_MODE !== 'SANDBOX') {
      return res.status(403).json({ error: 'Alteração de perfil bloqueada fora do modo SANDBOX.' });
    }
    const role = req.body?.role as UserRole;
    if (!VALID_ROLES.has(role)) {
      return res.status(400).json({ error: 'Perfil RBAC inválido.' });
    }
    const actor = resolveActor(req);
    const prevRole = actor.role;
    actor.role = role;
    if (actor.userId === db.user.id) {
      db.user = { ...db.user, role };
    }
    pushAudit(
      'SANDBOX_ROLE_SWITCH',
      actor.userId,
      `Perfil alterado de ${prevRole} para ${role}`,
      actor.userId,
      role
    );
    persistServerDb();
    return res.json({
      state: sanitizeStateForActor(db, actor),
      actor,
      message: `Perfil SANDBOX ativo: ${role}`,
    });
  });

  // ── Real-time SSE Event Stream Fallback ─────────────────────────────────────
  app.get('/api/events', (req, res) => {
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();
    res.write(`data: ${JSON.stringify({ type: 'connected', timestamp: Date.now() })}\n\n`);
    sseClients.add(res);
    req.on('close', () => {
      sseClients.delete(res);
    });
  });

  // ── MarketPay REST Inspection Endpoints (PDF Sec. 12) ──────────────────────
  app.get('/api/markets', (_req, res) => {
    res.json({
      markets: db.markets.map((m) => {
        const pricing = m.officialPricing ?? computeOfficialMarketPricing(m);
        return {
          ...m,
          officialPricing: pricing,
          probA: pricing.probA,
          metricsA: pricing.sideA,
          metricsB: pricing.sideB,
        };
      }),
    });
  });

  app.get('/api/markets/:id', (req, res) => {
    const market = db.markets.find((m) => m.id === req.params.id);
    if (!market) return res.status(404).json({ error: 'Mercado não encontrado.' });
    const pricing = market.officialPricing ?? computeOfficialMarketPricing(market);
    return res.json({
      market: { ...market, officialPricing: pricing },
      officialPricing: pricing,
      probA: pricing.probA,
      metricsA: pricing.sideA,
      metricsB: pricing.sideB,
    });
  });

  app.get('/api/markets/:id/book', (req, res) => {
    const market = db.markets.find((m) => m.id === req.params.id);
    if (!market) return res.status(404).json({ error: 'Mercado não encontrado.' });
    const bidsA = market.orderBook
      .filter((o) => o.side === 'A' && o.action === 'BUY' && o.remainingQty > 0)
      .sort((a, b) => b.priceKz - a.priceKz);
    const asksA = market.orderBook
      .filter((o) => o.side === 'A' && o.action === 'SELL' && o.remainingQty > 0)
      .sort((a, b) => a.priceKz - b.priceKz);
    const bidsB = market.orderBook
      .filter((o) => o.side === 'B' && o.action === 'BUY' && o.remainingQty > 0)
      .sort((a, b) => b.priceKz - a.priceKz);
    const asksB = market.orderBook
      .filter((o) => o.side === 'B' && o.action === 'SELL' && o.remainingQty > 0)
      .sort((a, b) => a.priceKz - b.priceKz);
    return res.json({ marketId: market.id, version: market.version, bidsA, asksA, bidsB, asksB });
  });

  app.get('/api/markets/:id/price', (req, res) => {
    const market = db.markets.find((m) => m.id === req.params.id);
    if (!market) return res.status(404).json({ error: 'Mercado não encontrado.' });
    const pricing = market.officialPricing ?? computeOfficialMarketPricing(market);
    return res.json({
      marketId: market.id,
      version: market.version,
      status: market.status,
      probA: pricing.probA,
      probAPct: pricing.probAPct,
      probBPct: pricing.probBPct,
      availableLiquidityKz: pricing.availableLiquidityKz,
      officialPricing: pricing,
      sideA: { label: market.optionALabel, ammPriceKz: pricing.priceAKz, ...pricing.sideA },
      sideB: { label: market.optionBLabel, ammPriceKz: pricing.priceBKz, ...pricing.sideB },
    });
  });

  app.get('/api/wallet', (req, res) => {
    res.json(buildWalletSummary(req));
  });

  app.get('/api/positions', (req, res) => {
    const actor = resolveActor(req);
    const mine = db.positions.filter((p) => p.userId === actor.userId);
    res.json({ positions: mine });
  });

  app.get('/api/orders/my', (req, res) => {
    const actor = resolveActor(req);
    const myOrders = db.markets.flatMap((m) =>
      m.orderBook.filter((o) => o.userId === actor.userId)
    );
    res.json({ orders: myOrders });
  });

  app.get('/api/trades/my', (req, res) => {
    const actor = resolveActor(req);
    const myTrades = db.markets.flatMap((m) =>
      m.trades.filter((t) => t.userId === actor.userId)
    );
    res.json({ trades: myTrades });
  });

  app.get('/api/treasury', (_req, res) => {
    db.risk = computeRiskSnapshot(db.markets, db.treasury);
    res.json({ treasury: db.treasury, risk: db.risk });
  });

  app.get('/api/audit', (_req, res) => {
    res.json({ auditLogs: db.auditLogs, ledgerEntries: db.ledgerEntries });
  });

  // ── Enterprise Treasury Allocation & Protected Reserve Guard ────────────────
  app.post('/api/treasury/allocate', (req, res) =>
    sendWithIdempotency(req, res, () => {
      const actor = resolveActor(req);
      const rbac = checkRoles(
        actor,
        [UserRole.MASTER_ADMIN, UserRole.MARKET_MANAGER],
        'TREASURY_ALLOCATE',
        String(req.body?.marketId ?? 'TREASURY')
      );
      if (!rbac.allowed) {
        return { status: 403, body: { error: rbac.error } };
      }

      if (db.risk.level >= 5) {
        return {
          status: 400,
          body: { error: 'Alocação bloqueada: Controlo de Risco em Nível 5 (HALTED).' },
        };
      }

      const marketId = String(req.body?.marketId ?? '').trim();
      const rawAmountKz = Math.round(Number(req.body?.amountKz ?? 0));
      const market = db.markets.find((m) => m.id === marketId);
      if (!market) {
        return { status: 404, body: { error: 'Mercado não encontrado.' } };
      }
      if (!market.isEnterpriseMarket) {
        return {
          status: 403,
          body: {
            error:
              'Mercados criados por utilizadores comuns não recebem liquidez da tesouraria empresarial.',
          },
        };
      }

      const pairs = Math.floor(rawAmountKz / CONTRACT_PAYOUT_KZ);
      const allocKz = pairs * CONTRACT_PAYOUT_KZ;
      if (allocKz < CONTRACT_PAYOUT_KZ) {
        return { status: 400, body: { error: 'Mínimo de alocação: 100 Kz (1 par).' } };
      }

      const nextAllocated = db.treasury.allocatedLiquidityKz + allocKz;
      const remainingTotalAfter = db.treasury.totalTreasuryKz - nextAllocated;

      if (
        nextAllocated > db.treasury.maxAllocatableKz ||
        remainingTotalAfter < PROTECTED_TREASURY_RESERVE_KZ
      ) {
        pushAudit(
          'TREASURY_RESERVE_PROTECTED_BLOCK',
          market.id,
          `Tentativa de alocar ${allocKz} Kz bloqueada para preservar reserva inviolável de 50.000 Kz`
        );
        persistServerDb();
        return {
          status: 400,
          body: {
            error: `Bloqueado: limite alocável de ${db.treasury.maxAllocatableKz} Kz e reserva protegida inviolável de ${PROTECTED_TREASURY_RESERVE_KZ} Kz.`,
          },
        };
      }

      db.treasury.allocatedLiquidityKz = nextAllocated;
      market.enterpriseAllocationKz = (market.enterpriseAllocationKz ?? 0) + allocKz;
      market.activePairs += pairs;
      market.marketEscrowKz += allocKz;
      market.poolSharesA += pairs;
      market.poolSharesB += pairs;
      market.totalLiquidityKz += allocKz;
      market.version = (market.version ?? 1) + 1;

      pushLedger({
        debitAccount: 'ENTERPRISE_TREASURY_ALLOCABLE',
        creditAccount: market.escrowId,
        amountKz: allocKz,
        description: `Alocação empresarial aprovada (${pairs} pares) · ${market.question}`,
        referenceId: market.id,
      });
      pushAudit(
        'TREASURY_ALLOCATE',
        market.id,
        `Alocados ${allocKz} Kz da tesouraria empresarial (${pairs} pares) para ${market.id}`
      );
      persistServerDb();
      const committedMarket = db.markets.find((m) => m.id === market.id) ?? market;
      return {
        status: 200,
        body: {
          state: sanitizeStateForActor(db, actor),
          message: `${allocKz} Kz alocados ao mercado empresarial ${market.escrowId} (Reserva de 50.000 Kz intacta).`,
        },
        afterCommit: () =>
          broadcastRealtimeEvent(buildMarketRealtimeEvent('market:updated', committedMarket)),
      };
    })
  );

  // ── SANDBOX Wallet Deposits & Withdrawals ───────────────────────────────────
  app.post('/api/wallet/deposit', (req, res) =>
    sendWithIdempotency(req, res, () => {
      const actor = resolveActor(req);
      const amountKz = Math.round(Number(req.body?.amountKz ?? 0));
      const method = req.body?.method as PaymentMethod;
      if (!Number.isFinite(amountKz) || amountKz < 500) {
        return { status: 400, body: { error: 'Montante mínimo de depósito: 500 Kz.' } };
      }
      if (!PAYMENT_LABELS[method]) {
        return { status: 400, body: { error: 'Método de pagamento angolano inválido.' } };
      }

      const now = Date.now();
      const prefix = method.slice(0, 3);
      const refCode = `${prefix}-${String(now).slice(-6)}`;
      const transfer: SandboxTransfer = {
        id: `trf-${now}`,
        kind: 'DEPOSIT',
        method,
        methodLabel: PAYMENT_LABELS[method],
        referenceCode: refCode,
        destination: actor.userId,
        grossAmountKz: amountKz,
        feeKz: 0,
        netAmountKz: amountKz,
        status: 'PENDING_VALIDATION',
        createdAt: now,
      };

      db.sandboxTransfers = [transfer, ...db.sandboxTransfers];
      pushAudit(
        'WALLET_DEPOSIT_REQ',
        transfer.id,
        `Pedido depósito ${amountKz} Kz via ${PAYMENT_LABELS[method]}`,
        actor.userId,
        actor.role
      );
      persistServerDb();
      return {
        status: 200,
        body: {
          state: sanitizeStateForActor(db, actor),
          transfer,
          message: `Referência ${refCode} gerada (${PAYMENT_LABELS[method]}). Confirme para creditar em SANDBOX.`,
        },
      };
    })
  );

  app.post('/api/wallet/withdraw', (req, res) =>
    sendWithIdempotency(req, res, () => {
      const actor = resolveActor(req);
      const amountKz = Math.round(Number(req.body?.amountKz ?? 0));
      const method = req.body?.method as PaymentMethod;
      const destination = String(req.body?.destination ?? '').trim();

      const minW = db.feeConfig?.minWithdrawalKz ?? 1000;
      const maxW = db.feeConfig?.maxWithdrawalKz ?? 500000;
      if (!Number.isFinite(amountKz) || amountKz < minW) {
        return { status: 400, body: { error: `Levantamento mínimo de ${minW} Kz.` } };
      }
      if (amountKz > maxW) {
        return { status: 400, body: { error: `Levantamento máximo por pedido: ${maxW} Kz.` } };
      }
      if (!PAYMENT_LABELS[method] || destination.length < 4) {
        return {
          status: 400,
          body: { error: 'Indique método e destino (IBAN ou telefone).' },
        };
      }
      if (amountKz > actor.walletBalanceKz) {
        return {
          status: 400,
          body: { error: 'Saldo disponível insuficiente (fundos reservados/garantia não podem ser levantados).' },
        };
      }

      const feeKz = Math.max(100, Math.round(amountKz * WITHDRAWAL_FEE_RATE));
      const netAmountKz = Math.max(0, amountKz - feeKz);
      const now = Date.now();
      const refCode = `LEV-${String(now).slice(-6)}`;

      actor.walletBalanceKz -= amountKz;
      actor.pendingWithdrawalsKz += amountKz;

      const transfer: SandboxTransfer = {
        id: `trf-${now}`,
        kind: 'WITHDRAWAL',
        method,
        methodLabel: PAYMENT_LABELS[method],
        referenceCode: refCode,
        destination: maskBankDestination(destination),
        grossAmountKz: amountKz,
        feeKz,
        netAmountKz,
        status: 'PENDING_VALIDATION',
        createdAt: now,
      };

      db.sandboxTransfers = [transfer, ...db.sandboxTransfers];
      pushLedger({
        debitAccount: `USER_AVAILABLE:${actor.userId}`,
        creditAccount: `USER_PENDING_WITHDRAWAL:${actor.userId}`,
        amountKz,
        description: `Bloqueio de levantamento ${refCode} via ${PAYMENT_LABELS[method]}`,
        referenceId: transfer.id,
      });
      if (actor.userId === db.user.id) {
        pushTransaction({
          type: TransactionType.WITHDRAWAL,
          title: `Levantamento Pendente (${refCode})`,
          amountKz: -amountKz,
          feeKz,
          methodLabel: `${PAYMENT_LABELS[method]} · A validar`,
        });
      }
      pushAudit(
        'WALLET_WITHDRAW_REQ',
        transfer.id,
        `Levantamento ${amountKz} Kz bloqueado (${refCode})`,
        actor.userId,
        actor.role
      );

      persistServerDb();
      return {
        status: 200,
        body: {
          state: sanitizeStateForActor(db, actor),
          transfer,
          message: `Levantamento ${refCode} bloqueado em Levantamento Pendente (${netAmountKz} Kz líquidos após taxa de ${feeKz} Kz).`,
        },
      };
    })
  );

  app.post('/api/wallet/transfer/:id/advance', (req, res) =>
    sendWithIdempotency(req, res, () => {
      const actor = resolveActor(req);
      const id = req.params.id;
      const transfer = db.sandboxTransfers.find((t) => t.id === id);
      if (!transfer) {
        return { status: 404, body: { error: 'Movimento não encontrado.' } };
      }
      if (transfer.status === 'CONFIRMED') {
        return {
          status: 200,
          body: { state: sanitizeStateForActor(db, actor), transfer, message: 'Movimento já confirmado.' },
        };
      }

      const targetWallet =
        transfer.kind === 'DEPOSIT' && transfer.destination
          ? getOrCreateWalletById(transfer.destination)
          : actor;

      const nextStatus =
        transfer.status === 'PENDING_VALIDATION' ? 'PROCESSING' : 'CONFIRMED';
      transfer.status = nextStatus;

      if (nextStatus === 'CONFIRMED') {
        transfer.confirmedAt = Date.now();
        if (transfer.kind === 'DEPOSIT') {
          targetWallet.walletBalanceKz += transfer.netAmountKz;
          pushLedger({
            debitAccount: 'SANDBOX_TREASURY',
            creditAccount: `USER_AVAILABLE:${targetWallet.userId}`,
            amountKz: transfer.netAmountKz,
            description: `Depósito SANDBOX confirmado (${transfer.referenceCode})`,
            referenceId: transfer.id,
          });
          if (targetWallet.userId === db.user.id) {
            pushTransaction({
              type: TransactionType.DEPOSIT,
              title: `Depósito ${transfer.methodLabel} (${transfer.referenceCode})`,
              amountKz: transfer.netAmountKz,
              feeKz: 0,
              methodLabel: 'SANDBOX Confirmado',
            });
          }
        } else {
          targetWallet.pendingWithdrawalsKz = Math.max(
            0,
            targetWallet.pendingWithdrawalsKz - transfer.grossAmountKz
          );
          db.platformRevenueKz += transfer.feeKz;
          pushLedger({
            debitAccount: `USER_PENDING_WITHDRAWAL:${targetWallet.userId}`,
            creditAccount: 'SANDBOX_PAYOUT_EXTERNAL',
            amountKz: transfer.netAmountKz,
            description: `Pagamento levantamento SANDBOX (${transfer.referenceCode})`,
            referenceId: transfer.id,
          });
          if (transfer.feeKz > 0) {
            pushLedger({
              debitAccount: `USER_PENDING_WITHDRAWAL:${targetWallet.userId}`,
              creditAccount: 'PLATFORM_REVENUE',
              amountKz: transfer.feeKz,
              description: `Taxa levantamento (${transfer.referenceCode})`,
              referenceId: transfer.id,
            });
          }
        }
        pushAudit(
          'TRANSFER_CONFIRMED',
          transfer.id,
          `${transfer.kind} ${transfer.referenceCode} confirmado (${transfer.netAmountKz} Kz)`,
          actor.userId,
          actor.role
        );
      }

      persistServerDb();
      return {
        status: 200,
        body: {
          state: sanitizeStateForActor(db, actor),
          transfer,
          message:
            nextStatus === 'PROCESSING'
              ? `Movimento ${transfer.referenceCode} em processamento SANDBOX.`
              : `Movimento ${transfer.referenceCode} confirmado!`,
        },
      };
    })
  );

  // ── MarketPay Community: Missões, Interações, Financiamento & Moderação ───────
  const commentRateTracker = new Map<string, number[]>();

  function isActorAuthenticated(actor: AccountWallet): boolean {
    return (
      (actor.userId === db.user.id && db.user.isLoggedIn) ||
      (actor.userId !== db.user.id && actor.userId !== 'guest-luanda')
    );
  }

  function requireActiveAuthActor(
    req: express.Request
  ):
    | { ok: true; actor: AccountWallet }
    | { ok: false; status: number; error: string } {
    const actor = resolveActor(req);
    if (!isActorAuthenticated(actor)) {
      return {
        ok: false,
        status: 401,
        error: 'Autenticação necessária. Inicie sessão para interagir com as missões.',
      };
    }
    if (actor.isSuspended) {
      return {
        ok: false,
        status: 403,
        error:
          actor.suspensionReason ||
          'Conta suspensa pela moderação. Não é possível realizar interações.',
      };
    }
    return { ok: true, actor };
  }

  function isMissionModeratorRole(role: UserRole): boolean {
    return (
      role === UserRole.MASTER_ADMIN ||
      role === UserRole.OPERATIONAL_ADMIN ||
      role === UserRole.MARKET_MANAGER
    );
  }

  function canEvaluateMission(mission: Mission, actor: AccountWallet): boolean {
    return (
      actor.userId === mission.creatorId ||
      isMissionModeratorRole(actor.role) ||
      (mission.collaborators ?? []).some((c) => c.userId === actor.userId)
    );
  }

  function computeCommentHash(text: string): string {
    return crypto
      .createHash('sha256')
      .update(text.trim().toLowerCase().replace(/\s+/g, ' '))
      .digest('hex')
      .slice(0, 16);
  }

  function checkCommentAntiSpam(
    userId: string,
    missionId: string,
    contentHash: string,
    now: number
  ): { ok: true } | { ok: false; status: number; error: string } {
    const recentTimestamps = (commentRateTracker.get(userId) ?? []).filter(
      (ts) => now - ts < 60000
    );
    const lastTs = recentTimestamps[recentTimestamps.length - 1];
    if (lastTs && now - lastTs < 3500) {
      return {
        ok: false,
        status: 429,
        error: 'Proteção anti-spam: aguarde alguns segundos antes de comentar novamente.',
      };
    }
    if (recentTimestamps.length >= 10) {
      return {
        ok: false,
        status: 429,
        error: 'Limite temporário de comentários atingido (máx. 10 por minuto).',
      };
    }

    const dupComment = (db.mission_comments ?? []).find(
      (c) =>
        c.missionId === missionId &&
        c.authorId === userId &&
        !c.isDeleted &&
        c.contentHash === contentHash &&
        now - c.createdAt < 60000
    );
    const dupReply = (db.mission_comment_replies ?? []).find(
      (r) =>
        r.missionId === missionId &&
        r.authorId === userId &&
        !r.isDeleted &&
        r.contentHash === contentHash &&
        now - r.createdAt < 60000
    );
    if (dupComment || dupReply) {
      return {
        ok: false,
        status: 409,
        error: 'Comentário duplicado detetado. A mensagem já foi publicada recentemente.',
      };
    }

    commentRateTracker.set(userId, [...recentTimestamps, now]);
    return { ok: true };
  }

  function buildMissionEnriched(mission: Mission, actor: AccountWallet) {
    const normalized = normalizeMissionItem(mission, db);
    const isMod = isMissionModeratorRole(actor.role);
    const viewerHasLiked = (db.mission_likes ?? []).some(
      (l) => l.missionId === mission.id && l.userId === actor.userId
    );
    const viewerHasSaved = (db.mission_saved ?? []).some(
      (s) => s.missionId === mission.id && s.userId === actor.userId
    );
    const viewerIsParticipant = (db.mission_participants ?? []).some(
      (p) => p.missionId === mission.id && p.userId === actor.userId
    );
    const comments = (db.mission_comments ?? [])
      .filter((c) => c.missionId === mission.id)
      .filter((c) => isMod || (!c.isDeleted && !c.isHidden))
      .map((c) => ({
        ...c,
        replies: (db.mission_comment_replies ?? [])
          .filter((r) => r.commentId === c.id)
          .filter((r) => isMod || (!r.isDeleted && !r.isHidden)),
      }));
    const participants = (db.mission_participants ?? []).filter((p) => p.missionId === mission.id);
    const fundings = (db.mission_fundings ?? []).filter((f) => f.missionId === mission.id);
    const proofs = (db.proofs ?? []).filter((p) => p.missionId === mission.id);
    const effectiveGrossSlotKz =
      normalized.remainingSlots > 0
        ? Math.floor(
            (normalized.escrowRemainingKz ?? normalized.rewardPerSlotKz * normalized.remainingSlots) /
              normalized.remainingSlots
          )
        : normalized.rewardPerSlotKz;

    return {
      mission: normalized,
      payoutBreakdown: computeMissionPayoutBreakdown(effectiveGrossSlotKz),
      viewerHasLiked,
      viewerHasSaved,
      viewerIsParticipant,
      comments,
      participants,
      fundings,
      proofs,
    };
  }

  app.get('/api/missions', (req, res) => {
    const actor = resolveActor(req);
    const missions = db.missions.map((m) => normalizeMissionItem(m, db));
    const likedIds = (db.mission_likes ?? [])
      .filter((l) => l.userId === actor.userId)
      .map((l) => l.missionId);
    const savedIds = (db.mission_saved ?? [])
      .filter((s) => s.userId === actor.userId)
      .map((s) => s.missionId);
    const unreadNotifications = (db.mission_notifications ?? []).filter(
      (n) => n.userId === actor.userId && !n.isRead
    ).length;

    return res.json({
      missions,
      likedIds,
      savedIds,
      unreadNotifications,
    });
  });

  app.get('/api/missions/notifications', (req, res) => {
    const actor = resolveActor(req);
    const notifications = (db.mission_notifications ?? []).filter(
      (n) => n.userId === actor.userId
    );
    return res.json({
      notifications,
      unreadCount: notifications.filter((n) => !n.isRead).length,
    });
  });

  app.post('/api/missions/notifications/read', (req, res) => {
    const auth = requireActiveAuthActor(req);
    if (!auth.ok) return res.status(auth.status).json({ error: auth.error });
    const targetId = req.body?.notificationId ? String(req.body.notificationId) : null;
    db.mission_notifications = (db.mission_notifications ?? []).map((n) => {
      if (n.userId !== auth.actor.userId) return n;
      if (targetId && n.id !== targetId) return n;
      return { ...n, isRead: true };
    });
    persistServerDb();
    return res.json({
      state: sanitizeStateForActor(db, auth.actor),
      message: 'Notificações marcadas como lidas.',
    });
  });

  app.get('/api/missions/:id', (req, res) => {
    const actor = resolveActor(req);
    const mission = db.missions.find((m) => m.id === req.params.id);
    if (!mission) {
      return res.status(404).json({ error: 'Missão não encontrada.' });
    }
    return res.json(buildMissionEnriched(mission, actor));
  });

  app.post('/api/missions', (req, res) =>
    sendWithIdempotency(req, res, () => {
      const auth = requireActiveAuthActor(req);
      if (!auth.ok) return { status: auth.status, body: { error: auth.error } };
      const actor = auth.actor;

      const title = String(req.body?.title ?? '').trim().slice(0, 140);
      const category = (req.body?.category as MissionCategory) || 'DESAFIOS_URBANOS';
      const description = String(req.body?.description ?? '').trim().slice(0, 2000);
      const verificationRules = String(req.body?.verificationRules ?? '').trim().slice(0, 2000);
      const rewardPerSlotKz = Math.max(0, Math.round(Number(req.body?.rewardPerSlotKz ?? 0)));
      const totalSlots = Math.floor(Number(req.body?.totalSlots ?? 0));
      const locationLabel = String(req.body?.locationLabel ?? 'Luanda, Angola').trim().slice(0, 100);
      const optionalRewardDescription = req.body?.optionalRewardDescription
        ? String(req.body.optionalRewardDescription).trim().slice(0, 240)
        : undefined;
      const allowCommunityFunding = Boolean(req.body?.allowCommunityFunding ?? true);
      const fundingGoalKz = Math.max(0, Math.round(Number(req.body?.fundingGoalKz ?? 0)));
      const allowParticipantSubsidy = Boolean(req.body?.allowParticipantSubsidy ?? false);
      const subsidyRequestedKz = Math.max(
        0,
        Math.round(Number(req.body?.subsidyRequestedKz ?? 0))
      );

      if (title.length < 5 || description.length < 10 || verificationRules.length < 8) {
        return { status: 400, body: { error: 'Preencha título, descrição e regras válidas.' } };
      }
      if (totalSlots < 1 || totalSlots > 500) {
        return { status: 400, body: { error: 'Número de participantes deve estar entre 1 e 500.' } };
      }

      const validViaSelfFund = rewardPerSlotKz >= MIN_MISSION_REWARD_KZ;
      const validViaCrowdfund = allowCommunityFunding && fundingGoalKz >= MIN_MISSION_REWARD_KZ;
      if (!validViaSelfFund && !validViaCrowdfund) {
        return {
          status: 400,
          body: {
            error: `Indique recompensa >= ${MIN_MISSION_REWARD_KZ} Kz por vaga ou defina uma meta de financiamento comunitário >= ${MIN_MISSION_REWARD_KZ} Kz.`,
          },
        };
      }

      const totalEscrow = rewardPerSlotKz * totalSlots;
      if (totalEscrow > actor.walletBalanceKz) {
        return { status: 400, body: { error: 'Saldo insuficiente para bloquear Escrow.' } };
      }

      const now = Date.now();
      const rawDeadlineAt = Number(req.body?.deadlineAt ?? 0);
      const deadlineDays = Math.max(1, Math.min(365, Math.floor(Number(req.body?.deadlineDays ?? 14))));
      const deadlineAt =
        Number.isFinite(rawDeadlineAt) && rawDeadlineAt > now
          ? rawDeadlineAt
          : now + deadlineDays * 24 * 3600 * 1000;
      const deadlineLabel =
        typeof req.body?.deadlineLabel === 'string' && req.body.deadlineLabel.trim().length > 0
          ? req.body.deadlineLabel.trim().slice(0, 60)
          : new Date(deadlineAt).toLocaleDateString('pt-AO', {
              day: '2-digit',
              month: 'short',
              year: 'numeric',
            });

      const rawRequirements: string[] = Array.isArray(req.body?.requirements)
        ? req.body.requirements.map((r: unknown) => String(r).trim()).filter((r: string) => r.length >= 3)
        : [];
      const parsedRules = verificationRules
        .split(/[.;\n]+/)
        .map((s) => s.trim())
        .filter((s) => s.length >= 6)
        .slice(0, 6);
      const checklistRules = parsedRules.length > 0 ? parsedRules : [verificationRules];
      const requirements = rawRequirements.length > 0 ? rawRequirements.slice(0, 8) : checklistRules;

      const newMission: Mission = normalizeMissionItem(
        {
          id: `m-${now}`,
          title,
          category,
          description,
          verificationRules,
          checklistRules,
          requirements,
          rewardPerSlotKz,
          totalSlots,
          remainingSlots: totalSlots,
          creatorId: actor.userId,
          creatorName: actor.userName,
          createdAt: now,
          deadlineAt,
          deadlineLabel,
          locationLabel: locationLabel || 'Luanda, Angola',
          optionalRewardDescription,
          allowCommunityFunding,
          fundingGoalKz: fundingGoalKz > 0 ? fundingGoalKz : Math.max(totalEscrow, MIN_MISSION_REWARD_KZ),
          communityFundedKz: 0,
          allowParticipantSubsidy,
          subsidyRequestedKz,
          subsidyPoolKz: 0,
          escrowRemainingKz: totalEscrow,
          collaborators: [],
          status: 'OPEN',
        },
        db
      );

      if (totalEscrow > 0) {
        actor.walletBalanceKz -= totalEscrow;
        db.escrowLockedKz += totalEscrow;
        pushLedger({
          debitAccount: `USER_AVAILABLE:${actor.userId}`,
          creditAccount: `MISSION_ESCROW:${newMission.id}`,
          amountKz: totalEscrow,
          description: `Bloqueio Escrow Missão: ${title}`,
          referenceId: newMission.id,
        });
        if (actor.userId === db.user.id) {
          pushTransaction({
            type: TransactionType.ESCROW_LOCK,
            title: `Escrow Missão: ${title}`,
            amountKz: -totalEscrow,
            feeKz: 0,
            methodLabel: 'Escrow MarketPay',
          });
        }
      }

      db.missions = [newMission, ...db.missions];
      pushAudit(
        'MISSION_CREATED',
        newMission.id,
        `Missão comunitária criada por ${actor.userName} (${totalEscrow} Kz em Escrow)`,
        actor.userId,
        actor.role
      );

      persistServerDb();
      return {
        status: 200,
        body: {
          state: sanitizeStateForActor(db, actor),
          mission: normalizeMissionItem(newMission, db),
          message:
            totalEscrow > 0
              ? `Missão publicada! ${totalEscrow} Kz bloqueados em Escrow (93% vencedor / 5% criador / 2% MarketPay).`
              : 'Missão publicada para financiamento comunitário!',
        },
      };
    })
  );

  app.post('/api/missions/:id/like', (req, res) => {
    const auth = requireActiveAuthActor(req);
    if (!auth.ok) return res.status(auth.status).json({ error: auth.error });
    const actor = auth.actor;

    const mission = db.missions.find((m) => m.id === req.params.id);
    if (!mission) return res.status(404).json({ error: 'Missão não encontrada.' });

    const likes = db.mission_likes ?? [];
    const existingIdx = likes.findIndex(
      (l) => l.missionId === mission.id && l.userId === actor.userId
    );

    let liked = false;
    if (existingIdx >= 0) {
      db.mission_likes = likes.filter(
        (l) => !(l.missionId === mission.id && l.userId === actor.userId)
      );
      liked = false;
    } else {
      const entry: MissionLike = {
        id: `mlk-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
        missionId: mission.id,
        userId: actor.userId,
        userName: actor.userName,
        createdAt: Date.now(),
      };
      db.mission_likes = [entry, ...likes];
      liked = true;
    }

    persistServerDb();
    const updatedMission = db.missions.find((m) => m.id === mission.id) ?? mission;
    return res.json({
      state: sanitizeStateForActor(db, actor),
      liked,
      likesCount: updatedMission.likesCount ?? 0,
      message: liked ? 'Gosto registado na missão.' : 'Gosto removido.',
    });
  });

  app.post('/api/missions/:id/save', (req, res) => {
    const auth = requireActiveAuthActor(req);
    if (!auth.ok) return res.status(auth.status).json({ error: auth.error });
    const actor = auth.actor;

    const mission = db.missions.find((m) => m.id === req.params.id);
    if (!mission) return res.status(404).json({ error: 'Missão não encontrada.' });

    const savedList = db.mission_saved ?? [];
    const exists = savedList.some(
      (s) => s.missionId === mission.id && s.userId === actor.userId
    );
    let saved = false;
    if (exists) {
      db.mission_saved = savedList.filter(
        (s) => !(s.missionId === mission.id && s.userId === actor.userId)
      );
      saved = false;
    } else {
      const entry: MissionSaved = {
        id: `msv-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
        missionId: mission.id,
        userId: actor.userId,
        createdAt: Date.now(),
      };
      db.mission_saved = [entry, ...savedList];
      saved = true;
    }

    persistServerDb();
    return res.json({
      state: sanitizeStateForActor(db, actor),
      saved,
      message: saved ? 'Missão guardada nos favoritos.' : 'Missão removida dos favoritos.',
    });
  });

  app.post('/api/missions/:id/participate', (req, res) =>
    sendWithIdempotency(req, res, () => {
      const auth = requireActiveAuthActor(req);
      if (!auth.ok) return { status: auth.status, body: { error: auth.error } };
      const actor = auth.actor;

      const mission = db.missions.find((m) => m.id === req.params.id);
      if (!mission) return { status: 404, body: { error: 'Missão não encontrada.' } };

      const normalized = normalizeMissionItem(mission, db);
      if (normalized.status === 'EXPIRED') {
        return { status: 400, body: { error: 'O prazo desta missão já terminou.' } };
      }
      if (normalized.remainingSlots <= 0 || normalized.status === 'COMPLETED') {
        return { status: 400, body: { error: 'Todas as vagas desta missão foram preenchidas.' } };
      }

      const existing = (db.mission_participants ?? []).find(
        (p) => p.missionId === mission.id && p.userId === actor.userId
      );
      if (existing) {
        return {
          status: 200,
          body: {
            state: sanitizeStateForActor(db, actor),
            participant: existing,
            message: 'Já está inscrito como participante nesta missão.',
          },
        };
      }

      const subsidyRequested =
        Boolean(req.body?.subsidyRequested) && Boolean(mission.allowParticipantSubsidy);
      const participant: MissionParticipant = {
        id: `mpt-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
        missionId: mission.id,
        userId: actor.userId,
        userName: actor.userName,
        joinedAt: Date.now(),
        subsidyRequested,
        subsidyGrantedKz: 0,
        status: 'JOINED',
      };
      db.mission_participants = [participant, ...(db.mission_participants ?? [])];
      pushAudit(
        'MISSION_PARTICIPANT_JOINED',
        mission.id,
        `${actor.userName} aderiu à missão${subsidyRequested ? ' (solicitou subsídio)' : ''}`,
        actor.userId,
        actor.role
      );
      persistServerDb();

      return {
        status: 200,
        body: {
          state: sanitizeStateForActor(db, actor),
          participant,
          message: 'Participação confirmada! Cumpra as regras e envie a sua prova.',
        },
      };
    })
  );

  app.post('/api/missions/:id/fund', (req, res) =>
    sendWithIdempotency(req, res, () => {
      const auth = requireActiveAuthActor(req);
      if (!auth.ok) return { status: auth.status, body: { error: auth.error } };
      const actor = auth.actor;

      const mission = db.missions.find((m) => m.id === req.params.id);
      if (!mission) return { status: 404, body: { error: 'Missão não encontrada.' } };

      const kind =
        req.body?.kind === 'PARTICIPANT_SUBSIDY'
          ? ('PARTICIPANT_SUBSIDY' as const)
          : ('PRIZE_CONTRIBUTION' as const);
      const amountKz = Math.round(Number(req.body?.amountKz ?? 0));
      const note = req.body?.note ? String(req.body.note).trim().slice(0, 180) : undefined;

      if (!Number.isFinite(amountKz) || amountKz < 500) {
        return {
          status: 400,
          body: { error: 'Contribuição mínima de financiamento comunitário é de 500 Kz.' },
        };
      }
      if (kind === 'PRIZE_CONTRIBUTION' && mission.allowCommunityFunding === false) {
        return {
          status: 400,
          body: { error: 'Esta missão não aceita financiamento comunitário para prémios.' },
        };
      }
      if (kind === 'PARTICIPANT_SUBSIDY' && !mission.allowParticipantSubsidy) {
        return {
          status: 400,
          body: { error: 'Esta missão não solicitou subsídio para participantes.' },
        };
      }
      if (amountKz > actor.walletBalanceKz) {
        return {
          status: 400,
          body: { error: 'Saldo disponível insuficiente para financiar esta missão.' },
        };
      }

      actor.walletBalanceKz -= amountKz;
      db.escrowLockedKz += amountKz;

      if (kind === 'PRIZE_CONTRIBUTION') {
        mission.communityFundedKz = (mission.communityFundedKz ?? 0) + amountKz;
        mission.escrowRemainingKz =
          (mission.escrowRemainingKz ?? mission.rewardPerSlotKz * mission.remainingSlots) +
          amountKz;
      } else {
        mission.subsidyPoolKz = (mission.subsidyPoolKz ?? 0) + amountKz;
      }

      const funding: MissionFunding = {
        id: `mfd-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
        missionId: mission.id,
        funderId: actor.userId,
        funderName: actor.userName,
        kind,
        amountKz,
        note,
        createdAt: Date.now(),
      };
      db.mission_fundings = [funding, ...(db.mission_fundings ?? [])];

      pushLedger({
        debitAccount: `USER_AVAILABLE:${actor.userId}`,
        creditAccount: `MISSION_ESCROW:${mission.id}`,
        amountKz,
        description:
          kind === 'PRIZE_CONTRIBUTION'
            ? `Financiamento comunitário (Prémio): ${mission.title}`
            : `Financiamento comunitário (Subsídio): ${mission.title}`,
        referenceId: funding.id,
      });
      if (actor.userId === db.user.id) {
        pushTransaction({
          type: TransactionType.MISSION_FUNDING,
          title: `Financiamento Missão: ${mission.title}`,
          amountKz: -amountKz,
          feeKz: 0,
          methodLabel:
            kind === 'PRIZE_CONTRIBUTION' ? 'Fundo de Prémio' : 'Subsídio Participantes',
        });
      }
      pushAudit(
        'MISSION_FUNDED',
        mission.id,
        `${actor.userName} financiou ${amountKz} Kz (${kind})`,
        actor.userId,
        actor.role
      );

      persistServerDb();
      return {
        status: 200,
        body: {
          state: sanitizeStateForActor(db, actor),
          funding,
          mission: normalizeMissionItem(mission, db),
          message: `Financiamento de ${amountKz} Kz bloqueado no Escrow da missão!`,
        },
      };
    })
  );

  app.post('/api/missions/:id/collaborators', (req, res) =>
    sendWithIdempotency(req, res, () => {
      const auth = requireActiveAuthActor(req);
      if (!auth.ok) return { status: auth.status, body: { error: auth.error } };
      const actor = auth.actor;

      const mission = db.missions.find((m) => m.id === req.params.id);
      if (!mission) return { status: 404, body: { error: 'Missão não encontrada.' } };

      if (actor.userId !== mission.creatorId && !isMissionModeratorRole(actor.role)) {
        return {
          status: 403,
          body: { error: 'Apenas o criador da missão ou um administrador pode convidar colaboradores.' },
        };
      }

      const rawCollabId = sanitizeActorId(req.body?.userId) || String(req.body?.userId ?? '').trim();
      const collabName = String(req.body?.userName ?? '').trim().slice(0, 60);
      const collabRole = req.body?.role === 'CO_HOST' ? 'CO_HOST' : 'REVIEWER';

      if (!rawCollabId || rawCollabId.length < 3 || !collabName) {
        return {
          status: 400,
          body: { error: 'Indique o ID e o nome do colaborador a convidar.' },
        };
      }
      if (rawCollabId === mission.creatorId) {
        return { status: 400, body: { error: 'O criador já administra esta missão.' } };
      }

      const existing = mission.collaborators ?? [];
      if (existing.some((c) => c.userId === rawCollabId)) {
        return { status: 409, body: { error: 'Este utilizador já é colaborador desta missão.' } };
      }

      const collab: MissionCollaborator = {
        userId: rawCollabId,
        userName: collabName,
        role: collabRole,
        invitedAt: Date.now(),
        invitedBy: actor.userId,
      };
      mission.collaborators = [...existing, collab];

      pushAudit(
        'MISSION_COLLABORATOR_INVITED',
        mission.id,
        `Colaborador ${collabName} (${rawCollabId}) adicionado como ${collabRole}`,
        actor.userId,
        actor.role
      );
      persistServerDb();

      return {
        status: 200,
        body: {
          state: sanitizeStateForActor(db, actor),
          collaborator: collab,
          message: `Colaborador ${collabName} convidado com sucesso!`,
        },
      };
    })
  );

  app.post('/api/missions/:id/subsidies/grant', (req, res) =>
    sendWithIdempotency(req, res, () => {
      const auth = requireActiveAuthActor(req);
      if (!auth.ok) return { status: auth.status, body: { error: auth.error } };
      const actor = auth.actor;

      const mission = db.missions.find((m) => m.id === req.params.id);
      if (!mission) return { status: 404, body: { error: 'Missão não encontrada.' } };

      const isCoHostOrCreator =
        actor.userId === mission.creatorId ||
        isMissionModeratorRole(actor.role) ||
        (mission.collaborators ?? []).some(
          (c) => c.userId === actor.userId && c.role === 'CO_HOST'
        );
      if (!isCoHostOrCreator) {
        return {
          status: 403,
          body: { error: 'Apenas o criador, co-anfitrião ou administrador pode atribuir subsídios.' },
        };
      }

      const participantUserId = String(req.body?.userId ?? '').trim();
      const amountKz = Math.round(Number(req.body?.amountKz ?? 0));
      const participant = (db.mission_participants ?? []).find(
        (p) => p.missionId === mission.id && p.userId === participantUserId
      );
      if (!participant) {
        return { status: 404, body: { error: 'Participante não inscrito nesta missão.' } };
      }
      if (participantUserId === actor.userId) {
        return {
          status: 403,
          body: { error: 'Regra de imparcialidade: não pode atribuir subsídio a si próprio.' },
        };
      }
      const availPool = mission.subsidyPoolKz ?? 0;
      if (!Number.isFinite(amountKz) || amountKz < 100 || amountKz > availPool) {
        return {
          status: 400,
          body: { error: `Montante inválido. Fundo de subsídios disponível: ${availPool} Kz.` },
        };
      }

      const targetWallet = getOrCreateWalletById(participant.userId, participant.userName);
      targetWallet.walletBalanceKz += amountKz;
      mission.subsidyPoolKz = availPool - amountKz;
      db.escrowLockedKz = Math.max(0, db.escrowLockedKz - amountKz);
      participant.subsidyGrantedKz = (participant.subsidyGrantedKz ?? 0) + amountKz;

      pushLedger({
        debitAccount: `MISSION_ESCROW:${mission.id}`,
        creditAccount: `USER_AVAILABLE:${participant.userId}`,
        amountKz,
        description: `Subsídio de participante (${mission.title})`,
        referenceId: participant.id,
      });
      if (participant.userId === db.user.id) {
        pushTransaction({
          type: TransactionType.MISSION_SUBSIDY,
          title: `Subsídio Missão: ${mission.title}`,
          amountKz,
          feeKz: 0,
          methodLabel: 'Subsídio Escrow',
        });
      }
      pushAudit(
        'MISSION_SUBSIDY_GRANTED',
        mission.id,
        `Subsídio de ${amountKz} Kz atribuído a ${participant.userName}`,
        actor.userId,
        actor.role
      );

      persistServerDb();
      return {
        status: 200,
        body: {
          state: sanitizeStateForActor(db, actor),
          message: `Subsídio de ${amountKz} Kz transferido para ${participant.userName}.`,
        },
      };
    })
  );

  app.post('/api/missions/:id/comments', (req, res) =>
    sendWithIdempotency(req, res, () => {
      const auth = requireActiveAuthActor(req);
      if (!auth.ok) return { status: auth.status, body: { error: auth.error } };
      const actor = auth.actor;

      const mission = db.missions.find((m) => m.id === req.params.id);
      if (!mission) return { status: 404, body: { error: 'Missão não encontrada.' } };

      const content = String(req.body?.content ?? '').trim();
      if (content.length < 2 || content.length > 1200) {
        return {
          status: 400,
          body: { error: 'O comentário deve ter entre 2 e 1.200 caracteres.' },
        };
      }

      const now = Date.now();
      const contentHash = computeCommentHash(content);
      const spamCheck = checkCommentAntiSpam(actor.userId, mission.id, contentHash, now);
      if (!spamCheck.ok) {
        return { status: spamCheck.status, body: { error: spamCheck.error } };
      }

      const comment: MissionComment = {
        id: `mc-${now}-${Math.floor(Math.random() * 1000)}`,
        missionId: mission.id,
        authorId: actor.userId,
        authorName: actor.userName,
        content,
        contentHash,
        createdAt: now,
        isDeleted: false,
        isHidden: false,
      };
      db.mission_comments = [comment, ...(db.mission_comments ?? [])];

      if (mission.creatorId && mission.creatorId !== actor.userId) {
        const notif: MissionNotification = {
          id: `mnt-${now}-${Math.floor(Math.random() * 1000)}`,
          userId: mission.creatorId,
          missionId: mission.id,
          missionTitle: mission.title,
          commentId: comment.id,
          replyId: '',
          fromUserId: actor.userId,
          fromUserName: actor.userName,
          message: `${actor.userName} comentou na sua missão "${mission.title.slice(0, 48)}".`,
          isRead: false,
          createdAt: now,
        };
        db.mission_notifications = [notif, ...(db.mission_notifications ?? [])].slice(0, 200);
      }

      persistServerDb();
      return {
        status: 200,
        body: {
          state: sanitizeStateForActor(db, actor),
          comment,
          message: 'Comentário publicado na missão!',
        },
      };
    })
  );

  app.post('/api/missions/:id/comments/:commentId/replies', (req, res) =>
    sendWithIdempotency(req, res, () => {
      const auth = requireActiveAuthActor(req);
      if (!auth.ok) return { status: auth.status, body: { error: auth.error } };
      const actor = auth.actor;

      const mission = db.missions.find((m) => m.id === req.params.id);
      if (!mission) return { status: 404, body: { error: 'Missão não encontrada.' } };

      const comment = (db.mission_comments ?? []).find(
        (c) => c.id === req.params.commentId && c.missionId === mission.id && !c.isDeleted && !c.isHidden
      );
      if (!comment) return { status: 404, body: { error: 'Comentário não encontrado.' } };

      const content = String(req.body?.content ?? '').trim();
      if (content.length < 2 || content.length > 1000) {
        return {
          status: 400,
          body: { error: 'A resposta deve ter entre 2 e 1.000 caracteres.' },
        };
      }

      const now = Date.now();
      const contentHash = computeCommentHash(content);
      const spamCheck = checkCommentAntiSpam(actor.userId, mission.id, contentHash, now);
      if (!spamCheck.ok) {
        return { status: spamCheck.status, body: { error: spamCheck.error } };
      }

      const reply: MissionCommentReply = {
        id: `mrp-${now}-${Math.floor(Math.random() * 1000)}`,
        missionId: mission.id,
        commentId: comment.id,
        authorId: actor.userId,
        authorName: actor.userName,
        content,
        contentHash,
        createdAt: now,
        isDeleted: false,
        isHidden: false,
      };
      db.mission_comment_replies = [...(db.mission_comment_replies ?? []), reply];

      // Notify comment author on reply
      const notifiedIds = new Set<string>();
      if (comment.authorId !== actor.userId) {
        notifiedIds.add(comment.authorId);
        db.mission_notifications = [
          {
            id: `mnt-${now}-a`,
            userId: comment.authorId,
            missionId: mission.id,
            missionTitle: mission.title,
            commentId: comment.id,
            replyId: reply.id,
            fromUserId: actor.userId,
            fromUserName: actor.userName,
            message: `${actor.userName} respondeu ao seu comentário em "${mission.title.slice(0, 44)}".`,
            isRead: false,
            createdAt: now,
          },
          ...(db.mission_notifications ?? []),
        ].slice(0, 200);
      }
      // Notify creator if distinct from actor & comment author
      if (
        mission.creatorId &&
        mission.creatorId !== actor.userId &&
        !notifiedIds.has(mission.creatorId)
      ) {
        db.mission_notifications = [
          {
            id: `mnt-${now}-c`,
            userId: mission.creatorId,
            missionId: mission.id,
            missionTitle: mission.title,
            commentId: comment.id,
            replyId: reply.id,
            fromUserId: actor.userId,
            fromUserName: actor.userName,
            message: `${actor.userName} respondeu a uma conversa na sua missão "${mission.title.slice(0, 44)}".`,
            isRead: false,
            createdAt: now,
          },
          ...(db.mission_notifications ?? []),
        ].slice(0, 200);
      }

      persistServerDb();
      return {
        status: 200,
        body: {
          state: sanitizeStateForActor(db, actor),
          reply,
          message: 'Resposta publicada e notificação enviada.',
        },
      };
    })
  );

  app.delete('/api/missions/:id/comments/:commentId', (req, res) => {
    const auth = requireActiveAuthActor(req);
    if (!auth.ok) return res.status(auth.status).json({ error: auth.error });
    const actor = auth.actor;

    const comment = (db.mission_comments ?? []).find(
      (c) => c.id === req.params.commentId && c.missionId === req.params.id
    );
    if (!comment) return res.status(404).json({ error: 'Comentário não encontrado.' });

    const canDelete = comment.authorId === actor.userId || isMissionModeratorRole(actor.role);
    if (!canDelete) {
      return res
        .status(403)
        .json({ error: 'Apenas o autor do comentário ou um administrador pode eliminá-lo.' });
    }
    if (comment.isDeleted) {
      return res.status(200).json({
        state: sanitizeStateForActor(db, actor),
        message: 'Comentário já eliminado.',
      });
    }

    comment.isDeleted = true;
    comment.deletedAt = Date.now();
    comment.deletedBy = actor.userId;

    pushAudit(
      'MISSION_COMMENT_DELETED',
      comment.id,
      `Comentário eliminado por ${actor.userName} (${actor.userId}) na missão ${req.params.id} (auditoria preservada)`,
      actor.userId,
      actor.role
    );
    persistServerDb();

    return res.json({
      state: sanitizeStateForActor(db, actor),
      message: 'Comentário eliminado com registo de auditoria preservado.',
    });
  });

  app.delete('/api/missions/:id/replies/:replyId', (req, res) => {
    const auth = requireActiveAuthActor(req);
    if (!auth.ok) return res.status(auth.status).json({ error: auth.error });
    const actor = auth.actor;

    const reply = (db.mission_comment_replies ?? []).find(
      (r) => r.id === req.params.replyId && r.missionId === req.params.id
    );
    if (!reply) return res.status(404).json({ error: 'Resposta não encontrada.' });

    const canDelete = reply.authorId === actor.userId || isMissionModeratorRole(actor.role);
    if (!canDelete) {
      return res
        .status(403)
        .json({ error: 'Apenas o autor da resposta ou um administrador pode eliminá-la.' });
    }

    reply.isDeleted = true;
    reply.deletedAt = Date.now();
    reply.deletedBy = actor.userId;

    pushAudit(
      'MISSION_REPLY_DELETED',
      reply.id,
      `Resposta eliminada por ${actor.userName} (${actor.userId}) na missão ${req.params.id}`,
      actor.userId,
      actor.role
    );
    persistServerDb();

    return res.json({
      state: sanitizeStateForActor(db, actor),
      message: 'Resposta eliminada com registo de auditoria preservado.',
    });
  });

  app.post('/api/missions/:id/comments/:commentId/report', (req, res) =>
    sendWithIdempotency(req, res, () => {
      const auth = requireActiveAuthActor(req);
      if (!auth.ok) return { status: auth.status, body: { error: auth.error } };
      const actor = auth.actor;

      const mission = db.missions.find((m) => m.id === req.params.id);
      if (!mission) return { status: 404, body: { error: 'Missão não encontrada.' } };

      const targetType = req.body?.targetType === 'REPLY' ? 'REPLY' : 'COMMENT';
      const targetId = String(req.body?.targetId || req.params.commentId).trim();
      const reason = String(req.body?.reason ?? '').trim().slice(0, 400);

      if (reason.length < 4) {
        return {
          status: 400,
          body: { error: 'Indique o motivo da denúncia (mínimo 4 caracteres).' },
        };
      }

      let authorId = '';
      if (targetType === 'COMMENT') {
        const c = (db.mission_comments ?? []).find(
          (item) => item.id === targetId && item.missionId === mission.id
        );
        if (!c) return { status: 404, body: { error: 'Comentário alvo não encontrado.' } };
        authorId = c.authorId;
      } else {
        const r = (db.mission_comment_replies ?? []).find(
          (item) => item.id === targetId && item.missionId === mission.id
        );
        if (!r) return { status: 404, body: { error: 'Resposta alvo não encontrada.' } };
        authorId = r.authorId;
      }

      const duplicate = (db.mission_comment_reports ?? []).some(
        (rep) =>
          rep.targetType === targetType &&
          rep.targetId === targetId &&
          rep.reporterId === actor.userId
      );
      if (duplicate) {
        return {
          status: 409,
          body: { error: 'Já denunciou este conteúdo anteriormente.' },
        };
      }

      const report: MissionCommentReport = {
        id: `mrp-rep-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
        missionId: mission.id,
        targetType,
        targetId,
        commentId: req.params.commentId,
        reporterId: actor.userId,
        reporterName: actor.userName,
        authorId,
        reason,
        status: 'PENDING',
        createdAt: Date.now(),
      };
      db.mission_comment_reports = [report, ...(db.mission_comment_reports ?? [])];
      pushAudit(
        'MISSION_COMMENT_REPORTED',
        report.id,
        `Denúncia contra ${targetType} ${targetId} por ${actor.userName}: ${reason}`,
        actor.userId,
        actor.role
      );
      persistServerDb();

      return {
        status: 200,
        body: {
          state: sanitizeStateForActor(db, actor),
          report,
          message: 'Denúncia enviada para moderação. Obrigado pela colaboração.',
        },
      };
    })
  );

  app.post('/api/missions/:id/referrals', (req, res) => {
    const actor = resolveActor(req);
    const mission = db.missions.find((m) => m.id === req.params.id);
    if (!mission) {
      return res.status(404).json({ error: 'Missão não encontrada.' });
    }
    const guestName = String(req.body?.guestName ?? '').trim() || 'Convidado Luanda';
    const referrerId = String(req.body?.referrerId ?? actor.userId).trim();
    const rulesCount = Math.max(1, (mission.checklistRules ?? [mission.verificationRules]).length);
    const completedRules = Array.isArray(req.body?.completedRules)
      ? (req.body.completedRules as boolean[]).slice(0, rulesCount)
      : Array.from({ length: rulesCount }, (_, idx) => idx === 0);

    const allDone = completedRules.length === rulesCount && completedRules.every(Boolean);

    const referral: MissionReferral = {
      id: `ref-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      missionId: mission.id,
      referrerId,
      guestId: `usr-${Date.now().toString().slice(-5)}`,
      guestName,
      invitedAt: Date.now(),
      status: allDone ? 'PROOF_SUBMITTED' : 'REGISTERED',
      completedRules,
      rewardEarnedKz: 0,
    };

    db.referrals = [referral, ...db.referrals];
    persistServerDb();
    return res.json({
      state: sanitizeStateForActor(db, actor),
      referral,
      message: `Convidado ${guestName} registado pelo Link de Convite.`,
    });
  });

  app.post('/api/missions/:id/proofs', (req, res) =>
    sendWithIdempotency(req, res, () => {
      const auth = requireActiveAuthActor(req);
      if (!auth.ok) return { status: auth.status, body: { error: auth.error } };
      const actor = auth.actor;

      const mission = db.missions.find((m) => m.id === req.params.id);
      if (!mission) {
        return { status: 404, body: { error: 'Missão não encontrada.' } };
      }
      const normalized = normalizeMissionItem(mission, db);
      if (normalized.status === 'EXPIRED') {
        return { status: 400, body: { error: 'Prazo da missão expirado.' } };
      }
      if (normalized.remainingSlots <= 0) {
        return { status: 400, body: { error: 'Esta missão não possui vagas disponíveis.' } };
      }

      const evidenceSummary = String(req.body?.evidenceSummary ?? '').trim();
      const referredBy = req.body?.referredBy ? String(req.body.referredBy) : undefined;
      const totalRulesCount = Math.max(
        1,
        (mission.checklistRules ?? [mission.verificationRules]).length
      );
      const rulesCompletedCount = Math.min(
        totalRulesCount,
        Math.max(1, Number(req.body?.rulesCompletedCount ?? totalRulesCount))
      );

      if (!evidenceSummary || evidenceSummary.length < 4) {
        return { status: 400, body: { error: 'Descreva ou anexe o comprovativo da prova.' } };
      }

      const escrowAvail =
        normalized.escrowRemainingKz ?? normalized.rewardPerSlotKz * normalized.remainingSlots;
      const estimatedGross =
        normalized.remainingSlots === 1
          ? escrowAvail
          : Math.floor(escrowAvail / Math.max(1, normalized.remainingSlots));
      const breakdown = computeMissionPayoutBreakdown(estimatedGross);

      const proof: MissionProof = {
        id: `prf-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
        missionId: mission.id,
        missionTitle: mission.title,
        participantId: actor.userId,
        participantName: actor.userName,
        evidenceSummary,
        submittedAt: Date.now(),
        status: ProofStatus.PENDING,
        grossAmountKz: breakdown.grossPrizeKz,
        feeRetainedKz: breakdown.platformFeeKz,
        creatorCommissionKz: breakdown.creatorShareKz,
        netPaidKz: breakdown.winnerNetKz,
        referredBy,
        rulesCompletedCount,
        totalRulesCount,
      };

      db.proofs = [proof, ...db.proofs];

      // Auto-register/update participant row
      const existingPart = (db.mission_participants ?? []).find(
        (p) => p.missionId === mission.id && p.userId === actor.userId
      );
      if (existingPart) {
        existingPart.status = 'SUBMITTED';
      } else {
        db.mission_participants = [
          {
            id: `mpt-${Date.now()}`,
            missionId: mission.id,
            userId: actor.userId,
            userName: actor.userName,
            joinedAt: Date.now(),
            status: 'SUBMITTED',
          },
          ...(db.mission_participants ?? []),
        ];
      }

      if (referredBy) {
        const refItem = db.referrals.find(
          (r) => r.missionId === mission.id && r.status === 'REGISTERED'
        );
        if (refItem) {
          refItem.status = 'PROOF_SUBMITTED';
          refItem.completedRules = refItem.completedRules.map(() => true);
        }
      }

      pushAudit(
        'MISSION_PROOF_SUBMITTED',
        proof.id,
        `${actor.userName} submeteu prova na missão ${mission.title}`,
        actor.userId,
        actor.role
      );
      persistServerDb();
      return {
        status: 200,
        body: {
          state: sanitizeStateForActor(db, actor),
          proof,
          message: 'Prova enviada para avaliação do criador ou colaboradores!',
        },
      };
    })
  );

  app.post('/api/proofs/:id/approve', (req, res) =>
    sendWithIdempotency(req, res, () => {
      const auth = requireActiveAuthActor(req);
      if (!auth.ok) return { status: auth.status, body: { error: auth.error } };
      const actor = auth.actor;

      const proof = db.proofs.find(
        (p) => p.id === req.params.id && p.status === ProofStatus.PENDING
      );
      if (!proof) {
        return { status: 404, body: { error: 'Prova pendente não encontrada.' } };
      }

      const mission = db.missions.find((m) => m.id === proof.missionId);
      if (!mission || mission.remainingSlots <= 0) {
        return {
          status: 400,
          body: { error: 'Todas as vagas desta missão já foram preenchidas.' },
        };
      }

      // Impartiality enforcement: submitter can NEVER approve their own submission
      if (proof.participantId === actor.userId) {
        pushAudit(
          'MISSION_SELF_APPROVAL_BLOCKED',
          proof.id,
          `Tentativa de auto-aprovação bloqueada para ${actor.userId}`,
          actor.userId,
          actor.role
        );
        persistServerDb();
        return {
          status: 403,
          body: {
            error:
              'Regra de imparcialidade: o participante que enviou a submissão não pode aprová-la.',
          },
        };
      }

      if (!canEvaluateMission(mission, actor)) {
        return {
          status: 403,
          body: {
            error:
              'Apenas o criador da missão, colaboradores convidados ou administradores podem aprovar submissões.',
          },
        };
      }

      const escrowAvail =
        typeof mission.escrowRemainingKz === 'number'
          ? mission.escrowRemainingKz
          : mission.rewardPerSlotKz * mission.remainingSlots + (mission.communityFundedKz ?? 0);

      const grossPrizeKz =
        mission.remainingSlots === 1
          ? escrowAvail
          : Math.min(escrowAvail, Math.floor(escrowAvail / mission.remainingSlots));

      const breakdown = computeMissionPayoutBreakdown(grossPrizeKz);
      const { platformFeeKz, creatorShareKz, winnerNetKz } = breakdown;

      const winnerWallet = getOrCreateWalletById(proof.participantId, proof.participantName);
      const creatorWallet = getOrCreateWalletById(mission.creatorId, mission.creatorName);

      winnerWallet.walletBalanceKz += winnerNetKz;
      creatorWallet.walletBalanceKz += creatorShareKz;
      db.platformRevenueKz += platformFeeKz;

      mission.escrowRemainingKz = Math.max(0, escrowAvail - grossPrizeKz);
      db.escrowLockedKz = Math.max(0, db.escrowLockedKz - grossPrizeKz);
      mission.remainingSlots = Math.max(0, mission.remainingSlots - 1);

      proof.status = ProofStatus.APPROVED;
      proof.grossAmountKz = grossPrizeKz;
      proof.feeRetainedKz = platformFeeKz;
      proof.creatorCommissionKz = creatorShareKz;
      proof.netPaidKz = winnerNetKz;
      proof.reviewedBy = actor.userId;
      proof.reviewedAt = Date.now();

      const partRow = (db.mission_participants ?? []).find(
        (p) => p.missionId === mission.id && p.userId === proof.participantId
      );
      if (partRow) partRow.status = 'APPROVED';

      const matchingReferral = db.referrals.find(
        (r) => r.missionId === mission.id && r.status !== 'RULES_COMPLETED'
      );
      if (matchingReferral) {
        matchingReferral.status = 'RULES_COMPLETED';
        matchingReferral.completedRules = matchingReferral.completedRules.map(() => true);
        matchingReferral.rewardEarnedKz = Math.round(winnerNetKz * 0.05);
      }

      pushLedger({
        debitAccount: `MISSION_ESCROW:${mission.id}`,
        creditAccount: `USER_AVAILABLE:${proof.participantId}`,
        amountKz: winnerNetKz,
        description: `Prémio Vencedor (93%): ${proof.missionTitle}`,
        referenceId: proof.id,
      });
      pushLedger({
        debitAccount: `MISSION_ESCROW:${mission.id}`,
        creditAccount: `USER_AVAILABLE:${mission.creatorId}`,
        amountKz: creatorShareKz,
        description: `Comissão Criador (5%): ${proof.missionTitle}`,
        referenceId: proof.id,
      });
      pushLedger({
        debitAccount: `MISSION_ESCROW:${mission.id}`,
        creditAccount: 'PLATFORM_REVENUE',
        amountKz: platformFeeKz,
        description: `Receita MarketPay (2%): ${proof.missionTitle}`,
        referenceId: proof.id,
      });

      if (proof.participantId === db.user.id) {
        pushTransaction({
          type: TransactionType.MISSION_PAYOUT,
          title: `Prémio Vencedor (93%): ${proof.missionTitle}`,
          amountKz: winnerNetKz,
          feeKz: platformFeeKz,
          methodLabel: 'Distribuição 93% / 5% / 2%',
        });
      }
      if (mission.creatorId === db.user.id) {
        pushTransaction({
          type: TransactionType.MISSION_CREATOR_REWARD,
          title: `Comissão Criador (5%): ${proof.missionTitle}`,
          amountKz: creatorShareKz,
          feeKz: 0,
          methodLabel: '5% Criador da Missão',
        });
      }

      pushAudit(
        'PROOF_APPROVED',
        proof.id,
        `Prova aprovada por ${actor.userName}: ${winnerNetKz} Kz (93% vencedor) + ${creatorShareKz} Kz (5% criador) + ${platformFeeKz} Kz (2% MarketPay)`,
        actor.userId,
        actor.role
      );

      persistServerDb();
      return {
        status: 200,
        body: {
          state: sanitizeStateForActor(db, actor),
          breakdown,
          message: `Aprovado! Vencedor +${winnerNetKz} Kz (93%) · Criador +${creatorShareKz} Kz (5%) · MarketPay +${platformFeeKz} Kz (2%).`,
        },
      };
    })
  );

  app.post('/api/proofs/:id/reject', (req, res) =>
    sendWithIdempotency(req, res, () => {
      const auth = requireActiveAuthActor(req);
      if (!auth.ok) return { status: auth.status, body: { error: auth.error } };
      const actor = auth.actor;

      const proof = db.proofs.find((p) => p.id === req.params.id);
      if (!proof) {
        return { status: 404, body: { error: 'Prova não encontrada.' } };
      }
      const mission = db.missions.find((m) => m.id === proof.missionId);
      if (!mission) return { status: 404, body: { error: 'Missão não encontrada.' } };

      if (proof.participantId === actor.userId) {
        return {
          status: 403,
          body: { error: 'Regra de imparcialidade: não pode avaliar a sua própria submissão.' },
        };
      }
      if (!canEvaluateMission(mission, actor)) {
        return {
          status: 403,
          body: { error: 'Sem permissão para avaliar submissões desta missão.' },
        };
      }

      const reason = String(req.body?.reason ?? 'Evidência insuficiente perante os requisitos.').trim();
      proof.status = ProofStatus.REJECTED;
      proof.reviewedBy = actor.userId;
      proof.reviewedAt = Date.now();
      proof.rejectionReason = reason;
      pushAudit('PROOF_REJECTED', proof.id, `Prova rejeitada por ${actor.userName}: ${reason}`, actor.userId, actor.role);
      persistServerDb();
      return {
        status: 200,
        body: {
          state: sanitizeStateForActor(db, actor),
          message: 'Prova rejeitada. Vaga permanece disponível.',
        },
      };
    })
  );

  app.post('/api/admin/missions/reports/:reportId/moderate', (req, res) =>
    sendWithIdempotency(req, res, () => {
      const actor = resolveActor(req);
      const rbac = checkRoles(
        actor,
        [UserRole.MASTER_ADMIN, UserRole.OPERATIONAL_ADMIN, UserRole.MARKET_MANAGER],
        'ADMIN_MODERATE_COMMENT',
        req.params.reportId
      );
      if (!rbac.allowed) return { status: 403, body: { error: rbac.error } };

      const report = (db.mission_comment_reports ?? []).find((r) => r.id === req.params.reportId);
      if (!report) return { status: 404, body: { error: 'Denúncia não encontrada.' } };

      const action = String(req.body?.action ?? 'HIDE_CONTENT');
      const note = String(req.body?.note ?? 'Moderado pela equipa operacional').trim();

      if (report.targetType === 'COMMENT') {
        const c = (db.mission_comments ?? []).find((item) => item.id === report.targetId);
        if (c) {
          if (action === 'RESTORE_CONTENT') {
            c.isHidden = false;
            c.hiddenReason = undefined;
          } else if (action === 'HIDE_CONTENT' || action === 'HIDE_AND_SUSPEND') {
            c.isHidden = true;
            c.hiddenReason = note;
            c.hiddenBy = actor.userId;
          }
        }
      } else {
        const r = (db.mission_comment_replies ?? []).find((item) => item.id === report.targetId);
        if (r) {
          if (action === 'RESTORE_CONTENT') {
            r.isHidden = false;
            r.hiddenReason = undefined;
          } else if (action === 'HIDE_CONTENT' || action === 'HIDE_AND_SUSPEND') {
            r.isHidden = true;
            r.hiddenReason = note;
            r.hiddenBy = actor.userId;
          }
        }
      }

      if (action === 'HIDE_AND_SUSPEND' && report.authorId) {
        const targetWallet = getOrCreateWalletById(report.authorId);
        targetWallet.isSuspended = true;
        targetWallet.suspensionReason = note || 'Conta suspensa por violação das regras da comunidade.';
      }

      report.status = action === 'DISMISS' || action === 'RESTORE_CONTENT' ? 'DISMISSED' : 'ACTION_TAKEN';
      report.reviewedBy = actor.userId;
      report.reviewedAt = Date.now();
      report.resolutionNote = note;

      pushAudit(
        'MISSION_REPORT_MODERATED',
        report.id,
        `Denúncia ${report.id} resolvida com ${action} (${note})`,
        actor.userId,
        actor.role
      );
      persistServerDb();

      return {
        status: 200,
        body: {
          state: sanitizeStateForActor(db, actor),
          report,
          message: `Moderação aplicada (${action}).`,
        },
      };
    })
  );

  app.post('/api/admin/users/:userId/suspend', (req, res) =>
    sendWithIdempotency(req, res, () => {
      const actor = resolveActor(req);
      const rbac = checkRoles(
        actor,
        [UserRole.MASTER_ADMIN, UserRole.OPERATIONAL_ADMIN, UserRole.RISK_MANAGER],
        'ADMIN_USER_SUSPEND',
        req.params.userId
      );
      if (!rbac.allowed) return { status: 403, body: { error: rbac.error } };

      const targetId = req.params.userId;
      if (targetId === actor.userId) {
        return { status: 400, body: { error: 'Não pode suspender a sua própria conta.' } };
      }

      const wallet = getOrCreateWalletById(targetId);
      const suspended = req.body?.suspended === undefined ? !wallet.isSuspended : Boolean(req.body.suspended);
      const reason = String(req.body?.reason ?? 'Suspensão administrativa MarketPay Community.').trim();
      wallet.isSuspended = suspended;
      wallet.suspensionReason = suspended ? reason : undefined;

      pushAudit(
        suspended ? 'USER_SUSPENDED' : 'USER_UNSUSPENDED',
        targetId,
        `${suspended ? 'Suspenso' : 'Reativado'} por ${actor.userId}: ${reason}`,
        actor.userId,
        actor.role
      );
      persistServerDb();

      return {
        status: 200,
        body: {
          state: sanitizeStateForActor(db, actor),
          wallet,
          message: suspended
            ? `Utilizador ${wallet.userName} suspenso.`
            : `Utilizador ${wallet.userName} reativado.`,
        },
      };
    })
  );

  // ── Markets: Create, Mint/Redeem Pairs (100 Kz), Orders, Lifecycle ─────────
  app.post('/api/markets', (req, res) =>
    sendWithIdempotency(req, res, () => {
      const actor = resolveActor(req);
      if (db.risk.level >= 5) {
        return {
          status: 400,
          body: { error: 'Criação de novos mercados suspensa (Controlo de Risco Nível 5).' },
        };
      }

      const question = String(req.body?.question ?? '').trim();
      const optionALabel = String(req.body?.optionALabel ?? 'SIM').trim();
      const optionBLabel = String(req.body?.optionBLabel ?? 'NÃO').trim();
      const closingDate = String(req.body?.closingDate ?? '31 Dez 2027').trim();
      const rawLiquidityKz = Math.round(Number(req.body?.initialLiquidityKz ?? 0));
      const category = req.body?.category ? String(req.body.category).trim().slice(0, 60) : undefined;
      const description = req.body?.description ? String(req.body.description).trim().slice(0, 2000) : undefined;
      const resolutionRules = req.body?.resolutionRules ? String(req.body.resolutionRules).trim().slice(0, 2000) : undefined;
      const officialSource = req.body?.officialSource ? String(req.body.officialSource).trim().slice(0, 240) : undefined;
      const references = req.body?.references ? String(req.body.references).trim().slice(0, 500) : undefined;

      if (!question || !optionALabel || !optionBLabel) {
        return { status: 400, body: { error: 'Preencha a pergunta e opções SIM/NÃO.' } };
      }

      const pairs = Math.floor(rawLiquidityKz / CONTRACT_PAYOUT_KZ);
      const escrowKz = pairs * CONTRACT_PAYOUT_KZ;

      if (!Number.isFinite(rawLiquidityKz) || escrowKz < MIN_MARKET_CREATION_KZ) {
        return {
          status: 400,
          body: {
            error: `Depósito mínimo para abrir mercado é ${MIN_MARKET_CREATION_KZ} Kz (${MIN_MARKET_CREATION_KZ / CONTRACT_PAYOUT_KZ} pares completos de 100 Kz).`,
          },
        };
      }
      if (escrowKz > actor.walletBalanceKz) {
        return {
          status: 400,
          body: { error: 'Saldo disponível insuficiente para liquidez inicial.' },
        };
      }

      const half = Math.round(escrowKz / 2);
      const lmsrB = Math.max(80, Math.round(escrowKz / 25));
      const now = Date.now();
      const marketId = `MKT-${now}`;
      const escrowId = `ESCROW-${String(now).slice(-6)}`;

      const isEnterprise =
        req.body?.isEnterpriseMarket === true &&
        (actor.role === UserRole.MASTER_ADMIN || actor.role === UserRole.MARKET_MANAGER);
      const allowLpLiquidity =
        req.body?.allowLpLiquidity === undefined ? true : Boolean(req.body.allowLpLiquidity);

      const { creator: creatorProfile } = ensureProgramProfilesIfLoggedIn(
        actor.userId,
        actor.userName
      );

      const newMarketBase: PredictionMarket = {
        id: marketId,
        escrowId,
        version: 1,
        question,
        category,
        description,
        resolutionRules,
        officialSource,
        references,
        optionALabel,
        optionBLabel,
        closingDate: closingDate || '31 Dez 2027',
        status: 'OPEN',
        isEnterpriseMarket: isEnterprise,
        enterpriseAllocationKz: 0,
        allowLpLiquidity,
        lpAuthorizedBy: isEnterprise ? 'ADMIN' : 'CREATOR',
        initialCreatorDepositKz: escrowKz,
        creatorProgramId: creatorProfile?.id,
        creatorCommissionRate:
          creatorProfile?.commissionRate ?? db.feeConfig.defaultCreatorCommissionRate,
        creatorCommissionSuspended: creatorProfile?.commissionSuspended ?? false,
        feesGeneratedKz: 0,
        creatorCommissionTotalKz: 0,
        disputeWindowHours: 24,
        activePairs: pairs,
        marketEscrowKz: escrowKz,
        poolSharesA: pairs,
        poolSharesB: pairs,
        poolCashKz: 0,
        poolA: half,
        poolB: escrowKz - half,
        lmsrQ_A: 0,
        lmsrQ_B: 0,
        lmsrB,
        totalLiquidityKz: escrowKz,
        totalVolumeKz: 0,
        creatorId: actor.userId,
        isResolved: false,
        winningSide: null,
        history: [{ timestamp: now, probA: 0.5 }],
        orderBook: [],
        trades: [],
      };
      const newMarket: PredictionMarket = {
        ...newMarketBase,
        officialPricing: computeOfficialMarketPricing(newMarketBase, now),
      };

      actor.walletBalanceKz -= escrowKz;
      actor.investedCapitalKz += escrowKz;
      db.markets = [newMarket, ...db.markets];

      pushLedger({
        debitAccount: `USER_AVAILABLE:${actor.userId}`,
        creditAccount: escrowId,
        amountKz: escrowKz,
        description: `Emissão de ${pairs} pares (100 Kz/par) · ${question}`,
        referenceId: marketId,
      });
      if (actor.userId === db.user.id) {
        pushTransaction({
          type: TransactionType.MARKET_LIQUIDITY,
          title: `Mercado Aberto (${pairs} pares): ${question}`,
          amountKz: -escrowKz,
          feeKz: 0,
          methodLabel: `${escrowId} · 50/50`,
        });
      }
      pushAudit(
        'MARKET_CREATED',
        marketId,
        `Mercado ${marketId} criado (${pairs} pares = ${escrowKz} Kz garantia, LP autorizado=${allowLpLiquidity}, empresarial=${isEnterprise})`,
        actor.userId,
        actor.role
      );

      persistServerDb();
      const committedMarket = db.markets.find((m) => m.id === marketId) ?? newMarket;
      return {
        status: 200,
        body: {
          state: sanitizeStateForActor(db, actor),
          market: committedMarket,
          message: `Mercado criado (${escrowId}) com ${pairs} pares garantidos (${escrowKz} Kz em Escrow)!`,
        },
        afterCommit: () =>
          broadcastRealtimeEvent(buildMarketRealtimeEvent('market:created', committedMarket)),
      };
    })
  );

  // Toggle LP Liquidity Authorization by Market Creator or Admin
  app.post('/api/markets/:id/lp-authorization', (req, res) =>
    sendWithIdempotency(req, res, () => {
      const actor = resolveActor(req);
      const market = db.markets.find((m) => m.id === req.params.id);
      if (!market) return { status: 404, body: { error: 'Mercado não encontrado.' } };

      const isAdmin =
        actor.role === UserRole.MASTER_ADMIN ||
        actor.role === UserRole.MARKET_MANAGER ||
        actor.role === UserRole.OPERATIONAL_ADMIN;
      const isCreator = market.creatorId === actor.userId;
      if (!isAdmin && !isCreator) {
        return {
          status: 403,
          body: { error: 'Apenas o criador do mercado ou um administrador pode autorizar Provedores LP.' },
        };
      }

      const allowLpLiquidity = Boolean(req.body?.allowLpLiquidity);
      market.allowLpLiquidity = allowLpLiquidity;
      market.lpAuthorizedBy = isAdmin && isCreator ? 'BOTH' : isAdmin ? 'ADMIN' : 'CREATOR';
      market.version = (market.version ?? 1) + 1;

      pushAudit(
        'MARKET_LP_AUTH_UPDATED',
        market.id,
        `Liquidez de Provedores LP ${allowLpLiquidity ? 'AUTORIZADA' : 'DESATIVADA'} por ${actor.userName} (${market.lpAuthorizedBy})`,
        actor.userId,
        actor.role
      );
      persistServerDb();
      const committed = db.markets.find((m) => m.id === market.id) ?? market;
      return {
        status: 200,
        body: {
          state: sanitizeStateForActor(db, actor),
          market: committed,
          message: allowLpLiquidity
            ? 'Provedores LP autorizados neste mercado!'
            : 'Autorização de Provedores LP desativada neste mercado.',
        },
        afterCommit: () =>
          broadcastRealtimeEvent(buildMarketRealtimeEvent('market:updated', committed)),
      };
    })
  );

  // Explicit Mint Pair: 100 Kz -> 1 SIM + 1 NÃO (PDF Sec. 2.2)
  app.post('/api/markets/:id/mint', (req, res) =>
    sendWithIdempotency(req, res, () => {
      const actor = resolveActor(req);
      if (db.risk.level >= 5) {
        return {
          status: 400,
          body: { error: 'Emissão de pares suspensa: Controlo de Risco em Nível 5 (HALTED).' },
        };
      }
      const market = db.markets.find((m) => m.id === req.params.id);
      if (!market) {
        return { status: 404, body: { error: 'Mercado não encontrado.' } };
      }
      if (market.status !== 'OPEN' || market.isResolved) {
        return { status: 400, body: { error: 'Mercado fechado para emissão de novos pares.' } };
      }
      const pairs = Math.floor(Number(req.body?.pairs ?? 0));
      if (!Number.isFinite(pairs) || pairs < 1) {
        return { status: 400, body: { error: 'Indique pelo menos 1 par inteiro (100 Kz).' } };
      }
      const requiredKz = pairs * CONTRACT_PAYOUT_KZ;
      if (requiredKz > actor.walletBalanceKz) {
        return {
          status: 400,
          body: { error: `Saldo insuficiente: precisa de ${requiredKz} Kz de garantia.` },
        };
      }

      actor.walletBalanceKz -= requiredKz;
      actor.investedCapitalKz += requiredKz;
      market.activePairs += pairs;
      market.marketEscrowKz += requiredKz;
      market.totalLiquidityKz = Math.max(market.marketEscrowKz, market.marketEscrowKz + market.poolCashKz);
      market.version = (market.version ?? 1) + 1;

      const existingPos = db.positions.find(
        (p) => p.marketId === market.id && p.userId === actor.userId
      );
      if (existingPos) {
        existingPos.sharesA += pairs;
        existingPos.sharesB += pairs;
        existingPos.investedKz += requiredKz;
      } else {
        db.positions.push({
          marketId: market.id,
          userId: actor.userId,
          sharesA: pairs,
          sharesB: pairs,
          reservedSharesA: 0,
          reservedSharesB: 0,
          investedKz: requiredKz,
          realizedPnlKz: 0,
        });
      }

      pushLedger({
        debitAccount: `USER_AVAILABLE:${actor.userId}`,
        creditAccount: market.escrowId,
        amountKz: requiredKz,
        description: `Criar Par (${pairs}× ${market.optionALabel} + ${pairs}× ${market.optionBLabel})`,
        referenceId: market.id,
      });
      if (actor.userId === db.user.id) {
        pushTransaction({
          type: TransactionType.MARKET_MINT,
          title: `Criar Par (${pairs}× SIM + NÃO)`,
          amountKz: -requiredKz,
          feeKz: 0,
          methodLabel: `${market.escrowId} · 100 Kz/par`,
        });
      }
      pushAudit(
        'PAIR_MINTED',
        market.id,
        `Emitidos ${pairs} pares completos (${requiredKz} Kz bloqueados)`,
        actor.userId,
        actor.role
      );

      persistServerDb();
      const committedMarket = db.markets.find((m) => m.id === market.id) ?? market;
      return {
        status: 200,
        body: {
          state: db,
          market: committedMarket,
          pairs,
          collateralKz: requiredKz,
          message: `Par criado: +${pairs} ${market.optionALabel} e +${pairs} ${market.optionBLabel} (${requiredKz} Kz bloqueados em garantia).`,
        },
        afterCommit: () =>
          broadcastRealtimeEvent(buildMarketRealtimeEvent('market:updated', committedMarket)),
      };
    })
  );

  // Explicit Redeem/Burn Pair: min(freeA, freeB) -> +100 Kz/par (PDF Sec. 2.2)
  app.post('/api/positions/redeem', (req, res) =>
    sendWithIdempotency(req, res, () => {
      const actor = resolveActor(req);
      const marketId = String(req.body?.marketId ?? '').trim();
      const requestedPairs = req.body?.pairs !== undefined ? Math.floor(Number(req.body.pairs)) : undefined;
      const market = db.markets.find((m) => m.id === marketId);
      if (!market) {
        return { status: 404, body: { error: 'Mercado não encontrado.' } };
      }
      if (market.status === 'CANCELLED' || market.status === 'SETTLED') {
        return { status: 400, body: { error: 'Mercado já encerrado definitivamente.' } };
      }
      const pos = db.positions.find(
        (p) => p.marketId === market.id && p.userId === actor.userId && (p.accountScope ?? 'USER') === 'USER'
      );
      if (!pos) {
        return { status: 400, body: { error: 'Não possui posição neste mercado.' } };
      }

      const freeA = Math.max(0, pos.sharesA - pos.reservedSharesA);
      const freeB = Math.max(0, pos.sharesB - pos.reservedSharesB);
      const maxRedeemablePairs = Math.min(freeA, freeB);

      const pairsToBurn = requestedPairs ?? maxRedeemablePairs;
      if (!Number.isFinite(pairsToBurn) || pairsToBurn < 1) {
        return {
          status: 400,
          body: {
            error:
              'Sem pares completos livres para destruir (shares reservadas em ordens abertas não podem ser resgatadas).',
          },
        };
      }
      if (pairsToBurn > maxRedeemablePairs) {
        return {
          status: 400,
          body: {
            error: `Apenas ${maxRedeemablePairs} pares completos livres disponíveis para resgate (shares em ordens abertas estão bloqueadas).`,
          },
        };
      }

      const releaseKz = pairsToBurn * CONTRACT_PAYOUT_KZ;
      if (releaseKz > market.marketEscrowKz) {
        return { status: 400, body: { error: 'Garantia insuficiente no cofre do mercado.' } };
      }

      const prevCostA = pos.costBasisAKz ?? 0;
      const prevCostB = pos.costBasisBKz ?? 0;
      const redCostA = pos.sharesA > 0 ? Math.min(prevCostA, Math.round((prevCostA * pairsToBurn) / pos.sharesA)) : 0;
      const redCostB = pos.sharesB > 0 ? Math.min(prevCostB, Math.round((prevCostB * pairsToBurn) / pos.sharesB)) : 0;
      pos.sharesA -= pairsToBurn;
      pos.sharesB -= pairsToBurn;
      pos.costBasisAKz = Math.max(0, prevCostA - redCostA);
      pos.costBasisBKz = Math.max(0, prevCostB - redCostB);
      pos.investedKz = Math.max(0, pos.investedKz - (redCostA + redCostB > 0 ? redCostA + redCostB : releaseKz));
      const pnlFromBurn = releaseKz - (redCostA + redCostB > 0 ? redCostA + redCostB : releaseKz);
      if (pnlFromBurn !== 0) {
        pos.realizedPnlKz += pnlFromBurn;
        if (pnlFromBurn > 0) pos.realizedProfitKz = (pos.realizedProfitKz ?? 0) + pnlFromBurn;
        else pos.realizedLossKz = (pos.realizedLossKz ?? 0) + Math.abs(pnlFromBurn);
      }
      market.activePairs = Math.max(0, market.activePairs - pairsToBurn);
      market.marketEscrowKz = market.activePairs * CONTRACT_PAYOUT_KZ;
      market.totalLiquidityKz = Math.max(market.marketEscrowKz, market.marketEscrowKz + market.poolCashKz);
      market.version = (market.version ?? 1) + 1;

      actor.walletBalanceKz += releaseKz;
      actor.investedCapitalKz = Math.max(0, actor.investedCapitalKz - (redCostA + redCostB > 0 ? redCostA + redCostB : releaseKz));

      pushLedger({
        debitAccount: market.escrowId,
        creditAccount: `USER_AVAILABLE:${actor.userId}`,
        amountKz: releaseKz,
        description: `Destruir Par (${pairsToBurn}× ${market.optionALabel} + ${pairsToBurn}× ${market.optionBLabel})`,
        referenceId: market.id,
      });
      if (actor.userId === db.user.id) {
        pushTransaction({
          type: TransactionType.MARKET_REDEEM,
          title: `Resgate de Par (${pairsToBurn}× 100 Kz)`,
          amountKz: releaseKz,
          feeKz: 0,
          methodLabel: `${market.escrowId} · 100 Kz/par`,
        });
      }
      pushAudit(
        'PAIR_REDEEMED',
        market.id,
        `Destruídos ${pairsToBurn} pares livres (+${releaseKz} Kz libertados)`,
        actor.userId,
        actor.role
      );

      persistServerDb();
      const committedMarket = db.markets.find((m) => m.id === market.id) ?? market;
      return {
        status: 200,
        body: {
          state: sanitizeStateForActor(db, actor),
          market: committedMarket,
          pairsRedeemed: pairsToBurn,
          releasedKz: releaseKz,
          message: `${pairsToBurn} pares destruídos! ${releaseKz} Kz libertados para o seu saldo disponível.`,
        },
        afterCommit: () =>
          broadcastRealtimeEvent(buildMarketRealtimeEvent('market:updated', committedMarket)),
      };
    })
  );

  app.post('/api/orders', (req, res) =>
    sendWithIdempotency(req, res, () =>
      executeOrderRequest(String(req.body?.marketId ?? ''), req)
    )
  );

  app.post('/api/markets/:id/order', (req, res) =>
    sendWithIdempotency(req, res, () => executeOrderRequest(req.params.id, req))
  );

  app.delete('/api/orders/:orderId', async (req, res) => {
    const result = await cancelOrderById(req.params.orderId, req);
    return res.status(result.status).json(result.body);
  });

  app.delete('/api/markets/:id/order/:orderId', async (req, res) => {
    const result = await cancelOrderById(req.params.orderId, req, req.params.id);
    return res.status(result.status).json(result.body);
  });

  // ── Market Lifecycle: Pause, Resume, Close, Dispute, Resolve, Settle, Cancel ──
  app.post('/api/markets/:id/pause', async (req, res) => {
    const result = await withStateLock(() => {
      const actor = resolveActor(req);
      const rbac = checkRoles(
        actor,
        [UserRole.MASTER_ADMIN, UserRole.MARKET_MANAGER, UserRole.RISK_MANAGER, UserRole.OPERATIONAL_ADMIN],
        'MARKET_PAUSE',
        req.params.id
      );
      if (!rbac.allowed) return { status: 403, body: { error: rbac.error } };

      const market = db.markets.find((m) => m.id === req.params.id);
      if (!market) return { status: 404, body: { error: 'Mercado não encontrado.' } };
      if (market.status === 'PAUSED') {
        market.status = 'OPEN';
        market.version = (market.version ?? 1) + 1;
        pushAudit('MARKET_RESUMED', market.id, 'Negociação retomada (OPEN)', actor.userId, actor.role);
        persistServerDb();
        const committed = db.markets.find((m) => m.id === market.id) ?? market;
        broadcastRealtimeEvent(buildMarketRealtimeEvent('market:updated', committed));
        return {
          status: 200,
          body: { state: sanitizeStateForActor(db, actor), message: 'Negociação retomada (OPEN).' },
        };
      }
      if (market.status !== 'OPEN') {
        return {
          status: 400,
          body: { error: `Não é possível pausar mercado em estado ${market.status}.` },
        };
      }
      market.status = 'PAUSED';
      market.version = (market.version ?? 1) + 1;
      pushAudit('MARKET_PAUSED', market.id, 'Negociação suspensa temporariamente (PAUSED)', actor.userId, actor.role);
      persistServerDb();
      const committed = db.markets.find((m) => m.id === market.id) ?? market;
      broadcastRealtimeEvent(buildMarketRealtimeEvent('market:updated', committed));
      return {
        status: 200,
        body: { state: sanitizeStateForActor(db, actor), message: 'Negociação suspensa (PAUSED).' },
      };
    });
    return res.status(result.status).json(result.body);
  });

  app.post('/api/markets/:id/close', async (req, res) => {
    const result = await withStateLock(() => {
      const actor = resolveActor(req);
      const rbac = checkRoles(
        actor,
        [UserRole.MASTER_ADMIN, UserRole.MARKET_MANAGER, UserRole.RISK_MANAGER, UserRole.OPERATIONAL_ADMIN],
        'MARKET_CLOSE',
        req.params.id
      );
      if (!rbac.allowed) return { status: 403, body: { error: rbac.error } };

      const market = db.markets.find((m) => m.id === req.params.id);
      if (!market) return { status: 404, body: { error: 'Mercado não encontrado.' } };
      if (['RESOLVED', 'SETTLED', 'CANCELLED'].includes(market.status)) {
        return { status: 400, body: { error: `Mercado já em estado ${market.status}.` } };
      }
      market.status = 'CLOSED';
      market.version = (market.version ?? 1) + 1;
      pushAudit('MARKET_CLOSED', market.id, 'Mercado encerrado para novas ordens', actor.userId, actor.role);
      persistServerDb();
      const committed = db.markets.find((m) => m.id === market.id) ?? market;
      broadcastRealtimeEvent(buildMarketRealtimeEvent('market:updated', committed));
      return {
        status: 200,
        body: {
          state: sanitizeStateForActor(db, actor),
          message: 'Mercado encerrado (CLOSED). Novas ordens bloqueadas até resolução.',
        },
      };
    });
    return res.status(result.status).json(result.body);
  });

  app.post('/api/markets/:id/dispute', async (req, res) => {
    const result = await withStateLock(() => {
      const actor = resolveActor(req);
      const market = db.markets.find((m) => m.id === req.params.id);
      if (!market) return { status: 404, body: { error: 'Mercado não encontrado.' } };
      if (market.status === 'SETTLED' || market.status === 'CANCELLED') {
        return { status: 400, body: { error: 'Mercado já liquidado ou anulado.' } };
      }
      const reason = String(req.body?.reason ?? '').trim() || 'Contestação formal submetida para revisão.';
      market.status = 'DISPUTED';
      market.disputeReason = reason;
      market.version = (market.version ?? 1) + 1;
      pushAudit('MARKET_DISPUTED', market.id, `Contestação registada: ${reason}`, actor.userId, actor.role);
      persistServerDb();
      const committed = db.markets.find((m) => m.id === market.id) ?? market;
      broadcastRealtimeEvent(buildMarketRealtimeEvent('market:updated', committed));
      return {
        status: 200,
        body: {
          state: sanitizeStateForActor(db, actor),
          message: 'Resultado contestado (DISPUTED). Liquidação suspensa para revisão.',
        },
      };
    });
    return res.status(result.status).json(result.body);
  });

  app.post('/api/markets/:id/resolve', (req, res) =>
    sendWithIdempotency(req, res, () => {
      const actor = resolveActor(req);
      const rbac = checkRoles(
        actor,
        [UserRole.MASTER_ADMIN, UserRole.MARKET_MANAGER],
        'MARKET_RESOLVE',
        req.params.id
      );
      if (!rbac.allowed) return { status: 403, body: { error: rbac.error } };

      const market = db.markets.find((m) => m.id === req.params.id);
      if (!market) return { status: 404, body: { error: 'Mercado não encontrado.' } };
      if (market.status === 'SETTLED' || market.status === 'CANCELLED') {
        return { status: 400, body: { error: `Mercado já ${market.status}.` } };
      }
      if ((market.isCreatorSubmitted || !market.isEnterpriseMarket) && market.creatorId === actor.userId) {
        pushAudit(
          'CREATOR_SELF_RESOLVE_BLOCKED',
          market.id,
          `Criador ${actor.userId} bloqueado ao tentar resolver o próprio mercado`,
          actor.userId,
          actor.role
        );
        persistServerDb();
        return {
          status: 403,
          body: {
            error: 'O criador do mercado não pode resolver unilateralmente o próprio mercado.',
          },
        };
      }

      const winningSide = req.body?.winningSide as MarketSide;
      const resolutionEvidence =
        String(req.body?.resolutionEvidence ?? '').trim() ||
        'Fonte oficial verificada após encerramento e período de revisão.';
      if (winningSide !== 'A' && winningSide !== 'B') {
        return { status: 400, body: { error: 'Selecione o resultado vencedor (A ou B).' } };
      }

      // Release both BUY reservedKz and SELL reservedShares across all makers (USER and LP)
      releaseOpenBookReserves(market, 'Resolução');

      market.status = 'RESOLVED';
      market.isResolved = true;
      market.winningSide = winningSide;
      market.proposedOutcome = winningSide;
      market.resolutionEvidence = resolutionEvidence;
      market.version = (market.version ?? 1) + 1;
      pushAudit(
        'MARKET_RESOLVED',
        market.id,
        `Resultado confirmado: ${winningSide === 'A' ? market.optionALabel : market.optionBLabel}`,
        actor.userId,
        actor.role
      );

      // Optional atomic auto-settle if requested and reconciled; otherwise stays RESOLVED for explicit /settle
      const autoSettle = req.body?.autoSettle === true;
      if (autoSettle) {
        const recReport = buildMarketReconciliationReport(market);
        if (!recReport.canSettle) {
          persistServerDb();
          return {
            status: 400,
            body: {
              error: `Resultado confirmado (${winningSide === 'A' ? market.optionALabel : market.optionBLabel}), mas a liquidação definitiva foi bloqueada por pendência de reconciliação.`,
              reconciliation: recReport,
              state: sanitizeStateForActor(db, actor),
            },
          };
        }
        const settlement = settleResolvedMarket(market);
        pushAudit(
          'MARKET_SETTLED',
          market.id,
          `Liquidação concluída: ${settlement.totalEscrowSettledKz} Kz pagos`,
          actor.userId,
          actor.role
        );
        persistServerDb();
        const committed = db.markets.find((m) => m.id === market.id) ?? market;
        return {
          status: 200,
          body: {
            state: sanitizeStateForActor(db, actor),
            ...settlement,
            message:
              settlement.payoutCurrentUserKz > 0
                ? `Mercado resolvido e liquidado! Recebeu ${settlement.payoutCurrentUserKz} Kz (${settlement.winningContractsCurrentUser} contratos × 100 Kz).`
                : `Mercado resolvido e liquidado como ${
                    winningSide === 'A' ? market.optionALabel : market.optionBLabel
                  }.`,
          },
          afterCommit: () =>
            broadcastRealtimeEvent(buildMarketRealtimeEvent('market:updated', committed)),
        };
      }

      persistServerDb();
      const committed = db.markets.find((m) => m.id === market.id) ?? market;
      return {
        status: 200,
        body: {
          state: sanitizeStateForActor(db, actor),
          message: `Resultado confirmado (${
            winningSide === 'A' ? market.optionALabel : market.optionBLabel
          }). Execute "Liquidar Pagamentos" para creditar os vencedores.`,
        },
        afterCommit: () =>
          broadcastRealtimeEvent(buildMarketRealtimeEvent('market:updated', committed)),
      };
    })
  );

  app.post('/api/markets/:id/settle', (req, res) =>
    sendWithIdempotency(req, res, () => {
      const actor = resolveActor(req);
      const rbac = checkRoles(
        actor,
        [UserRole.MASTER_ADMIN, UserRole.MARKET_MANAGER],
        'MARKET_SETTLE',
        req.params.id
      );
      if (!rbac.allowed) return { status: 403, body: { error: rbac.error } };

      const market = db.markets.find((m) => m.id === req.params.id);
      if (!market) return { status: 404, body: { error: 'Mercado não encontrado.' } };
      if (market.status === 'SETTLED') {
        return {
          status: 400,
          body: { error: 'Mercado já liquidado (SETTLED). Pagamento duplicado bloqueado.' },
        };
      }
      if ((market.status !== 'RESOLVED' && market.status !== 'RESOLVING') || !market.winningSide) {
        return {
          status: 400,
          body: { error: 'O mercado precisa de ter resultado confirmado (RESOLVED) antes da liquidação.' },
        };
      }

      // Enforce reconciliation & Escrow coverage before paying winners
      const recReport = buildMarketReconciliationReport(market);
      if (!recReport.canSettle) {
        return {
          status: 400,
          body: {
            error: `Liquidação definitiva bloqueada: existem shares ou garantias não reconciliadas (${recReport.issues[0] ?? 'verifique o relatório'}).`,
            reconciliation: recReport,
          },
        };
      }

      const simulateFailureAfterFirstItem =
        PLATFORM_MODE === 'SANDBOX' && req.body?.simulateFailureAfterFirstItem === true;
      const settlement = settleResolvedMarket(market, { simulateFailureAfterFirstItem });

      if (settlement.simulatedFailure) {
        pushAudit(
          'MARKET_SETTLE_PARTIAL_FAILURE',
          market.id,
          `Falha simulada após pagamento parcial (${settlement.settlement.id}); retoma idempotente pronta em RESOLVING.`,
          actor.userId,
          actor.role
        );
        persistServerDb();
        return {
          status: 500,
          body: {
            error:
              'Falha simulada a meio da liquidação. O mercado permanece em RESOLVING; repita /settle para concluir os itens pendentes sem duplicar pagamentos.',
            settlement: settlement.settlement,
            state: sanitizeStateForActor(db, actor),
          },
        };
      }

      pushAudit(
        'MARKET_SETTLED',
        market.id,
        `Liquidação SETTLED: ${settlement.totalEscrowSettledKz} Kz liquidados do cofre ${market.escrowId}`,
        actor.userId,
        actor.role
      );
      persistServerDb();
      const committed = db.markets.find((m) => m.id === market.id) ?? market;
      return {
        status: 200,
        body: {
          state: sanitizeStateForActor(db, actor),
          ...settlement,
          message:
            settlement.payoutCurrentUserKz > 0
              ? `Liquidação concluída (SETTLED)! Recebeu ${settlement.payoutCurrentUserKz} Kz (${settlement.winningContractsCurrentUser} × 100 Kz).`
              : `Liquidação concluída (SETTLED). Contratos perdedores expiraram a 0 Kz.`,
        },
        afterCommit: () =>
          broadcastRealtimeEvent(buildMarketRealtimeEvent('market:updated', committed)),
      };
    })
  );

  app.post('/api/markets/:id/cancel', (req, res) =>
    sendWithIdempotency(req, res, () => {
      const actor = resolveActor(req);
      const rbac = checkRoles(
        actor,
        [UserRole.MASTER_ADMIN, UserRole.MARKET_MANAGER, UserRole.OPERATIONAL_ADMIN],
        'MARKET_CANCEL',
        req.params.id
      );
      if (!rbac.allowed) return { status: 403, body: { error: rbac.error } };

      const market = db.markets.find((m) => m.id === req.params.id);
      if (!market) return { status: 404, body: { error: 'Mercado não encontrado.' } };
      if (market.status === 'SETTLED' || market.status === 'CANCELLED') {
        return { status: 400, body: { error: `Mercado já em estado ${market.status}.` } };
      }

      // 1. Release both BUY reservedKz and SELL reservedShares across all makers (USER and LP)
      releaseOpenBookReserves(market, 'Anulação mercado');

      // 2. Refund position capital across all users, LPs and remaining creator/pool liquidity
      const availablePoolFundsKz = Math.max(0, market.marketEscrowKz + market.poolCashKz);
      let totalRefundedKz = 0;
      for (const pos of db.positions) {
        if (pos.marketId !== market.id) continue;
        const rawCost =
          (pos.costBasisAKz ?? 0) + (pos.costBasisBKz ?? 0) > 0
            ? (pos.costBasisAKz ?? 0) + (pos.costBasisBKz ?? 0)
            : pos.investedKz;
        const refundKz = Math.min(Math.max(0, rawCost), Math.max(0, availablePoolFundsKz - totalRefundedKz));
        if (refundKz > 0) {
          if (pos.accountScope === 'LP') {
            const lp = db.liquidityProviders.find((l) => l.userId === pos.userId);
            if (lp) {
              lp.availableCapitalKz += refundKz;
              lp.inPositionsKz = Math.max(0, lp.inPositionsKz - rawCost);
              pushLpOperation({
                lpUserId: pos.userId,
                marketId: market.id,
                operationType: 'ORDER_CANCEL',
                quantity: pos.sharesA + pos.sharesB,
                amountKz: refundKz,
                feeKz: 0,
                realizedPnlDeltaKz: 0,
                details: `Devolução de capital LP por anulação do mercado ${market.id} (+${refundKz} Kz)`,
              });
            }
            pushLedger({
              debitAccount: market.escrowId,
              creditAccount: `LP_AVAILABLE:${pos.userId}`,
              amountKz: refundKz,
              description: `Devolução LP por anulação do mercado ${market.id}`,
              referenceId: market.id,
            });
          } else {
            const holderWallet = getOrCreateWalletById(pos.userId);
            holderWallet.walletBalanceKz += refundKz;
            holderWallet.investedCapitalKz = Math.max(0, holderWallet.investedCapitalKz - pos.investedKz);
            pushLedger({
              debitAccount: market.escrowId,
              creditAccount: `USER_AVAILABLE:${pos.userId}`,
              amountKz: refundKz,
              description: `Devolução por anulação do mercado ${market.id}`,
              referenceId: market.id,
            });
          }
          totalRefundedKz += refundKz;
        }
        pos.sharesA = 0;
        pos.sharesB = 0;
        pos.reservedSharesA = 0;
        pos.reservedSharesB = 0;
        pos.investedKz = 0;
        pos.costBasisAKz = 0;
        pos.costBasisBKz = 0;
      }

      const remainingCreatorFundsKz = Math.max(0, availablePoolFundsKz - totalRefundedKz);
      if (remainingCreatorFundsKz > 0 && !market.isEnterpriseMarket) {
        const creatorWallet = getOrCreateWalletById(market.creatorId);
        const origDeposit = market.initialCreatorDepositKz ?? market.marketEscrowKz;
        creatorWallet.walletBalanceKz += remainingCreatorFundsKz;
        creatorWallet.investedCapitalKz = Math.max(
          0,
          creatorWallet.investedCapitalKz - origDeposit
        );
        pushLedger({
          debitAccount: market.escrowId,
          creditAccount: `USER_AVAILABLE:${market.creatorId}`,
          amountKz: remainingCreatorFundsKz,
          description: `Devolução garantia remanescente por anulação do mercado ${market.id}`,
          referenceId: market.id,
        });
      }
      if (market.isEnterpriseMarket && (market.enterpriseAllocationKz ?? 0) > 0) {
        db.treasury.allocatedLiquidityKz = Math.max(
          0,
          db.treasury.allocatedLiquidityKz - (market.enterpriseAllocationKz ?? 0)
        );
      }

      market.marketEscrowKz = 0;
      market.activePairs = 0;
      market.poolSharesA = 0;
      market.poolSharesB = 0;
      market.poolCashKz = 0;
      market.status = 'CANCELLED';
      market.version = (market.version ?? 1) + 1;

      pushAudit(
        'MARKET_CANCELLED',
        market.id,
        `Mercado anulado e garantias devolvidas (${totalRefundedKz} Kz)`,
        actor.userId,
        actor.role
      );
      persistServerDb();
      const committed = db.markets.find((m) => m.id === market.id) ?? market;
      return {
        status: 200,
        body: {
          state: sanitizeStateForActor(db, actor),
          message: `Mercado anulado (CANCELLED). Garantias e ordens abertas devolvidas.`,
        },
        afterCommit: () =>
          broadcastRealtimeEvent(buildMarketRealtimeEvent('market:updated', committed)),
      };
    })
  );

  // ── Liquidity Providers (LP) Routes ─────────────────────────────────────────
  app.post('/api/lp/apply', (req, res) =>
    sendWithIdempotency(req, res, () => {
      const actor = resolveActor(req);
      const entityType = (req.body?.entityType === 'COMPANY' ? 'COMPANY' : 'INDIVIDUAL') as LpEntityType;
      const legalName = String(req.body?.legalName ?? '').trim();
      const taxIdOrBi = String(req.body?.taxIdOrBi ?? '').trim();
      const contactPhone = String(req.body?.contactPhone ?? '').trim();
      const contactEmail = String(req.body?.contactEmail ?? '').trim();
      const bankMethod = req.body?.bankMethod as PaymentMethod;
      const bankDestination = String(req.body?.bankDestination ?? '').trim();
      const termsAccepted = req.body?.termsAccepted === true;

      if (legalName.length < 3 || taxIdOrBi.length < 5 || contactPhone.length < 6 || !contactEmail.includes('@')) {
        return {
          status: 400,
          body: { error: 'Preencha todos os dados de identificação (Nome/Empresa, NIF/BI, telefone e email).' },
        };
      }
      if (!PAYMENT_LABELS[bankMethod] || bankDestination.length < 6) {
        return {
          status: 400,
          body: { error: 'Indique um método integrado válido e IBAN/conta ou telefone de recebimento.' },
        };
      }
      if (!termsAccepted) {
        return {
          status: 400,
          body: { error: 'É obrigatório aceitar os termos e o contrato de Fornecedor de Liquidez.' },
        };
      }

      const existing = db.liquidityProviders.find((l) => l.userId === actor.userId);
      if (existing && !['REJECTED', 'CLOSED'].includes(existing.status)) {
        return {
          status: 400,
          body: { error: `Já existe um registo de Fornecedor de Liquidez em estado ${existing.status}.` },
        };
      }

      const now = Date.now();
      const profile: LiquidityProviderProfile = {
        id: existing?.id ?? `lp-${now}`,
        userId: actor.userId,
        entityType,
        legalName,
        taxIdOrBi,
        contactPhone,
        contactEmail,
        bankMethod,
        bankDestinationMasked: maskBankDestination(bankDestination),
        bankDestinationProtected: bankDestination,
        termsAccepted: true,
        contractVersion: 'v1.0-MKTPAY-LP',
        status: 'PENDING',
        statusReason: 'Candidatura submetida e a aguardar análise administrativa.',
        totalDepositedKz: existing?.totalDepositedKz ?? 0,
        totalWithdrawnKz: existing?.totalWithdrawnKz ?? 0,
        availableCapitalKz: existing?.availableCapitalKz ?? 0,
        reservedCapitalKz: existing?.reservedCapitalKz ?? 0,
        inPositionsKz: existing?.inPositionsKz ?? 0,
        pendingPayoutsKz: existing?.pendingPayoutsKz ?? 0,
        realizedProfitKz: existing?.realizedProfitKz ?? 0,
        realizedLossKz: existing?.realizedLossKz ?? 0,
        feesPaidKz: existing?.feesPaidKz ?? 0,
        incentivesEarnedKz: existing?.incentivesEarnedKz ?? 0,
        maxMarketExposureKz: db.feeConfig.defaultLpMarketExposureKz,
        maxCommittedCapitalKz: db.feeConfig.defaultLpCommittedLimitKz,
        allowedMarketIds: 'ALL',
        riskAlerts: [],
        createdAt: existing?.createdAt ?? now,
        updatedAt: now,
      };

      db.liquidityProviders = [
        profile,
        ...db.liquidityProviders.filter((l) => l.userId !== actor.userId),
      ];
      pushAudit(
        'LP_APPLICATION_SUBMITTED',
        profile.id,
        `Candidatura LP (${entityType}) submetida por ${legalName}`,
        actor.userId,
        actor.role
      );
      persistServerDb();
      return {
        status: 200,
        body: {
          state: sanitizeStateForActor(db, actor),
          profile,
          message: 'Candidatura a Fornecedor de Liquidez submetida! Estado atual: Pendente.',
        },
      };
    })
  );

  app.get('/api/lp/me', (req, res) => {
    const actor = resolveActor(req);
    const lp = ensureProgramProfilesIfLoggedIn(actor.userId, actor.userName).lp ?? null;
    const positions = db.positions.filter(
      (p) => p.userId === actor.userId && p.accountScope === 'LP'
    );
    const openOrders = db.markets.flatMap((m) =>
      m.orderBook.filter(
        (o) => o.userId === actor.userId && o.accountScope === 'LP' && o.remainingQty > 0
      )
    );
    const simShares = positions.reduce((s, p) => s + p.sharesA, 0);
    const naoShares = positions.reduce((s, p) => s + p.sharesB, 0);
    const totalCostA = positions.reduce((s, p) => s + (p.costBasisAKz ?? 0), 0);
    const totalCostB = positions.reduce((s, p) => s + (p.costBasisBKz ?? 0), 0);
    const currentPositionsValueKz = positions.reduce((sum, p) => {
      const market = db.markets.find((m) => m.id === p.marketId);
      if (!market) return sum;
      const pricing = market.officialPricing ?? computeOfficialMarketPricing(market);
      return sum + p.sharesA * pricing.priceAKz + p.sharesB * pricing.priceBKz;
    }, 0);
    const unrealizedPnlKz = currentPositionsValueKz - (totalCostA + totalCostB);
    const operations = (db.lpOperations ?? []).filter((o) => o.lpUserId === actor.userId);
    const payouts = (db.programPayouts ?? []).filter(
      (p) => p.beneficiaryUserId === actor.userId && p.category === 'LIQUIDITY_PROVIDER'
    );

    return res.json({
      profile: lp,
      summary: {
        simShares,
        naoShares,
        avgPriceAKz: simShares > 0 ? Math.round(totalCostA / simShares) : 0,
        avgPriceBKz: naoShares > 0 ? Math.round(totalCostB / naoShares) : 0,
        currentPositionsValueKz,
        unrealizedPnlKz,
      },
      positions,
      openOrders,
      operations,
      payouts,
    });
  });

  app.post('/api/lp/deposit', (req, res) =>
    sendWithIdempotency(req, res, () => {
      const actor = resolveActor(req);
      const lp = ensureProgramProfilesIfLoggedIn(actor.userId, actor.userName).lp;
      if (!lp) {
        return {
          status: 403,
          body: { error: 'Inicie sessão na sua conta para depositar capital na conta Provedor LP.' },
        };
      }
      if (lp.status !== 'APPROVED') {
        return {
          status: 403,
          body: { error: `Conta LP em estado ${lp.status}. Contacte a administração.` },
        };
      }
      const amountKz = Math.round(Number(req.body?.amountKz ?? 0));
      if (!Number.isFinite(amountKz) || amountKz < 100) {
        return { status: 400, body: { error: 'Depósito LP mínimo de 100 Kz.' } };
      }
      if (amountKz > actor.walletBalanceKz) {
        return {
          status: 400,
          body: { error: 'Saldo disponível na carteira pessoal insuficiente para transferir para conta LP.' },
        };
      }

      actor.walletBalanceKz -= amountKz;
      lp.availableCapitalKz += amountKz;
      lp.totalDepositedKz += amountKz;
      lp.updatedAt = Date.now();

      pushLedger({
        debitAccount: `USER_AVAILABLE:${actor.userId}`,
        creditAccount: `LP_AVAILABLE:${actor.userId}`,
        amountKz,
        description: `Transferência de capital próprio para conta de Fornecedor de Liquidez (${lp.id})`,
        referenceId: lp.id,
      });
      if (actor.userId === db.user.id) {
        pushTransaction({
          type: TransactionType.LP_CAPITAL_DEPOSIT,
          title: 'Capital Transferido para Painel LP',
          amountKz: -amountKz,
          feeKz: 0,
          methodLabel: 'Conta LP Separada',
        });
      }
      pushLpOperation({
        lpUserId: actor.userId,
        operationType: 'DEPOSIT',
        amountKz,
        feeKz: 0,
        realizedPnlDeltaKz: 0,
        details: `Capital próprio disponibilizado na conta LP (+${amountKz} Kz)`,
      });
      pushAudit(
        'LP_CAPITAL_DEPOSIT',
        lp.id,
        `LP ${lp.legalName} disponibilizou ${amountKz} Kz`,
        actor.userId,
        actor.role
      );
      persistServerDb();
      return {
        status: 200,
        body: {
          state: sanitizeStateForActor(db, actor),
          profile: lp,
          message: `${amountKz} Kz disponibilizados no seu capital de Fornecedor de Liquidez!`,
        },
      };
    })
  );

  app.post('/api/lp/orders', (req, res) =>
    sendWithIdempotency(req, res, () => {
      const marketId = String(req.body?.marketId ?? '').trim();
      req.body = { ...(req.body ?? {}), orderKind: 'LIMIT' };
      return executeOrderRequest(marketId, req, 'LP');
    })
  );

  app.patch('/api/lp/orders/:orderId', (req, res) =>
    sendWithIdempotency(req, res, () => {
      const actor = resolveActor(req);
      const lp = db.liquidityProviders.find((l) => l.userId === actor.userId);
      if (!lp || lp.status !== 'APPROVED') {
        return {
          status: 403,
          body: { error: 'Conta LP sem estado APPROVED para modificar ofertas.' },
        };
      }

      let foundMarket: PredictionMarket | undefined;
      let foundOrderIdx = -1;
      for (const m of db.markets) {
        const idx = m.orderBook.findIndex(
          (o) => o.id === req.params.orderId && o.accountScope === 'LP'
        );
        if (idx >= 0) {
          foundMarket = m;
          foundOrderIdx = idx;
          break;
        }
      }
      if (!foundMarket || foundOrderIdx < 0) {
        return { status: 404, body: { error: 'Oferta LP não encontrada no livro.' } };
      }

      const order = foundMarket.orderBook[foundOrderIdx];
      if (order.userId !== actor.userId) {
        return { status: 403, body: { error: 'Não tem permissão para modificar oferta de outro LP.' } };
      }
      if (foundMarket.status !== 'OPEN' || foundMarket.isResolved) {
        return { status: 400, body: { error: 'Só é possível modificar ofertas em mercados OPEN.' } };
      }
      if (order.remainingQty !== order.quantity) {
        return {
          status: 400,
          body: {
            error:
              'Apenas ofertas ainda não executadas podem ser modificadas. Para o saldo restante, cancele e crie nova oferta.',
          },
        };
      }

      const nextPrice =
        req.body?.priceKz !== undefined ? Math.round(Number(req.body.priceKz)) : order.priceKz;
      const nextQty =
        req.body?.contracts !== undefined ? Math.floor(Number(req.body.contracts)) : order.quantity;

      if (!Number.isFinite(nextPrice) || nextPrice < 1 || nextPrice > 99) {
        return { status: 400, body: { error: 'Preço por share deve estar entre 1 e 99 Kz.' } };
      }
      if (!Number.isFinite(nextQty) || nextQty < 1) {
        return { status: 400, body: { error: 'Quantidade mínima de 1 share.' } };
      }

      if (order.action === 'BUY') {
        const oldReserved = order.reservedKz;
        const newReserved = nextPrice * nextQty;
        const delta = newReserved - oldReserved;
        if (delta > 0) {
          if (delta > lp.availableCapitalKz) {
            return {
              status: 400,
              body: { error: `Capital LP disponível insuficiente para reforço (+${delta} Kz).` },
            };
          }
          const exp = getLpExposureMetrics(lp, foundMarket.id);
          if (exp.totalCommittedCapitalKz + delta > lp.maxCommittedCapitalKz) {
            return {
              status: 400,
              body: {
                error: `Limite de capital comprometido LP (${lp.maxCommittedCapitalKz} Kz) excedido.`,
              },
            };
          }
          if (exp.marketExposureKz + delta > lp.maxMarketExposureKz) {
            return {
              status: 400,
              body: {
                error: `Limite de exposição por mercado (${lp.maxMarketExposureKz} Kz) excedido.`,
              },
            };
          }
          lp.availableCapitalKz -= delta;
          lp.reservedCapitalKz += delta;
          pushLedger({
            debitAccount: `LP_AVAILABLE:${actor.userId}`,
            creditAccount: `LP_RESERVED:${actor.userId}`,
            amountKz: delta,
            description: `Reforço de oferta LP ${order.id}`,
            referenceId: order.id,
          });
        } else if (delta < 0) {
          const release = Math.min(lp.reservedCapitalKz, Math.abs(delta));
          lp.reservedCapitalKz -= release;
          lp.availableCapitalKz += release;
          if (release > 0) {
            pushLedger({
              debitAccount: `LP_RESERVED:${actor.userId}`,
              creditAccount: `LP_AVAILABLE:${actor.userId}`,
              amountKz: release,
              description: `Redução de oferta LP ${order.id}`,
              referenceId: order.id,
            });
          }
        }
        order.reservedKz = newReserved;
      } else {
        const pos = getScopedPosition(foundMarket.id, actor.userId, 'LP');
        if (!pos) {
          return { status: 400, body: { error: 'Posição LP não encontrada para venda.' } };
        }
        const deltaQty = nextQty - order.quantity;
        const freeShares =
          order.side === 'A'
            ? pos.sharesA - pos.reservedSharesA
            : pos.sharesB - pos.reservedSharesB;
        if (deltaQty > freeShares) {
          return {
            status: 400,
            body: { error: `Shares LP livres insuficientes para aumentar oferta (+${deltaQty}).` },
          };
        }
        if (order.side === 'A') {
          pos.reservedSharesA = Math.max(0, pos.reservedSharesA + deltaQty);
        } else {
          pos.reservedSharesB = Math.max(0, pos.reservedSharesB + deltaQty);
        }
      }

      const prevPrice = order.priceKz;
      const prevQty = order.quantity;
      order.priceKz = nextPrice;
      order.quantity = nextQty;
      order.remainingQty = nextQty;
      foundMarket.version = (foundMarket.version ?? 1) + 1;

      pushLpOperation({
        lpUserId: actor.userId,
        marketId: foundMarket.id,
        orderId: order.id,
        operationType: 'ORDER_MODIFY',
        side: order.side,
        action: order.action,
        quantity: nextQty,
        priceKz: nextPrice,
        amountKz: nextPrice * nextQty,
        feeKz: 0,
        realizedPnlDeltaKz: 0,
        details: `Oferta LP ${order.id} modificada: ${prevQty}×${prevPrice} Kz → ${nextQty}×${nextPrice} Kz`,
      });
      pushAudit(
        'LP_ORDER_MODIFY',
        order.id,
        `Oferta LP ${order.id} atualizada (${prevQty}@${prevPrice} → ${nextQty}@${nextPrice} Kz)`,
        actor.userId,
        actor.role
      );

      persistServerDb();
      const committed = db.markets.find((m) => m.id === foundMarket!.id) ?? foundMarket;
      return {
        status: 200,
        body: {
          state: sanitizeStateForActor(db, actor),
          order,
          market: committed,
          message: `Oferta LP atualizada para ${nextQty} contratos a ${nextPrice} Kz.`,
        },
        afterCommit: () =>
          broadcastRealtimeEvent(buildMarketRealtimeEvent('market:updated', committed)),
      };
    })
  );

  app.delete('/api/lp/orders/:orderId', async (req, res) => {
    const result = await cancelOrderById(req.params.orderId, req, undefined, 'LP');
    return res.status(result.status).json(result.body);
  });

  app.get('/api/lp/operations', (req, res) => {
    const actor = resolveActor(req);
    const allowedAdminRoles: UserRole[] = [
      UserRole.MASTER_ADMIN,
      UserRole.OPERATIONAL_ADMIN,
      UserRole.FINANCE_VERIFIER,
      UserRole.RISK_MANAGER,
    ];
    const isAdmin = allowedAdminRoles.includes(actor.role);
    const ops = isAdmin
      ? db.lpOperations ?? []
      : (db.lpOperations ?? []).filter((o) => o.lpUserId === actor.userId);
    res.json({ operations: ops });
  });

  // ── Market Creators Routes ──────────────────────────────────────────────────
  app.post('/api/creators/apply', (req, res) =>
    sendWithIdempotency(req, res, () => {
      const actor = resolveActor(req);
      const fullName = String(req.body?.fullName ?? '').trim();
      const taxIdOrBi = String(req.body?.taxIdOrBi ?? '').trim();
      const contactPhone = String(req.body?.contactPhone ?? '').trim();
      const contactEmail = String(req.body?.contactEmail ?? '').trim();
      const bio = String(req.body?.bio ?? '').trim();
      const expertise = String(req.body?.expertise ?? '').trim();
      const termsAccepted = req.body?.termsAccepted === true;

      if (
        fullName.length < 3 ||
        taxIdOrBi.length < 5 ||
        contactPhone.length < 6 ||
        !contactEmail.includes('@') ||
        bio.length < 10
      ) {
        return {
          status: 400,
          body: { error: 'Preencha nome completo, BI/NIF, telefone, email e apresentação.' },
        };
      }
      if (!termsAccepted) {
        return {
          status: 400,
          body: { error: 'Aceite as condições e regras de remuneração de Criador de Mercados.' },
        };
      }

      const existing = db.marketCreators.find((c) => c.userId === actor.userId);
      if (existing && !['REJECTED', 'CLOSED'].includes(existing.status)) {
        return {
          status: 400,
          body: { error: `Já existe candidatura de Criador em estado ${existing.status}.` },
        };
      }

      const now = Date.now();
      const profile: MarketCreatorProfile = {
        id: existing?.id ?? `crt-${now}`,
        userId: actor.userId,
        fullName,
        taxIdOrBi,
        contactPhone,
        contactEmail,
        bio,
        expertise: expertise || 'Mercados Nacionais',
        termsAccepted: true,
        contractVersion: 'v1.0-MKTPAY-CREATOR',
        status: 'PENDING',
        statusReason: 'Candidatura submetida e a aguardar aprovação administrativa.',
        commissionRate: existing?.commissionRate ?? db.feeConfig.defaultCreatorCommissionRate,
        commissionSuspended: existing?.commissionSuspended ?? false,
        reviewedBy: undefined,
        reviewedAt: undefined,
        totalFeesGeneratedKz: existing?.totalFeesGeneratedKz ?? 0,
        totalCommissionAccruedKz: existing?.totalCommissionAccruedKz ?? 0,
        availableCommissionKz: existing?.availableCommissionKz ?? 0,
        pendingPayoutCommissionKz: existing?.pendingPayoutCommissionKz ?? 0,
        paidCommissionKz: existing?.paidCommissionKz ?? 0,
        createdAt: existing?.createdAt ?? now,
        updatedAt: now,
      };

      db.marketCreators = [
        profile,
        ...db.marketCreators.filter((c) => c.userId !== actor.userId),
      ];
      pushAudit(
        'CREATOR_APPLICATION_SUBMITTED',
        profile.id,
        `Candidatura a Criador submetida por ${fullName}`,
        actor.userId,
        actor.role
      );
      persistServerDb();
      return {
        status: 200,
        body: {
          state: sanitizeStateForActor(db, actor),
          profile,
          message: 'Candidatura a Criador de Mercados submetida! Estado atual: Pendente.',
        },
      };
    })
  );

  app.get('/api/creators/me', (req, res) => {
    const actor = resolveActor(req);
    const profile = ensureProgramProfilesIfLoggedIn(actor.userId, actor.userName).creator ?? null;
    const markets = db.markets.filter((m) => m.creatorId === actor.userId);
    const commissions = (db.commissionRecords ?? []).filter(
      (r) => r.creatorUserId === actor.userId
    );
    const payouts = (db.programPayouts ?? []).filter(
      (p) => p.beneficiaryUserId === actor.userId && p.category === 'MARKET_CREATOR'
    );
    return res.json({
      profile,
      markets,
      commissions,
      payouts,
    });
  });

  app.post('/api/creators/markets', (req, res) =>
    sendWithIdempotency(req, res, () => {
      const actor = resolveActor(req);
      const creator = ensureProgramProfilesIfLoggedIn(actor.userId, actor.userName).creator;
      if (!creator || creator.status !== 'APPROVED') {
        return {
          status: 403,
          body: { error: 'Inicie sessão na sua conta para criar ou submeter mercados.' },
        };
      }
      if (db.risk.level >= 5) {
        return {
          status: 400,
          body: { error: 'Submissão de mercados suspensa: Controlo de Risco Nível 5 (HALTED).' },
        };
      }

      const question = String(req.body?.question ?? '').trim();
      const description = String(req.body?.description ?? '').trim();
      const category = String(req.body?.category ?? 'Economia & Angola').trim();
      const openingDate = String(req.body?.openingDate ?? new Date().toISOString().slice(0, 10)).trim();
      const closingDate = String(req.body?.closingDate ?? '').trim();
      const resolutionRules = String(req.body?.resolutionRules ?? '').trim();
      const officialSource = String(req.body?.officialSource ?? '').trim();
      const references = String(req.body?.references ?? '').trim();
      const optionALabel = String(req.body?.optionALabel ?? 'SIM').trim() || 'SIM';
      const optionBLabel = String(req.body?.optionBLabel ?? 'NÃO').trim() || 'NÃO';

      if (
        question.length < 10 ||
        description.length < 15 ||
        closingDate.length < 4 ||
        resolutionRules.length < 15 ||
        officialSource.length < 4
      ) {
        return {
          status: 400,
          body: {
            error:
              'Preencha pergunta, descrição detalhada, data de encerramento, condições de resolução e fonte oficial.',
          },
        };
      }

      const now = Date.now();
      const marketId = `MKT-CRT-${now}`;
      const escrowId = `ESCROW-C${String(now).slice(-5)}`;
      const baseMarket: PredictionMarket = {
        id: marketId,
        escrowId,
        version: 1,
        question,
        description,
        category,
        openingDate,
        closingDate,
        resolutionRules,
        officialSource,
        references,
        optionALabel,
        optionBLabel,
        status: 'PENDING_APPROVAL',
        isEnterpriseMarket: false,
        enterpriseAllocationKz: 0,
        isCreatorSubmitted: true,
        creatorProgramId: creator.id,
        creatorCommissionRate: creator.commissionRate ?? db.feeConfig.defaultCreatorCommissionRate,
        creatorCommissionSuspended: creator.commissionSuspended,
        feesGeneratedKz: 0,
        creatorCommissionTotalKz: 0,
        disputeWindowHours: 24,
        activePairs: 0,
        marketEscrowKz: 0,
        poolSharesA: 0,
        poolSharesB: 0,
        poolCashKz: 0,
        poolA: 0,
        poolB: 0,
        lmsrQ_A: 0,
        lmsrQ_B: 0,
        lmsrB: 80,
        totalLiquidityKz: 0,
        totalVolumeKz: 0,
        creatorId: actor.userId,
        isResolved: false,
        winningSide: null,
        history: [{ timestamp: now, probA: 0.5 }],
        orderBook: [],
        trades: [],
      };
      const submittedMarket: PredictionMarket = {
        ...baseMarket,
        officialPricing: computeOfficialMarketPricing(baseMarket, now),
      };

      db.markets = [submittedMarket, ...db.markets];
      pushAudit(
        'CREATOR_MARKET_SUBMITTED',
        marketId,
        `Mercado submetido por criador ${creator.fullName} para aprovação (${question})`,
        actor.userId,
        actor.role
      );
      persistServerDb();
      const committed = db.markets.find((m) => m.id === marketId) ?? submittedMarket;
      return {
        status: 200,
        body: {
          state: sanitizeStateForActor(db, actor),
          market: committed,
          message:
            'Mercado submetido em PENDING_APPROVAL! Só será publicado após aprovação administrativa.',
        },
      };
    })
  );

  // ── Program Payouts & Dual-Approval Workflows (LP & Creator) ───────────────
  app.post('/api/payouts/request', (req, res) =>
    sendWithIdempotency(req, res, () => {
      const actor = resolveActor(req);
      const category = req.body?.category as 'LIQUIDITY_PROVIDER' | 'MARKET_CREATOR';
      const method = req.body?.method as PaymentMethod;
      const destination = String(req.body?.destination ?? '').trim();
      const amountKz = Math.round(Number(req.body?.amountKz ?? 0));

      if (!PAYMENT_LABELS[method]) {
        return { status: 400, body: { error: 'Método de pagamento integrado inválido.' } };
      }
      if (destination.length < 6) {
        return { status: 400, body: { error: 'Indique o destino válido (IBAN, conta ou telefone).' } };
      }
      if (!Number.isFinite(amountKz) || amountKz < db.feeConfig.minWithdrawalKz) {
        return {
          status: 400,
          body: { error: `Valor mínimo de levantamento: ${db.feeConfig.minWithdrawalKz} Kz.` },
        };
      }
      if (amountKz > db.feeConfig.maxWithdrawalKz) {
        return {
          status: 400,
          body: { error: `Valor máximo por pedido: ${db.feeConfig.maxWithdrawalKz} Kz.` },
        };
      }

      const now = Date.now();
      const payoutId = `PAY-${now}-${Math.floor(Math.random() * 900 + 100)}`;
      const refCode = `PGM-${String(now).slice(-6)}`;
      const requiresDualApproval = amountKz > db.feeConfig.dualApprovalThresholdKz;

      let beneficiaryName = actor.userName;
      let payoutType: ProgramPayout['payoutType'] = 'LP_CAPITAL_WITHDRAWAL';

      if (category === 'LIQUIDITY_PROVIDER') {
        const lp = ensureProgramProfilesIfLoggedIn(actor.userId, actor.userName).lp;
        if (!lp) {
          return { status: 403, body: { error: 'Inicie sessão na sua conta para levantar fundos LP.' } };
        }
        if (lp.status !== 'APPROVED' && lp.status !== 'CLOSED') {
          return {
            status: 403,
            body: {
              error: `Levantamento bloqueado enquanto o perfil LP estiver em estado ${lp.status}.`,
            },
          };
        }
        if (amountKz > lp.availableCapitalKz) {
          return {
            status: 400,
            body: {
              error:
                'Saldo LP disponível insuficiente. Capital bloqueado em ordens, capital em posições e lucros não realizados não podem ser levantados.',
            },
          };
        }
        lp.availableCapitalKz -= amountKz;
        lp.pendingPayoutsKz += amountKz;
        lp.updatedAt = now;
        beneficiaryName = lp.legalName;
        payoutType = 'LP_CAPITAL_WITHDRAWAL';

        pushLedger({
          debitAccount: `LP_AVAILABLE:${actor.userId}`,
          creditAccount: `LP_PENDING_PAYOUT:${actor.userId}`,
          amountKz,
          description: `Pedido de levantamento LP ${refCode}`,
          referenceId: payoutId,
        });
      } else if (category === 'MARKET_CREATOR') {
        const creator = db.marketCreators.find((c) => c.userId === actor.userId);
        if (!creator) {
          return { status: 404, body: { error: 'Perfil de Criador de Mercados não encontrado.' } };
        }
        if (creator.status !== 'APPROVED' && creator.status !== 'CLOSED') {
          return {
            status: 403,
            body: {
              error: `Levantamento bloqueado enquanto o perfil de Criador estiver em estado ${creator.status}.`,
            },
          };
        }
        if (creator.commissionSuspended) {
          return {
            status: 403,
            body: {
              error: `Comissões suspensas para investigação (${creator.suspensionReason ?? 'em revisão'}).`,
            },
          };
        }
        if (amountKz > creator.availableCommissionKz) {
          return {
            status: 400,
            body: { error: 'Comissão disponível insuficiente para o valor solicitado.' },
          };
        }
        creator.availableCommissionKz -= amountKz;
        creator.pendingPayoutCommissionKz += amountKz;
        creator.updatedAt = now;
        beneficiaryName = creator.fullName;
        payoutType = 'CREATOR_COMMISSION';

        pushLedger({
          debitAccount: `CREATOR_COMMISSION_PAYABLE:${actor.userId}`,
          creditAccount: `CREATOR_PENDING_PAYOUT:${actor.userId}`,
          amountKz,
          description: `Pedido de pagamento comissão Criador ${refCode}`,
          referenceId: payoutId,
        });
      } else {
        return { status: 400, body: { error: 'Categoria de pagamento inválida.' } };
      }

      const payout: ProgramPayout = {
        id: payoutId,
        beneficiaryUserId: actor.userId,
        beneficiaryName,
        category,
        payoutType,
        amountKz,
        method,
        methodLabel: PAYMENT_LABELS[method],
        destinationMasked: maskBankDestination(destination),
        destinationProtected: destination,
        referenceCode: refCode,
        status: 'PENDING',
        requiresDualApproval,
        initiatedBy: actor.userId,
        createdAt: now,
      };

      db.programPayouts = [payout, ...(db.programPayouts ?? [])];
      pushAudit(
        'PAYOUT_REQUESTED',
        payout.id,
        `Pedido pagamento ${refCode} (${category}) de ${amountKz} Kz · Dupla Aprovação: ${requiresDualApproval}`,
        actor.userId,
        actor.role
      );
      persistServerDb();
      return {
        status: 200,
        body: {
          state: sanitizeStateForActor(db, actor),
          payout: { ...payout },
          message: requiresDualApproval
            ? `Pedido ${refCode} criado (${amountKz} Kz). Exige verificação e dupla aprovação administrativa.`
            : `Pedido ${refCode} criado (${amountKz} Kz) e submetido para verificação.`,
        },
      };
    })
  );

  app.post('/api/payouts/:id/verify', (req, res) =>
    sendWithIdempotency(req, res, () => {
      const actor = resolveActor(req);
      const rbac = checkRoles(
        actor,
        [UserRole.MASTER_ADMIN, UserRole.FINANCE_VERIFIER, UserRole.OPERATIONAL_ADMIN],
        'PAYOUT_VERIFY',
        req.params.id
      );
      if (!rbac.allowed) return { status: 403, body: { error: rbac.error } };

      const payout = (db.programPayouts ?? []).find((p) => p.id === req.params.id);
      if (!payout) return { status: 404, body: { error: 'Pagamento não encontrado.' } };
      if (payout.status !== 'PENDING') {
        return {
          status: 400,
          body: { error: `Pagamento em estado ${payout.status} não pode ser movido para verificação.` },
        };
      }

      payout.status = 'UNDER_VERIFICATION';
      payout.verifiedBy = actor.userId;
      payout.verifiedAt = Date.now();
      pushAudit(
        'PAYOUT_VERIFIED',
        payout.id,
        `Pagamento ${payout.referenceCode} colocado em UNDER_VERIFICATION`,
        actor.userId,
        actor.role
      );
      persistServerDb();
      return {
        status: 200,
        body: {
          state: sanitizeStateForActor(db, actor),
          payout,
          message: `Pagamento ${payout.referenceCode} verificado (Em verificação).`,
        },
      };
    })
  );

  app.post('/api/payouts/:id/approve', (req, res) =>
    sendWithIdempotency(req, res, () => {
      const actor = resolveActor(req);
      const rbac = checkRoles(
        actor,
        [UserRole.MASTER_ADMIN, UserRole.FINANCE_VERIFIER, UserRole.OPERATIONAL_ADMIN],
        'PAYOUT_APPROVE',
        req.params.id
      );
      if (!rbac.allowed) return { status: 403, body: { error: rbac.error } };

      const payout = (db.programPayouts ?? []).find((p) => p.id === req.params.id);
      if (!payout) return { status: 404, body: { error: 'Pagamento não encontrado.' } };
      if (!['PENDING', 'UNDER_VERIFICATION'].includes(payout.status)) {
        return {
          status: 400,
          body: { error: `Pagamento em estado ${payout.status} não aceita nova aprovação.` },
        };
      }

      const now = Date.now();
      if (!payout.firstApproverId) {
        if (payout.requiresDualApproval && payout.initiatedBy === actor.userId) {
          pushAudit(
            'PAYOUT_SOLO_APPROVAL_BLOCKED',
            payout.id,
            `Iniciador ${actor.userId} bloqueado de aprovar sozinho pagamento de alto valor`,
            actor.userId,
            actor.role
          );
          persistServerDb();
          return {
            status: 403,
            body: {
              error:
                'O utilizador/administrador que cria o pagamento não pode aprovar sozinho pagamentos acima do limite de dupla autorização.',
            },
          };
        }

        payout.firstApproverId = actor.userId;
        payout.firstApproverRole = actor.role;
        payout.firstApprovedAt = now;
        if (payout.requiresDualApproval) {
          payout.status = 'UNDER_VERIFICATION';
          pushAudit(
            'PAYOUT_FIRST_APPROVAL',
            payout.id,
            `1.ª aprovação de ${payout.referenceCode} registada por ${actor.userId}; aguarda 2.ª aprovação distinta`,
            actor.userId,
            actor.role
          );
          persistServerDb();
          return {
            status: 200,
            body: {
              state: sanitizeStateForActor(db, actor),
              payout,
              message: `1.ª aprovação registada para ${payout.referenceCode}. Aguarda 2.ª aprovação de outro administrador.`,
            },
          };
        }

        payout.status = 'APPROVED';
        pushAudit(
          'PAYOUT_APPROVED',
          payout.id,
          `Pagamento ${payout.referenceCode} (${payout.amountKz} Kz) aprovado`,
          actor.userId,
          actor.role
        );
        persistServerDb();
        return {
          status: 200,
          body: {
            state: sanitizeStateForActor(db, actor),
            payout,
            message: `Pagamento ${payout.referenceCode} aprovado e pronto para liquidação!`,
          },
        };
      }

      if (!payout.requiresDualApproval) {
        return { status: 400, body: { error: 'Pagamento já se encontra aprovado.' } };
      }

      if (payout.firstApproverId === actor.userId) {
        pushAudit(
          'PAYOUT_DUPLICATE_APPROVER_BLOCKED',
          payout.id,
          `Admin ${actor.userId} tentou realizar 1.ª e 2.ª aprovação no mesmo pagamento`,
          actor.userId,
          actor.role
        );
        persistServerDb();
        return {
          status: 403,
          body: {
            error:
              'Dupla autorização exige um segundo administrador distinto do primeiro aprovador.',
          },
        };
      }
      if (actor.role !== UserRole.MASTER_ADMIN && actor.role !== UserRole.FINANCE_VERIFIER) {
        return {
          status: 403,
          body: {
            error:
              'A 2.ª aprovação de alto valor requer MASTER_ADMIN ou FINANCE_VERIFIER distinto.',
          },
        };
      }

      payout.secondApproverId = actor.userId;
      payout.secondApproverRole = actor.role;
      payout.secondApprovedAt = now;
      payout.status = 'APPROVED';
      pushAudit(
        'PAYOUT_DUAL_APPROVED',
        payout.id,
        `2.ª aprovação confirmada por ${actor.userId} (${actor.role}) para ${payout.referenceCode}`,
        actor.userId,
        actor.role
      );
      persistServerDb();
      return {
        status: 200,
        body: {
          state: sanitizeStateForActor(db, actor),
          payout,
          message: `Dupla aprovação concluída para ${payout.referenceCode}! Pronto para liquidação.`,
        },
      };
    })
  );

  app.post('/api/payouts/:id/settle', (req, res) =>
    sendWithIdempotency(req, res, () => {
      const actor = resolveActor(req);
      const rbac = checkRoles(
        actor,
        [UserRole.MASTER_ADMIN, UserRole.FINANCE_VERIFIER],
        'PAYOUT_SETTLE',
        req.params.id
      );
      if (!rbac.allowed) return { status: 403, body: { error: rbac.error } };

      const payout = (db.programPayouts ?? []).find((p) => p.id === req.params.id);
      if (!payout) return { status: 404, body: { error: 'Pagamento não encontrado.' } };
      if (payout.status === 'PAID') {
        pushAudit(
          'PAYOUT_DUPLICATE_EXECUTION_BLOCKED',
          payout.id,
          `Tentativa de pagamento duplicado bloqueada para ${payout.referenceCode}`,
          actor.userId,
          actor.role
        );
        persistServerDb();
        return {
          status: 400,
          body: { error: 'Pagamento já foi liquidado (PAID). Execução duplicada bloqueada.' },
        };
      }
      if (!['APPROVED', 'PROCESSING'].includes(payout.status)) {
        return {
          status: 400,
          body: { error: `Pagamento precisa estar APPROVED antes de liquidar (atual: ${payout.status}).` },
        };
      }
      if (
        payout.requiresDualApproval &&
        (!payout.firstApproverId ||
          !payout.secondApproverId ||
          payout.firstApproverId === payout.secondApproverId)
      ) {
        return {
          status: 400,
          body: { error: 'Falta 2.ª aprovação distinta obrigatória para pagamento acima do limite.' },
        };
      }

      const now = Date.now();
      const receiptCode =
        String(req.body?.receiptCode ?? '').trim() || `CMP-${String(now).slice(-6)}`;
      const receiptNote =
        String(req.body?.receiptNote ?? '').trim() ||
        `Liquidado em SANDBOX via ${payout.methodLabel} por ${actor.userName}`;

      if (payout.category === 'LIQUIDITY_PROVIDER') {
        const lp = db.liquidityProviders.find((l) => l.userId === payout.beneficiaryUserId);
        if (!lp || lp.pendingPayoutsKz < payout.amountKz) {
          return {
            status: 400,
            body: { error: 'Saldo pendente de pagamento LP insuficiente para liquidação.' },
          };
        }
        lp.pendingPayoutsKz -= payout.amountKz;
        lp.totalWithdrawnKz += payout.amountKz;
        lp.updatedAt = now;

        pushLedger({
          debitAccount: `LP_PENDING_PAYOUT:${lp.userId}`,
          creditAccount: 'SANDBOX_PAYOUT_EXTERNAL',
          amountKz: payout.amountKz,
          description: `Liquidação levantamento LP ${payout.referenceCode} (${receiptCode})`,
          referenceId: payout.id,
        });
        pushLpOperation({
          lpUserId: lp.userId,
          operationType: 'WITHDRAWAL',
          amountKz: payout.amountKz,
          feeKz: 0,
          realizedPnlDeltaKz: 0,
          details: `Levantamento LP liquidado (${payout.referenceCode} · ${receiptCode})`,
        });
        if (lp.userId === db.user.id) {
          pushTransaction({
            type: TransactionType.LP_CAPITAL_WITHDRAWAL,
            title: `Levantamento LP Liquidado (${payout.referenceCode})`,
            amountKz: payout.amountKz,
            feeKz: 0,
            methodLabel: `${payout.methodLabel} · ${receiptCode}`,
          });
        }
      } else {
        const creator = db.marketCreators.find((c) => c.userId === payout.beneficiaryUserId);
        if (!creator || creator.pendingPayoutCommissionKz < payout.amountKz) {
          return {
            status: 400,
            body: { error: 'Saldo de comissão pendente insuficiente para liquidação.' },
          };
        }
        creator.pendingPayoutCommissionKz -= payout.amountKz;
        creator.paidCommissionKz += payout.amountKz;
        creator.updatedAt = now;

        let remainingToMark = payout.amountKz;
        for (const rec of [...(db.commissionRecords ?? [])].reverse()) {
          if (
            rec.creatorUserId === creator.userId &&
            (rec.status === 'ACCRUED' || rec.status === 'APPROVED') &&
            remainingToMark > 0
          ) {
            rec.status = 'PAID';
            remainingToMark = Math.max(0, remainingToMark - rec.commissionKz);
          }
        }

        pushLedger({
          debitAccount: `CREATOR_PENDING_PAYOUT:${creator.userId}`,
          creditAccount: 'SANDBOX_PAYOUT_EXTERNAL',
          amountKz: payout.amountKz,
          description: `Liquidação comissão Criador ${payout.referenceCode} (${receiptCode})`,
          referenceId: payout.id,
        });
        if (creator.userId === db.user.id) {
          pushTransaction({
            type: TransactionType.CREATOR_COMMISSION_PAYOUT,
            title: `Comissão Criador Liquidada (${payout.referenceCode})`,
            amountKz: payout.amountKz,
            feeKz: 0,
            methodLabel: `${payout.methodLabel} · ${receiptCode}`,
          });
        }
      }

      payout.status = 'PAID';
      payout.receiptCode = receiptCode;
      payout.receiptNote = receiptNote;
      payout.settledAt = now;

      pushAudit(
        'PAYOUT_SETTLED',
        payout.id,
        `Pagamento ${payout.referenceCode} (${payout.amountKz} Kz) liquidado · Comprovativo ${receiptCode}`,
        actor.userId,
        actor.role
      );
      persistServerDb();
      return {
        status: 200,
        body: {
          state: sanitizeStateForActor(db, actor),
          payout,
          message: `Pagamento ${payout.referenceCode} liquidado (PAID · ${receiptCode})!`,
        },
      };
    })
  );

  app.post('/api/payouts/:id/reject', (req, res) =>
    sendWithIdempotency(req, res, () => {
      const actor = resolveActor(req);
      const rbac = checkRoles(
        actor,
        [UserRole.MASTER_ADMIN, UserRole.FINANCE_VERIFIER, UserRole.OPERATIONAL_ADMIN],
        'PAYOUT_REJECT',
        req.params.id
      );
      if (!rbac.allowed) return { status: 403, body: { error: rbac.error } };

      const payout = (db.programPayouts ?? []).find((p) => p.id === req.params.id);
      if (!payout) return { status: 404, body: { error: 'Pagamento não encontrado.' } };
      if (['PAID', 'REJECTED', 'CANCELLED'].includes(payout.status)) {
        return {
          status: 400,
          body: { error: `Pagamento em estado ${payout.status} não pode ser rejeitado.` },
        };
      }

      const reason = String(req.body?.reason ?? '').trim() || 'Rejeitado pela administração financeira.';
      if (payout.category === 'LIQUIDITY_PROVIDER') {
        const lp = db.liquidityProviders.find((l) => l.userId === payout.beneficiaryUserId);
        if (lp) {
          const restore = Math.min(lp.pendingPayoutsKz, payout.amountKz);
          lp.pendingPayoutsKz -= restore;
          lp.availableCapitalKz += restore;
          lp.updatedAt = Date.now();
          if (restore > 0) {
            pushLedger({
              debitAccount: `LP_PENDING_PAYOUT:${lp.userId}`,
              creditAccount: `LP_AVAILABLE:${lp.userId}`,
              amountKz: restore,
              description: `Estorno levantamento LP rejeitado (${payout.referenceCode})`,
              referenceId: payout.id,
            });
          }
        }
      } else {
        const creator = db.marketCreators.find((c) => c.userId === payout.beneficiaryUserId);
        if (creator) {
          const restore = Math.min(creator.pendingPayoutCommissionKz, payout.amountKz);
          creator.pendingPayoutCommissionKz -= restore;
          creator.availableCommissionKz += restore;
          creator.updatedAt = Date.now();
          if (restore > 0) {
            pushLedger({
              debitAccount: `CREATOR_PENDING_PAYOUT:${creator.userId}`,
              creditAccount: `CREATOR_COMMISSION_PAYABLE:${creator.userId}`,
              amountKz: restore,
              description: `Estorno comissão rejeitada (${payout.referenceCode})`,
              referenceId: payout.id,
            });
          }
        }
      }

      payout.status = 'REJECTED';
      payout.rejectedBy = actor.userId;
      payout.rejectedReason = reason;
      pushAudit(
        'PAYOUT_REJECTED',
        payout.id,
        `Pagamento ${payout.referenceCode} rejeitado e estornado (${reason})`,
        actor.userId,
        actor.role
      );
      persistServerDb();
      return {
        status: 200,
        body: {
          state: sanitizeStateForActor(db, actor),
          payout,
          message: `Pagamento ${payout.referenceCode} rejeitado e valor devolvido ao saldo elegível.`,
        },
      };
    })
  );

  app.post('/api/payouts/:id/cancel', (req, res) =>
    sendWithIdempotency(req, res, () => {
      const actor = resolveActor(req);
      const payout = (db.programPayouts ?? []).find((p) => p.id === req.params.id);
      if (!payout) return { status: 404, body: { error: 'Pagamento não encontrado.' } };
      const allowedAdminRoles: UserRole[] = [
        UserRole.MASTER_ADMIN,
        UserRole.FINANCE_VERIFIER,
        UserRole.OPERATIONAL_ADMIN,
      ];
      const isAdmin = allowedAdminRoles.includes(actor.role);
      if (payout.beneficiaryUserId !== actor.userId && !isAdmin) {
        return { status: 403, body: { error: 'Sem permissão para cancelar este pagamento.' } };
      }
      if (!['PENDING', 'UNDER_VERIFICATION'].includes(payout.status)) {
        return {
          status: 400,
          body: { error: `Não é possível cancelar pagamento em estado ${payout.status}.` },
        };
      }

      if (payout.category === 'LIQUIDITY_PROVIDER') {
        const lp = db.liquidityProviders.find((l) => l.userId === payout.beneficiaryUserId);
        if (lp) {
          const restore = Math.min(lp.pendingPayoutsKz, payout.amountKz);
          lp.pendingPayoutsKz -= restore;
          lp.availableCapitalKz += restore;
          if (restore > 0) {
            pushLedger({
              debitAccount: `LP_PENDING_PAYOUT:${lp.userId}`,
              creditAccount: `LP_AVAILABLE:${lp.userId}`,
              amountKz: restore,
              description: `Cancelamento pedido levantamento LP (${payout.referenceCode})`,
              referenceId: payout.id,
            });
          }
        }
      } else {
        const creator = db.marketCreators.find((c) => c.userId === payout.beneficiaryUserId);
        if (creator) {
          const restore = Math.min(creator.pendingPayoutCommissionKz, payout.amountKz);
          creator.pendingPayoutCommissionKz -= restore;
          creator.availableCommissionKz += restore;
          if (restore > 0) {
            pushLedger({
              debitAccount: `CREATOR_PENDING_PAYOUT:${creator.userId}`,
              creditAccount: `CREATOR_COMMISSION_PAYABLE:${creator.userId}`,
              amountKz: restore,
              description: `Cancelamento pedido comissão Criador (${payout.referenceCode})`,
              referenceId: payout.id,
            });
          }
        }
      }

      payout.status = 'CANCELLED';
      pushAudit(
        'PAYOUT_CANCELLED',
        payout.id,
        `Pagamento ${payout.referenceCode} cancelado`,
        actor.userId,
        actor.role
      );
      persistServerDb();
      return {
        status: 200,
        body: {
          state: sanitizeStateForActor(db, actor),
          payout,
          message: `Pagamento ${payout.referenceCode} cancelado e valor devolvido.`,
        },
      };
    })
  );

  // ── Admin Governance: LPs, Creators, Markets, Commissions & Fee Config ──────
  app.post('/api/admin/lps/:id/status', (req, res) =>
    sendWithIdempotency(req, res, () => {
      const actor = resolveActor(req);
      const rbac = checkRoles(
        actor,
        [UserRole.MASTER_ADMIN, UserRole.OPERATIONAL_ADMIN],
        'ADMIN_LP_STATUS',
        req.params.id
      );
      if (!rbac.allowed) return { status: 403, body: { error: rbac.error } };

      const lp = db.liquidityProviders.find(
        (l) => l.id === req.params.id || l.userId === req.params.id
      );
      if (!lp) return { status: 404, body: { error: 'Fornecedor de Liquidez não encontrado.' } };

      const nextStatus = req.body?.status as ProgramApplicationStatus;
      const validStatuses: ProgramApplicationStatus[] = [
        'UNDER_REVIEW',
        'APPROVED',
        'REJECTED',
        'SUSPENDED',
        'CLOSED',
      ];
      if (!validStatuses.includes(nextStatus)) {
        return { status: 400, body: { error: 'Estado LP inválido.' } };
      }
      const reason = String(req.body?.reason ?? '').trim();
      if (['REJECTED', 'SUSPENDED', 'CLOSED'].includes(nextStatus) && reason.length < 4) {
        return {
          status: 400,
          body: { error: 'Indique o motivo para rejeição, suspensão ou encerramento.' },
        };
      }

      lp.status = nextStatus;
      lp.statusReason = reason || `Estado atualizado para ${nextStatus} por ${actor.userName}`;
      lp.reviewedBy = actor.userId;
      lp.reviewedAt = Date.now();
      lp.updatedAt = Date.now();

      pushAudit(
        'ADMIN_LP_STATUS_CHANGED',
        lp.id,
        `LP ${lp.legalName} → ${nextStatus} (${lp.statusReason})`,
        actor.userId,
        actor.role
      );
      persistServerDb();
      return {
        status: 200,
        body: {
          state: sanitizeStateForActor(db, actor),
          profile: lp,
          message: `Fornecedor ${lp.legalName} atualizado para ${nextStatus}.`,
        },
      };
    })
  );

  app.post('/api/admin/lps/:id/limits', (req, res) =>
    sendWithIdempotency(req, res, () => {
      const actor = resolveActor(req);
      const rbac = checkRoles(
        actor,
        [UserRole.MASTER_ADMIN, UserRole.RISK_MANAGER, UserRole.OPERATIONAL_ADMIN],
        'ADMIN_LP_LIMITS',
        req.params.id
      );
      if (!rbac.allowed) return { status: 403, body: { error: rbac.error } };

      const lp = db.liquidityProviders.find(
        (l) => l.id === req.params.id || l.userId === req.params.id
      );
      if (!lp) return { status: 404, body: { error: 'Fornecedor de Liquidez não encontrado.' } };

      if (req.body?.maxMarketExposureKz !== undefined) {
        const val = Math.round(Number(req.body.maxMarketExposureKz));
        if (!Number.isFinite(val) || val < 100) {
          return { status: 400, body: { error: 'Limite de exposição por mercado inválido.' } };
        }
        lp.maxMarketExposureKz = val;
      }
      if (req.body?.maxCommittedCapitalKz !== undefined) {
        const val = Math.round(Number(req.body.maxCommittedCapitalKz));
        if (!Number.isFinite(val) || val < 100) {
          return { status: 400, body: { error: 'Limite de capital comprometido inválido.' } };
        }
        lp.maxCommittedCapitalKz = val;
      }
      if (req.body?.allowedMarketIds !== undefined) {
        const allowed = req.body.allowedMarketIds;
        lp.allowedMarketIds =
          allowed === 'ALL'
            ? 'ALL'
            : Array.isArray(allowed)
              ? allowed.map((x) => String(x))
              : lp.allowedMarketIds;
      }
      if (req.body?.lpTakerExempt !== undefined) {
        lp.lpTakerExempt = Boolean(req.body.lpTakerExempt);
      }
      lp.updatedAt = Date.now();

      pushAudit(
        'ADMIN_LP_LIMITS_UPDATED',
        lp.id,
        `Limites LP atualizados: Exp. Mercado=${lp.maxMarketExposureKz} Kz, Capital Comp.=${lp.maxCommittedCapitalKz} Kz`,
        actor.userId,
        actor.role
      );
      persistServerDb();
      return {
        status: 200,
        body: {
          state: sanitizeStateForActor(db, actor),
          profile: lp,
          message: `Limites de risco atualizados para ${lp.legalName}.`,
        },
      };
    })
  );

  app.post('/api/admin/lps/:id/incentive', (req, res) =>
    sendWithIdempotency(req, res, () => {
      const actor = resolveActor(req);
      const rbac = checkRoles(
        actor,
        [UserRole.MASTER_ADMIN, UserRole.OPERATIONAL_ADMIN],
        'ADMIN_LP_INCENTIVE',
        req.params.id
      );
      if (!rbac.allowed) return { status: 403, body: { error: rbac.error } };

      const lp = db.liquidityProviders.find(
        (l) => l.id === req.params.id || l.userId === req.params.id
      );
      if (!lp || lp.status !== 'APPROVED') {
        return { status: 400, body: { error: 'Incentivos apenas disponíveis para LPs APROVADOS.' } };
      }

      const amountKz = Math.round(Number(req.body?.amountKz ?? 0));
      const reason = String(req.body?.reason ?? '').trim() || 'Incentivo de liquidez aprovado';
      if (!Number.isFinite(amountKz) || amountKz < 100) {
        return { status: 400, body: { error: 'Valor mínimo de incentivo: 100 Kz.' } };
      }

      const remainingBudget = Math.max(
        0,
        db.feeConfig.incentiveBudgetKz - db.feeConfig.incentiveSpentKz
      );
      if (amountKz > remainingBudget) {
        return {
          status: 400,
          body: {
            error: `Orçamento de incentivos aprovado insuficiente (disponível: ${remainingBudget} Kz). Configure orçamento nas Taxas.`,
          },
        };
      }

      const now = Date.now();
      db.feeConfig.incentiveSpentKz += amountKz;
      lp.incentivesEarnedKz += amountKz;
      lp.availableCapitalKz += amountKz;
      lp.updatedAt = now;

      const incId = `INC-${now}`;
      pushLedger({
        debitAccount: 'PLATFORM_INCENTIVE_BUDGET',
        creditAccount: `LP_AVAILABLE:${lp.userId}`,
        amountKz,
        description: `Incentivo de liquidez aprovado (${reason})`,
        referenceId: incId,
      });
      pushLpOperation({
        lpUserId: lp.userId,
        operationType: 'INCENTIVE',
        amountKz,
        feeKz: 0,
        realizedPnlDeltaKz: amountKz,
        details: `Incentivo administrativo aprovado (+${amountKz} Kz · ${reason})`,
      });
      pushAudit(
        'ADMIN_LP_INCENTIVE_GRANTED',
        lp.id,
        `Incentivo de ${amountKz} Kz atribuído a ${lp.legalName} (${reason})`,
        actor.userId,
        actor.role
      );
      persistServerDb();
      return {
        status: 200,
        body: {
          state: sanitizeStateForActor(db, actor),
          profile: lp,
          message: `Incentivo de ${amountKz} Kz creditado ao Fornecedor ${lp.legalName}.`,
        },
      };
    })
  );

  app.post('/api/admin/creators/:id/status', (req, res) =>
    sendWithIdempotency(req, res, () => {
      const actor = resolveActor(req);
      const rbac = checkRoles(
        actor,
        [UserRole.MASTER_ADMIN, UserRole.OPERATIONAL_ADMIN],
        'ADMIN_CREATOR_STATUS',
        req.params.id
      );
      if (!rbac.allowed) return { status: 403, body: { error: rbac.error } };

      const creator = db.marketCreators.find(
        (c) => c.id === req.params.id || c.userId === req.params.id
      );
      if (!creator) return { status: 404, body: { error: 'Criador de Mercados não encontrado.' } };

      const nextStatus = req.body?.status as ProgramApplicationStatus;
      const validStatuses: ProgramApplicationStatus[] = [
        'UNDER_REVIEW',
        'APPROVED',
        'REJECTED',
        'SUSPENDED',
        'CLOSED',
      ];
      if (!validStatuses.includes(nextStatus)) {
        return { status: 400, body: { error: 'Estado de Criador inválido.' } };
      }
      const reason = String(req.body?.reason ?? '').trim();
      if (['REJECTED', 'SUSPENDED', 'CLOSED'].includes(nextStatus) && reason.length < 4) {
        return {
          status: 400,
          body: { error: 'Indique o motivo de rejeição, suspensão ou encerramento.' },
        };
      }

      creator.status = nextStatus;
      creator.statusReason =
        reason || `Estado atualizado para ${nextStatus} por ${actor.userName}`;
      creator.reviewedBy = actor.userId;
      creator.reviewedAt = Date.now();
      creator.updatedAt = Date.now();

      pushAudit(
        'ADMIN_CREATOR_STATUS_CHANGED',
        creator.id,
        `Criador ${creator.fullName} → ${nextStatus} (${creator.statusReason})`,
        actor.userId,
        actor.role
      );
      persistServerDb();
      return {
        status: 200,
        body: {
          state: sanitizeStateForActor(db, actor),
          profile: creator,
          message: `Criador ${creator.fullName} atualizado para ${nextStatus}.`,
        },
      };
    })
  );

  app.post('/api/admin/creators/:id/commission', (req, res) =>
    sendWithIdempotency(req, res, () => {
      const actor = resolveActor(req);
      const rbac = checkRoles(
        actor,
        [UserRole.MASTER_ADMIN],
        'ADMIN_CREATOR_COMMISSION',
        req.params.id
      );
      if (!rbac.allowed) return { status: 403, body: { error: rbac.error } };

      const creator = db.marketCreators.find(
        (c) => c.id === req.params.id || c.userId === req.params.id
      );
      if (!creator) return { status: 404, body: { error: 'Criador não encontrado.' } };

      if (req.body?.commissionRate !== undefined) {
        const rate = Number(req.body.commissionRate);
        if (!Number.isFinite(rate) || rate < 0 || rate > 0.8) {
          return {
            status: 400,
            body: { error: 'Percentagem de comissão deve situar-se entre 0% e 80%.' },
          };
        }
        const prev = creator.commissionRate;
        creator.commissionRate = rate;
        db.feeChangeHistory = [
          {
            id: `fch-${Date.now()}`,
            field: `creatorCommissionRate:${creator.id}`,
            previousValue: prev,
            newValue: rate,
            adminId: actor.userId,
            adminRole: actor.role,
            reason: String(req.body?.reason ?? 'Ajuste de comissão por criador'),
            scope: `Criador ${creator.fullName}`,
            effectiveAt: Date.now(),
            timestamp: Date.now(),
          },
          ...(db.feeChangeHistory ?? []),
        ];
      }

      if (req.body?.commissionSuspended !== undefined) {
        const suspend = Boolean(req.body.commissionSuspended);
        const reason = String(req.body?.reason ?? '').trim();
        const evidence = String(req.body?.evidence ?? '').trim();
        if (suspend && (reason.length < 4 || evidence.length < 4)) {
          return {
            status: 400,
            body: {
              error:
                'Suspensão de comissão exige motivo, evidência e registo de auditoria.',
            },
          };
        }
        creator.commissionSuspended = suspend;
        creator.suspensionReason = suspend ? reason : undefined;
        creator.suspensionEvidence = suspend ? evidence : undefined;
        pushAudit(
          suspend ? 'CREATOR_COMMISSION_SUSPENDED' : 'CREATOR_COMMISSION_RESUMED',
          creator.id,
          suspend
            ? `Comissão suspensa (${reason}) · Evidência: ${evidence}`
            : `Suspensão de comissão levantada`,
          actor.userId,
          actor.role
        );
      }

      creator.updatedAt = Date.now();
      persistServerDb();
      return {
        status: 200,
        body: {
          state: sanitizeStateForActor(db, actor),
          profile: creator,
          message: `Configuração de comissão atualizada para ${creator.fullName}.`,
        },
      };
    })
  );

  app.post('/api/admin/markets/:id/review', (req, res) =>
    sendWithIdempotency(req, res, () => {
      const actor = resolveActor(req);
      const rbac = checkRoles(
        actor,
        [UserRole.MASTER_ADMIN, UserRole.OPERATIONAL_ADMIN, UserRole.MARKET_MANAGER],
        'ADMIN_MARKET_REVIEW',
        req.params.id
      );
      if (!rbac.allowed) return { status: 403, body: { error: rbac.error } };

      const market = db.markets.find((m) => m.id === req.params.id);
      if (!market) return { status: 404, body: { error: 'Mercado não encontrado.' } };

      const decision = String(req.body?.decision ?? '').toUpperCase();
      if (decision === 'APPROVE') {
        if (market.status !== 'PENDING_APPROVAL') {
          return { status: 400, body: { error: 'Mercado não está pendente de aprovação.' } };
        }
        market.status = 'OPEN';
        market.approvedBy = actor.userId;
        market.approvedAt = Date.now();
        market.version = (market.version ?? 1) + 1;
        pushAudit(
          'ADMIN_MARKET_APPROVED',
          market.id,
          `Mercado submetido aprovado e publicado (OPEN)`,
          actor.userId,
          actor.role
        );
      } else if (decision === 'REJECT') {
        const reason = String(req.body?.reason ?? '').trim();
        if (reason.length < 4) {
          return { status: 400, body: { error: 'Indique o motivo de rejeição do mercado.' } };
        }
        market.status = 'CANCELLED';
        market.rejectionReason = reason;
        market.version = (market.version ?? 1) + 1;
        pushAudit(
          'ADMIN_MARKET_REJECTED',
          market.id,
          `Mercado rejeitado (${reason})`,
          actor.userId,
          actor.role
        );
      }

      if (req.body?.creatorCommissionRate !== undefined) {
        if (actor.role !== UserRole.MASTER_ADMIN) {
          return {
            status: 403,
            body: { error: 'Apenas MASTER_ADMIN pode alterar comissão específica do mercado.' },
          };
        }
        const rate = Number(req.body.creatorCommissionRate);
        if (!Number.isFinite(rate) || rate < 0 || rate > 0.8) {
          return { status: 400, body: { error: 'Taxa de comissão do mercado inválida (0% a 80%).' } };
        }
        const prev = market.creatorCommissionRate ?? db.feeConfig.defaultCreatorCommissionRate;
        market.creatorCommissionRate = rate;
        db.feeChangeHistory = [
          {
            id: `fch-${Date.now()}`,
            field: `marketCommissionRate:${market.id}`,
            previousValue: prev,
            newValue: rate,
            adminId: actor.userId,
            adminRole: actor.role,
            reason: String(req.body?.reason ?? 'Taxa específica de mercado'),
            scope: `Mercado ${market.id}`,
            effectiveAt: Date.now(),
            timestamp: Date.now(),
          },
          ...(db.feeChangeHistory ?? []),
        ];
      }

      if (req.body?.creatorCommissionSuspended !== undefined) {
        const suspend = Boolean(req.body.creatorCommissionSuspended);
        const reason = String(req.body?.reason ?? '').trim();
        const evidence = String(req.body?.evidence ?? '').trim();
        if (suspend && (reason.length < 4 || evidence.length < 4)) {
          return {
            status: 400,
            body: {
              error:
                'Suspensão de comissão no mercado requer motivo, evidência e registo de auditoria.',
            },
          };
        }
        market.creatorCommissionSuspended = suspend;
        market.creatorSuspensionReason = suspend ? reason : undefined;
        market.creatorSuspensionEvidence = suspend ? evidence : undefined;
        pushAudit(
          suspend ? 'MARKET_COMMISSION_SUSPENDED' : 'MARKET_COMMISSION_RESUMED',
          market.id,
          suspend
            ? `Comissão do mercado suspensa (${reason}) · Evidência: ${evidence}`
            : `Suspensão de comissão do mercado levantada`,
          actor.userId,
          actor.role
        );
      }

      persistServerDb();
      const committed = db.markets.find((m) => m.id === market.id) ?? market;
      return {
        status: 200,
        body: {
          state: sanitizeStateForActor(db, actor),
          market: committed,
          message:
            decision === 'APPROVE'
              ? `Mercado ${market.id} aprovado e aberto para negociação!`
              : decision === 'REJECT'
                ? `Mercado ${market.id} rejeitado.`
                : `Revisão do mercado ${market.id} guardada.`,
        },
        afterCommit: () =>
          broadcastRealtimeEvent(
            buildMarketRealtimeEvent(
              decision === 'APPROVE' ? 'market:created' : 'market:updated',
              committed
            )
          ),
      };
    })
  );

  app.post('/api/admin/fees', (req, res) =>
    sendWithIdempotency(req, res, () => {
      const actor = resolveActor(req);
      const rbac = checkRoles(
        actor,
        [UserRole.MASTER_ADMIN],
        'ADMIN_FEE_CONFIG',
        'PLATFORM_FEES'
      );
      if (!rbac.allowed) return { status: 403, body: { error: rbac.error } };

      const reason = String(req.body?.reason ?? '').trim();
      if (reason.length < 4) {
        return {
          status: 400,
          body: { error: 'Indique o motivo da alteração para o histórico de taxas.' },
        };
      }
      const scope = String(req.body?.scope ?? 'Todos os mercados (Prospectivo)').trim();
      const now = Date.now();
      const updates: Array<{
        field: keyof PlatformFeeConfig;
        min: number;
        max: number;
      }> = [
        { field: 'tradingFeeRate', min: 0, max: 0.1 },
        { field: 'earlySellFeeRate', min: 0, max: 0.1 },
        { field: 'lpFeeRate', min: 0, max: 0.1 },
        { field: 'defaultCreatorCommissionRate', min: 0, max: 0.8 },
        { field: 'incentiveBudgetKz', min: db.feeConfig.incentiveSpentKz, max: 10000000 },
        { field: 'minWithdrawalKz', min: 100, max: 1000000 },
        { field: 'maxWithdrawalKz', min: 1000, max: 50000000 },
        { field: 'dualApprovalThresholdKz', min: 1000, max: 50000000 },
        { field: 'minLpCapitalKz', min: 100, max: 5000000 },
        { field: 'defaultLpMarketExposureKz', min: 1000, max: 50000000 },
        { field: 'defaultLpCommittedLimitKz', min: 1000, max: 50000000 },
      ];

      const changes: FeeChangeHistoryEntry[] = [];
      for (const spec of updates) {
        if (req.body?.[spec.field] !== undefined) {
          const val = Number(req.body[spec.field]);
          if (!Number.isFinite(val) || val < spec.min || val > spec.max) {
            return {
              status: 400,
              body: {
                error: `Valor inválido para ${spec.field} (intervalo ${spec.min} – ${spec.max}).`,
              },
            };
          }
          const prev = Number(db.feeConfig[spec.field]);
          if (prev !== val) {
            (db.feeConfig[spec.field] as number) = val;
            changes.push({
              id: `fch-${now}-${spec.field}`,
              field: spec.field,
              previousValue: prev,
              newValue: val,
              adminId: actor.userId,
              adminRole: actor.role,
              reason,
              scope,
              effectiveAt: now,
              timestamp: now,
            });
          }
        }
      }

      if (db.feeConfig.minWithdrawalKz > db.feeConfig.maxWithdrawalKz) {
        return {
          status: 400,
          body: { error: 'Levantamento mínimo não pode ser superior ao máximo.' },
        };
      }

      db.feeConfig.updatedAt = now;
      db.feeChangeHistory = [...changes, ...(db.feeChangeHistory ?? [])].slice(0, 300);
      pushAudit(
        'ADMIN_FEES_UPDATED',
        'PLATFORM_FEES',
        `Taxas/limites atualizados prospectivamente (${changes.length} alterações · ${reason})`,
        actor.userId,
        actor.role
      );
      persistServerDb();
      return {
        status: 200,
        body: {
          state: sanitizeStateForActor(db, actor),
          feeConfig: db.feeConfig,
          changes,
          message:
            changes.length > 0
              ? `${changes.length} parâmetros financeiros atualizados prospectivamente!`
              : 'Sem alterações aos valores atuais.',
        },
      };
    })
  );

  // ── Market & Admin Escrow Reconciliation Endpoints ──────────────────────────
  app.get('/api/markets/:id/reconciliation', (req, res) => {
    const market = db.markets.find((m) => m.id === req.params.id);
    if (!market) return res.status(404).json({ error: 'Mercado não encontrado.' });
    const report = buildMarketReconciliationReport(market);
    return res.json({ reconciliation: report });
  });

  app.get('/api/admin/reconciliations', (req, res) => {
    const actor = resolveActor(req);
    const rbac = checkRoles(
      actor,
      [
        UserRole.MASTER_ADMIN,
        UserRole.MARKET_MANAGER,
        UserRole.FINANCE_VERIFIER,
        UserRole.RISK_MANAGER,
        UserRole.OPERATIONAL_ADMIN,
      ],
      'ADMIN_RECONCILIATIONS_VIEW',
      'ALL_MARKETS'
    );
    if (!rbac.allowed) return res.status(403).json({ error: rbac.error });
    refreshAllReconciliations();
    return res.json({
      reconciliations: db.reconciliations ?? {},
      settlements: db.settlements ?? [],
    });
  });

  app.post('/api/admin/markets/:id/reconcile', (req, res) =>
    sendWithIdempotency(req, res, () => {
      const actor = resolveActor(req);
      const rbac = checkRoles(
        actor,
        [UserRole.MASTER_ADMIN, UserRole.MARKET_MANAGER, UserRole.FINANCE_VERIFIER, UserRole.RISK_MANAGER],
        'ADMIN_MARKET_RECONCILE',
        req.params.id
      );
      if (!rbac.allowed) return { status: 403, body: { error: rbac.error } };

      const market = db.markets.find((m) => m.id === req.params.id);
      if (!market) return { status: 404, body: { error: 'Mercado não encontrado.' } };

      const backUnbackedSellOrders =
        req.body?.backUnbackedSellOrders === undefined ? true : Boolean(req.body.backUnbackedSellOrders);

      const outcome = reconcileMarketSharesAndEscrow(market, actor, { backUnbackedSellOrders });
      pushAudit(
        'MARKET_RECONCILED',
        market.id,
        `Reconciliação Escrow (${market.escrowId}): ${outcome.restoredShares} shares restauradas por prova contabilística, ${outcome.backedPairs} pares lastreados no livro; estado=${outcome.reportAfter.status}`,
        actor.userId,
        actor.role
      );
      persistServerDb();
      const committed = db.markets.find((m) => m.id === market.id) ?? market;
      return {
        status: 200,
        body: {
          state: sanitizeStateForActor(db, actor),
          market: committed,
          reconciliation: outcome.reportAfter,
          reportBefore: outcome.reportBefore,
          restoredShares: outcome.restoredShares,
          backedPairs: outcome.backedPairs,
          message:
            outcome.reportAfter.status === 'RECONCILED'
              ? `Mercado ${market.escrowId} reconciliado a 100% (${outcome.restoredShares} shares restauradas, ${outcome.backedPairs} pares lastreados)!`
              : `Auditoria concluída com ${outcome.reportAfter.issues.length} pendência(s) restante(s).`,
        },
        afterCommit: () =>
          broadcastRealtimeEvent(buildMarketRealtimeEvent('market:updated', committed)),
      };
    })
  );

  app.post('/api/sandbox/reset', async (_req, res) => {
    await withStateLock(() => {
      idempotencyCache.clear();
      db = cloneInitialState();
      persistServerDb();
      if (db.markets[0]) {
        broadcastRealtimeEvent(buildMarketRealtimeEvent('state:reset', db.markets[0]));
      }
    });
    return res.json({ state: db, message: 'Ambiente SANDBOX reiniciado com saldo inicial.' });
  });

  // ── Vite Middleware / Production Static Serve ──────────────────────────────
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const PORT = Number(process.env.PORT || 3000);
  const httpServer = http.createServer(app);
  const wss = new WebSocketServer({ server: httpServer, path: '/ws' });

  wss.on('connection', (socket) => {
    wsClients.add(socket);
    try {
      socket.send(
        JSON.stringify({
          type: 'connected',
          timestamp: Date.now(),
          markets: db.markets.map((m) => ({
            id: m.id,
            version: m.version,
            officialPricing: m.officialPricing ?? computeOfficialMarketPricing(m),
          })),
        })
      );
    } catch {
      // Ignore send errors
    }
    socket.on('close', () => {
      wsClients.delete(socket);
    });
    socket.on('error', () => {
      wsClients.delete(socket);
    });
  });

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(
      `BlochenMissao [${PLATFORM_MODE}] server + WebSocket (/ws) listening on http://0.0.0.0:${PORT}`
    );
  });
}

startServer();
