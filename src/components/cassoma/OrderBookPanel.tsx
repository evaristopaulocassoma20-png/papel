import React, { useMemo, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { MarketSide, OrderAction, PredictionMarket } from '../../types/blochen';
import { buildAggregatedBookForSide, cn } from '../../domain/marketViewHelpers';
import { formatKz } from '../../domain/ammEngine';

type BookViewMode = 'BOTH' | 'A' | 'B';

const SideOrderBookColumn: React.FC<{
  market: PredictionMarket;
  targetSide: MarketSide;
  onSelectOrder?: (sel: { side: MarketSide; action: OrderAction; priceKz: number }) => void;
  compact?: boolean;
}> = ({ market, targetSide, onSelectOrder, compact = false }) => {
  const isSideA = targetSide === 'A';
  const sideLabel = isSideA ? market.optionALabel || 'SIM' : market.optionBLabel || 'NÃO';

  const book = useMemo(
    () => buildAggregatedBookForSide(market, targetSide),
    [market, targetSide]
  );

  const maxAskSize = useMemo(
    () => Math.max(1, ...book.asks.map((a) => a.size)),
    [book.asks]
  );
  const maxBidSize = useMemo(
    () => Math.max(1, ...book.bids.map((b) => b.size)),
    [book.bids]
  );

  return (
    <div className="min-w-0 flex-1">
      {compact && (
        <div
          className={cn(
            'px-4 py-2 border-b border-market-border/60 flex items-center justify-between text-xs font-bold',
            isSideA ? 'bg-market-green/5 text-market-green' : 'bg-market-red/5 text-market-red'
          )}
        >
          <span>Livro {sideLabel}</span>
          <span className="text-white tabular-nums">{formatKz(book.displayPriceKz)}</span>
        </div>
      )}

      {/* Table Header */}
      <div className="px-4 py-2 grid grid-cols-4 text-[11px] font-medium text-market-text-muted border-b border-market-border/60 bg-market-bg/40">
        <div>{sideLabel}</div>
        <div className="text-right">Preço</div>
        <div className="text-right">Quotas</div>
        <div className="text-right">Total</div>
      </div>

      {/* Asks (Sellers) */}
      <div className="space-y-[1px]">
        {book.asks.length > 0 ? (
          book.asks.map((ask, i) => {
            const barWidth = Math.max(4, Math.min(100, (ask.size / maxAskSize) * 100));
            return (
              <button
                type="button"
                key={`ask-${targetSide}-${ask.priceKz}-${i}`}
                onClick={() =>
                  onSelectOrder?.({ side: targetSide, action: 'BUY', priceKz: ask.priceKz })
                }
                title={`Clique para comprar ${sideLabel} a ${formatKz(ask.priceKz)}`}
                className="w-full text-left relative group cursor-pointer hover:bg-white/5 transition-colors block"
              >
                <div
                  className="absolute right-0 top-0 bottom-0 bg-market-red/10 transition-all duration-300"
                  style={{ width: `${barWidth}%` }}
                />
                <div className="relative px-4 py-2 grid grid-cols-4 items-center text-[11px] font-bold">
                  <div className="flex items-center gap-1">
                    {i === book.asks.length - 1 && (
                      <span className="bg-market-red/20 border border-market-red/40 text-market-red text-[8px] px-1 py-0.5 rounded font-black uppercase">
                        Venda
                      </span>
                    )}
                    {ask.isCross && (
                      <span className="bg-sky-500/20 border border-sky-500/30 text-sky-400 text-[8px] px-1 py-0.5 rounded font-black uppercase">
                        PAR
                      </span>
                    )}
                  </div>
                  <div className="text-right text-market-red text-xs font-black tabular-nums">
                    {formatKz(ask.priceKz)}
                  </div>
                  <div className="text-right text-white font-mono tabular-nums">
                    {ask.size.toLocaleString('pt-AO')}
                  </div>
                  <div className="text-right text-white font-mono tabular-nums">
                    {formatKz(ask.totalKz)}
                  </div>
                </div>
              </button>
            );
          })
        ) : (
          <div className="px-4 py-3 text-center text-[10px] text-market-text-muted font-bold uppercase tracking-wider">
            Sem Vendas CLOB (LMSR Ativo)
          </div>
        )}
      </div>

      {/* Spread Info */}
      <div className="px-4 py-2 flex items-center justify-between gap-2 border-y border-market-border/30 bg-white/[0.02] text-[10px] font-mono tabular-nums text-market-text-muted">
        <span>
          Últ: <strong className="text-white">{formatKz(book.displayPriceKz)}</strong>
        </span>
        <span>
          Spread:{' '}
          <strong className="text-white">
            {book.spreadKz !== null ? formatKz(book.spreadKz) : '—'}
          </strong>
        </span>
        <span>
          Mid:{' '}
          <strong className="text-white">
            {book.midpointKz !== null ? formatKz(book.midpointKz) : '—'}
          </strong>
        </span>
      </div>

      {/* Bids (Buyers) */}
      <div className="space-y-[1px]">
        {book.bids.length > 0 ? (
          book.bids.map((bid, i) => {
            const barWidth = Math.max(4, Math.min(100, (bid.size / maxBidSize) * 100));
            return (
              <button
                type="button"
                key={`bid-${targetSide}-${bid.priceKz}-${i}`}
                onClick={() =>
                  onSelectOrder?.({ side: targetSide, action: 'SELL', priceKz: bid.priceKz })
                }
                title={`Clique para vender ${sideLabel} a ${formatKz(bid.priceKz)}`}
                className="w-full text-left relative group cursor-pointer hover:bg-white/5 transition-colors block"
              >
                <div
                  className="absolute left-0 top-0 bottom-0 bg-market-green/10 transition-all duration-300"
                  style={{ width: `${barWidth}%` }}
                />
                <div className="relative px-4 py-2 grid grid-cols-4 items-center text-[11px] font-bold">
                  <div className="flex items-center gap-1">
                    {i === 0 && (
                      <span className="bg-market-green/20 border border-market-green/40 text-market-green text-[8px] px-1 py-0.5 rounded font-black uppercase">
                        Compra
                      </span>
                    )}
                    {bid.isCross && (
                      <span className="bg-sky-500/20 border border-sky-500/30 text-sky-400 text-[8px] px-1 py-0.5 rounded font-black uppercase">
                        PAR
                      </span>
                    )}
                  </div>
                  <div className="text-right text-market-green text-xs font-black tabular-nums">
                    {formatKz(bid.priceKz)}
                  </div>
                  <div className="text-right text-white font-mono tabular-nums">
                    {bid.size.toLocaleString('pt-AO')}
                  </div>
                  <div className="text-right text-white font-mono tabular-nums">
                    {formatKz(bid.totalKz)}
                  </div>
                </div>
              </button>
            );
          })
        ) : (
          <div className="px-4 py-3 text-center text-[10px] text-market-text-muted font-bold uppercase tracking-wider">
            Sem Compras CLOB
          </div>
        )}
      </div>
    </div>
  );
};

export const OrderBookPanel: React.FC<{
  market: PredictionMarket;
  side: MarketSide;
  onSideChange: (s: MarketSide) => void;
  currentUserId: string;
  onCancelOrder: (marketId: string, orderId: string) => Promise<void>;
  onSelectOrder?: (sel: { side: MarketSide; action: OrderAction; priceKz: number }) => void;
}> = ({
  market,
  onSideChange,
  currentUserId,
  onCancelOrder,
  onSelectOrder,
}) => {
  const [viewMode, setViewMode] = useState<BookViewMode>('BOTH');
  const [cancellingId, setCancellingId] = useState<string | null>(null);

  const myOrders = useMemo(
    () =>
      market.orderBook.filter(
        (o) => o.userId === currentUserId && o.remainingQty > 0
      ),
    [market.orderBook, currentUserId]
  );

  const handleCancel = async (orderId: string) => {
    setCancellingId(orderId);
    try {
      await onCancelOrder(market.id, orderId);
    } finally {
      setCancellingId(null);
    }
  };

  return (
    <div dir="ltr" className="market-card overflow-hidden bg-market-card border-market-border">
      {/* Tabs & Real-time Status */}
      <div className="px-5 py-3.5 border-b border-market-border flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-row items-center gap-4">
          <button
            type="button"
            onClick={() => setViewMode('BOTH')}
            className={cn(
              'text-sm font-semibold pb-1 border-b-2 transition-colors',
              viewMode === 'BOTH'
                ? 'border-white text-white'
                : 'border-transparent text-market-text-muted hover:text-white'
            )}
          >
            Ambos ({market.optionALabel} & {market.optionBLabel})
          </button>
          <button
            type="button"
            onClick={() => {
              setViewMode('A');
              onSideChange('A');
            }}
            className={cn(
              'text-sm font-semibold pb-1 border-b-2 transition-colors',
              viewMode === 'A'
                ? 'border-market-green text-market-green'
                : 'border-transparent text-market-text-muted hover:text-white'
            )}
          >
            Livro {market.optionALabel || 'Sim'}
          </button>
          <button
            type="button"
            onClick={() => {
              setViewMode('B');
              onSideChange('B');
            }}
            className={cn(
              'text-sm font-semibold pb-1 border-b-2 transition-colors',
              viewMode === 'B'
                ? 'border-market-red text-market-red'
                : 'border-transparent text-market-text-muted hover:text-white'
            )}
          >
            Livro {market.optionBLabel || 'Não'}
          </button>
        </div>
        <div className="flex items-center gap-2">
          <span className="inline-flex items-center gap-1.5 text-xs text-market-text-muted tabular-nums">
            <RefreshCw className="w-3 h-3 text-market-green" />
            CLOB + LMSR · v{market.version}
          </span>
        </div>
      </div>

      {/* Book Body */}
      {viewMode === 'BOTH' ? (
        <div className="grid grid-cols-1 md:grid-cols-2 divide-y md:divide-y-0 md:divide-x divide-market-border">
          <SideOrderBookColumn
            market={market}
            targetSide="A"
            onSelectOrder={onSelectOrder}
            compact
          />
          <SideOrderBookColumn
            market={market}
            targetSide="B"
            onSelectOrder={onSelectOrder}
            compact
          />
        </div>
      ) : (
        <SideOrderBookColumn
          market={market}
          targetSide={viewMode}
          onSelectOrder={onSelectOrder}
        />
      )}

      {/* User Active CLOB Orders */}
      {myOrders.length > 0 && (
        <div className="border-t border-market-border/50 px-5 py-3 bg-white/[0.015] space-y-2">
          <div className="text-[9px] font-black uppercase tracking-widest text-market-text-muted">
            As Suas Ordens Abertas no CLOB ({myOrders.length})
          </div>
          <div className="space-y-1.5">
            {myOrders.map((ord) => (
              <div
                key={ord.id}
                className="flex items-center justify-between text-[10px] bg-black/30 border border-market-border/40 rounded-lg px-3 py-2"
              >
                <div className="flex items-center gap-2 font-mono">
                  <span
                    className={cn(
                      'font-black uppercase',
                      ord.action === 'BUY' ? 'text-market-green' : 'text-market-red'
                    )}
                  >
                    {ord.action === 'BUY' ? 'COMPRA' : 'VENDA'}{' '}
                    {ord.side === 'A' ? market.optionALabel : market.optionBLabel}
                  </span>
                  <span className="text-white tabular-nums">
                    {ord.remainingQty}/{ord.quantity} @ {formatKz(ord.priceKz)}
                  </span>
                  <span className="text-market-text-muted">
                    ({ord.remainingQty < ord.quantity ? 'Parcial' : 'Aberta'})
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => handleCancel(ord.id)}
                  disabled={cancellingId === ord.id}
                  className="px-2.5 py-1 bg-market-red/20 hover:bg-market-red/30 text-market-red rounded font-black uppercase text-[9px] transition-colors disabled:opacity-50"
                >
                  {cancellingId === ord.id ? '...' : 'Cancelar'}
                </button>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
