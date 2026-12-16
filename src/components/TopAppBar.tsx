import React, { useState } from 'react';
import { Plus, Search, X, User as UserIcon, Menu } from 'lucide-react';
import { UserProfile } from '../types/blochen';
import { AnimatedKz } from './AnimatedNumber';

export type AppTab = 'explore' | 'markets' | 'profile';

interface TopAppBarProps {
  activeTab: AppTab;
  onSelectTab: (tab: AppTab) => void;
  onLogoClick: () => void;
  walletBalanceKz: number;
  onOpenDeposit: () => void;
  user: UserProfile;
  onOpenAuth: () => void;
  searchQuery?: string;
  onSearchChange?: (q: string) => void;
}

const NAV_ITEMS: { id: AppTab; label: string }[] = [
  { id: 'explore', label: 'Missões' },
  { id: 'markets', label: 'Mercados' },
  { id: 'profile', label: 'Portfólio' },
];

export const TopAppBar: React.FC<TopAppBarProps> = ({
  activeTab,
  onSelectTab,
  onLogoClick,
  walletBalanceKz,
  onOpenDeposit,
  user,
  onOpenAuth,
  searchQuery = '',
  onSearchChange,
}) => {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  return (
    <header className="sticky top-0 z-50 border-b border-market-border bg-market-bg/95 backdrop-blur-md">
      <nav className="max-w-7xl mx-auto px-4 md:px-8 h-16 flex items-center justify-between gap-4">
        {/* Left: Emerald Square Mark + Brand + Clean Links */}
        <div className="flex items-center gap-6 lg:gap-8 min-w-0">
          <button
            type="button"
            onClick={() => {
              setMobileMenuOpen(false);
              onLogoClick();
            }}
            className="flex items-center gap-2.5 text-left whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-market-green rounded-lg px-1"
            aria-label="BlochenMissao — Voltar ao início e limpar filtros"
          >
            <div className="w-8 h-8 bg-market-green rounded-lg flex items-center justify-center text-market-bg font-bold text-sm">
              BM
            </div>
            <span className="text-lg font-bold tracking-tight text-white">
              BlochenMissao
            </span>
          </button>

          <div className="hidden lg:flex items-center gap-1">
            {NAV_ITEMS.map((item) => {
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onSelectTab(item.id)}
                  className={`px-3 py-1.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap shrink-0 ${
                    isActive
                      ? 'text-market-green bg-market-green/10'
                      : 'text-market-text-muted hover:text-white hover:bg-market-card-lighter'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Right: Search Input + Balance/Profile Pill + Emerald Action */}
        <div className="flex items-center gap-2.5 sm:gap-3 shrink-0">
          {onSearchChange && (
            <div className="hidden md:flex items-center gap-2 px-3 py-1.5 w-56 lg:w-64 bg-market-card border border-market-border rounded-lg text-sm text-market-text-muted focus-within:border-market-green/50 transition-colors">
              <Search className="w-4 h-4 shrink-0" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => {
                  onSearchChange(e.target.value);
                  if (activeTab !== 'explore' && e.target.value.trim()) {
                    onSelectTab('explore');
                  }
                }}
                placeholder="Pesquisar..."
                className="bg-transparent text-sm text-market-text-main placeholder-market-text-muted focus:outline-none w-full"
                aria-label="Pesquisar na plataforma"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => onSearchChange('')}
                  className="p-0.5 text-market-text-muted hover:text-white"
                  aria-label="Limpar pesquisa"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          )}

          <button
            type="button"
            onClick={onOpenDeposit}
            className="market-button-primary flex items-center gap-1.5 text-xs sm:text-sm py-1.5 px-3"
            title="Carregar carteira em Kwanzas"
          >
            <Plus className="w-4 h-4 stroke-[2.5]" />
            <span>Carregar</span>
          </button>

          {user.isLoggedIn ? (
            <button
              type="button"
              onClick={() => onSelectTab('profile')}
              className="flex items-center gap-2.5 pl-3 pr-1.5 py-1 bg-market-card border border-market-border rounded-full hover:border-market-green/50 transition-colors whitespace-nowrap shrink-0"
              title="Abrir Meu Perfil e Carteira"
            >
              <AnimatedKz
                value={walletBalanceKz}
                className="text-xs font-semibold text-market-green tabular-nums"
              />
              <span className="hidden sm:inline text-xs font-medium text-white max-w-[110px] truncate">
                {user.name.split(' ')[0]}
              </span>
              <div className="w-7 h-7 bg-market-card-lighter rounded-full flex items-center justify-center text-[11px] font-bold text-market-text-muted">
                {user.avatarInitials || <UserIcon className="w-4 h-4" />}
              </div>
            </button>
          ) : (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => onSelectTab('profile')}
                className="hidden sm:flex items-center gap-1.5 px-3 py-1.5 bg-market-card border border-market-border rounded-full hover:border-market-green/50 transition-colors"
                title="Saldo disponível em SANDBOX"
              >
                <AnimatedKz
                  value={walletBalanceKz}
                  className="text-xs font-semibold text-market-green tabular-nums"
                />
              </button>
              <button
                type="button"
                onClick={onOpenAuth}
                className="market-button-outline flex items-center gap-2 text-xs sm:text-sm py-1.5 px-3 text-white border-market-border"
              >
                <UserIcon className="w-4 h-4 text-market-green" />
                <span>Entrar</span>
              </button>
            </div>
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
          {NAV_ITEMS.map((item) => {
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  onSelectTab(item.id);
                  setMobileMenuOpen(false);
                }}
                className={`px-3 py-1.5 rounded-lg text-sm font-medium ${
                  isActive
                    ? 'bg-market-green/10 text-market-green'
                    : 'text-market-text-muted hover:text-white hover:bg-market-card-lighter'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </div>
      )}
    </header>
  );
};
