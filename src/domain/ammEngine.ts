import type {
  ClobOrder,
  EnterpriseTreasury,
  MarketOfficialPricing,
  MarketPosition,
  MarketSide,
  MarketTrade,
  OrderAction,
  OrderKind,
  PlatformFeeConfig,
  PredictionMarket,
  RiskSnapshot,
} from '../types/blochen.ts';

export const MIN_MISSION_REWARD_KZ = 1500;
export const MIN_MARKET_CREATION_KZ = 2500;
export const CONTRACT_PAYOUT_KZ = 100;
export const TRADING_FEE_RATE = 0.01; // 1% Taker BUY commission (min 1 Kz)
export const EARLY_SELL_FEE_RATE = 0.02; // 2% Early Sell commission (PDF Spec Sec. 9)
export const MISSION_PLATFORM_FEE_RATE = 0.02; // 2% MarketPay platform share on missions
export const MISSION_CREATOR_FEE_RATE = 0.05; // 5% Mission creator share
export const MISSION_WINNER_SHARE_RATE = 0.93; // 93% Mission winner(s) share
export const MISSION_FEE_RATE = MISSION_PLATFORM_FEE_RATE;
export const WITHDRAWAL_FEE_RATE = 0.01; // 1% transparent SANDBOX withdrawal fee
export const MAX_SLIPPAGE_KZ = 15; // Max 15 Kz probability swing per market order
export const PROTECTED_TREASURY_RESERVE_KZ = 50000;
export const MAX_ALLOCATABLE_TREASURY_KZ = 200000;
export const TOTAL_ENTERPRISE_TREASURY_KZ = 250000;
export const DEFAULT_CREATOR_COMMISSION_RATE = 0.2;

export interface MissionPayoutBreakdown {
  grossPrizeKz: number;
  platformFeeKz: number; // 2% MarketPay
  creatorShareKz: number; // 5% Criador
  winnerNetKz: number; // 93% Vencedor
}

export function computeMissionPayoutBreakdown(grossPrizeKz: number): MissionPayoutBreakdown {
  const safeGross = Math.max(0, Math.round(grossPrizeKz));
  const platformFeeKz = Math.floor(safeGross * MISSION_PLATFORM_FEE_RATE);
  const creatorShareKz = Math.floor(safeGross * MISSION_CREATOR_FEE_RATE);
  const winnerNetKz = Math.max(0, safeGross - platformFeeKz - creatorShareKz);
  return {
    grossPrizeKz: safeGross,
    platformFeeKz,
    creatorShareKz,
    winnerNetKz,
  };
}

export const DEFAULT_FEE_CONFIG: PlatformFeeConfig = {
  tradingFeeRate: TRADING_FEE_RATE,
  earlySellFeeRate: EARLY_SELL_FEE_RATE,
  lpFeeRate: 0,
  minTradingFeeKz: 1,
  defaultCreatorCommissionRate: DEFAULT_CREATOR_COMMISSION_RATE,
  incentiveBudgetKz: 0,
  incentiveSpentKz: 0,
  minWithdrawalKz: 1000,
  maxWithdrawalKz: 500000,
  dualApprovalThresholdKz: 25000,
  minLpCapitalKz: 5000,
  defaultLpMarketExposureKz: 100000,
  defaultLpCommittedLimitKz: 150000,
  updatedAt: 0,
};

export interface FeeScheduleOverrides {
  tradingFeeRate?: number;
  earlySellFeeRate?: number;
  lpFeeRate?: number;
  minTradingFeeKz?: number;
  lpTakerExempt?: boolean;
}

export interface CounterpartyFill {
  orderId: string;
  makerUserId: string;
  makerUserName: string;
  makerAccountScope: 'USER' | 'LP';
  matchType: 'SAME_SIDE' | 'CROSS_MINT' | 'CROSS_MERGE';
  makerSide: MarketSide;
  makerAction: OrderAction;
  makerPriceKz: number;
  takerPriceKz: number;
  contracts: number;
  makerGrossKz: number;
  makerFeeKz: number;
  makerReservedReleasedKz: number;
}

export interface HybridOrderQuote {
  action: OrderAction;
  orderKind: OrderKind;
  side: MarketSide;
  contractsRequested: number;
  budgetRequestedKz: number | null;
  changeRefundedKz: number;
  limitPriceKz: number;
  clobContracts: number;
  clobValueKz: number;
  lmsrContracts: number;
  lmsrValueKz: number;
  restingContracts: number;
  restingValueKz: number;
  avgPriceKz: number;
  baseAmountKz: number;
  executedFeeKz: number;
  restingFeeKz: number;
  feeKz: number;
  totalWalletImpactKz: number; // positive = credit, negative = debit
  probABefore: number;
  probAAfter: number;
  probSideBefore: number;
  probSideAfter: number;
  priceBeforeKz: number;
  priceAfterKz: number;
  potentialPayoutKz: number;
  engineLabel: 'CLOB' | 'LMSR' | 'CLOB+LMSR' | 'LIVRO (LIMITADA)';
  fills: CounterpartyFill[];
  isAllowed: boolean;
  blockReason: string | null;
}

export function formatKz(amount: number): string {
  const rounded = Math.round(amount);
  const abs = Math.abs(rounded)
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return rounded < 0 ? `-${abs} Kz` : `${abs} Kz`;
}

export function computeTradingFeeKz(
  grossKz: number,
  action: OrderAction = 'BUY',
  feeOverrides?: FeeScheduleOverrides,
  accountScope: 'USER' | 'LP' = 'USER',
  orderRole: 'MAKER' | 'TAKER' = 'TAKER'
): number {
  if (grossKz <= 0) return 0;
  // Maker orders resting on the CLOB book are 0% by default for both Users and LPs
  if (orderRole === 'MAKER') {
    if (accountScope === 'LP') {
      const lpRate = Math.max(0, feeOverrides?.lpFeeRate ?? 0);
      if (lpRate <= 0) return 0;
      return Math.max(feeOverrides?.minTradingFeeKz ?? 1, Math.round(grossKz * lpRate));
    }
    return 0;
  }
  // Taker execution (immediate match against CLOB or AMM) obeys general policy unless explicitly exempt
  if (accountScope === 'LP' && feeOverrides?.lpTakerExempt) {
    return 0;
  }
  const rate =
    action === 'SELL'
      ? (feeOverrides?.earlySellFeeRate ?? EARLY_SELL_FEE_RATE)
      : (feeOverrides?.tradingFeeRate ?? TRADING_FEE_RATE);
  if (rate <= 0) return 0;
  const minFee = Math.max(0, feeOverrides?.minTradingFeeKz ?? 1);
  return Math.max(minFee, Math.round(grossKz * rate));
}

export interface MarketBookMetrics {
  bestBidKz: number | null;
  bestAskKz: number | null;
  midpointKz: number | null;
  spreadKz: number | null;
  lastTradeKz: number | null;
  hasValidBookQuote: boolean;
  displayLabel: string;
}

export function getMarketBookMetricsFromData(
  orderBook: ClobOrder[],
  trades: MarketTrade[],
  side: MarketSide,
  fallbackProbA: number,
  marketEscrowKz: number
): MarketBookMetrics {
  const bids = orderBook
    .filter((o) => o.side === side && o.action === 'BUY' && o.remainingQty > 0)
    .map((o) => o.priceKz);
  const asks = orderBook
    .filter((o) => o.side === side && o.action === 'SELL' && o.remainingQty > 0)
    .map((o) => o.priceKz);

  const bestBidKz = bids.length > 0 ? Math.max(...bids) : null;
  const bestAskKz = asks.length > 0 ? Math.min(...asks) : null;

  const lastSideTrade = trades.find((t) => t.side === side);
  const lastAnyTrade = trades[0];
  const lastTradeKz = lastSideTrade
    ? lastSideTrade.avgPriceKz
    : lastAnyTrade
      ? lastAnyTrade.side === side
        ? lastAnyTrade.avgPriceKz
        : CONTRACT_PAYOUT_KZ - lastAnyTrade.avgPriceKz
      : null;

  const hasValidBookQuote = bestBidKz !== null && bestAskKz !== null;
  const midpointKz =
    bestBidKz !== null && bestAskKz !== null
      ? Math.round((bestBidKz + bestAskKz) / 2)
      : null;
  const spreadKz =
    bestBidKz !== null && bestAskKz !== null
      ? Math.max(0, bestAskKz - bestBidKz)
      : null;

  const hasAnyLiquidity =
    hasValidBookQuote || bestBidKz !== null || bestAskKz !== null || marketEscrowKz > 0;

  const sideProb = side === 'A' ? fallbackProbA : 1 - fallbackProbA;
  const fallbackPriceKz = Math.min(99, Math.max(1, Math.round(sideProb * CONTRACT_PAYOUT_KZ)));

  return {
    bestBidKz,
    bestAskKz,
    midpointKz,
    spreadKz,
    lastTradeKz,
    hasValidBookQuote,
    displayLabel: !hasAnyLiquidity
      ? 'Sem preço disponível'
      : midpointKz !== null
        ? `${midpointKz} Kz (${midpointKz}%)`
        : `${fallbackPriceKz} Kz (${fallbackPriceKz}%)`,
  };
}

export function getMarketBookMetrics(
  market: PredictionMarket,
  side: MarketSide
): MarketBookMetrics {
  return getMarketBookMetricsFromData(
    market.orderBook,
    market.trades,
    side,
    getProbA(market),
    market.marketEscrowKz
  );
}

export function computeOfficialMarketPricing(
  market: PredictionMarket,
  timestamp = Date.now()
): MarketOfficialPricing {
  const probA = Number(
    getProbAFromLmsr(market.lmsrQ_A, market.lmsrQ_B, market.lmsrB).toFixed(4)
  );
  const probB = Number((1 - probA).toFixed(4));
  const probAPct = Number((probA * 100).toFixed(1));
  const probBPct = Number((100 - probAPct).toFixed(1));
  const priceAKz = Math.min(99, Math.max(1, Math.round(probA * CONTRACT_PAYOUT_KZ)));
  const priceBKz = CONTRACT_PAYOUT_KZ - priceAKz;
  const sideA = getMarketBookMetricsFromData(
    market.orderBook,
    market.trades,
    'A',
    probA,
    market.marketEscrowKz
  );
  const sideB = getMarketBookMetricsFromData(
    market.orderBook,
    market.trades,
    'B',
    probA,
    market.marketEscrowKz
  );
  const availableLiquidityKz = Math.max(
    0,
    market.marketEscrowKz + Math.max(0, market.poolCashKz)
  );

  return {
    probA,
    probB,
    probAPct,
    probBPct,
    priceAKz,
    priceBKz,
    sideA,
    sideB,
    availableLiquidityKz,
    updatedAt: timestamp,
  };
}

export function computeRiskSnapshot(
  markets: PredictionMarket[],
  treasury: EnterpriseTreasury
): RiskSnapshot {
  const openMarkets = markets.filter((m) => m.status === 'OPEN' || m.status === 'PAUSED');
  const maxLiabilityKz = openMarkets.reduce(
    (sum, m) => sum + m.activePairs * CONTRACT_PAYOUT_KZ,
    0
  );
  const coveredEscrowKz = openMarkets.reduce((sum, m) => sum + m.marketEscrowKz, 0);

  const corporateLossPct =
    treasury.maxAllocatableKz > 0
      ? Number(((treasury.realizedCorporateLossKz / treasury.maxAllocatableKz) * 100).toFixed(2))
      : 0;
  const treasuryUtilizationPct =
    treasury.maxAllocatableKz > 0
      ? Number(((treasury.allocatedLiquidityKz / treasury.maxAllocatableKz) * 100).toFixed(1))
      : 0;

  const lossRatio =
    treasury.maxAllocatableKz > 0
      ? treasury.realizedCorporateLossKz / treasury.maxAllocatableKz
      : 0;
  const coverageMismatch = coveredEscrowKz < maxLiabilityKz;
  const reserveBreached = treasury.protectedReserveKz < PROTECTED_TREASURY_RESERVE_KZ;

  let level: 1 | 2 | 3 | 4 | 5 = 1;
  let haltedReason: string | undefined;

  if (coverageMismatch || reserveBreached || lossRatio >= treasury.maxLossLimitRate) {
    level = 5;
    haltedReason = reserveBreached
      ? 'Reserva protegida de 50.000 Kz violada.'
      : coverageMismatch
        ? 'Desequilíbrio entre passivo máximo e cofre de garantia.'
        : 'Limite máximo de perda empresarial (5%) atingido.';
  } else if (lossRatio >= 0.04 || treasuryUtilizationPct >= 85) {
    level = 4;
  } else if (lossRatio >= 0.025 || treasuryUtilizationPct >= 65) {
    level = 3;
  } else if (treasuryUtilizationPct >= 30) {
    level = 2;
  }

  const status: RiskSnapshot['status'] =
    level >= 5 ? 'HALTED' : level >= 4 ? 'PROTECTION' : level >= 3 ? 'WARNING' : 'NORMAL';

  return {
    level,
    status,
    corporateLossPct,
    treasuryUtilizationPct,
    maxLiabilityKz,
    coveredEscrowKz,
    haltedReason,
  };
}

/**
 * LMSR probability for Option A (SIM) clamped to [0.01, 0.99].
 * Uses numerically stable log-sum-exp difference.
 */
export function getProbAFromLmsr(qA: number, qB: number, b: number): number {
  const safeB = Math.max(10, b);
  const diff = Math.max(-20, Math.min(20, (qB - qA) / safeB));
  const pA = 1 / (1 + Math.exp(diff));
  return Math.min(0.99, Math.max(0.01, pA));
}

export function getProbA(marketOrPoolA: PredictionMarket | number, poolB?: number): number {
  if (typeof marketOrPoolA === 'number') {
    const total = marketOrPoolA + (poolB ?? 0);
    if (total <= 0) return 0.5;
    return Math.min(0.99, Math.max(0.01, (poolB ?? 0) / total));
  }
  return getProbAFromLmsr(marketOrPoolA.lmsrQ_A, marketOrPoolA.lmsrQ_B, marketOrPoolA.lmsrB);
}

export function getSidePriceKz(market: PredictionMarket, side: MarketSide): number {
  const pA = getProbA(market);
  const p = side === 'A' ? pA : 1 - pA;
  return Math.min(99, Math.max(1, Math.round(p * CONTRACT_PAYOUT_KZ)));
}

/**
 * LMSR Cost Function C(qA, qB) in contract units, multiplied by 100 Kz.
 */
function lmsrCostKz(qA: number, qB: number, b: number): number {
  const safeB = Math.max(10, b);
  const m = Math.max(qA, qB);
  const val = m + safeB * Math.log(Math.exp((qA - m) / safeB) + Math.exp((qB - m) / safeB));
  return val * CONTRACT_PAYOUT_KZ;
}

/**
 * Computes exact integer Kz LMSR quote for buying or selling `contracts` of `side`.
 */
export function computeLmsrStep(
  qA: number,
  qB: number,
  b: number,
  side: MarketSide,
  action: OrderAction,
  contracts: number
): { valueKz: number; newQA: number; newQB: number; newProbA: number } {
  if (contracts <= 0) {
    return {
      valueKz: 0,
      newQA: qA,
      newQB: qB,
      newProbA: getProbAFromLmsr(qA, qB, b),
    };
  }

  const costBefore = lmsrCostKz(qA, qB, b);
  const delta = action === 'BUY' ? contracts : -contracts;
  const newQA = side === 'A' ? qA + delta : qA;
  const newQB = side === 'B' ? qB + delta : qB;
  const costAfter = lmsrCostKz(newQA, newQB, b);
  const rawValue = action === 'BUY' ? costAfter - costBefore : costBefore - costAfter;
  const valueKz = Math.min(contracts * 99, Math.max(contracts, Math.round(rawValue)));
  const newProbA = getProbAFromLmsr(newQA, newQB, b);

  return { valueKz, newQA, newQB, newProbA };
}

interface CandidateMatch {
  order: ClobOrder;
  matchType: 'SAME_SIDE' | 'CROSS_MINT' | 'CROSS_MERGE';
  takerPriceKz: number;
}

function getEligibleClobMatches(
  market: PredictionMarket,
  userId: string,
  action: OrderAction,
  orderKind: OrderKind,
  side: MarketSide,
  limitPriceKz: number
): CandidateMatch[] {
  const oppositeSide: MarketSide = side === 'A' ? 'B' : 'A';
  const candidates: CandidateMatch[] = [];

  for (const ord of market.orderBook) {
    if (ord.remainingQty <= 0 || ord.userId === userId) continue;

    if (action === 'BUY') {
      // 1) Same-side SELL order: buyer pays ord.priceKz
      if (ord.side === side && ord.action === 'SELL') {
        if (orderKind === 'MARKET' || ord.priceKz <= limitPriceKz) {
          candidates.push({ order: ord, matchType: 'SAME_SIDE', takerPriceKz: ord.priceKz });
        }
      }
      // 2) Cross-side BUY order: mint pair if buyer pays (100 - ord.priceKz) <= limitPriceKz
      if (ord.side === oppositeSide && ord.action === 'BUY') {
        const compPrice = CONTRACT_PAYOUT_KZ - ord.priceKz;
        if (compPrice >= 1 && compPrice <= 99 && (orderKind === 'MARKET' || compPrice <= limitPriceKz)) {
          candidates.push({ order: ord, matchType: 'CROSS_MINT', takerPriceKz: compPrice });
        }
      }
    } else {
      // SELL incoming:
      // 1) Same-side BUY order: seller receives ord.priceKz
      if (ord.side === side && ord.action === 'BUY') {
        if (orderKind === 'MARKET' || ord.priceKz >= limitPriceKz) {
          candidates.push({ order: ord, matchType: 'SAME_SIDE', takerPriceKz: ord.priceKz });
        }
      }
      // 2) Cross-side SELL order: merge pair if seller receives (100 - ord.priceKz) >= limitPriceKz
      if (ord.side === oppositeSide && ord.action === 'SELL') {
        const compPrice = CONTRACT_PAYOUT_KZ - ord.priceKz;
        if (compPrice >= 1 && compPrice <= 99 && (orderKind === 'MARKET' || compPrice >= limitPriceKz)) {
          candidates.push({ order: ord, matchType: 'CROSS_MERGE', takerPriceKz: compPrice });
        }
      }
    }
  }

  // Price-time priority: best taker price first, then oldest timestamp
  candidates.sort((a, b) => {
    if (a.takerPriceKz !== b.takerPriceKz) {
      return action === 'BUY'
        ? a.takerPriceKz - b.takerPriceKz
        : b.takerPriceKz - a.takerPriceKz;
    }
    return a.order.createdAt - b.order.createdAt;
  });

  return candidates;
}

function quoteByExactContracts(
  market: PredictionMarket,
  params: {
    userId: string;
    accountScope?: 'USER' | 'LP';
    action: OrderAction;
    orderKind: OrderKind;
    side: MarketSide;
    contracts: number;
    limitPriceKz?: number;
    walletBalanceKz?: number;
    position?: MarketPosition;
    budgetRequestedKz?: number | null;
    feeConfig?: FeeScheduleOverrides;
  }
): HybridOrderQuote {
  const {
    userId,
    accountScope = 'USER',
    action,
    orderKind,
    side,
    contracts,
    walletBalanceKz,
    position,
    budgetRequestedKz = null,
    feeConfig,
  } = params;

  const probABefore = getProbA(market);
  const probSideBefore = side === 'A' ? probABefore : 1 - probABefore;
  const priceBeforeKz = Math.min(99, Math.max(1, Math.round(probSideBefore * CONTRACT_PAYOUT_KZ)));
  const limitPriceKz = Math.min(99, Math.max(1, Math.round(params.limitPriceKz ?? priceBeforeKz)));

  const buildBlocked = (reason: string): HybridOrderQuote => ({
    action,
    orderKind,
    side,
    contractsRequested: contracts,
    budgetRequestedKz,
    changeRefundedKz: 0,
    limitPriceKz,
    clobContracts: 0,
    clobValueKz: 0,
    lmsrContracts: 0,
    lmsrValueKz: 0,
    restingContracts: 0,
    restingValueKz: 0,
    avgPriceKz: priceBeforeKz,
    baseAmountKz: 0,
    executedFeeKz: 0,
    restingFeeKz: 0,
    feeKz: 0,
    totalWalletImpactKz: 0,
    probABefore,
    probAAfter: probABefore,
    probSideBefore,
    probSideAfter: probSideBefore,
    priceBeforeKz,
    priceAfterKz: priceBeforeKz,
    potentialPayoutKz: 0,
    engineLabel: 'CLOB',
    fills: [],
    isAllowed: false,
    blockReason: reason,
  });

  if (market.status !== 'OPEN' || market.isResolved) {
    const statusReasons: Record<string, string> = {
      PAUSED: 'Negociação temporariamente suspensa (PAUSED).',
      CLOSED: 'Mercado encerrado. Novas ordens estão bloqueadas.',
      RESOLUTION_PENDING: 'Mercado em fase de confirmação de resultado.',
      DISPUTED: 'Mercado sob contestação. Operações bloqueadas.',
      RESOLVED: 'Este mercado já foi resolvido.',
      SETTLED: 'Mercado liquidado e encerrado definitivamente.',
      CANCELLED: 'Mercado anulado.',
      DRAFT: 'Mercado ainda em preparação.',
      PENDING_APPROVAL: 'Mercado aguarda aprovação operacional.',
    };
    return buildBlocked(statusReasons[market.status] ?? 'Negociação indisponível para este estado.');
  }

  const qty = Math.floor(contracts);
  if (!Number.isFinite(qty) || qty < 1) {
    return buildBlocked('Indique pelo menos 1 contrato inteiro.');
  }

  if (action === 'SELL') {
    const owned = position ? (side === 'A' ? position.sharesA : position.sharesB) : 0;
    const locked = position
      ? side === 'A'
        ? position.reservedSharesA
        : position.reservedSharesB
      : 0;
    const availableShares = Math.max(0, owned - locked);
    if (qty > availableShares) {
      return buildBlocked(
        `Possui apenas ${availableShares} contratos disponíveis para venda.`
      );
    }
  }

  // 1. CLOB Matching Step (same-side counter + cross-side pair minting/merging)
  const candidates = getEligibleClobMatches(market, userId, action, orderKind, side, limitPriceKz);
  let remaining = qty;
  let clobContracts = 0;
  let clobValueKz = 0;
  const fills: CounterpartyFill[] = [];

  for (const cand of candidates) {
    if (remaining <= 0) break;
    const fillQty = Math.min(remaining, cand.order.remainingQty);
    const takerVal = fillQty * cand.takerPriceKz;
    const makerVal = fillQty * cand.order.priceKz;
    const makerScope: 'USER' | 'LP' = cand.order.accountScope === 'LP' ? 'LP' : 'USER';
    const makerFee =
      makerScope === 'LP' && (feeConfig?.lpFeeRate ?? 0) > 0
        ? Math.round(makerVal * (feeConfig?.lpFeeRate ?? 0))
        : 0;

    // Proportional reservedKz consumption for resting BUY order
    let makerReservedReleasedKz = 0;
    if (cand.order.action === 'BUY' && cand.order.remainingQty > 0) {
      makerReservedReleasedKz =
        fillQty === cand.order.remainingQty
          ? cand.order.reservedKz
          : Math.min(cand.order.reservedKz, makerVal);
    }

    fills.push({
      orderId: cand.order.id,
      makerUserId: cand.order.userId,
      makerUserName: cand.order.userName,
      makerAccountScope: makerScope,
      matchType: cand.matchType,
      makerSide: cand.order.side,
      makerAction: cand.order.action,
      makerPriceKz: cand.order.priceKz,
      takerPriceKz: cand.takerPriceKz,
      contracts: fillQty,
      makerGrossKz: makerVal,
      makerFeeKz: makerFee,
      makerReservedReleasedKz,
    });

    clobContracts += fillQty;
    clobValueKz += takerVal;
    remaining -= fillQty;
  }

  // Compute post-fill book (before any unexecuted resting order from this request)
  const fillQtyByOrderId = new Map<string, number>();
  for (const f of fills) {
    fillQtyByOrderId.set(f.orderId, (fillQtyByOrderId.get(f.orderId) ?? 0) + f.contracts);
  }
  const postFillBook = market.orderBook
    .map((o) => {
      const used = fillQtyByOrderId.get(o.id) ?? 0;
      return used > 0 ? { ...o, remainingQty: o.remainingQty - used } : o;
    })
    .filter((o) => o.remainingQty > 0);
  const postFillMetricsA = getMarketBookMetricsFromData(
    postFillBook,
    market.trades,
    'A',
    probABefore,
    market.marketEscrowKz
  );

  const isBullishA = (action === 'BUY' && side === 'A') || (action === 'SELL' && side === 'B');
  let clobProbA = probABefore;
  if (fills.length > 0) {
    const lastFill = fills[fills.length - 1];
    const lastFillPriceA =
      side === 'A' ? lastFill.takerPriceKz : CONTRACT_PAYOUT_KZ - lastFill.takerPriceKz;
    const execProbA = Math.min(0.99, Math.max(0.01, lastFillPriceA / CONTRACT_PAYOUT_KZ));
    const bookMidProbA =
      postFillMetricsA.midpointKz !== null
        ? Math.min(0.99, Math.max(0.01, postFillMetricsA.midpointKz / CONTRACT_PAYOUT_KZ))
        : null;

    if (
      bookMidProbA !== null &&
      ((isBullishA && bookMidProbA > probABefore) || (!isBullishA && bookMidProbA < probABefore))
    ) {
      clobProbA = isBullishA
        ? Math.max(bookMidProbA, execProbA)
        : Math.min(bookMidProbA, execProbA);
    } else if (Math.abs(execProbA - probABefore) >= 0.001) {
      clobProbA = execProbA;
    }
  }

  let lmsrContracts = 0;
  let lmsrValueKz = 0;
  let restingContracts = 0;
  let restingValueKz = 0;
  let probAAfter = probABefore;

  if (remaining > 0) {
    if (orderKind === 'MARKET') {
      lmsrContracts = remaining;
      const useClobAnchor = clobContracts > 0 && Math.abs(clobProbA - probABefore) >= 0.001;
      const anchorQA = useClobAnchor
        ? Number((Math.max(10, market.lmsrB) * Math.log(clobProbA / (1 - clobProbA))).toFixed(4))
        : market.lmsrQ_A;
      const anchorQB = useClobAnchor ? 0 : market.lmsrQ_B;

      const step = computeLmsrStep(
        anchorQA,
        anchorQB,
        market.lmsrB,
        side,
        action,
        lmsrContracts
      );
      lmsrValueKz = step.valueKz;
      probAAfter = Number(step.newProbA.toFixed(4));

      // Verify strict 100 Kz pair conservation in pool / marketEscrowKz
      if (action === 'BUY') {
        const poolAvail = side === 'A' ? market.poolSharesA : market.poolSharesB;
        if (lmsrContracts > poolAvail) {
          const extraPairs = lmsrContracts - poolAvail;
          if (market.poolCashKz + lmsrValueKz < extraPairs * CONTRACT_PAYOUT_KZ) {
            return buildBlocked(
              `Liquidez insuficiente na piscina para emitir ${extraPairs} novos pares garantidos a 100 Kz.`
            );
          }
        }
      } else {
        const mergeablePairs = Math.min(
          side === 'A' ? market.poolSharesA + lmsrContracts : market.poolSharesA,
          side === 'B' ? market.poolSharesB + lmsrContracts : market.poolSharesB
        );
        if (market.poolCashKz + mergeablePairs * CONTRACT_PAYOUT_KZ < lmsrValueKz) {
          return buildBlocked(
            'Caixa e pares disponíveis na piscina insuficientes para recompra imediata.'
          );
        }
      }
    } else {
      restingContracts = remaining;
      restingValueKz = restingContracts * limitPriceKz;
      // Only actual executed fills move probAAfter; unexecuted Limit portion does NOT move reference prob
      if (clobContracts > 0) {
        probAAfter = Number(clobProbA.toFixed(4));
      }
    }
  } else if (clobContracts > 0) {
    probAAfter = Number(clobProbA.toFixed(4));
  }

  const probSideAfter = side === 'A' ? probAAfter : 1 - probAAfter;
  const priceAfterKz = Math.min(99, Math.max(1, Math.round(probSideAfter * CONTRACT_PAYOUT_KZ)));
  const executedContracts = clobContracts + lmsrContracts;
  const executedBaseKz = clobValueKz + lmsrValueKz;
  const baseAmountKz = executedBaseKz + restingValueKz;
  const executedFeeKz = computeTradingFeeKz(executedBaseKz, action, feeConfig, accountScope, 'TAKER');
  const restingFeeKz = 0;
  const feeKz = executedFeeKz;

  const avgPriceKz =
    executedContracts > 0
      ? Math.round(executedBaseKz / executedContracts)
      : limitPriceKz;

  const totalWalletImpactKz =
    action === 'BUY' ? -(baseAmountKz + feeKz) : executedBaseKz - executedFeeKz;

  const swingKz = Math.abs(priceAfterKz - priceBeforeKz);
  if (orderKind === 'MARKET' && lmsrContracts > 0 && swingKz > MAX_SLIPPAGE_KZ) {
    return buildBlocked(
      `Proteção de Slippage: esta ordem move o preço em ${swingKz} Kz (máximo ${MAX_SLIPPAGE_KZ} Kz por ordem). Divida a ordem ou use Ordem Limitada.`
    );
  }

  const totalRequiredKz = baseAmountKz + feeKz;
  if (action === 'BUY' && typeof walletBalanceKz === 'number' && totalRequiredKz > walletBalanceKz) {
    return buildBlocked(
      `Saldo insuficiente: precisa de ${formatKz(totalRequiredKz)} (inclui taxa de ${formatKz(feeKz)}).`
    );
  }

  const changeRefundedKz =
    budgetRequestedKz !== null && action === 'BUY'
      ? Math.max(0, Math.round(budgetRequestedKz) - totalRequiredKz)
      : 0;

  const engineLabel: HybridOrderQuote['engineLabel'] =
    clobContracts > 0 && lmsrContracts > 0
      ? 'CLOB+LMSR'
      : clobContracts > 0
        ? 'CLOB'
        : restingContracts > 0
          ? 'LIVRO (LIMITADA)'
          : 'LMSR';

  return {
    action,
    orderKind,
    side,
    contractsRequested: qty,
    budgetRequestedKz,
    changeRefundedKz,
    limitPriceKz,
    clobContracts,
    clobValueKz,
    lmsrContracts,
    lmsrValueKz,
    restingContracts,
    restingValueKz,
    avgPriceKz,
    baseAmountKz,
    executedFeeKz,
    restingFeeKz,
    feeKz,
    totalWalletImpactKz,
    probABefore,
    probAAfter,
    probSideBefore,
    probSideAfter,
    priceBeforeKz,
    priceAfterKz,
    potentialPayoutKz: action === 'BUY' ? qty * CONTRACT_PAYOUT_KZ : 0,
    engineLabel,
    fills,
    isAllowed: true,
    blockReason: null,
  };
}

/**
 * Supports either integer `contracts` OR `budgetKz` (integer contract flooring + automatic Troco refund).
 */
export function quoteHybridOrder(
  market: PredictionMarket,
  params: {
    userId: string;
    accountScope?: 'USER' | 'LP';
    action: OrderAction;
    orderKind: OrderKind;
    side: MarketSide;
    contracts: number;
    budgetKz?: number;
    limitPriceKz?: number;
    walletBalanceKz?: number;
    position?: MarketPosition;
    feeConfig?: FeeScheduleOverrides;
  }
): HybridOrderQuote {
  if (params.budgetKz !== undefined && params.action === 'BUY') {
    const budget = Math.floor(params.budgetKz);
    if (!Number.isFinite(budget) || budget < 2) {
      return quoteByExactContracts(market, { ...params, contracts: 0, budgetRequestedKz: budget });
    }
    if (typeof params.walletBalanceKz === 'number' && budget > params.walletBalanceKz) {
      return quoteByExactContracts(market, {
        ...params,
        contracts: Math.max(1, Math.floor(budget / Math.max(1, getSidePriceKz(market, params.side)))),
        budgetRequestedKz: budget,
      });
    }

    // Binary search max integer contracts fitting inside `budget` (base + 1% fee)
    const maxPossible = Math.min(budget, 5000);
    let lo = 1;
    let hi = maxPossible;
    let bestQuote: HybridOrderQuote | null = null;

    while (lo <= hi) {
      const mid = Math.floor((lo + hi) / 2);
      const q = quoteByExactContracts(market, {
        ...params,
        contracts: mid,
        budgetRequestedKz: budget,
      });
      if (q.isAllowed && q.baseAmountKz + q.feeKz <= budget) {
        bestQuote = q;
        lo = mid + 1;
      } else {
        hi = mid - 1;
      }
    }

    if (bestQuote) {
      return bestQuote;
    }

    return quoteByExactContracts(market, {
      ...params,
      contracts: 1,
      budgetRequestedKz: budget,
    });
  }

  return quoteByExactContracts(market, params);
}

/**
 * Applies a previously quoted trade against market pools, escrow pairs, and CLOB order book.
 */
export function applyHybridOrderToMarket(
  market: PredictionMarket,
  params: {
    userId: string;
    userName: string;
    accountScope?: 'USER' | 'LP';
    action: OrderAction;
    orderKind: OrderKind;
    side: MarketSide;
    contracts: number;
    budgetKz?: number;
    limitPriceKz?: number;
    walletBalanceKz?: number;
    position?: MarketPosition;
    feeConfig?: FeeScheduleOverrides;
  }
): {
  updatedMarket: PredictionMarket;
  quote: HybridOrderQuote;
  restingOrder: ClobOrder | null;
  orderId: string;
  tradeId: string | null;
} {
  const quote = quoteHybridOrder(market, params);
  const now = Date.now();
  const orderId = `ORD-${now}-${Math.floor(Math.random() * 900 + 100)}`;

  if (!quote.isAllowed) {
    return { updatedMarket: market, quote, restingOrder: null, orderId, tradeId: null };
  }

  const fillByOrderId = new Map(quote.fills.map((f) => [f.orderId, f]));

  let updatedBook = market.orderBook
    .map((o) => {
      const fill = fillByOrderId.get(o.id);
      if (!fill) return o;
      return {
        ...o,
        remainingQty: o.remainingQty - fill.contracts,
        reservedKz: Math.max(0, o.reservedKz - fill.makerReservedReleasedKz),
      };
    })
    .filter((o) => o.remainingQty > 0);

  let restingOrder: ClobOrder | null = null;
  if (quote.restingContracts > 0) {
    const reserveKz =
      params.action === 'BUY' ? quote.restingValueKz + quote.restingFeeKz : 0;
    restingOrder = {
      id: orderId,
      marketId: market.id,
      userId: params.userId,
      userName: params.userName,
      accountScope: params.accountScope ?? 'USER',
      side: params.side,
      action: params.action,
      priceKz: quote.limitPriceKz,
      quantity: quote.restingContracts,
      remainingQty: quote.restingContracts,
      reservedKz: reserveKz,
      createdAt: now,
    };
    updatedBook = [restingOrder, ...updatedBook];
  }

  // Track exact activePairs, marketEscrowKz, poolSharesA, poolSharesB, poolCashKz
  let activePairs = market.activePairs;
  let marketEscrowKz = market.marketEscrowKz;
  let poolSharesA = market.poolSharesA;
  let poolSharesB = market.poolSharesB;
  let poolCashKz = market.poolCashKz;

  // Apply CLOB cross-side mints or merges to activePairs & marketEscrowKz
  for (const fill of quote.fills) {
    if (fill.matchType === 'CROSS_MINT') {
      activePairs += fill.contracts;
      marketEscrowKz += fill.contracts * CONTRACT_PAYOUT_KZ;
    } else if (fill.matchType === 'CROSS_MERGE') {
      activePairs = Math.max(0, activePairs - fill.contracts);
      marketEscrowKz = activePairs * CONTRACT_PAYOUT_KZ;
    }
  }

  let newQA = market.lmsrQ_A;
  let newQB = market.lmsrQ_B;
  if (quote.lmsrContracts > 0) {
    // Recompute exact LMSR end state using quote.probAAfter directly (single source of truth)
    // and ensure pool accounting stays exact
    const clampedAfter = Math.min(0.99, Math.max(0.01, quote.probAAfter));
    newQA = Number(
      (Math.max(10, market.lmsrB) * Math.log(clampedAfter / (1 - clampedAfter))).toFixed(4)
    );
    newQB = 0;

    if (params.action === 'BUY') {
      const poolAvail = params.side === 'A' ? poolSharesA : poolSharesB;
      const fromPool = Math.min(quote.lmsrContracts, poolAvail);
      const extraMint = quote.lmsrContracts - fromPool;

      if (params.side === 'A') {
        poolSharesA -= fromPool;
        poolSharesB += extraMint;
      } else {
        poolSharesB -= fromPool;
        poolSharesA += extraMint;
      }

      activePairs += extraMint;
      marketEscrowKz = activePairs * CONTRACT_PAYOUT_KZ;
      poolCashKz = Math.max(0, poolCashKz + quote.lmsrValueKz - extraMint * CONTRACT_PAYOUT_KZ);
    } else {
      if (params.side === 'A') {
        poolSharesA += quote.lmsrContracts;
      } else {
        poolSharesB += quote.lmsrContracts;
      }

      if (poolCashKz >= quote.lmsrValueKz) {
        poolCashKz -= quote.lmsrValueKz;
      } else {
        const deficit = quote.lmsrValueKz - poolCashKz;
        const mergeable = Math.min(poolSharesA, poolSharesB);
        const pairsToBurn = Math.min(mergeable, Math.ceil(deficit / CONTRACT_PAYOUT_KZ));
        poolSharesA -= pairsToBurn;
        poolSharesB -= pairsToBurn;
        activePairs = Math.max(0, activePairs - pairsToBurn);
        marketEscrowKz = activePairs * CONTRACT_PAYOUT_KZ;
        poolCashKz = Math.max(0, poolCashKz + pairsToBurn * CONTRACT_PAYOUT_KZ - quote.lmsrValueKz);
      }
    }
  } else if (quote.clobContracts > 0 && Math.abs(quote.probAAfter - quote.probABefore) >= 0.0001) {
    // Synchronize AMM curve directly with the CLOB post-execution reference probability
    const clampedP = Math.min(0.99, Math.max(0.01, quote.probAAfter));
    newQA = Number((Math.max(10, market.lmsrB) * Math.log(clampedP / (1 - clampedP))).toFixed(4));
    newQB = 0;
  }

  const executedContracts = quote.clobContracts + quote.lmsrContracts;
  const executedBaseKz = quote.clobValueKz + quote.lmsrValueKz;
  const tradeId = executedContracts > 0 ? `TRD-${now}-${Math.floor(Math.random() * 900 + 100)}` : null;

  const newTrades =
    tradeId && executedContracts > 0
      ? [
          {
            id: tradeId,
            orderId,
            escrowId: market.escrowId,
            marketId: market.id,
            userId: params.userId,
            userName: params.userName,
            accountScope: params.accountScope ?? 'USER',
            side: params.side,
            action: params.action,
            contracts: executedContracts,
            avgPriceKz: quote.avgPriceKz,
            grossKz: executedBaseKz,
            feeKz: quote.executedFeeKz,
            changeRefundedKz: quote.changeRefundedKz,
            netKz:
              params.action === 'BUY'
                ? executedBaseKz + quote.executedFeeKz
                : executedBaseKz - quote.executedFeeKz,
            engine:
              quote.clobContracts > 0 && quote.lmsrContracts > 0
                ? ('CLOB+LMSR' as const)
                : quote.clobContracts > 0
                  ? ('CLOB' as const)
                  : ('LMSR' as const),
            clobContracts: quote.clobContracts,
            lmsrContracts: quote.lmsrContracts,
            probAAfter: quote.probAAfter,
            timestamp: now,
          },
          ...market.trades,
        ]
      : market.trades;

  const totalLiquidityKz = Math.max(marketEscrowKz, marketEscrowKz + poolCashKz);
  const newPoolA = Math.max(1000, Math.round(totalLiquidityKz * (1 - quote.probAAfter)));
  const newPoolB = Math.max(1000, Math.round(totalLiquidityKz * quote.probAAfter));

  const nextMarketBase: PredictionMarket = {
    ...market,
    version: (market.version ?? 1) + 1,
    activePairs,
    marketEscrowKz,
    poolSharesA,
    poolSharesB,
    poolCashKz,
    lmsrQ_A: newQA,
    lmsrQ_B: newQB,
    poolA: newPoolA,
    poolB: newPoolB,
    totalLiquidityKz,
    totalVolumeKz: market.totalVolumeKz + executedBaseKz,
    history:
      executedContracts > 0
        ? [...market.history, { timestamp: now, probA: quote.probAAfter }]
        : market.history,
    orderBook: updatedBook,
    trades: newTrades,
  };

  const updatedMarket: PredictionMarket = {
    ...nextMarketBase,
    officialPricing: computeOfficialMarketPricing(nextMarketBase, now),
  };

  return { updatedMarket, quote, restingOrder, orderId, tradeId };
}
