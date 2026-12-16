import type { AppState, MarketRealtimeEvent, PredictionMarket } from '../types/blochen.ts';

/**
 * Applies an incoming MarketRealtimeEvent monotonically using market.version.
 * Out-of-order or duplicate events (event.version <= currentMarket.version) are ignored
 * so delayed network packets can never roll back newer prices or order books.
 */
export function applyRealtimeMarketEvent(
  prevState: AppState,
  event: MarketRealtimeEvent
): AppState {
  if (!event || typeof event.version !== 'number') {
    return prevState;
  }

  if (event.type === 'state:reset') {
    return prevState;
  }

  if (event.type === 'market:created' && event.market) {
    const incoming = event.market;
    const exists = prevState.markets.find((m) => m.id === incoming.id);
    if (exists) {
      if (event.version <= (exists.version ?? 0)) {
        return prevState;
      }
      return {
        ...prevState,
        markets: prevState.markets.map((m) => (m.id === incoming.id ? incoming : m)),
        risk: event.risk ?? prevState.risk,
      };
    }
    return {
      ...prevState,
      markets: [incoming, ...prevState.markets],
      risk: event.risk ?? prevState.risk,
    };
  }

  if (event.type === 'market:updated' && event.market) {
    const incoming: PredictionMarket = event.market;
    const existing = prevState.markets.find((m) => m.id === incoming.id);

    // Reject stale / out-of-order versions
    if (existing && event.version <= (existing.version ?? 0)) {
      return prevState;
    }

    const updatedMarkets = existing
      ? prevState.markets.map((m) => (m.id === incoming.id ? incoming : m))
      : [incoming, ...prevState.markets];

    return {
      ...prevState,
      markets: updatedMarkets,
      risk: event.risk ?? prevState.risk,
    };
  }

  return prevState;
}
