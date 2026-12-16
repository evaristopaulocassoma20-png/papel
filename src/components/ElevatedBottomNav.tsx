import React from 'react';
import { Compass, TrendingUp, Plus, User } from 'lucide-react';
import { AppTab } from './TopAppBar';

interface ElevatedBottomNavProps {
  activeTab: AppTab;
  onSelectTab: (tab: AppTab) => void;
  onCreateMission: () => void;
  pendingApprovalCount: number;
}

export const ElevatedBottomNav: React.FC<ElevatedBottomNavProps> = ({
  activeTab,
  onSelectTab,
  onCreateMission,
  pendingApprovalCount,
}) => {
  return (
    <div className="md:hidden fixed bottom-0 left-0 right-0 z-40 pointer-events-none px-3 pb-2.5">
      <nav
        aria-label="Navegação principal"
        className="pointer-events-auto relative max-w-md mx-auto h-[60px] rounded-xl bg-market-card/95 backdrop-blur-md border border-market-border grid grid-cols-4 items-center px-1 shadow-xl"
      >
        <button
          type="button"
          onClick={() => onSelectTab('explore')}
          className="relative flex flex-col items-center justify-center min-h-[44px] gap-0.5"
        >
          <span
            className={`w-9 h-7 rounded-lg flex items-center justify-center transition-colors ${
              activeTab === 'explore'
                ? 'bg-market-green/15 text-market-green'
                : 'text-market-text-muted'
            }`}
          >
            <Compass className="w-4 h-4 stroke-[2.2]" />
          </span>
          <span
            className={`text-[10px] tracking-tight ${
              activeTab === 'explore' ? 'font-bold text-white' : 'font-medium text-market-text-muted'
            }`}
          >
            Missões
          </span>
        </button>

        <button
          type="button"
          onClick={() => onSelectTab('markets')}
          className="relative flex flex-col items-center justify-center min-h-[44px] gap-0.5"
        >
          <span
            className={`w-9 h-7 rounded-lg flex items-center justify-center transition-colors ${
              activeTab === 'markets'
                ? 'bg-market-green/15 text-market-green'
                : 'text-market-text-muted'
            }`}
          >
            <TrendingUp className="w-4 h-4 stroke-[2.2]" />
          </span>
          <span
            className={`text-[10px] tracking-tight ${
              activeTab === 'markets' ? 'font-bold text-white' : 'font-medium text-market-text-muted'
            }`}
          >
            Mercados
          </span>
        </button>

        <button
          type="button"
          onClick={onCreateMission}
          className="relative flex flex-col items-center justify-center min-h-[44px] gap-0.5"
        >
          <span className="w-10 h-10 -mt-4 rounded-xl bg-market-green hover:bg-market-green-hover text-market-bg border-4 border-market-bg flex items-center justify-center shadow-lg transition-colors">
            <Plus className="w-5 h-5 stroke-[2.6]" />
          </span>
          <span className="text-[10px] font-bold text-market-green tracking-tight -mt-0.5">
            Criar
          </span>
        </button>

        <button
          type="button"
          onClick={() => onSelectTab('profile')}
          className="relative flex flex-col items-center justify-center min-h-[44px] gap-0.5"
        >
          <span
            className={`relative w-9 h-7 rounded-lg flex items-center justify-center transition-colors ${
              activeTab === 'profile'
                ? 'bg-market-green/15 text-market-green'
                : 'text-market-text-muted'
            }`}
          >
            <User className="w-4 h-4 stroke-[2.2]" />
            {pendingApprovalCount > 0 && (
              <span className="absolute -top-1 -right-1 min-w-[16px] h-4 px-1 rounded-full bg-market-green text-market-bg text-[9px] font-bold flex items-center justify-center">
                {pendingApprovalCount}
              </span>
            )}
          </span>
          <span
            className={`text-[10px] tracking-tight ${
              activeTab === 'profile' ? 'font-bold text-white' : 'font-medium text-market-text-muted'
            }`}
          >
            Portfólio
          </span>
        </button>
      </nav>
    </div>
  );
};
