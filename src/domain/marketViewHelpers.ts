import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';
import {
  MarketLifecycleStatus,
  MarketSide,
  PaymentMethod,
  PredictionMarket,
  UserRole,
} from '../types/blochen';
import {
  computeOfficialMarketPricing,
  CONTRACT_PAYOUT_KZ,
  getProbA,
} from './ammEngine';

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export const CASSOMA_CATEGORIES = [
  'Todos',
  'Em Alta',
  'Angola',
  'Economia',
  'Finanças',
  'Política',
  'Crypto',
  'Desporto',
  'Tech',
];

export const PAYMENT_METHOD_OPTIONS: Array<{
  id: PaymentMethod;
  label: string;
  placeholder: string;
  hint: string;
}> = [
  {
    id: PaymentMethod.MULTICAIXA_EXPRESS,
    label: 'Multicaixa Express',
    placeholder: '923 000 000',
    hint: 'Pagamento instantâneo por número MCX Express',
  },
  {
    id: PaymentMethod.REFERENCIA_MULTICAIXA,
    label: 'Referência Multicaixa',
    placeholder: '923 000 000',
    hint: 'Referência de pagamento ATM / Internet Banking',
  },
  {
    id: PaymentMethod.TRANSFERENCIA_IBAN,
    label: 'Transferência Bancária (IBAN)',
    placeholder: 'AO06 0040 0000 ...',
    hint: 'Liquidação bancária angolana via IBAN',
  },
  {
    id: PaymentMethod.UNITEL_MONEY,
    label: 'Unitel Money',
    placeholder: '923 000 000',
    hint: 'Carteira móvel Unitel Money',
  },
  {
    id: PaymentMethod.AFRIMONEY,
    label: 'Afrimoney',
    placeholder: '955 000 000',
    hint: 'Carteira móvel Afrimoney',
  },
  {
    id: PaymentMethod.KWIK,
    label: 'Kwik',
    placeholder: '9XX 000 000 ou IBAN',
    hint: 'Transferência instantânea interbancária Kwik',
  },
  {
    id: PaymentMethod.PAYPAY,
    label: 'PayPay',
    placeholder: '923 000 000',
    hint: 'Pagamento digital PayPay AO',
  },
];

export const ROLE_LABELS: Record<UserRole, string> = {
  [UserRole.USER]: 'Utilizador (Trader)',
  [UserRole.OPERATIONAL_ADMIN]: 'Admin Operacional',
  [UserRole.FINANCE_VERIFIER]: 'Verificador Financeiro',
  [UserRole.MARKET_MANAGER]: 'Gestor de Mercados',
  [UserRole.RISK_MANAGER]: 'Gestor de Risco',
  [UserRole.MASTER_ADMIN]: 'Master Admin',
};

export const MARKET_STATUS_LABELS: Record<MarketLifecycleStatus, string> = {
  DRAFT: 'Rascunho',
  PENDING_APPROVAL: 'Aguarda Aprovação',
  OPEN: 'Aberto',
  PAUSED: 'Pausado',
  CLOSED: 'Encerrado',
  RESOLUTION_PENDING: 'Resolução Pendente',
  DISPUTED: 'Contestado',
  RESOLVED: 'Resolvido',
  RESOLVING: 'A Liquidar',
  SETTLED: 'Liquidado',
  CANCELLED: 'Anulado',
};

export function isAdminRole(role: UserRole): boolean {
  return role !== UserRole.USER;
}

export function inferMarketCategory(market: PredictionMarket): string {
  if (market.category && market.category.trim().length > 0) {
    return market.category.trim();
  }
  const q = `${market.id} ${market.question}`.toLowerCase();
  if (q.includes('eleiç') || q.includes('unita') || q.includes('mpla') || q.includes('polít')) {
    return 'Política';
  }
  if (q.includes('juro') || q.includes('pib') || q.includes('inflaç') || q.includes('econom')) {
    return 'Economia';
  }
  if (q.includes('kwanza') || q.includes('usd') || q.includes('dólar') || q.includes('bna') || q.includes('brent')) {
    return 'Finanças';
  }
  if (q.includes('bitcoin') || q.includes('btc') || q.includes('crypto') || q.includes('cripto')) {
    return 'Crypto';
  }
  if (q.includes('girabola') || q.includes('petro') || q.includes('futebol') || q.includes('desport')) {
    return 'Desporto';
  }
  if (q.includes('ia ') || q.includes('tech') || q.includes('tecnolog')) {
    return 'Tech';
  }
  return 'Angola';
}

export function getMarketTags(market: PredictionMarket): string[] {
  const cat = inferMarketCategory(market);
  const tags = new Set<string>([cat]);
  const q = market.question.toLowerCase();
  if (q.includes('angola') || q.includes('bna') || q.includes('kwanza') || q.includes('luanda')) {
    tags.add('Angola');
  }
  if (cat === 'Economia' || cat === 'Finanças') {
    tags.add('Finanças');
  }
  if (market.totalVolumeKz >= 300000) {
    tags.add('Em Alta');
  }
  return Array.from(tags);
}

export function getMarketOfficialProbA(market: PredictionMarket): number {
  return market.officialPricing?.probA ?? getProbA(market);
}

export interface BookLevelRow {
  priceKz: number;
  size: number;
  totalKz: number;
  orderCount: number;
  isCross: boolean;
}

export interface AggregatedSideBook {
  asks: BookLevelRow[];
  bids: BookLevelRow[];
  bestAskKz: number | null;
  bestBidKz: number | null;
  spreadKz: number | null;
  midpointKz: number | null;
  lastTradeKz: number | null;
  displayPriceKz: number;
}

export function buildAggregatedBookForSide(
  market: PredictionMarket,
  side: MarketSide
): AggregatedSideBook {
  const oppositeSide: MarketSide = side === 'A' ? 'B' : 'A';
  const askMap = new Map<number, BookLevelRow>();
  const bidMap = new Map<number, BookLevelRow>();

  for (const ord of market.orderBook) {
    if (ord.remainingQty <= 0) continue;

    // 1. Same-side orders
    if (ord.side === side) {
      const targetMap = ord.action === 'SELL' ? askMap : bidMap;
      const existing = targetMap.get(ord.priceKz);
      if (existing) {
        existing.size += ord.remainingQty;
        existing.totalKz += ord.remainingQty * ord.priceKz;
        existing.orderCount += 1;
      } else {
        targetMap.set(ord.priceKz, {
          priceKz: ord.priceKz,
          size: ord.remainingQty,
          totalKz: ord.remainingQty * ord.priceKz,
          orderCount: 1,
          isCross: false,
        });
      }
      continue;
    }

    // 2. Cross-side complementary orders (pair mint/merge symmetry at 100 - priceKz)
    if (ord.side === oppositeSide) {
      const compPrice = CONTRACT_PAYOUT_KZ - ord.priceKz;
      if (compPrice < 1 || compPrice > 99) continue;
      // Opposite BUY rests as synthetic SELL on `side`; opposite SELL rests as synthetic BUY on `side`
      const targetMap = ord.action === 'BUY' ? askMap : bidMap;
      const existing = targetMap.get(compPrice);
      if (existing) {
        existing.size += ord.remainingQty;
        existing.totalKz += ord.remainingQty * compPrice;
        existing.orderCount += 1;
        existing.isCross = true;
      } else {
        targetMap.set(compPrice, {
          priceKz: compPrice,
          size: ord.remainingQty,
          totalKz: ord.remainingQty * compPrice,
          orderCount: 1,
          isCross: true,
        });
      }
    }
  }

  // Sort Asks descending (highest at top, lowest/best ask right above Spread row)
  const asks = Array.from(askMap.values()).sort((a, b) => b.priceKz - a.priceKz);
  // Sort Bids descending (highest/best bid right below Spread row)
  const bids = Array.from(bidMap.values()).sort((a, b) => b.priceKz - a.priceKz);

  const bestAskKz = asks.length > 0 ? asks[asks.length - 1].priceKz : null;
  const bestBidKz = bids.length > 0 ? bids[0].priceKz : null;
  const spreadKz =
    bestAskKz !== null && bestBidKz !== null ? Math.max(0, bestAskKz - bestBidKz) : null;
  const midpointKz =
    bestAskKz !== null && bestBidKz !== null ? Math.round((bestAskKz + bestBidKz) / 2) : null;

  const pricing = market.officialPricing ?? computeOfficialMarketPricing(market);
  const metrics = side === 'A' ? pricing.sideA : pricing.sideB;
  const displayPriceKz =
    metrics.lastTradeKz ?? midpointKz ?? (side === 'A' ? pricing.priceAKz : pricing.priceBKz);

  return {
    asks,
    bids,
    bestAskKz,
    bestBidKz,
    spreadKz,
    midpointKz,
    lastTradeKz: metrics.lastTradeKz,
    displayPriceKz,
  };
}

export type ChartTimeRange = '1H' | '6H' | '1D' | '1W' | '1M' | 'TUDO';

export interface ChartDataPoint {
  timestamp: number;
  label: string;
  probA: number;
  probB: number;
  pctA: number;
  pctB: number;
  priceAKz: number;
  priceBKz: number;
}

export interface CandleDataPoint {
  timestamp: number;
  label: string;
  fullRange: [number, number];
  // SIM (Side A) OHLC in Kz (1..99)
  open: number;
  high: number;
  low: number;
  close: number;
  isUp: boolean;
  // NÃO (Side B = 100 - Side A) OHLC in Kz (1..99)
  openB: number;
  highB: number;
  lowB: number;
  closeB: number;
  isUpB: boolean;
  tradesCount: number;
}

function clampKzPrice(val: number): number {
  return Math.min(99, Math.max(1, Math.round(val)));
}

function formatBucketLabel(ts: number, timeRange: ChartTimeRange): string {
  const d = new Date(ts);
  if (timeRange === '1H' || timeRange === '6H' || timeRange === '1D') {
    return d.toLocaleTimeString('pt-AO', { hour: '2-digit', minute: '2-digit' });
  }
  if (timeRange === '1W') {
    return `${d.toLocaleDateString('pt-AO', { day: '2-digit', month: 'short' })} ${d.toLocaleTimeString('pt-AO', { hour: '2-digit', minute: '2-digit' })}`;
  }
  return d.toLocaleDateString('pt-AO', { day: '2-digit', month: 'short' });
}

export function buildMarketChartData(
  market: PredictionMarket,
  _side: MarketSide,
  timeRange: ChartTimeRange
): { linePoints: ChartDataPoint[]; candles: CandleDataPoint[] } {
  const now = Date.now();
  const minute = 60 * 1000;
  const hour = 60 * minute;
  const day = 24 * hour;

  // Collect all chronological price observations (history + real executed trades + current live price)
  const observations: Array<{ timestamp: number; probA: number; priceAKz: number; isTrade?: boolean }> = [];

  for (const pt of market.history || []) {
    const pA = Math.min(0.99, Math.max(0.01, pt.probA));
    observations.push({
      timestamp: pt.timestamp,
      probA: pA,
      priceAKz: clampKzPrice(pA * CONTRACT_PAYOUT_KZ),
    });
  }

  for (const tr of market.trades || []) {
    const pA = Math.min(0.99, Math.max(0.01, tr.probAAfter));
    const tradePriceA =
      tr.side === 'A'
        ? clampKzPrice(tr.avgPriceKz)
        : clampKzPrice(CONTRACT_PAYOUT_KZ - tr.avgPriceKz);
    observations.push({
      timestamp: tr.timestamp,
      probA: pA,
      priceAKz: tradePriceA,
      isTrade: true,
    });
  }

  const liveProbA = Math.min(0.99, Math.max(0.01, getMarketOfficialProbA(market)));
  const livePriceAKz = clampKzPrice(
    market.officialPricing?.priceAKz ?? liveProbA * CONTRACT_PAYOUT_KZ
  );
  observations.push({
    timestamp: now,
    probA: liveProbA,
    priceAKz: livePriceAKz,
  });

  observations.sort((a, b) => a.timestamp - b.timestamp);

  // Determine window span & candle count per timeframe
  const configByRange: Record<ChartTimeRange, { spanMs: number; bucketCount: number }> = {
    '1H': { spanMs: 1 * hour, bucketCount: 12 }, // 5m candles
    '6H': { spanMs: 6 * hour, bucketCount: 12 }, // 30m candles
    '1D': { spanMs: 24 * hour, bucketCount: 24 }, // 1h candles
    '1W': { spanMs: 7 * day, bucketCount: 14 }, // 12h candles
    '1M': { spanMs: 30 * day, bucketCount: 15 }, // 2d candles
    TUDO: { spanMs: 0, bucketCount: 16 },
  };

  const cfg = configByRange[timeRange];
  const earliestObsTs = observations[0]?.timestamp ?? now - 7 * day;
  const windowStart =
    timeRange === 'TUDO'
      ? Math.min(earliestObsTs, now - 6 * hour)
      : now - cfg.spanMs;
  const effectiveSpan = Math.max(cfg.bucketCount * minute, now - windowStart);
  const bucketMs = effectiveSpan / cfg.bucketCount;

  // Baseline price at windowStart (last known price <= windowStart, else first observation)
  let runningProbA = observations[0]?.probA ?? liveProbA;
  let runningPriceA = observations[0]?.priceAKz ?? livePriceAKz;
  for (const obs of observations) {
    if (obs.timestamp <= windowStart) {
      runningProbA = obs.probA;
      runningPriceA = obs.priceAKz;
    } else {
      break;
    }
  }

  // Build continuous OHLC candles across the entire timeframe
  const candles: CandleDataPoint[] = [];
  for (let i = 0; i < cfg.bucketCount; i++) {
    const bStart = windowStart + i * bucketMs;
    const bEnd = i === cfg.bucketCount - 1 ? now + 1 : windowStart + (i + 1) * bucketMs;

    const bucketObs = observations.filter(
      (o) => o.timestamp >= bStart && o.timestamp < bEnd
    );

    const open = runningPriceA;
    let high = open;
    let low = open;
    let close = open;

    if (bucketObs.length > 0) {
      for (const obs of bucketObs) {
        const impliedA = clampKzPrice(obs.probA * CONTRACT_PAYOUT_KZ);
        high = Math.max(high, obs.priceAKz, impliedA);
        low = Math.min(low, obs.priceAKz, impliedA);
        close = impliedA;
        runningProbA = obs.probA;
      }
    }

    // Final active candle always reflects the exact live market close
    if (i === cfg.bucketCount - 1) {
      close = livePriceAKz;
      high = Math.max(high, close);
      low = Math.min(low, close);
    }

    runningPriceA = close;

    const openB = clampKzPrice(CONTRACT_PAYOUT_KZ - open);
    const closeB = clampKzPrice(CONTRACT_PAYOUT_KZ - close);
    const highB = clampKzPrice(CONTRACT_PAYOUT_KZ - low);
    const lowB = clampKzPrice(CONTRACT_PAYOUT_KZ - high);

    candles.push({
      timestamp: Math.round(bStart),
      label: formatBucketLabel(i === cfg.bucketCount - 1 ? now : bStart, timeRange),
      fullRange: [0, 100],
      open,
      high,
      low,
      close,
      isUp: close >= open,
      openB,
      highB,
      lowB,
      closeB,
      isUpB: closeB >= openB,
      tradesCount: bucketObs.filter((o) => o.isTrade).length,
    });
  }

  // Build dual-series LinePoints (always including both SIM and NÃO)
  const inWindowObs = observations.filter((o) => o.timestamp >= windowStart);
  const preWindowLast = observations.filter((o) => o.timestamp <= windowStart).slice(-1)[0];
  const combinedTimeline: Array<{ timestamp: number; probA: number }> = [
    {
      timestamp: windowStart,
      probA: preWindowLast?.probA ?? observations[0]?.probA ?? liveProbA,
    },
    ...inWindowObs.map((o) => ({ timestamp: o.timestamp, probA: o.probA })),
  ];

  // If sparse points in window, sample bucket closes so line is smooth across timeframe
  if (combinedTimeline.length < 6) {
    for (const c of candles) {
      combinedTimeline.push({
        timestamp: c.timestamp,
        probA: Math.min(0.99, Math.max(0.01, c.close / CONTRACT_PAYOUT_KZ)),
      });
    }
    combinedTimeline.sort((a, b) => a.timestamp - b.timestamp);
  }

  // Ensure exact final live point
  combinedTimeline.push({ timestamp: now, probA: liveProbA });

  const linePoints: ChartDataPoint[] = combinedTimeline.map((pt, idx) => {
    const pA = Math.min(0.99, Math.max(0.01, pt.probA));
    const pB = Math.min(0.99, Math.max(0.01, 1 - pA));
    const priceAKz = clampKzPrice(pA * CONTRACT_PAYOUT_KZ);
    const priceBKz = CONTRACT_PAYOUT_KZ - priceAKz;
    return {
      timestamp: pt.timestamp,
      label:
        idx === combinedTimeline.length - 1
          ? 'Agora'
          : formatBucketLabel(pt.timestamp, timeRange),
      probA: pA,
      probB: pB,
      pctA: Number((pA * 100).toFixed(1)),
      pctB: Number((pB * 100).toFixed(1)),
      priceAKz,
      priceBKz,
    };
  });

  return { linePoints, candles };
}

