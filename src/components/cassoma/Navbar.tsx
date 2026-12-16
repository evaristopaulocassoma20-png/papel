import React, { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { Menu, Search, User as UserIcon, X } from 'lucide-react';
import { PredictionMarket, UserProfile } from '../../types/blochen';
import {
  CASSOMA_CATEGORIES,
  cn,
  getMarketOfficialProbA,
  inferMarketCategory,
  isAdminRole,
} from '../../domain/marketViewHelpers';
import { formatKz } from '../../domain/ammEngine';
import { MarketThumb } from './MarketThumb';

export const Navbar: React.FC<{
  user: UserProfile;
  walletBalanceKz: number;
  onOpenSearch: () => void;
}> = ({ user, walletBalanceKz, onOpenSearch }) => {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const location = useLocation();
  const hasAdmin = isAdminRole(user.role);

  const navLinks = [
    { to: '/', label: 'Mercados' },
    { to: '/missoes', label: 'Missões' },
    { to: '/portfolio', label: 'Portfólio' },
    { to: '/activity', label: 'Atividade' },
    { to: '/leaderboard', label: 'Classificação' },
    { to: '/learn', label: 'Aprender' },
    { to: '/criar-mercado', label: 'Criar Mercado' },
    ...(hasAdmin ? [{ to: '/admin', label: 'Admin' }] : []),
  ];

  return (
    <header className="sticky top-0 z-50 bg-market-bg/95 backdrop-blur-sm border-b border-market-border">
      <nav className="max-w-7xl mx-auto h-16 px-4 md:px-8 flex items-center justify-between gap-4">
        <div className="flex items-center gap-6 min-w-0">
          <Link to="/" className="flex items-center gap-2.5 shrink-0">
            <div className="w-8 h-8 bg-market-green rounded-lg flex items-center justify-center text-market-bg font-bold text-base">
              MP
            </div>
            <span className="font-bold text-lg tracking-tight text-white">MarketPay</span>
          </Link>

          <div className="hidden lg:flex items-center gap-1">
            {navLinks.map((item) => {
              const isActive =
                item.to === '/'
                  ? location.pathname === '/'
                  : location.pathname.startsWith(item.to);
              return (
                <Link
                  key={item.to}
                  to={item.to}
                  className={cn(
                    'px-3 py-1.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap',
                    item.to === '/criar-mercado'
                      ? isActive
                        ? 'text-market-green bg-market-green/15'
                        : 'text-market-green hover:bg-market-green/10'
                      : isActive
                        ? 'text-white bg-market-card-lighter'
                        : 'text-market-text-muted hover:text-white hover:bg-market-card-lighter'
                  )}
                >
                  {item.label}
                </Link>
              );
            })}
          </div>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={onOpenSearch}
            className="flex items-center gap-2 px-3 py-1.5 bg-market-card border border-market-border rounded-lg text-sm text-market-text-muted hover:text-white hover:border-market-green/50 transition-colors"
            title="Pesquisar mercados"
          >
            <Search className="w-4 h-4" />
            <span className="hidden sm:inline">Pesquisar</span>
          </button>

          {!user.isLoggedIn ? (
            <div className="flex items-center gap-2">
              <Link
                to="/profile"
                className="hidden sm:flex items-center gap-2 px-3 py-1.5 bg-market-card border border-market-border rounded-full hover:border-market-green/50 transition-colors"
                title="Carteira SANDBOX"
              >
                <span className="text-xs font-semibold text-market-green tabular-nums">
                  {formatKz(walletBalanceKz)}
                </span>
              </Link>
              <Link to="/login" className="market-button-primary flex items-center gap-2 text-sm">
                <UserIcon className="w-4 h-4" />
                Entrar
              </Link>
            </div>
          ) : (
            <Link
              to="/profile"
              className="flex items-center gap-2.5 pl-3 pr-1.5 py-1 bg-market-card border border-market-border rounded-full hover:border-market-green/50 transition-colors"
            >
              <span className="text-xs font-semibold text-market-green tabular-nums">
                {formatKz(walletBalanceKz)}
              </span>
              <span className="hidden sm:inline text-xs font-medium text-white max-w-[110px] truncate">
                {user.name}
              </span>
              <div className="w-7 h-7 bg-market-card-lighter rounded-full flex items-center justify-center">
                <UserIcon className="w-4 h-4 text-market-text-muted" />
              </div>
            </Link>
          )}

          <button
            type="button"
            onClick={() => setMobileMenuOpen((v) => !v)}
            className="lg:hidden p-2 bg-market-card border border-market-border rounded-lg text-market-text-muted hover:text-white"
            aria-label="Menu"
          >
            {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>
      </nav>

      {mobileMenuOpen && (
        <div className="lg:hidden border-t border-market-border bg-market-card px-4 py-3 flex flex-wrap gap-2">
          {navLinks.map((item) => (
            <Link
              key={item.to}
              to={item.to}
              onClick={() => setMobileMenuOpen(false)}
              className="px-3 py-1.5 rounded-lg text-sm font-medium text-market-text-muted hover:text-white hover:bg-market-card-lighter"
            >
              {item.label}
            </Link>
          ))}
        </div>
      )}
    </header>
  );
};

export const SearchModal: React.FC<{
  isOpen: boolean;
  onClose: () => void;
  onSearch: (val: string) => void;
  markets: PredictionMarket[];
}> = ({ isOpen, onClose, onSearch, markets }) => {
  const [query, setQuery] = useState('');
  const navigate = useNavigate();

  if (!isOpen) return null;

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    onSearch(query);
    onClose();
    navigate('/');
  };

  const quickResults = query.trim()
    ? markets
        .filter(
          (m) =>
            m.status !== 'PENDING_APPROVAL' &&
            (m.question.toLowerCase().includes(query.toLowerCase()) ||
              inferMarketCategory(m).toLowerCase().includes(query.toLowerCase()))
        )
        .slice(0, 6)
    : [];

  const topicList = CASSOMA_CATEGORIES.filter((c) => c !== 'Todos');

  return (
    <div className="fixed inset-0 z-[100] flex items-start justify-center pt-20 px-4">
      <div onClick={onClose} className="absolute inset-0 bg-market-bg/85 backdrop-blur-sm" />
      <div className="relative w-full max-w-xl bg-market-card border border-market-border rounded-2xl shadow-2xl overflow-hidden">
        <form onSubmit={handleSearch} className="p-4 border-b border-market-border flex items-center gap-3">
          <Search className="w-5 h-5 text-market-text-muted shrink-0" />
          <input
            autoFocus
            type="text"
            placeholder="Pesquisar mercados..."
            className="flex-1 bg-transparent border-none outline-none text-base text-white font-medium"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              className="text-xs text-market-text-muted hover:text-white px-2 py-1"
            >
              Limpar
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 hover:bg-market-card-lighter rounded-lg transition-colors"
            aria-label="Fechar"
          >
            <X className="w-5 h-5 text-market-text-muted" />
          </button>
        </form>

        <div className="p-5 space-y-5 max-h-[65vh] overflow-y-auto no-scrollbar">
          {quickResults.length > 0 && (
            <div className="space-y-2">
              <div className="text-xs font-semibold text-market-text-muted">Resultados</div>
              <div className="divide-y divide-market-border/50 border border-market-border rounded-xl overflow-hidden">
                {quickResults.map((m) => {
                  const cat = inferMarketCategory(m);
                  const probPct = Math.round(getMarketOfficialProbA(m) * 100);
                  return (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => {
                        onClose();
                        navigate(`/market/${m.id}`);
                      }}
                      className="w-full flex items-center justify-between gap-3 p-3 bg-market-bg/40 hover:bg-market-card-lighter text-left transition-colors"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <MarketThumb
                          className="w-8 h-8 rounded-md"
                          isCrypto={cat === 'Crypto'}
                          fallbackLabel={cat}
                        />
                        <div className="min-w-0">
                          <div className="text-sm font-medium text-white truncate">{m.question}</div>
                          <div className="text-xs text-market-text-muted">{cat}</div>
                        </div>
                      </div>
                      <span className="text-sm font-semibold text-market-green tabular-nums shrink-0">
                        {probPct}%
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          <div className="space-y-2.5">
            <div className="text-xs font-semibold text-market-text-muted">Categorias</div>
            <div className="flex flex-wrap gap-2">
              {topicList.map((topic) => (
                <button
                  key={topic}
                  type="button"
                  onClick={() => {
                    onSearch('');
                    onClose();
                    navigate(`/?category=${encodeURIComponent(topic)}`);
                  }}
                  className="px-3 py-1.5 bg-market-card-lighter hover:bg-market-border rounded-lg text-xs font-medium text-white transition-colors border border-market-border"
                >
                  {topic}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export const Footer: React.FC = () => (
  <footer className="border-t border-market-border bg-market-card/40 py-8 px-4 md:px-8 mt-16">
    <div className="max-w-7xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-market-text-muted">
      <div className="flex items-center gap-2.5">
        <div className="w-6 h-6 bg-market-green rounded flex items-center justify-center text-market-bg font-bold text-xs">
          MP
        </div>
        <span className="font-semibold text-white">MarketPay Angola</span>
        <span>• © 2026</span>
      </div>
      <div className="flex flex-wrap items-center gap-5">
        <Link to="/" className="hover:text-white transition-colors">
          Mercados
        </Link>
        <Link to="/missoes" className="hover:text-white transition-colors">
          Missões
        </Link>
        <Link to="/portfolio" className="hover:text-white transition-colors">
          Portfólio
        </Link>
        <Link to="/activity" className="hover:text-white transition-colors">
          Atividade
        </Link>
        <Link to="/leaderboard" className="hover:text-white transition-colors">
          Classificação
        </Link>
        <Link to="/learn" className="hover:text-white transition-colors">
          Como funciona
        </Link>
      </div>
    </div>
  </footer>
);
