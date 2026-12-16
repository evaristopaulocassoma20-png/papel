import React, { useState } from 'react';
import { motion } from 'motion/react';
import {
  X,
  Smartphone,
  Landmark,
  Zap,
  CheckCircle2,
  ArrowDownToLine,
  ArrowUpFromLine,
  Clock,
  ShieldCheck,
  ArrowRight,
} from 'lucide-react';
import {
  PaymentMethod,
  PLATFORM_MODE,
  SandboxTransfer,
  SandboxTransferStatus,
} from '../types/blochen';
import { formatKz, WITHDRAWAL_FEE_RATE } from '../domain/ammEngine';

interface DepositSheetProps {
  walletBalanceKz: number;
  sandboxTransfers: SandboxTransfer[];
  onClose: () => void;
  onDeposit: (amountKz: number, method: PaymentMethod) => void;
  onWithdraw: (amountKz: number, method: PaymentMethod, destination: string) => void;
  onAdvanceTransfer: (transferId: string) => void;
}

const METHODS = [
  {
    id: PaymentMethod.MULTICAIXA_EXPRESS,
    label: 'Multicaixa Express',
    detail: '9xx xxx xxx · Instantâneo',
    icon: Smartphone,
    accent: '#ff3d00',
  },
  {
    id: PaymentMethod.REFERENCIA_MULTICAIXA,
    label: 'Referência Multicaixa',
    detail: 'Entidade + Referência ATM/APP',
    icon: Zap,
    accent: '#38bdf8',
  },
  {
    id: PaymentMethod.TRANSFERENCIA_IBAN,
    label: 'Transferência Bancária',
    detail: 'IBAN · AO06 0040 ...',
    icon: Landmark,
    accent: '#00c853',
  },
  {
    id: PaymentMethod.UNITEL_MONEY,
    label: 'Unitel Money',
    detail: 'Carteira móvel Unitel',
    icon: Smartphone,
    accent: '#fbbf24',
  },
  {
    id: PaymentMethod.AFRIMONEY,
    label: 'Afrimoney',
    detail: 'Carteira móvel Africell',
    icon: Smartphone,
    accent: '#c084fc',
  },
  {
    id: PaymentMethod.KWIK,
    label: 'Kwik',
    detail: 'Transferência instantânea Kwanza',
    icon: Zap,
    accent: '#00c853',
  },
  {
    id: PaymentMethod.PAYPAY,
    label: 'PayPay',
    detail: 'PayPay África QR / Conta',
    icon: Smartphone,
    accent: '#60a5fa',
  },
];

const QUICK_AMOUNTS = [5000, 20000, 50000, 100000];

const STATUS_LABEL: Record<SandboxTransferStatus, { text: string; color: string }> = {
  PENDING_VALIDATION: { text: 'Pendente Validação', color: 'text-amber-400' },
  PROCESSING: { text: 'Em Processamento', color: 'text-sky-400' },
  CONFIRMED: { text: 'Confirmado', color: 'text-market-green' },
};

export const DepositSheet: React.FC<DepositSheetProps> = ({
  walletBalanceKz,
  sandboxTransfers,
  onClose,
  onDeposit,
  onWithdraw,
  onAdvanceTransfer,
}) => {
  const [mode, setMode] = useState<'deposit' | 'withdraw'>('deposit');
  const [selectedMethod, setSelectedMethod] = useState<PaymentMethod>(
    PaymentMethod.MULTICAIXA_EXPRESS
  );
  const [amountInput, setAmountInput] = useState<string>('20000');
  const [destination, setDestination] = useState<string>('923 456 789');

  const amount = Math.round(Number(amountInput.replace(/\D/g, '')) || 0);
  const minAmount = mode === 'deposit' ? 500 : 1000;
  const withdrawalFeeKz =
    mode === 'withdraw' && amount >= 1000
      ? Math.max(100, Math.round(amount * WITHDRAWAL_FEE_RATE))
      : 0;
  const withdrawalNetKz = Math.max(0, amount - withdrawalFeeKz);

  const canSubmit =
    mode === 'deposit'
      ? amount >= 500
      : amount >= 1000 && amount <= walletBalanceKz && destination.trim().length >= 4;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!canSubmit) return;
    if (mode === 'deposit') {
      onDeposit(amount, selectedMethod);
    } else {
      onWithdraw(amount, selectedMethod, destination.trim());
    }
  };

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.2 }}
      onClick={onClose}
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
    >
      <motion.div
        initial={{ opacity: 0, y: 20, scale: 0.98 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        exit={{ opacity: 0, y: 16, scale: 0.98 }}
        transition={{ duration: 0.2 }}
        onClick={(e) => e.stopPropagation()}
        className="w-full sm:max-w-lg max-h-[92vh] overflow-y-auto rounded-t-2xl sm:rounded-2xl market-card p-5 sm:p-6 space-y-5 shadow-2xl"
      >
        <div className="w-10 h-1 rounded-full bg-market-border mx-auto sm:hidden" />

        <div className="flex items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-2 text-[11px] font-mono-kz text-amber-400">
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>MODO {PLATFORM_MODE} · DUPLA ENTRADA EM KZ</span>
            </div>
            <h2 className="text-lg font-bold text-white tracking-tight mt-0.5">
              Tesouraria & Carteira Angolana
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg bg-market-bg border border-market-border text-market-text-muted hover:text-white transition-colors"
            aria-label="Fechar"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Deposit vs Withdraw Tabs */}
        <div className="market-tab-list gap-1.5">
          <button
            type="button"
            onClick={() => setMode('deposit')}
            className={`market-tab-trigger h-9 text-xs inline-flex items-center justify-center gap-1.5 ${
              mode === 'deposit'
                ? 'bg-market-green text-market-bg font-bold'
                : 'market-tab-trigger-inactive'
            }`}
          >
            <ArrowDownToLine className="w-3.5 h-3.5" />
            <span>Depositar</span>
          </button>
          <button
            type="button"
            onClick={() => setMode('withdraw')}
            className={`market-tab-trigger h-9 text-xs inline-flex items-center justify-center gap-1.5 ${
              mode === 'withdraw'
                ? 'bg-market-red text-white font-bold'
                : 'market-tab-trigger-inactive'
            }`}
          >
            <ArrowUpFromLine className="w-3.5 h-3.5" />
            <span>Levantar</span>
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          {/* 7 Angolan Payment Methods */}
          <div className="space-y-2">
            <span className="block text-xs font-semibold text-market-text-muted">
              Método de Pagamento Angolano (7 canais)
            </span>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {METHODS.map((m) => {
                const Icon = m.icon;
                const active = selectedMethod === m.id;
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setSelectedMethod(m.id)}
                    className={`p-2.5 rounded-xl border flex items-center justify-between gap-2 text-left transition-colors ${
                      active
                        ? 'bg-market-card-lighter border-market-green'
                        : 'bg-market-bg border-market-border hover:border-market-text-muted/40'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span
                        className="w-8 h-8 rounded-lg flex items-center justify-center shrink-0"
                        style={{ backgroundColor: `${m.accent}1f`, color: m.accent }}
                      >
                        <Icon className="w-4 h-4" />
                      </span>
                      <div className="min-w-0">
                        <span className="block text-xs font-semibold text-white truncate">
                          {m.label}
                        </span>
                        <span className="block text-[10px] font-mono-kz text-market-text-muted truncate">
                          {m.detail}
                        </span>
                      </div>
                    </div>
                    {active && <CheckCircle2 className="w-3.5 h-3.5 text-market-green shrink-0" />}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Amount Input */}
          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-market-text-muted">
                {mode === 'deposit' ? 'Montante a Depositar (Kz)' : 'Montante a Levantar (Kz)'}
              </span>
              <span className="font-mono-kz text-market-text-muted">
                Disponível: <strong className="text-white">{formatKz(walletBalanceKz)}</strong>
              </span>
            </div>

            <div className="grid grid-cols-4 gap-2">
              {QUICK_AMOUNTS.map((val) => (
                <button
                  key={val}
                  type="button"
                  onClick={() => setAmountInput(String(val))}
                  className={`h-9 rounded-lg border font-mono-kz text-xs font-semibold transition-colors ${
                    amount === val
                      ? 'bg-market-green/15 border-market-green text-white'
                      : 'bg-market-bg border-market-border text-market-text-muted hover:text-white'
                  }`}
                >
                  {(val / 1000).toFixed(0)}.000
                </button>
              ))}
            </div>

            <div className="relative">
              <input
                type="number"
                min={minAmount}
                step={500}
                required
                value={amountInput}
                onChange={(e) => setAmountInput(e.target.value)}
                className="market-input h-11 pr-14 font-mono-kz text-base font-bold"
              />
              <span className="absolute right-4 top-1/2 -translate-y-1/2 text-xs font-mono-kz text-market-text-muted">
                Kz
              </span>
            </div>
          </div>

          {mode === 'withdraw' && (
            <>
              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-market-text-muted">
                  Destino (IBAN ou N.º Telefone / Conta)
                </label>
                <input
                  type="text"
                  required
                  value={destination}
                  onChange={(e) => setDestination(e.target.value)}
                  placeholder="Ex: AO06 0040... ou 923 456 789"
                  className="market-input h-10 font-mono-kz"
                />
              </div>

              <div className="rounded-xl bg-market-bg border border-market-border p-3.5 space-y-1.5 text-xs font-mono-kz">
                <div className="flex justify-between text-market-text-muted">
                  <span>Montante bloqueado no saldo</span>
                  <span className="text-white">{formatKz(amount)}</span>
                </div>
                <div className="flex justify-between text-market-text-muted">
                  <span>Taxa transparente (1%, mín. 100 Kz)</span>
                  <span className="text-amber-400">-{formatKz(withdrawalFeeKz)}</span>
                </div>
                <div className="flex justify-between text-market-green font-bold pt-1.5 border-t border-market-border">
                  <span>Valor líquido após validação</span>
                  <span>{formatKz(withdrawalNetKz)}</span>
                </div>
              </div>
            </>
          )}

          <button
            type="submit"
            disabled={!canSubmit}
            className={`w-full h-11 rounded-xl text-sm font-bold transition-colors ${
              mode === 'deposit' ? 'market-button-primary' : 'market-button-red'
            }`}
          >
            {mode === 'deposit'
              ? `Gerar Referência SANDBOX · ${formatKz(amount)}`
              : `Solicitar Levantamento · ${formatKz(amount)}`}
          </button>
        </form>

        {/* Active SANDBOX Transfers Tracking */}
        {sandboxTransfers.length > 0 && (
          <div className="pt-3 border-t border-market-border space-y-2.5">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-white flex items-center gap-1.5">
                <Clock className="w-3.5 h-3.5 text-market-green" />
                <span>Acompanhamento SANDBOX ({sandboxTransfers.length})</span>
              </span>
              <span className="text-[11px] text-market-text-muted">
                Clique para avançar estado
              </span>
            </div>

            <div className="space-y-2 max-h-48 overflow-y-auto pr-1">
              {sandboxTransfers.slice(0, 6).map((trf) => {
                const st = STATUS_LABEL[trf.status];
                return (
                  <div
                    key={trf.id}
                    className="rounded-xl bg-market-bg border border-market-border p-3 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 text-xs">
                        <span className="font-mono-kz font-bold text-white">
                          {trf.referenceCode}
                        </span>
                        <span className={`text-[11px] font-semibold ${st.color}`}>
                          {st.text}
                        </span>
                      </div>
                      <p className="text-[11px] text-market-text-muted truncate mt-0.5">
                        {trf.kind === 'DEPOSIT' ? 'Depósito' : 'Levantamento'} · {trf.methodLabel} ·{' '}
                        <span className="font-mono-kz text-white">
                          {formatKz(trf.netAmountKz)}
                        </span>
                      </p>
                    </div>

                    {trf.status !== 'CONFIRMED' && (
                      <button
                        type="button"
                        onClick={() => onAdvanceTransfer(trf.id)}
                        className="h-8 px-2.5 rounded-lg bg-market-green/10 hover:bg-market-green text-market-green hover:text-market-bg border border-market-green/30 text-[11px] font-bold inline-flex items-center gap-1 shrink-0 transition-colors"
                      >
                        <span>
                          {trf.status === 'PENDING_VALIDATION' ? 'Validar' : 'Confirmar'}
                        </span>
                        <ArrowRight className="w-3 h-3" />
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </motion.div>
    </motion.div>
  );
};
