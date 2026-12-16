import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowLeft,
  BookOpen,
  Calendar,
  Layers,
  ShieldCheck,
  Wallet,
} from 'lucide-react';
import { PlatformFeeConfig, UserProfile } from '../../types/blochen';
import {
  CONTRACT_PAYOUT_KZ,
  DEFAULT_FEE_CONFIG,
  formatKz,
  MIN_MARKET_CREATION_KZ,
} from '../../domain/ammEngine';
import { CASSOMA_CATEGORIES, cn } from '../../domain/marketViewHelpers';
import { ProgramGuideModal } from './ProgramGuideModal';

interface CreateMarketPageProps {
  user: UserProfile;
  walletBalanceKz: number;
  feeConfig?: PlatformFeeConfig;
  onCreateMarket: (payload: {
    question: string;
    optionALabel: string;
    optionBLabel: string;
    closingDate: string;
    initialLiquidityKz: number;
    category?: string;
    description?: string;
    resolutionRules?: string;
    officialSource?: string;
    allowLpLiquidity?: boolean;
  }) => Promise<boolean>;
}

const SELECTABLE_CATEGORIES = CASSOMA_CATEGORIES.filter(
  (c) => c !== 'Todos' && c !== 'Em Alta'
);

export const CreateMarketPage: React.FC<CreateMarketPageProps> = ({
  user,
  walletBalanceKz,
  feeConfig,
  onCreateMarket,
}) => {
  const navigate = useNavigate();
  const [question, setQuestion] = useState('');
  const [category, setCategory] = useState('Economia');
  const [optionALabel, setOptionALabel] = useState('SIM');
  const [optionBLabel, setOptionBLabel] = useState('NÃO');
  const [closingDate, setClosingDate] = useState(() => {
    const d = new Date(Date.now() + 30 * 24 * 3600 * 1000);
    return d.toISOString().slice(0, 10);
  });
  const [initialLiquidityKz, setInitialLiquidityKz] = useState(MIN_MARKET_CREATION_KZ);
  const [description, setDescription] = useState('');
  const [resolutionRules, setResolutionRules] = useState(
    'Resolve como SIM se houver confirmação pública verificável pela fonte oficial até à data de encerramento.'
  );
  const [officialSource, setOfficialSource] = useState('Banco Nacional de Angola / Diário da República');
  const [allowLpLiquidity, setAllowLpLiquidity] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [guideOpen, setGuideOpen] = useState(false);

  const normalizedLiquidityKz =
    Math.floor(Math.max(MIN_MARKET_CREATION_KZ, initialLiquidityKz) / CONTRACT_PAYOUT_KZ) *
    CONTRACT_PAYOUT_KZ;
  const pairsIssued = Math.floor(normalizedLiquidityKz / CONTRACT_PAYOUT_KZ);
  const hasEnoughBalance = walletBalanceKz >= normalizedLiquidityKz;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user.isLoggedIn) {
      navigate('/login');
      return;
    }
    if (question.trim().length < 10) return;

    setSubmitting(true);
    const ok = await onCreateMarket({
      question: question.trim(),
      optionALabel: optionALabel.trim() || 'SIM',
      optionBLabel: optionBLabel.trim() || 'NÃO',
      closingDate,
      initialLiquidityKz: normalizedLiquidityKz,
      category,
      description: description.trim() || undefined,
      resolutionRules: resolutionRules.trim() || undefined,
      officialSource: officialSource.trim() || undefined,
      allowLpLiquidity,
    });
    setSubmitting(false);
    if (ok) {
      navigate('/portfolio?tab=creator');
    }
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1">
          <Link
            to="/"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-market-text-muted hover:text-white"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Voltar aos mercados
          </Link>
          <h1 className="text-2xl font-bold text-white">Criar Novo Mercado Preditivo</h1>
          <p className="text-sm text-market-text-muted">
            Utilize diretamente o saldo da sua carteira ({formatKz(walletBalanceKz)}) com depósito
            mínimo de <strong className="text-white">{formatKz(MIN_MARKET_CREATION_KZ)}</strong>{' '}
            ({MIN_MARKET_CREATION_KZ / CONTRACT_PAYOUT_KZ} pares SIM+NÃO a 100 Kz).
          </p>
        </div>

        <button
          type="button"
          onClick={() => setGuideOpen(true)}
          className="px-4 py-2 rounded-lg bg-market-card border border-market-border hover:border-market-green text-xs font-bold text-white inline-flex items-center gap-1.5 transition-colors cursor-pointer"
        >
          <BookOpen className="w-4 h-4 text-market-green" />
          Saber mais sobre Criador
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
        {/* Left Form (7 cols) */}
        <form onSubmit={handleSubmit} className="lg:col-span-7 market-card p-6 space-y-5">
          <div>
            <label className="block text-xs font-bold text-white mb-1.5">
              Pergunta do Mercado (Binária SIM / NÃO)
            </label>
            <input
              type="text"
              required
              minLength={10}
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              placeholder="Ex.: O Banco Nacional de Angola vai reduzir a taxa BNA até Dezembro de 2026?"
              className="market-input w-full text-sm"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-bold text-white mb-1.5">Categoria</label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="market-input w-full text-sm"
              >
                {SELECTABLE_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-bold text-white mb-1.5">
                Data Limite de Encerramento
              </label>
              <input
                type="date"
                required
                value={closingDate}
                onChange={(e) => setClosingDate(e.target.value)}
                className="market-input w-full text-sm"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-bold text-white mb-1.5">
                Etiqueta Opção A (SIM)
              </label>
              <input
                type="text"
                value={optionALabel}
                onChange={(e) => setOptionALabel(e.target.value)}
                className="market-input w-full text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-white mb-1.5">
                Etiqueta Opção B (NÃO)
              </label>
              <input
                type="text"
                value={optionBLabel}
                onChange={(e) => setOptionBLabel(e.target.value)}
                className="market-input w-full text-sm"
              />
            </div>
          </div>

          <div className="p-4 rounded-xl bg-market-bg border border-market-border space-y-3">
            <div className="flex items-center justify-between">
              <label className="text-xs font-bold text-white flex items-center gap-1.5">
                <Wallet className="w-4 h-4 text-market-green" />
                Depósito da Sua Carteira (Mínimo 2.500 Kz)
              </label>
              <span className="text-xs font-mono-kz text-market-green font-bold tabular-nums">
                {pairsIssued} pares (100 Kz/par)
              </span>
            </div>

            <input
              type="number"
              min={MIN_MARKET_CREATION_KZ}
              step={100}
              value={initialLiquidityKz}
              onChange={(e) => setInitialLiquidityKz(Number(e.target.value))}
              className="market-input w-full text-sm font-mono-kz font-bold"
            />

            <div className="flex flex-wrap gap-2">
              {[2500, 5000, 10000, 25000].map((amt) => (
                <button
                  key={amt}
                  type="button"
                  onClick={() => setInitialLiquidityKz(amt)}
                  className={cn(
                    'px-3 py-1 rounded text-xs font-bold border transition-colors cursor-pointer tabular-nums',
                    initialLiquidityKz === amt
                      ? 'bg-market-green/15 border-market-green text-market-green'
                      : 'bg-market-card border-market-border text-market-text-muted hover:text-white'
                  )}
                >
                  {formatKz(amt)}
                </button>
              ))}
            </div>

            {!hasEnoughBalance && (
              <div className="text-xs text-market-red flex items-center justify-between pt-1">
                <span>Saldo disponível insuficiente ({formatKz(walletBalanceKz)}).</span>
                <Link to="/profile?tab=deposit" className="underline font-bold">
                  Depositar Kz
                </Link>
              </div>
            )}
          </div>

          <div>
            <label className="block text-xs font-bold text-white mb-1.5">
              Descrição / Contexto (Opcional)
            </label>
            <input
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Detalhes adicionais sobre o evento..."
              className="market-input w-full text-sm"
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-white mb-1.5">
              Critérios e Regras de Resolução
            </label>
            <textarea
              rows={3}
              value={resolutionRules}
              onChange={(e) => setResolutionRules(e.target.value)}
              className="market-input w-full text-sm resize-none"
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-white mb-1.5">Fonte Oficial</label>
            <input
              type="text"
              value={officialSource}
              onChange={(e) => setOfficialSource(e.target.value)}
              className="market-input w-full text-sm"
            />
          </div>

          <label className="flex items-start gap-2.5 p-3.5 rounded-xl bg-market-bg border border-market-border text-xs cursor-pointer">
            <input
              type="checkbox"
              checked={allowLpLiquidity}
              onChange={(e) => setAllowLpLiquidity(e.target.checked)}
              className="mt-0.5 accent-[#00c853]"
            />
            <div>
              <span className="font-bold text-white flex items-center gap-1.5">
                <Layers className="w-3.5 h-3.5 text-market-green" />
                Autorizar Provedores LP neste mercado
              </span>
              <span className="text-[11px] text-market-text-muted block mt-0.5">
                Permite que Provedores de Liquidez publiquem ofertas no livro de ordens (pode
                alterar a qualquer momento no separador Criador).
              </span>
            </div>
          </label>

          {!user.isLoggedIn ? (
            <Link
              to="/login"
              className="market-button-primary w-full py-3 block text-center text-sm"
            >
              Entrar para Criar Mercado
            </Link>
          ) : (
            <button
              type="submit"
              disabled={submitting || question.trim().length < 10 || !hasEnoughBalance}
              className="market-button-primary w-full py-3 text-sm disabled:opacity-50 cursor-pointer"
            >
              {submitting
                ? 'A processar no motor...'
                : `Depositar ${formatKz(normalizedLiquidityKz)} e Abrir Mercado`}
            </button>
          )}
        </form>

        {/* Right Live Preview & Escrow Rules (5 cols) */}
        <div className="lg:col-span-5 space-y-5">
          <div className="market-card p-6 space-y-4">
            <div className="text-xs font-bold uppercase tracking-wider text-market-text-muted">
              Pré-visualização do Cartão
            </div>

            <div className="market-card p-4 bg-market-bg space-y-4">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-lg bg-market-card border border-market-border flex items-center justify-center font-bold text-market-green text-sm">
                    {category.slice(0, 2).toUpperCase()}
                  </div>
                  <div className="text-sm font-bold text-white leading-snug">
                    {question.trim() || 'A tua pergunta de previsão aparece aqui...'}
                  </div>
                </div>
                <span className="text-[11px] font-bold px-2 py-0.5 rounded bg-market-card text-market-text-muted border border-market-border shrink-0">
                  {category}
                </span>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div className="bg-market-green/10 border border-market-green/25 rounded-lg p-2.5 flex items-center justify-between">
                  <span className="text-xs font-bold text-market-green">
                    {optionALabel || 'SIM'}
                  </span>
                  <span className="text-sm font-bold text-white tabular-nums">50%</span>
                </div>
                <div className="bg-market-red/10 border border-market-red/25 rounded-lg p-2.5 flex items-center justify-between">
                  <span className="text-xs font-bold text-market-red">
                    {optionBLabel || 'NÃO'}
                  </span>
                  <span className="text-sm font-bold text-white tabular-nums">50%</span>
                </div>
              </div>

              <div className="flex items-center justify-between text-[11px] text-market-text-muted pt-2 border-t border-market-border">
                <span className="tabular-nums">Escrow: {formatKz(normalizedLiquidityKz)}</span>
                <span className="flex items-center gap-1">
                  <Calendar className="w-3 h-3" /> {closingDate}
                </span>
              </div>
            </div>
          </div>

          <div className="market-card p-5 space-y-3 text-xs text-market-text-muted">
            <div className="font-bold text-white flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-market-green" />
              Regras de Garantia, Criador & Escrow (100 Kz/par)
            </div>
            <ul className="space-y-2 list-disc pl-4">
              <li>
                O depósito inicial de{' '}
                <strong className="text-white">{formatKz(normalizedLiquidityKz)}</strong> sai do
                saldo da sua carteira e fica bloqueado no cofre (
                <code className="text-white">market_escrow</code>), emitindo{' '}
                <strong className="text-white">{pairsIssued} shares SIM</strong> +{' '}
                <strong className="text-white">{pairsIssued} shares NÃO</strong>.
              </li>
              <li>
                Após a criação, o mercado fica disponível imediatamente no separador{' '}
                <strong className="text-white">Portfólio → Criador</strong> com contagem de
                participantes, valor criado, ganho/perda, comissões (20% sobre taxas) e gráfico de
                movimentação.
              </li>
              <li>
                Para prevenir manipulação, um criador nunca pode resolver unilateralmente o próprio
                mercado.
              </li>
            </ul>
          </div>
        </div>
      </div>

      <ProgramGuideModal
        mode={guideOpen ? 'CREATOR' : null}
        feeConfig={feeConfig ?? { ...DEFAULT_FEE_CONFIG, updatedAt: Date.now() }}
        onClose={() => setGuideOpen(false)}
      />
    </div>
  );
};
