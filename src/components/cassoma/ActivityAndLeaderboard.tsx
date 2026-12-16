import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Activity as ActivityIcon,
  Trophy,
  BookOpen,
  ShieldCheck,
  TrendingUp,
  Layers,
  Calculator,
  ArrowRight,
  Lock,
} from 'lucide-react';
import { AppState, MarketSide, OrderAction, PredictionMarket } from '../../types/blochen';
import {
  computeLmsrStep,
  computeTradingFeeKz,
  CONTRACT_PAYOUT_KZ,
  formatKz,
} from '../../domain/ammEngine';
import { cn, getMarketOfficialProbA, inferMarketCategory, ROLE_LABELS } from '../../domain/marketViewHelpers';
import { DEFAULT_FEE_CONFIG } from '../../domain/ammEngine';
import { MarketThumb } from './MarketThumb';
import { ProgramGuideModal, ProgramGuideMode } from './ProgramGuideModal';

// ── Activity Page ────────────────────────────────────────────────────────────

export const ActivityPage: React.FC<{ markets: PredictionMarket[] }> = ({ markets }) => {
  const [filterEngine, setFilterEngine] = useState<'ALL' | 'CLOB' | 'LMSR'>('ALL');

  const allTrades = useMemo(() => {
    return markets
      .flatMap((m) => m.trades.map((t) => ({ trade: t, market: m })))
      .filter((item) => {
        if (filterEngine === 'CLOB') return item.trade.clobContracts > 0;
        if (filterEngine === 'LMSR') return item.trade.lmsrContracts > 0;
        return true;
      })
      .sort((a, b) => b.trade.timestamp - a.trade.timestamp);
  }, [markets, filterEngine]);

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-white flex items-center gap-2.5">
            <ActivityIcon className="w-6 h-6 text-market-green" />
            Atividade Global de Negociação
          </h1>
          <p className="text-sm text-market-text-muted mt-1">
            Feed em tempo real de ordens executadas nos motores CLOB e LMSR em Kwanzas (Kz).
          </p>
        </div>
        <div className="flex items-center gap-1 bg-market-card border border-market-border rounded-lg p-1">
          {(['ALL', 'CLOB', 'LMSR'] as const).map((eng) => (
            <button
              key={eng}
              type="button"
              onClick={() => setFilterEngine(eng)}
              className={cn(
                'px-3 py-1.5 text-xs font-bold rounded transition-colors cursor-pointer',
                filterEngine === eng
                  ? 'bg-market-bg text-white'
                  : 'text-market-text-muted hover:text-white'
              )}
            >
              {eng === 'ALL' ? 'Todos' : eng}
            </button>
          ))}
        </div>
      </div>

      <div className="market-card divide-y divide-market-border overflow-hidden">
        {allTrades.length === 0 ? (
          <div className="p-12 text-center text-sm text-market-text-muted">
            Sem negócios executados ainda para este filtro.
          </div>
        ) : (
          allTrades.slice(0, 60).map(({ trade, market }) => (
            <div
              key={trade.id}
              className="p-4 flex flex-wrap items-center justify-between gap-4 hover:bg-market-card-hover/50 transition-colors"
            >
              <div className="flex items-center gap-3.5 min-w-0 flex-1">
                <MarketThumb
                  className="w-9 h-9 rounded-lg"
                  isCrypto={inferMarketCategory(market) === 'Crypto'}
                  fallbackLabel={inferMarketCategory(market)}
                />
                <div className="min-w-0">
                  <Link
                    to={`/market/${market.id}`}
                    className="text-sm font-semibold text-white hover:text-market-green line-clamp-1"
                  >
                    {market.question}
                  </Link>
                  <div className="flex flex-wrap items-center gap-2 text-xs text-market-text-muted mt-1">
                    <span className="font-semibold text-white">{trade.userName}</span>
                    <span
                      className={cn(
                        'font-bold',
                        trade.action === 'BUY' ? 'text-market-green' : 'text-market-red'
                      )}
                    >
                      {trade.action === 'BUY' ? 'comprou' : 'vendeu'}
                    </span>
                    <span className="font-mono-kz text-white tabular-nums">
                      {trade.contracts} sh
                    </span>
                    <span
                      className={cn(
                        'px-1.5 py-0.5 rounded text-[10px] font-bold',
                        trade.side === 'A'
                          ? 'bg-market-green/15 text-market-green'
                          : 'bg-market-red/15 text-market-red'
                      )}
                    >
                      {trade.side === 'A' ? 'SIM' : 'NÃO'}
                    </span>
                    <span>a</span>
                    <span className="font-mono-kz text-white tabular-nums">
                      {trade.avgPriceKz} Kz
                    </span>
                    <span className="px-1.5 py-0.5 rounded bg-market-bg border border-market-border text-[10px]">
                      {trade.engine}
                    </span>
                  </div>
                </div>
              </div>

              <div className="text-right shrink-0">
                <div className="text-sm font-bold text-white tabular-nums">
                  {formatKz(trade.grossKz)}
                </div>
                <div className="text-[11px] text-market-text-muted tabular-nums">
                  {new Date(trade.timestamp).toLocaleTimeString('pt-AO', {
                    hour: '2-digit',
                    minute: '2-digit',
                    second: '2-digit',
                  })}{' '}
                  · Prob. SIM {Math.round(trade.probAAfter * 100)}%
                </div>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
};

// ── Leaderboard Page ─────────────────────────────────────────────────────────

export const LeaderboardPage: React.FC<{ state: AppState }> = ({ state }) => {
  const rankings = useMemo(() => {
    const walletsMap = new Map<
      string,
      {
        userId: string;
        userName: string;
        role: string;
        availableKz: number;
        reservedKz: number;
        investedKz: number;
        realizedPnlKz: number;
        volumeKz: number;
        equityKz: number;
      }
    >();

    // Seed from authoritative wallets map if present
    if (state.wallets) {
      for (const w of Object.values(state.wallets)) {
        walletsMap.set(w.userId, {
          userId: w.userId,
          userName: w.userName,
          role: ROLE_LABELS[w.role] ?? w.role,
          availableKz: w.walletBalanceKz,
          reservedKz: w.reservedBalanceKz,
          investedKz: w.investedCapitalKz,
          realizedPnlKz: 0,
          volumeKz: 0,
          equityKz: w.walletBalanceKz + w.reservedBalanceKz + w.investedCapitalKz,
        });
      }
    }

    // Ensure active user is present
    if (!walletsMap.has(state.user.id)) {
      walletsMap.set(state.user.id, {
        userId: state.user.id,
        userName: state.user.name,
        role: ROLE_LABELS[state.user.role] ?? state.user.role,
        availableKz: state.walletBalanceKz,
        reservedKz: state.reservedBalanceKz,
        investedKz: state.investedCapitalKz,
        realizedPnlKz: 0,
        volumeKz: 0,
        equityKz: state.walletBalanceKz + state.reservedBalanceKz + state.investedCapitalKz,
      });
    }

    // Add realized PnL & active position valuation
    const marketById = new Map(state.markets.map((m) => [m.id, m]));
    for (const pos of state.positions) {
      const m = marketById.get(pos.marketId);
      const entry = walletsMap.get(pos.userId);
      if (!entry) continue;
      entry.realizedPnlKz += pos.realizedPnlKz || 0;
      if (m) {
        const pA = getMarketOfficialProbA(m);
        const markValue = Math.round(
          (pos.sharesA + pos.reservedSharesA) * pA * CONTRACT_PAYOUT_KZ +
            (pos.sharesB + pos.reservedSharesB) * (1 - pA) * CONTRACT_PAYOUT_KZ
        );
        entry.equityKz = Math.max(
          entry.equityKz,
          entry.availableKz + entry.reservedKz + markValue
        );
      }
    }

    // Add traded volume
    for (const m of state.markets) {
      for (const tr of m.trades) {
        const entry = walletsMap.get(tr.userId);
        if (entry) {
          entry.volumeKz += tr.grossKz;
        }
      }
    }

    return Array.from(walletsMap.values()).sort((a, b) => b.equityKz - a.equityKz);
  }, [state]);

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-white flex items-center gap-2.5">
          <Trophy className="w-6 h-6 text-amber-400" />
          Classificação de Traders
        </h1>
        <p className="text-sm text-market-text-muted mt-1">
          Ranking de contas por património em Kwanzas, volume negociado e L/P realizado.
        </p>
      </div>

      <div className="market-card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="market-table">
            <thead>
              <tr>
                <th>#</th>
                <th>Trader</th>
                <th>Perfil</th>
                <th className="text-right">Volume Negociado</th>
                <th className="text-right">L/P Realizado</th>
                <th className="text-right">Património Total</th>
              </tr>
            </thead>
            <tbody>
              {rankings.map((r, i) => {
                const isMe = r.userId === state.user.id;
                return (
                  <tr
                    key={r.userId}
                    className={cn(isMe && 'bg-market-green/5')}
                  >
                    <td className="font-bold tabular-nums">
                      {i === 0 ? '🥇' : i === 1 ? '🥈' : i === 2 ? '🥉' : `${i + 1}`}
                    </td>
                    <td>
                      <div className="flex items-center gap-2">
                        <div className="w-7 h-7 rounded-full bg-market-bg border border-market-border flex items-center justify-center text-[11px] font-bold text-white">
                          {r.userName.slice(0, 2).toUpperCase()}
                        </div>
                        <div>
                          <div className="text-xs font-bold text-white">
                            {r.userName} {isMe && <span className="text-market-green">(Tu)</span>}
                          </div>
                          <div className="text-[10px] text-market-text-muted font-mono-kz">
                            {r.userId}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td className="text-xs text-market-text-muted">{r.role}</td>
                    <td className="text-right font-mono-kz tabular-nums">
                      {formatKz(r.volumeKz)}
                    </td>
                    <td
                      className={cn(
                        'text-right font-mono-kz font-bold tabular-nums',
                        r.realizedPnlKz >= 0 ? 'text-market-green' : 'text-market-red'
                      )}
                    >
                      {r.realizedPnlKz >= 0 ? '+' : ''}
                      {formatKz(r.realizedPnlKz)}
                    </td>
                    <td className="text-right font-mono-kz font-bold text-white tabular-nums">
                      {formatKz(r.equityKz)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};

// ── Learn Page (With Live 100 Kz LMSR + Fee Simulator) ───────────────────────

export const LearnPage: React.FC = () => {
  const [simSide, setSimSide] = useState<MarketSide>('A');
  const [simAction, setSimAction] = useState<OrderAction>('BUY');
  const [simContracts, setSimContracts] = useState(50);
  const [simLiquidityB, setSimLiquidityB] = useState(120);
  const [guideMode, setGuideMode] = useState<ProgramGuideMode | null>(null);

  const simResult = useMemo(() => {
    const qA = 0;
    const qB = 0;
    const res = computeLmsrStep(qA, qB, simLiquidityB, simSide, simAction, simContracts);
    const feeKz = computeTradingFeeKz(res.valueKz, simAction);
    const avgPrice = simContracts > 0 ? Math.round(res.valueKz / simContracts) : 50;
    return {
      ...res,
      feeKz,
      avgPrice,
      netTotalKz: simAction === 'BUY' ? res.valueKz + feeKz : res.valueKz - feeKz,
      payoutIfWinsKz: simContracts * CONTRACT_PAYOUT_KZ,
    };
  }, [simSide, simAction, simContracts, simLiquidityB]);

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8">
      <div className="space-y-2">
        <span className="text-xs font-bold uppercase tracking-wider text-market-green">
          Documentação do Motor MarketPay
        </span>
        <h1 className="text-3xl font-bold text-white flex items-center gap-3">
          <BookOpen className="w-7 h-7 text-market-green" />
          Como Funcionam os Mercados Preditivos em Kwanzas
        </h1>
        <p className="text-sm text-market-text-muted max-w-3xl">
          O MarketPay opera como uma bolsa de contratos binários (SIM / NÃO) onde cada par completo
          é garantido por exatamente <strong>100 Kz</strong> bloqueados em cofre (Escrow), com
          execução híbrida <strong>CLOB + LMSR</strong> e contabilidade de dupla entrada.
        </p>
      </div>

      {/* 3 Pillars */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
        <div className="market-card p-6 space-y-3">
          <div className="w-10 h-10 rounded-lg bg-market-green/15 text-market-green flex items-center justify-center">
            <Layers className="w-5 h-5" />
          </div>
          <h3 className="text-base font-bold text-white">1. Pares SIM + NÃO = 100 Kz</h3>
          <p className="text-xs text-market-text-muted leading-relaxed">
            Cada par emitido bloqueia exatamente 100 Kz em garantia. Se o mercado cotar SIM a{' '}
            <strong className="text-white">65 Kz</strong>, a probabilidade implícita é ~65% e NÃO
            custa ~35 Kz. Na resolução oficial, o contrato vencedor paga 100 Kz e o perdedor vale 0 Kz.
          </p>
        </div>

        <div className="market-card p-6 space-y-3">
          <div className="w-10 h-10 rounded-lg bg-market-blue/15 text-market-blue flex items-center justify-center">
            <TrendingUp className="w-5 h-5" />
          </div>
          <h3 className="text-base font-bold text-white">2. Motor Híbrido CLOB + LMSR</h3>
          <p className="text-xs text-market-text-muted leading-relaxed">
            Ordens encontram primeiro contrapartes diretas no{' '}
            <strong className="text-white">Livro Central (CLOB)</strong> por prioridade de preço e
            tempo (incluindo cruzamento complementar SIM+NÃO=100 Kz). O restante é cotado pelo{' '}
            <strong className="text-white">LMSR</strong> com proteção de slippage.
          </p>
        </div>

        <div className="market-card p-6 space-y-3">
          <div className="w-10 h-10 rounded-lg bg-amber-500/15 text-amber-400 flex items-center justify-center">
            <Lock className="w-5 h-5" />
          </div>
          <h3 className="text-base font-bold text-white">3. Dupla Entrada & Tesouraria Segura</h3>
          <p className="text-xs text-market-text-muted leading-relaxed">
            Todos os movimentos são inteiros em Kz e registados no Livro Razão (Disponível,
            Reservado, Garantia, Levantamento Pendente). A criação de mercado requer depósito mínimo
            de <strong className="text-white">2.500 Kz</strong> (25 pares).
          </p>
        </div>
      </div>

      {/* Live LMSR Interactive Simulator */}
      <div className="market-card p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-market-border pb-4">
          <div className="flex items-center gap-2.5">
            <Calculator className="w-5 h-5 text-market-green" />
            <div>
              <h2 className="text-base font-bold text-white">
                Simulador Real do Motor LMSR (100 Kz / par)
              </h2>
              <p className="text-xs text-market-text-muted">
                Testa o impacto na probabilidade e comissões reais do motor antes de negociar.
              </p>
            </div>
          </div>
          <Link
            to="/"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-market-green text-market-bg text-xs font-bold hover:brightness-110"
          >
            Ir para Mercados <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6 items-center">
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setSimAction('BUY')}
                className={cn(
                  'py-2 rounded-lg text-xs font-bold border transition-colors cursor-pointer',
                  simAction === 'BUY'
                    ? 'bg-market-green/15 border-market-green text-market-green'
                    : 'bg-market-bg border-market-border text-market-text-muted'
                )}
              >
                Comprar Contratos
              </button>
              <button
                type="button"
                onClick={() => setSimAction('SELL')}
                className={cn(
                  'py-2 rounded-lg text-xs font-bold border transition-colors cursor-pointer',
                  simAction === 'SELL'
                    ? 'bg-market-red/15 border-market-red text-market-red'
                    : 'bg-market-bg border-market-border text-market-text-muted'
                )}
              >
                Vender Contratos (2% taxa)
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setSimSide('A')}
                className={cn(
                  'py-2 rounded-lg text-xs font-bold border transition-colors cursor-pointer',
                  simSide === 'A'
                    ? 'bg-market-green text-market-bg border-market-green'
                    : 'bg-market-bg border-market-border text-market-text-muted'
                )}
              >
                SIM
              </button>
              <button
                type="button"
                onClick={() => setSimSide('B')}
                className={cn(
                  'py-2 rounded-lg text-xs font-bold border transition-colors cursor-pointer',
                  simSide === 'B'
                    ? 'bg-market-red text-white border-market-red'
                    : 'bg-market-bg border-market-border text-market-text-muted'
                )}
              >
                NÃO
              </button>
            </div>

            <div>
              <div className="flex justify-between text-xs mb-1">
                <span className="text-market-text-muted">Quantidade de Contratos</span>
                <span className="font-bold text-white tabular-nums">{simContracts} shares</span>
              </div>
              <input
                type="range"
                min={5}
                max={200}
                step={5}
                value={simContracts}
                onChange={(e) => setSimContracts(Number(e.target.value))}
                className="w-full accent-market-green"
              />
            </div>

            <div>
              <div className="flex justify-between text-xs mb-1">
                <span className="text-market-text-muted">Parâmetro de Liquidez (b)</span>
                <span className="font-bold text-white tabular-nums">b = {simLiquidityB}</span>
              </div>
              <input
                type="range"
                min={25}
                max={500}
                step={25}
                value={simLiquidityB}
                onChange={(e) => setSimLiquidityB(Number(e.target.value))}
                className="w-full accent-market-blue"
              />
            </div>
          </div>

          <div className="bg-market-bg border border-market-border rounded-xl p-5 space-y-3 text-xs">
            <div className="flex justify-between">
              <span className="text-market-text-muted">Preço Médio Execução</span>
              <span className="font-bold text-white tabular-nums">{simResult.avgPrice} Kz</span>
            </div>
            <div className="flex justify-between">
              <span className="text-market-text-muted">Valor Bruto LMSR</span>
              <span className="font-bold text-white tabular-nums">
                {formatKz(simResult.valueKz)}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-market-text-muted">
                Taxa Plataforma ({simAction === 'BUY' ? '1%' : '2% venda antecipada'})
              </span>
              <span className="font-bold text-amber-400 tabular-nums">
                {formatKz(simResult.feeKz)}
              </span>
            </div>
            <div className="flex justify-between border-t border-market-border pt-2">
              <span className="font-bold text-white">
                {simAction === 'BUY' ? 'Total Debitado' : 'Total Líquido Recebido'}
              </span>
              <span className="font-bold text-market-green tabular-nums">
                {formatKz(simResult.netTotalKz)}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-market-text-muted">Nova Probabilidade SIM</span>
              <span className="font-bold text-white tabular-nums">
                50% → {Math.round(simResult.newProbA * 100)}%
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-market-text-muted">Liquidação se Vencedor (100 Kz/sh)</span>
              <span className="font-bold text-market-green tabular-nums">
                {formatKz(simResult.payoutIfWinsKz)}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* LP & Creator Program Guides */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="market-card p-5 flex flex-col justify-between gap-3">
          <div>
            <h3 className="text-sm font-bold text-white">Provedor de Liquidez (LP)</h3>
            <p className="text-xs text-market-text-muted mt-1">
              Como depositar capital da carteira na conta LP, fornecer ofertas no CLOB em mercados
              autorizados, calcular rendimento e levantar lucros realizados.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setGuideMode('LP')}
            className="market-button-outline px-4 py-2 text-xs font-bold self-start inline-flex items-center gap-1.5 cursor-pointer"
          >
            <BookOpen className="w-3.5 h-3.5 text-market-green" />
            Saber mais sobre Provedor LP
          </button>
        </div>

        <div className="market-card p-5 flex flex-col justify-between gap-3">
          <div>
            <h3 className="text-sm font-bold text-white">Criador de Mercados</h3>
            <p className="text-xs text-market-text-muted mt-1">
              Como abrir mercados com saldo da carteira (2.500+ Kz), autorizar Provedores LP,
              acompanhar participantes e receber 20% sobre taxas de negociação.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setGuideMode('CREATOR')}
            className="market-button-outline px-4 py-2 text-xs font-bold self-start inline-flex items-center gap-1.5 cursor-pointer"
          >
            <BookOpen className="w-3.5 h-3.5 text-market-green" />
            Saber mais sobre Criador
          </button>
        </div>
      </div>

      {/* Risk & Security Notice */}
      <div className="flex items-start gap-3 p-4 rounded-xl bg-market-card border border-market-border text-xs text-market-text-muted">
        <ShieldCheck className="w-5 h-5 text-market-green shrink-0 mt-0.5" />
        <p>
          O modo atual é <strong className="text-white">SANDBOX</strong>. Os testes de criação de
          mercado (mínimo 2.500 Kz), matching CLOB+LMSR, liquidação e reserva inviolável de
          50.000 Kz seguem exatamente a Especificação Técnica MarketPay v1.0.
        </p>
      </div>

      <ProgramGuideModal
        mode={guideMode}
        feeConfig={{ ...DEFAULT_FEE_CONFIG, updatedAt: Date.now() }}
        onClose={() => setGuideMode(null)}
      />
    </div>
  );
};
