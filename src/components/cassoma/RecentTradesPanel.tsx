import React, { useMemo, useState } from 'react';
import { PredictionMarket } from '../../types/blochen';
import { formatKz } from '../../domain/ammEngine';
import { cn } from '../../domain/marketViewHelpers';

export const RecentTradesPanel: React.FC<{ market: PredictionMarket }> = ({ market }) => {
  const [sideFilter, setSideFilter] = useState<'ALL' | 'A' | 'B'>('ALL');
  const trades = market.trades || [];

  const filteredTrades = useMemo(() => {
    if (sideFilter === 'ALL') return trades;
    return trades.filter((t) => t.side === sideFilter);
  }, [trades, sideFilter]);

  return (
    <div dir="ltr" className="market-card overflow-hidden">
      <div className="px-5 py-3.5 border-b border-market-border flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <h4 className="text-xs font-bold uppercase tracking-wider text-white">Negócios Recentes</h4>
          <span className="text-xs font-medium text-market-text-muted tabular-nums">
            {filteredTrades.length} registos
          </span>
        </div>

        <div className="flex items-center gap-1 bg-market-bg border border-market-border rounded-lg p-0.5 text-[11px]">
          <button
            type="button"
            onClick={() => setSideFilter('ALL')}
            className={cn(
              'px-2.5 py-1 rounded font-bold transition-colors',
              sideFilter === 'ALL' ? 'bg-market-card text-white' : 'text-market-text-muted hover:text-white'
            )}
          >
            Todos
          </button>
          <button
            type="button"
            onClick={() => setSideFilter('A')}
            className={cn(
              'px-2.5 py-1 rounded font-bold transition-colors',
              sideFilter === 'A'
                ? 'bg-market-green/20 text-market-green'
                : 'text-market-text-muted hover:text-white'
            )}
          >
            {market.optionALabel}
          </button>
          <button
            type="button"
            onClick={() => setSideFilter('B')}
            className={cn(
              'px-2.5 py-1 rounded font-bold transition-colors',
              sideFilter === 'B'
                ? 'bg-market-red/20 text-market-red'
                : 'text-market-text-muted hover:text-white'
            )}
          >
            {market.optionBLabel}
          </button>
        </div>
      </div>

      <div className="divide-y divide-market-border/40">
        <div className="px-5 py-2 grid grid-cols-5 text-[11px] font-semibold text-market-text-muted uppercase tracking-wider">
          <div>Lado / Opção</div>
          <div className="text-right">Valor (Kz)</div>
          <div className="text-right">Preço Unit.</div>
          <div className="text-right">Mercado Pós</div>
          <div className="text-right">Motor / Hora</div>
        </div>
        {filteredTrades.length > 0 ? (
          filteredTrades.slice(0, 35).map((trade) => {
            const isBuy = trade.action === 'BUY';
            const isSideA = trade.side === 'A';
            const pctA = Math.round(trade.probAAfter * 100);
            const pctB = 100 - pctA;
            const timeLabel = new Date(trade.timestamp).toLocaleTimeString('pt-AO', {
              hour: '2-digit',
              minute: '2-digit',
              second: '2-digit',
            });
            return (
              <div
                key={trade.id}
                className="px-5 py-2.5 grid grid-cols-5 items-center text-xs hover:bg-white/[0.02] transition-colors"
              >
                <div className="flex items-center gap-1.5 min-w-0">
                  <span
                    className={cn(
                      'font-semibold',
                      isBuy ? 'text-market-green' : 'text-market-red'
                    )}
                  >
                    {isBuy ? 'Compra' : 'Venda'}
                  </span>
                  <span
                    className={cn(
                      'text-[10px] font-bold px-1.5 py-0.5 rounded truncate',
                      isSideA
                        ? 'bg-market-green/10 text-market-green'
                        : 'bg-market-red/10 text-market-red'
                    )}
                  >
                    {isSideA ? market.optionALabel : market.optionBLabel}
                  </span>
                </div>
                <div className="text-right text-white font-semibold tabular-nums">
                  {formatKz(trade.grossKz)}
                </div>
                <div className="text-right text-white font-medium tabular-nums">
                  {formatKz(trade.avgPriceKz)} ({trade.contracts}×)
                </div>
                <div className="text-right font-mono-kz text-[11px] tabular-nums">
                  <span className="text-market-green font-bold">{pctA}%</span>
                  <span className="text-market-text-muted mx-1">/</span>
                  <span className="text-market-red font-bold">{pctB}%</span>
                </div>
                <div className="text-right text-market-text-muted text-[11px] tabular-nums truncate">
                  {trade.engine} · {timeLabel}
                </div>
              </div>
            );
          })
        ) : (
          <div className="p-8 text-center text-xs text-market-text-muted">
            Sem negócios registados para este filtro.
          </div>
        )}
      </div>
    </div>
  );
};
