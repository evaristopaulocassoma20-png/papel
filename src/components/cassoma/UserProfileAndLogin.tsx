import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  User as UserIcon,
  ArrowDownLeft,
  ArrowUpRight,
  BookOpen,
  History,
  Settings,
  LogOut,
  ShieldCheck,
  CheckCircle2,
  Clock,
  RefreshCw,
  RotateCcw,
  Lock,
} from 'lucide-react';
import {
  AppState,
  PaymentMethod,
  SandboxTransferStatus,
  UserRole,
} from '../../types/blochen';
import { formatKz } from '../../domain/ammEngine';
import {
  cn,
  isAdminRole,
  PAYMENT_METHOD_OPTIONS,
  ROLE_LABELS,
} from '../../domain/marketViewHelpers';

// ── Login Page ───────────────────────────────────────────────────────────────

interface LoginPageProps {
  isLoggedIn: boolean;
  onLogin: (name: string, email: string) => Promise<void>;
}

export const LoginPage: React.FC<LoginPageProps> = ({ isLoggedIn, onLogin }) => {
  const navigate = useNavigate();
  const [name, setName] = useState('Mateus Cassoma');
  const [email, setEmail] = useState('mateus@marketpay.ao');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (isLoggedIn) {
      navigate('/portfolio');
    }
  }, [isLoggedIn, navigate]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !email.trim()) return;
    setSubmitting(true);
    await onLogin(name.trim(), email.trim());
    setSubmitting(false);
    navigate('/portfolio');
  };

  return (
    <div className="min-h-[75vh] flex items-center justify-center px-4 py-12">
      <div className="w-full max-w-md market-card p-8 space-y-6">
        <div className="text-center space-y-2">
          <div className="w-12 h-12 rounded-xl bg-market-green text-market-bg font-black text-xl flex items-center justify-center mx-auto">
            MP
          </div>
          <h1 className="text-2xl font-bold text-white">Entrar no MarketPay</h1>
          <p className="text-xs text-market-text-muted">
            Ambiente SANDBOX angolano com carteira em Kwanzas e motor híbrido CLOB + LMSR.
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-bold text-white mb-1.5">Nome Completo</label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="market-input w-full text-sm"
              placeholder="Ex.: Mateus Cassoma"
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-white mb-1.5">Email</label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="market-input w-full text-sm"
              placeholder="utilizador@marketpay.ao"
            />
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="market-button-primary w-full py-3 text-sm cursor-pointer disabled:opacity-50"
          >
            {submitting ? 'A autenticar...' : 'Entrar na Conta SANDBOX'}
          </button>
        </form>

        <div className="text-center text-[11px] text-market-text-muted border-t border-market-border pt-4">
          Podes alternar perfis administrativos (Master Admin, Finance Verifier, Risk Manager) nas
          Definições do teu Perfil.
        </div>
      </div>
    </div>
  );
};

// ── User Profile Page (Sidebar Layout matching CASSOMASLIME) ─────────────────

interface UserProfilePageProps {
  state: AppState;
  onDeposit: (amountKz: number, method: PaymentMethod) => Promise<void>;
  onWithdraw: (amountKz: number, method: PaymentMethod, destination: string) => Promise<void>;
  onAdvanceTransfer: (transferId: string) => Promise<void>;
  onSwitchRole: (role: UserRole) => Promise<void>;
  onResetSandbox: () => Promise<void>;
  onLogout: () => Promise<void>;
}

type ProfileSection = 'overview' | 'deposit' | 'withdraw' | 'ledger' | 'history' | 'settings';

const STEP_LABELS: Record<SandboxTransferStatus, string> = {
  PENDING_VALIDATION: 'Validação Pendente',
  PROCESSING: 'Em Processamento',
  CONFIRMED: 'Confirmado',
};

export const UserProfilePage: React.FC<UserProfilePageProps> = ({
  state,
  onDeposit,
  onWithdraw,
  onAdvanceTransfer,
  onSwitchRole,
  onResetSandbox,
  onLogout,
}) => {
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();

  const initialTab = (searchParams.get('tab') as ProfileSection) || 'overview';
  const [activeSection, setActiveSection] = useState<ProfileSection>(initialTab);

  useEffect(() => {
    const t = searchParams.get('tab') as ProfileSection | null;
    if (t && ['overview', 'deposit', 'withdraw', 'ledger', 'history', 'settings'].includes(t)) {
      setActiveSection(t);
    }
  }, [searchParams]);

  const setTab = (tab: ProfileSection) => {
    setActiveSection(tab);
    setSearchParams({ tab });
  };

  // Deposit form state
  const [depMethod, setDepMethod] = useState<PaymentMethod>(PaymentMethod.MULTICAIXA_EXPRESS);
  const [depAmountKz, setDepAmountKz] = useState(10000);
  const [depBusy, setDepBusy] = useState(false);

  // Withdraw form state
  const [wdMethod, setWdMethod] = useState<PaymentMethod>(PaymentMethod.TRANSFERENCIA_IBAN);
  const [wdAmountKz, setWdAmountKz] = useState(5000);
  const [wdDest, setWdDest] = useState('AO06 0040 0000 1234 5678 9012 3');
  const [wdBusy, setWdBusy] = useState(false);

  const [advBusyId, setAdvBusyId] = useState<string | null>(null);
  const [roleBusy, setRoleBusy] = useState(false);
  const [resetBusy, setResetBusy] = useState(false);

  const selectedDepOption = PAYMENT_METHOD_OPTIONS.find((m) => m.id === depMethod)!;
  const selectedWdOption = PAYMENT_METHOD_OPTIONS.find((m) => m.id === wdMethod)!;

  const totalEquityKz =
    state.walletBalanceKz +
    state.reservedBalanceKz +
    state.investedCapitalKz +
    state.pendingWithdrawalsKz;

  const handleDepositSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (depAmountKz < 500) return;
    setDepBusy(true);
    await onDeposit(Math.round(depAmountKz), depMethod);
    setDepBusy(false);
  };

  const handleWithdrawSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (wdAmountKz < state.feeConfig.minWithdrawalKz || !wdDest.trim()) return;
    setWdBusy(true);
    await onWithdraw(Math.round(wdAmountKz), wdMethod, wdDest.trim());
    setWdBusy(false);
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left Sidebar (3 cols) */}
        <aside className="lg:col-span-3 space-y-4">
          <div className="market-card p-5 space-y-4">
            <div className="flex items-center gap-3">
              <div className="w-12 h-12 rounded-full bg-market-green text-market-bg font-black text-base flex items-center justify-center shrink-0">
                {state.user.avatarInitials}
              </div>
              <div className="min-w-0">
                <div className="text-sm font-bold text-white truncate">{state.user.name}</div>
                <div className="text-xs text-market-text-muted truncate">{state.user.email}</div>
                <span className="inline-block mt-1 px-2 py-0.5 rounded bg-market-bg border border-market-border text-[10px] font-bold text-market-green">
                  {ROLE_LABELS[state.user.role]}
                </span>
              </div>
            </div>

            <nav className="space-y-1 pt-2 border-t border-market-border">
              {[
                { id: 'overview', label: 'Visão Geral', icon: UserIcon },
                { id: 'deposit', label: 'Depositar Fundos', icon: ArrowDownLeft },
                { id: 'withdraw', label: 'Levantar Fundos', icon: ArrowUpRight },
                { id: 'ledger', label: 'Livro Razão (Dupla Entrada)', icon: BookOpen },
                { id: 'history', label: 'Histórico SANDBOX', icon: History },
                { id: 'settings', label: 'Definições & RBAC', icon: Settings },
              ].map((item) => {
                const Icon = item.icon;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setTab(item.id as ProfileSection)}
                    className={cn(
                      'w-full flex items-center gap-2.5 px-3 py-2.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer text-left',
                      activeSection === item.id
                        ? 'bg-market-blue/15 text-white border border-market-blue/30'
                        : 'text-market-text-muted hover:text-white hover:bg-market-bg'
                    )}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span>{item.label}</span>
                  </button>
                );
              })}

              {isAdminRole(state.user.role) && (
                <Link
                  to="/admin"
                  className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-lg text-xs font-bold text-market-green hover:bg-market-green/10 transition-colors"
                >
                  <ShieldCheck className="w-4 h-4 shrink-0" />
                  <span>Abrir Painel Admin</span>
                </Link>
              )}

              <button
                type="button"
                onClick={async () => {
                  await onLogout();
                  navigate('/login');
                }}
                className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-lg text-xs font-semibold text-market-red hover:bg-market-red/10 transition-colors cursor-pointer text-left mt-2"
              >
                <LogOut className="w-4 h-4 shrink-0" />
                <span>Terminar Sessão</span>
              </button>
            </nav>
          </div>
        </aside>

        {/* Right Content (9 cols) */}
        <div className="lg:col-span-9 space-y-6">
          {/* Overview */}
          {activeSection === 'overview' && (
            <div className="space-y-6">
              <div className="market-card p-6">
                <div className="flex flex-wrap items-center justify-between gap-4 pb-5 border-b border-market-border">
                  <div>
                    <h2 className="text-lg font-bold text-white">Reconciliação da Carteira (Kz)</h2>
                    <p className="text-xs text-market-text-muted mt-0.5">
                      Separação contabilística estrita entre saldo livre, ordens reservadas, garantia e levantamentos pendentes.
                    </p>
                  </div>
                  <div className="text-right">
                    <div className="text-xs text-market-text-muted">Total Reconciliado</div>
                    <div className="text-2xl font-bold text-white tabular-nums">
                      {formatKz(totalEquityKz)}
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 pt-5">
                  <div className="p-4 rounded-xl bg-market-bg border border-market-border">
                    <div className="text-[11px] text-market-text-muted">Disponível</div>
                    <div className="text-lg font-bold text-market-green tabular-nums mt-1">
                      {formatKz(state.walletBalanceKz)}
                    </div>
                  </div>
                  <div className="p-4 rounded-xl bg-market-bg border border-market-border">
                    <div className="text-[11px] text-market-text-muted">Reservado em Ordens</div>
                    <div className="text-lg font-bold text-amber-400 tabular-nums mt-1">
                      {formatKz(state.reservedBalanceKz)}
                    </div>
                  </div>
                  <div className="p-4 rounded-xl bg-market-bg border border-market-border">
                    <div className="text-[11px] text-market-text-muted">Capital Investido</div>
                    <div className="text-lg font-bold text-white tabular-nums mt-1">
                      {formatKz(state.investedCapitalKz)}
                    </div>
                  </div>
                  <div className="p-4 rounded-xl bg-market-bg border border-market-border">
                    <div className="text-[11px] text-market-text-muted">Levantamento Pendente</div>
                    <div className="text-lg font-bold text-sky-400 tabular-nums mt-1">
                      {formatKz(state.pendingWithdrawalsKz)}
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap gap-3 mt-6">
                  <button
                    type="button"
                    onClick={() => setTab('deposit')}
                    className="market-button-primary px-5 py-2.5 text-xs cursor-pointer"
                  >
                    + Depositar em Kwanzas
                  </button>
                  <button
                    type="button"
                    onClick={() => setTab('withdraw')}
                    className="px-5 py-2.5 rounded-lg bg-market-bg border border-market-border text-white text-xs font-bold hover:border-market-text-muted cursor-pointer"
                  >
                    Solicitar Levantamento
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* Deposit (All 7 Angolan Payment Methods) */}
          {activeSection === 'deposit' && (
            <div className="market-card p-6 space-y-6">
              <div>
                <h2 className="text-lg font-bold text-white">Depositar Kwanzas (SANDBOX)</h2>
                <p className="text-xs text-market-text-muted mt-1">
                  Seleciona um método de pagamento angolano para gerar a referência e acompanhar a confirmação no livro-razão.
                </p>
              </div>

              <form onSubmit={handleDepositSubmit} className="space-y-5">
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                  {PAYMENT_METHOD_OPTIONS.map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => setDepMethod(m.id)}
                      className={cn(
                        'p-3 rounded-xl border text-left transition-colors cursor-pointer',
                        depMethod === m.id
                          ? 'bg-market-green/10 border-market-green text-white'
                          : 'bg-market-bg border-market-border text-market-text-muted hover:text-white'
                      )}
                    >
                      <div className="text-xs font-bold text-white">{m.label}</div>
                      <div className="text-[10px] text-market-text-muted mt-0.5">{m.hint}</div>
                    </button>
                  ))}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-end">
                  <div>
                    <label className="block text-xs font-bold text-white mb-1.5">
                      Montante a Depositar (Kz)
                    </label>
                    <input
                      type="number"
                      min={500}
                      step={500}
                      value={depAmountKz}
                      onChange={(e) => setDepAmountKz(Number(e.target.value))}
                      className="market-input w-full text-sm font-mono-kz font-bold"
                    />
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {[2500, 5000, 10000, 25000, 50000].map((v) => (
                      <button
                        key={v}
                        type="button"
                        onClick={() => setDepAmountKz(v)}
                        className="px-3 py-2 rounded-lg bg-market-bg border border-market-border text-xs font-bold text-white hover:border-market-green cursor-pointer tabular-nums"
                      >
                        {formatKz(v)}
                      </button>
                    ))}
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={depBusy || depAmountKz < 500}
                  className="market-button-primary px-6 py-3 text-sm cursor-pointer disabled:opacity-50"
                >
                  {depBusy
                    ? 'A gerar referência...'
                    : `Gerar Referência ${selectedDepOption.label} (${formatKz(depAmountKz)})`}
                </button>
              </form>
            </div>
          )}

          {/* Withdraw */}
          {activeSection === 'withdraw' && (
            <div className="market-card p-6 space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h2 className="text-lg font-bold text-white">Levantar Kwanzas (SANDBOX)</h2>
                  <p className="text-xs text-market-text-muted mt-1">
                    Apenas o saldo disponível livre ({formatKz(state.walletBalanceKz)}) pode ser levantado. Fundos reservados ou em garantia são protegidos.
                  </p>
                </div>
                <div className="text-xs text-market-text-muted tabular-nums">
                  Mín: {formatKz(state.feeConfig.minWithdrawalKz)} · Máx: {formatKz(state.feeConfig.maxWithdrawalKz)}
                </div>
              </div>

              <form onSubmit={handleWithdrawSubmit} className="space-y-4">
                <div>
                  <label className="block text-xs font-bold text-white mb-1.5">
                    Método de Recebimento
                  </label>
                  <select
                    value={wdMethod}
                    onChange={(e) => setWdMethod(e.target.value as PaymentMethod)}
                    className="market-input w-full text-sm"
                  >
                    {PAYMENT_METHOD_OPTIONS.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-bold text-white mb-1.5">
                      Destino ({selectedWdOption.label})
                    </label>
                    <input
                      type="text"
                      required
                      value={wdDest}
                      onChange={(e) => setWdDest(e.target.value)}
                      placeholder={selectedWdOption.placeholder}
                      className="market-input w-full text-sm font-mono-kz"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-white mb-1.5">
                      Valor a Levantar (Kz)
                    </label>
                    <input
                      type="number"
                      min={state.feeConfig.minWithdrawalKz}
                      max={Math.min(state.walletBalanceKz, state.feeConfig.maxWithdrawalKz)}
                      step={100}
                      value={wdAmountKz}
                      onChange={(e) => setWdAmountKz(Number(e.target.value))}
                      className="market-input w-full text-sm font-mono-kz font-bold"
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={
                    wdBusy ||
                    wdAmountKz < state.feeConfig.minWithdrawalKz ||
                    wdAmountKz > state.walletBalanceKz
                  }
                  className="px-6 py-3 rounded-lg bg-market-blue hover:bg-blue-600 text-white font-bold text-sm cursor-pointer disabled:opacity-50"
                >
                  {wdBusy ? 'A processar...' : `Solicitar Levantamento de ${formatKz(wdAmountKz)}`}
                </button>
              </form>
            </div>
          )}

          {/* SANDBOX Transfer Tracker (shared on deposit/withdraw/history) */}
          {(activeSection === 'deposit' ||
            activeSection === 'withdraw' ||
            activeSection === 'history') && (
            <div className="market-card p-6 space-y-4">
              <h3 className="text-sm font-bold text-white">
                Acompanhamento de Movimentos SANDBOX ({state.sandboxTransfers.length})
              </h3>
              {state.sandboxTransfers.length === 0 ? (
                <p className="text-xs text-market-text-muted">
                  Ainda não existem movimentos SANDBOX iniciados.
                </p>
              ) : (
                <div className="space-y-2.5">
                  {state.sandboxTransfers.map((tr) => (
                    <div
                      key={tr.id}
                      className="p-3.5 rounded-xl bg-market-bg border border-market-border flex flex-wrap items-center justify-between gap-3 text-xs"
                    >
                      <div>
                        <div className="flex items-center gap-2">
                          <span
                            className={cn(
                              'px-2 py-0.5 rounded text-[10px] font-bold',
                              tr.kind === 'DEPOSIT'
                                ? 'bg-market-green/15 text-market-green'
                                : 'bg-sky-500/15 text-sky-400'
                            )}
                          >
                            {tr.kind === 'DEPOSIT' ? 'DEPÓSITO' : 'LEVANTAMENTO'}
                          </span>
                          <span className="font-bold text-white">{tr.methodLabel}</span>
                          <span className="font-mono-kz text-white font-bold tabular-nums">
                            {formatKz(tr.grossAmountKz)}
                          </span>
                        </div>
                        <div className="text-[11px] text-market-text-muted mt-1 font-mono-kz">
                          Ref: {tr.referenceCode}
                          {tr.destination ? ` · Destino: ${tr.destination}` : ''}
                          {tr.feeKz > 0 ? ` · Taxa: ${formatKz(tr.feeKz)} · Líquido: ${formatKz(tr.netAmountKz)}` : ''}
                        </div>
                      </div>

                      <div className="flex items-center gap-2">
                        <span
                          className={cn(
                            'px-2.5 py-1 rounded text-[11px] font-bold flex items-center gap-1',
                            tr.status === 'CONFIRMED'
                              ? 'bg-market-green/15 text-market-green'
                              : 'bg-amber-500/15 text-amber-400'
                          )}
                        >
                          {tr.status === 'CONFIRMED' ? (
                            <CheckCircle2 className="w-3.5 h-3.5" />
                          ) : (
                            <Clock className="w-3.5 h-3.5" />
                          )}
                          {STEP_LABELS[tr.status]}
                        </span>

                        {tr.status !== 'CONFIRMED' && (
                          <button
                            type="button"
                            disabled={advBusyId === tr.id}
                            onClick={async () => {
                              setAdvBusyId(tr.id);
                              await onAdvanceTransfer(tr.id);
                              setAdvBusyId(null);
                            }}
                            className="px-3 py-1.5 rounded-lg bg-market-blue hover:bg-blue-600 text-white font-bold flex items-center gap-1.5 cursor-pointer"
                          >
                            <RefreshCw className="w-3.5 h-3.5" />
                            Avançar Estado
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Double-Entry Ledger */}
          {activeSection === 'ledger' && (
            <div className="market-card overflow-hidden">
              <div className="p-6 border-b border-market-border">
                <h2 className="text-lg font-bold text-white">
                  Livro Razão de Dupla Entrada (Imutável)
                </h2>
                <p className="text-xs text-market-text-muted mt-1">
                  Cada operação financeira em Kz equilibra débitos e créditos sem vírgula flutuante.
                </p>
              </div>
              <div className="overflow-x-auto">
                <table className="market-table">
                  <thead>
                    <tr>
                      <th>ID / Ref</th>
                      <th>Conta Débito</th>
                      <th>Conta Crédito</th>
                      <th className="text-right">Montante</th>
                      <th>Descrição</th>
                    </tr>
                  </thead>
                  <tbody>
                    {state.ledgerEntries.slice(0, 60).map((entry) => (
                      <tr key={entry.id}>
                        <td className="font-mono-kz text-[11px] text-market-text-muted">
                          {entry.referenceId}
                        </td>
                        <td className="font-mono-kz text-xs text-market-red">
                          {entry.debitAccount}
                        </td>
                        <td className="font-mono-kz text-xs text-market-green">
                          {entry.creditAccount}
                        </td>
                        <td className="text-right font-mono-kz font-bold text-white tabular-nums">
                          {formatKz(entry.amountKz)}
                        </td>
                        <td className="text-xs text-market-text-muted">{entry.description}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Settings & SANDBOX RBAC Switcher */}
          {activeSection === 'settings' && (
            <div className="space-y-6">
              <div className="market-card p-6 space-y-4">
                <div className="flex items-center gap-2">
                  <Lock className="w-5 h-5 text-market-green" />
                  <h2 className="text-lg font-bold text-white">
                    Alternador de Perfil RBAC (SANDBOX)
                  </h2>
                </div>
                <p className="text-xs text-market-text-muted">
                  Permite testar as permissões de acesso do backend (Master Admin, Verificador
                  Financeiro, Gestor de Mercados, Gestor de Risco, Admin Operacional e Utilizador).
                </p>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  {Object.values(UserRole).map((role) => (
                    <button
                      key={role}
                      type="button"
                      disabled={roleBusy}
                      onClick={async () => {
                        setRoleBusy(true);
                        await onSwitchRole(role);
                        setRoleBusy(false);
                      }}
                      className={cn(
                        'p-3.5 rounded-xl border text-left transition-colors cursor-pointer',
                        state.user.role === role
                          ? 'bg-market-green/15 border-market-green text-white'
                          : 'bg-market-bg border-market-border text-market-text-muted hover:text-white'
                      )}
                    >
                      <div className="text-xs font-bold text-white">{ROLE_LABELS[role]}</div>
                      <div className="text-[10px] text-market-text-muted mt-0.5">{role}</div>
                    </button>
                  ))}
                </div>
              </div>

              <div className="market-card p-6 flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h3 className="text-sm font-bold text-white">Reiniciar Ambiente SANDBOX</h3>
                  <p className="text-xs text-market-text-muted mt-0.5">
                    Repõe saldos, mercados iniciais, tesouraria (250.000 Kz) e livro-razão de teste.
                  </p>
                </div>
                <button
                  type="button"
                  disabled={resetBusy}
                  onClick={async () => {
                    setResetBusy(true);
                    await onResetSandbox();
                    setResetBusy(false);
                  }}
                  className="px-4 py-2.5 rounded-lg bg-market-red/15 border border-market-red/30 text-market-red hover:bg-market-red/25 text-xs font-bold flex items-center gap-2 cursor-pointer"
                >
                  <RotateCcw className="w-4 h-4" />
                  {resetBusy ? 'A repor...' : 'Reset SANDBOX'}
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
