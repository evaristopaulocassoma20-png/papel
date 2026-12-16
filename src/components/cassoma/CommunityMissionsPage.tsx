import React, { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Bell,
  Bookmark,
  CalendarClock,
  Heart,
  MapPin,
  MessageSquare,
  Plus,
  Search,
  Share2,
  Users,
} from 'lucide-react';
import {
  AppState,
  CATEGORY_META,
  Mission,
  MissionCategory,
} from '../../types/blochen';
import { formatKz } from '../../domain/ammEngine';
import { CreateMissionPayload, CreateMissionSheet } from '../CreateMissionSheet';
import { cn } from '../../domain/marketViewHelpers';

interface CommunityMissionsPageProps {
  state: AppState;
  onCreateMission: (payload: CreateMissionPayload) => Promise<boolean>;
  onToggleLike: (missionId: string) => Promise<boolean>;
  onToggleSave: (missionId: string) => Promise<boolean>;
  onMarkNotificationsRead: (notificationId?: string) => Promise<boolean>;
  addToast: (message: string, variant?: 'success' | 'error' | 'info') => void;
}

type MissionTab = 'ALL' | 'SAVED' | 'MINE';

export const CommunityMissionsPage: React.FC<CommunityMissionsPageProps> = ({
  state,
  onCreateMission,
  onToggleLike,
  onToggleSave,
  onMarkNotificationsRead,
  addToast,
}) => {
  const navigate = useNavigate();
  const [tab, setTab] = useState<MissionTab>('ALL');
  const [category, setCategory] = useState<string>('ALL');
  const [query, setQuery] = useState('');
  const [showCreateSheet, setShowCreateSheet] = useState(false);
  const [showNotifications, setShowNotifications] = useState(false);

  const likedSet = useMemo(
    () =>
      new Set(
        (state.mission_likes ?? [])
          .filter((l) => l.userId === state.user.id)
          .map((l) => l.missionId)
      ),
    [state.mission_likes, state.user.id]
  );

  const savedSet = useMemo(
    () =>
      new Set(
        (state.mission_saved ?? [])
          .filter((s) => s.userId === state.user.id)
          .map((s) => s.missionId)
      ),
    [state.mission_saved, state.user.id]
  );

  const myNotifications = useMemo(
    () => (state.mission_notifications ?? []).filter((n) => n.userId === state.user.id),
    [state.mission_notifications, state.user.id]
  );
  const unreadCount = useMemo(
    () => myNotifications.filter((n) => !n.isRead).length,
    [myNotifications]
  );

  const filteredMissions = useMemo(() => {
    const q = query.trim().toLowerCase();
    return state.missions.filter((m) => {
      if (tab === 'SAVED' && !savedSet.has(m.id)) return false;
      if (tab === 'MINE') {
        const isMine =
          m.creatorId === state.user.id ||
          (m.collaborators ?? []).some((c) => c.userId === state.user.id);
        if (!isMine) return false;
      }
      if (category !== 'ALL' && m.category !== category) return false;
      if (q) {
        const hay = `${m.title} ${m.description} ${m.locationLabel} ${m.creatorName}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [state.missions, tab, savedSet, state.user.id, category, query]);

  const handleShareMission = async (mission: Mission) => {
    const url = `${window.location.origin}/missoes/${mission.id}`;
    try {
      await navigator.clipboard.writeText(url);
      addToast('Link da missão copiado para partilha!', 'success');
    } catch {
      addToast(`Link: ${url}`, 'info');
    }
  };

  return (
    <div className="max-w-7xl mx-auto px-4 md:px-8 pt-8 pb-16 space-y-6">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-market-border pb-6">
        <div className="space-y-1.5">
          <div className="text-xs font-semibold text-market-green uppercase tracking-wider">
            MarketPay Community
          </div>
          <h1 className="text-2xl sm:text-3xl font-bold text-white tracking-tight">
            Missões &amp; Desafios Comunitários
          </h1>
          <p className="text-sm text-market-text-muted max-w-2xl">
            Participe, financie prémios e interaja diretamente em cada missão. Distribuição automática por aprovação: 93% Vencedor · 5% Criador · 2% MarketPay.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          {state.user.isLoggedIn && (
            <div className="relative">
              <button
                type="button"
                onClick={() => setShowNotifications((v) => !v)}
                className="px-3.5 py-2.5 rounded-lg bg-market-card border border-market-border hover:border-market-green/50 text-xs font-semibold text-white inline-flex items-center gap-2 cursor-pointer whitespace-nowrap"
              >
                <Bell className="w-4 h-4 text-market-text-muted" />
                <span>Respostas</span>
                {unreadCount > 0 && (
                  <span className="font-mono-kz font-bold text-market-green tabular-nums">
                    ({unreadCount})
                  </span>
                )}
              </button>

              {showNotifications && (
                <div className="absolute right-0 mt-2 w-80 sm:w-96 bg-market-card border border-market-border rounded-xl shadow-2xl z-40 overflow-hidden">
                  <div className="px-4 py-3 border-b border-market-border flex items-center justify-between">
                    <span className="text-xs font-bold text-white">
                      Notificações de Comentários
                    </span>
                    {unreadCount > 0 && (
                      <button
                        type="button"
                        onClick={() => onMarkNotificationsRead()}
                        className="text-[11px] font-semibold text-market-green hover:underline cursor-pointer"
                      >
                        Marcar todas lidas
                      </button>
                    )}
                  </div>
                  <div className="max-h-72 overflow-y-auto divide-y divide-market-border">
                    {myNotifications.length === 0 ? (
                      <div className="p-4 text-xs text-market-text-muted text-center">
                        Sem notificações de respostas ainda.
                      </div>
                    ) : (
                      myNotifications.slice(0, 12).map((n) => (
                        <button
                          key={n.id}
                          type="button"
                          onClick={async () => {
                            if (!n.isRead) await onMarkNotificationsRead(n.id);
                            setShowNotifications(false);
                            navigate(`/missoes/${n.missionId}`);
                          }}
                          className={cn(
                            'w-full text-left p-3 hover:bg-market-card-lighter transition-colors space-y-1 cursor-pointer',
                            !n.isRead && 'bg-market-green/5'
                          )}
                        >
                          <div className="text-xs text-white font-medium">{n.message}</div>
                          <div className="text-[11px] text-market-text-muted tabular-nums">
                            {new Date(n.createdAt).toLocaleString('pt-AO', {
                              day: '2-digit',
                              month: '2-digit',
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                          </div>
                        </button>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>
          )}

          <button
            type="button"
            onClick={() => {
              if (!state.user.isLoggedIn) {
                addToast('Inicie sessão para criar uma missão comunitária.', 'info');
                navigate('/login');
                return;
              }
              setShowCreateSheet(true);
            }}
            className="market-button-primary px-4 py-2.5 text-xs inline-flex items-center gap-2 whitespace-nowrap cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Criar Missão</span>
          </button>
        </div>
      </div>

      {/* Filter & Search Bar */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setTab('ALL')}
            className={cn(
              'px-3.5 py-2 rounded-lg text-xs font-semibold border transition-colors whitespace-nowrap cursor-pointer',
              tab === 'ALL'
                ? 'bg-market-green/15 border-market-green/40 text-market-green'
                : 'bg-market-card border-market-border text-market-text-muted hover:text-white'
            )}
          >
            Todas ({state.missions.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('SAVED')}
            className={cn(
              'px-3.5 py-2 rounded-lg text-xs font-semibold border transition-colors whitespace-nowrap cursor-pointer',
              tab === 'SAVED'
                ? 'bg-market-green/15 border-market-green/40 text-market-green'
                : 'bg-market-card border-market-border text-market-text-muted hover:text-white'
            )}
          >
            Guardadas ({savedSet.size})
          </button>
          <button
            type="button"
            onClick={() => setTab('MINE')}
            className={cn(
              'px-3.5 py-2 rounded-lg text-xs font-semibold border transition-colors whitespace-nowrap cursor-pointer',
              tab === 'MINE'
                ? 'bg-market-green/15 border-market-green/40 text-market-green'
                : 'bg-market-card border-market-border text-market-text-muted hover:text-white'
            )}
          >
            Minhas Missões
          </button>
        </div>

        <div className="flex flex-col sm:flex-row gap-2.5">
          <select
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            className="market-input text-xs py-2 sm:w-56"
          >
            <option value="ALL">Todas as Categorias</option>
            {Object.values(MissionCategory).map((cat) => (
              <option key={cat} value={cat}>
                {CATEGORY_META[cat].label}
              </option>
            ))}
          </select>

          <div className="relative sm:w-64">
            <Search className="w-4 h-4 text-market-text-muted absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Pesquisar missão..."
              className="market-input pl-9 py-2 text-xs w-full"
            />
          </div>
        </div>
      </div>

      {/* Mission Cards Grid */}
      {filteredMissions.length === 0 ? (
        <div className="market-card p-10 text-center space-y-2">
          <p className="text-sm font-semibold text-white">Nenhuma missão encontrada.</p>
          <p className="text-xs text-market-text-muted">
            Ajuste os filtros acima ou crie uma nova missão aberta à comunidade.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredMissions.map((m) => {
            const meta = CATEGORY_META[m.category] ?? CATEGORY_META[MissionCategory.DESAFIOS_URBANOS];
            const isLiked = likedSet.has(m.id);
            const isSaved = savedSet.has(m.id);
            const totalPrizeFundKz =
              (m.escrowRemainingKz ?? m.rewardPerSlotKz * m.totalSlots) +
              (m.communityFundedKz ?? 0);
            const fundingGoal = Math.max(1, m.fundingGoalKz ?? m.rewardPerSlotKz * m.totalSlots);
            const fundedCurrent = (m.rewardPerSlotKz * m.totalSlots) + (m.communityFundedKz ?? 0);
            const fundingPct = Math.min(100, Math.round((fundedCurrent / fundingGoal) * 100));

            return (
              <div
                key={m.id}
                className="market-card p-5 flex flex-col justify-between gap-4 hover:border-market-green/40 transition-colors"
              >
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-2 text-xs text-market-text-muted">
                    <span className="font-semibold truncate" style={{ color: meta.accentHex }}>
                      {meta.shortLabel}
                    </span>
                    <span className="tabular-nums shrink-0">
                      {m.status === 'EXPIRED'
                        ? 'Expirada'
                        : m.remainingSlots > 0
                          ? `${m.remainingSlots}/${m.totalSlots} vagas`
                          : 'Concluída'}
                    </span>
                  </div>

                  <Link
                    to={`/missoes/${m.id}`}
                    className="block text-base font-bold text-white hover:text-market-green leading-snug line-clamp-2 transition-colors"
                  >
                    {m.title}
                  </Link>

                  <p className="text-xs text-market-text-muted line-clamp-2 leading-relaxed">
                    {m.description}
                  </p>

                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-market-text-muted">
                    <span className="inline-flex items-center gap-1">
                      <MapPin className="w-3 h-3" />
                      <span>{m.locationLabel}</span>
                    </span>
                    <span>·</span>
                    <span className="inline-flex items-center gap-1">
                      <CalendarClock className="w-3 h-3" />
                      <span>Prazo: {m.deadlineLabel || '14 dias'}</span>
                    </span>
                  </div>
                </div>

                <div className="space-y-3 pt-3 border-t border-market-border">
                  <div className="flex items-baseline justify-between gap-2">
                    <div>
                      <div className="text-[11px] text-market-text-muted">Fundo de Recompensa</div>
                      <div className="text-lg font-bold text-market-green font-mono-kz tabular-nums">
                        {formatKz(m.escrowRemainingKz ?? m.rewardPerSlotKz * m.totalSlots)}
                      </div>
                    </div>
                    <div className="text-right text-[11px] text-market-text-muted tabular-nums">
                      <div>93% Vencedor · 5% Criador</div>
                      <div>2% MarketPay</div>
                    </div>
                  </div>

                  {m.allowCommunityFunding && (
                    <div className="space-y-1">
                      <div className="flex justify-between text-[11px] text-market-text-muted tabular-nums">
                        <span>Financiamento</span>
                        <span>
                          {formatKz(totalPrizeFundKz)} / {formatKz(fundingGoal)} ({fundingPct}%)
                        </span>
                      </div>
                      <div className="h-1.5 rounded-full bg-market-bg border border-market-border overflow-hidden">
                        <div
                          className="h-full bg-market-green transition-all"
                          style={{ width: `${fundingPct}%` }}
                        />
                      </div>
                    </div>
                  )}

                  <div className="flex items-center justify-between gap-2 pt-1">
                    <div className="flex items-center gap-3 text-xs text-market-text-muted tabular-nums">
                      <button
                        type="button"
                        onClick={() => onToggleLike(m.id)}
                        className={cn(
                          'inline-flex items-center gap-1 hover:text-white transition-colors cursor-pointer',
                          isLiked && 'text-market-red'
                        )}
                        title="Gostar"
                      >
                        <Heart className={cn('w-3.5 h-3.5', isLiked && 'fill-current')} />
                        <span>{m.likesCount ?? 0}</span>
                      </button>

                      <Link
                        to={`/missoes/${m.id}`}
                        className="inline-flex items-center gap-1 hover:text-white transition-colors"
                        title="Comentários"
                      >
                        <MessageSquare className="w-3.5 h-3.5" />
                        <span>{m.commentsCount ?? 0}</span>
                      </Link>

                      <span className="inline-flex items-center gap-1" title="Participantes">
                        <Users className="w-3.5 h-3.5" />
                        <span>{m.participantsCount ?? 0}</span>
                      </span>
                    </div>

                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => onToggleSave(m.id)}
                        className={cn(
                          'p-1.5 rounded-lg border border-market-border bg-market-bg hover:text-white transition-colors cursor-pointer',
                          isSaved ? 'text-market-green border-market-green/40' : 'text-market-text-muted'
                        )}
                        title={isSaved ? 'Guardada' : 'Guardar'}
                      >
                        <Bookmark className={cn('w-3.5 h-3.5', isSaved && 'fill-current')} />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleShareMission(m)}
                        className="p-1.5 rounded-lg border border-market-border bg-market-bg text-market-text-muted hover:text-white transition-colors cursor-pointer"
                        title="Partilhar"
                      >
                        <Share2 className="w-3.5 h-3.5" />
                      </button>
                      <Link
                        to={`/missoes/${m.id}`}
                        className="px-3 py-1.5 rounded-lg bg-market-green text-market-bg text-xs font-bold hover:opacity-90 whitespace-nowrap"
                      >
                        Ver Missão
                      </Link>
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {showCreateSheet && (
        <CreateMissionSheet
          walletBalanceKz={state.walletBalanceKz}
          isLoggedIn={state.user.isLoggedIn}
          onClose={() => setShowCreateSheet(false)}
          onCreate={onCreateMission}
          onOpenDeposit={() => navigate('/profile')}
        />
      )}
    </div>
  );
};
