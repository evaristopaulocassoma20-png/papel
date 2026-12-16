import React, { useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  Bell,
  Bookmark,
  CalendarClock,
  Check,
  CheckCircle2,
  Coins,
  Copy,
  Flag,
  Heart,
  Link2,
  MapPin,
  MessageSquare,
  Send,
  Share2,
  ShieldCheck,
  Trash2,
  UserPlus,
  Users,
  XCircle,
} from 'lucide-react';
import {
  AppState,
  CATEGORY_META,
  MissionCategory,
  ProofStatus,
} from '../types/blochen';
import {
  computeMissionPayoutBreakdown,
  formatKz,
} from '../domain/ammEngine';
import { cn, isAdminRole } from '../domain/marketViewHelpers';

interface MissionDetailPageProps {
  state: AppState;
  onToggleLike: (missionId: string) => Promise<boolean>;
  onToggleSave: (missionId: string) => Promise<boolean>;
  onParticipate: (missionId: string, subsidyRequested?: boolean) => Promise<boolean>;
  onFundMission: (
    missionId: string,
    kind: 'PRIZE_CONTRIBUTION' | 'PARTICIPANT_SUBSIDY',
    amountKz: number,
    note?: string
  ) => Promise<boolean>;
  onInviteCollaborator: (
    missionId: string,
    userId: string,
    userName: string,
    role: 'CO_HOST' | 'REVIEWER'
  ) => Promise<boolean>;
  onGrantSubsidy: (missionId: string, userId: string, amountKz: number) => Promise<boolean>;
  onAddComment: (missionId: string, content: string) => Promise<boolean>;
  onAddReply: (missionId: string, commentId: string, content: string) => Promise<boolean>;
  onDeleteComment: (missionId: string, commentId: string) => Promise<boolean>;
  onDeleteReply: (missionId: string, replyId: string) => Promise<boolean>;
  onReportComment: (
    missionId: string,
    commentId: string,
    targetType: 'COMMENT' | 'REPLY',
    targetId: string,
    reason: string
  ) => Promise<boolean>;
  onSubmitProof: (
    missionId: string,
    evidenceSummary: string,
    rulesCompletedCount: number,
    referredBy?: string
  ) => Promise<boolean>;
  onApproveProof: (proofId: string) => Promise<boolean>;
  onRejectProof: (proofId: string, reason?: string) => Promise<boolean>;
  onMarkNotificationsRead: (notificationId?: string) => Promise<boolean>;
  addToast: (message: string, variant?: 'success' | 'error' | 'info') => void;
}

export const MissionDetailPage: React.FC<MissionDetailPageProps> = ({
  state,
  onToggleLike,
  onToggleSave,
  onParticipate,
  onFundMission,
  onInviteCollaborator,
  onGrantSubsidy,
  onAddComment,
  onAddReply,
  onDeleteComment,
  onDeleteReply,
  onReportComment,
  onSubmitProof,
  onApproveProof,
  onRejectProof,
  onMarkNotificationsRead,
  addToast,
}) => {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const commentBoxRef = useRef<HTMLTextAreaElement | null>(null);
  const fundSectionRef = useRef<HTMLDivElement | null>(null);

  const mission = useMemo(
    () => state.missions.find((m) => m.id === id),
    [state.missions, id]
  );

  const rules = useMemo(() => {
    if (!mission) return [];
    return mission.checklistRules && mission.checklistRules.length > 0
      ? mission.checklistRules
      : [mission.verificationRules];
  }, [mission]);

  const [checkedRules, setCheckedRules] = useState<boolean[]>(() => rules.map(() => true));
  const [evidence, setEvidence] = useState('');
  const [requestSubsidyOnJoin, setRequestSubsidyOnJoin] = useState(false);

  // Comment & reply states
  const [commentText, setCommentText] = useState('');
  const [replyTargetId, setReplyTargetId] = useState<string | null>(null);
  const [replyText, setReplyText] = useState('');
  const [reportTarget, setReportTarget] = useState<{
    commentId: string;
    targetType: 'COMMENT' | 'REPLY';
    targetId: string;
  } | null>(null);
  const [reportReason, setReportReason] = useState('');

  // Community Funding states
  const [fundKind, setFundKind] = useState<'PRIZE_CONTRIBUTION' | 'PARTICIPANT_SUBSIDY'>(
    'PRIZE_CONTRIBUTION'
  );
  const [fundAmount, setFundAmount] = useState('2500');
  const [fundNote, setFundNote] = useState('');

  // Collaborator invite states
  const [collabUserId, setCollabUserId] = useState('');
  const [collabUserName, setCollabUserName] = useState('');
  const [collabRole, setCollabRole] = useState<'CO_HOST' | 'REVIEWER'>('REVIEWER');

  // Subsidy grant state
  const [subsidyGrantAmount, setSubsidyGrantAmount] = useState('1000');

  const [copiedLink, setCopiedLink] = useState(false);
  const [busyAction, setBusyAction] = useState<string | null>(null);

  if (!mission) {
    return (
      <div className="max-w-3xl mx-auto px-4 py-16">
        <div className="market-card p-8 text-center space-y-4">
          <h1 className="text-xl font-bold text-white">Missão não encontrada</h1>
          <Link to="/missoes" className="market-button-primary inline-block px-5 py-2.5 text-xs">
            Voltar às Missões
          </Link>
        </div>
      </div>
    );
  }

  const meta =
    CATEGORY_META[mission.category] ?? CATEGORY_META[MissionCategory.DESAFIOS_URBANOS];
  const isMod = isAdminRole(state.user.role);
  const isCreator = mission.creatorId === state.user.id;
  const isCollaborator = (mission.collaborators ?? []).some(
    (c) => c.userId === state.user.id
  );
  const canEvaluate = isCreator || isCollaborator || isMod;

  const viewerHasLiked = (state.mission_likes ?? []).some(
    (l) => l.missionId === mission.id && l.userId === state.user.id
  );
  const viewerHasSaved = (state.mission_saved ?? []).some(
    (s) => s.missionId === mission.id && s.userId === state.user.id
  );
  const participants = (state.mission_participants ?? []).filter(
    (p) => p.missionId === mission.id
  );
  const viewerIsParticipant = participants.some((p) => p.userId === state.user.id);
  const fundings = (state.mission_fundings ?? []).filter((f) => f.missionId === mission.id);
  const missionProofs = (state.proofs ?? []).filter((p) => p.missionId === mission.id);

  const visibleComments = (state.mission_comments ?? [])
    .filter((c) => c.missionId === mission.id)
    .filter((c) => isMod || (!c.isDeleted && !c.isHidden));

  const repliesByComment = new Map<string, typeof state.mission_comment_replies>();
  for (const r of state.mission_comment_replies ?? []) {
    if (r.missionId !== mission.id) continue;
    if (!isMod && (r.isDeleted || r.isHidden)) continue;
    const arr = repliesByComment.get(r.commentId) ?? [];
    arr.push(r);
    repliesByComment.set(r.commentId, arr);
  }

  const missionNotifications = (state.mission_notifications ?? []).filter(
    (n) => n.userId === state.user.id && n.missionId === mission.id && !n.isRead
  );

  const escrowRemainingKz =
    mission.escrowRemainingKz ??
    mission.rewardPerSlotKz * mission.remainingSlots + (mission.communityFundedKz ?? 0);
  const grossSlotKz =
    mission.remainingSlots > 0
      ? Math.floor(escrowRemainingKz / mission.remainingSlots)
      : mission.rewardPerSlotKz;
  const breakdown = computeMissionPayoutBreakdown(grossSlotKz);

  const fundingGoal = Math.max(1, mission.fundingGoalKz ?? mission.rewardPerSlotKz * mission.totalSlots);
  const fundedTotal =
    mission.rewardPerSlotKz * mission.totalSlots + (mission.communityFundedKz ?? 0);
  const fundingPct = Math.min(100, Math.round((fundedTotal / fundingGoal) * 100));

  const completedCount = checkedRules.filter(Boolean).length;
  const allRulesChecked = rules.length === 0 || completedCount === rules.length;

  const shareUrl =
    typeof window !== 'undefined'
      ? `${window.location.origin}/missoes/${mission.id}`
      : `https://marketpay.ao/missoes/${mission.id}`;

  const requireLoginOrRun = (fn: () => void) => {
    if (!state.user.isLoggedIn) {
      addToast('Inicie sessão para interagir com esta missão.', 'info');
      navigate('/login');
      return;
    }
    fn();
  };

  const handleShare = async () => {
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopiedLink(true);
      addToast('Link da missão copiado para partilha!', 'success');
      setTimeout(() => setCopiedLink(false), 2000);
    } catch {
      addToast(`Partilhe: ${shareUrl}`, 'info');
    }
  };

  const handleSubmitComment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!commentText.trim()) return;
    requireLoginOrRun(async () => {
      setBusyAction('comment');
      const ok = await onAddComment(mission.id, commentText.trim());
      setBusyAction(null);
      if (ok) setCommentText('');
    });
  };

  const handleSubmitReply = async (e: React.FormEvent, commentId: string) => {
    e.preventDefault();
    if (!replyText.trim()) return;
    requireLoginOrRun(async () => {
      setBusyAction(`reply-${commentId}`);
      const ok = await onAddReply(mission.id, commentId, replyText.trim());
      setBusyAction(null);
      if (ok) {
        setReplyText('');
        setReplyTargetId(null);
      }
    });
  };

  const handleSubmitReport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reportTarget || reportReason.trim().length < 4) return;
    requireLoginOrRun(async () => {
      setBusyAction('report');
      const ok = await onReportComment(
        mission.id,
        reportTarget.commentId,
        reportTarget.targetType,
        reportTarget.targetId,
        reportReason.trim()
      );
      setBusyAction(null);
      if (ok) {
        setReportTarget(null);
        setReportReason('');
      }
    });
  };

  const handleSubmitFund = async (e: React.FormEvent) => {
    e.preventDefault();
    const amt = Math.round(Number(fundAmount));
    if (!Number.isFinite(amt) || amt < 500) {
      addToast('Montante mínimo de financiamento é 500 Kz.', 'error');
      return;
    }
    requireLoginOrRun(async () => {
      setBusyAction('fund');
      const ok = await onFundMission(mission.id, fundKind, amt, fundNote.trim() || undefined);
      setBusyAction(null);
      if (ok) setFundNote('');
    });
  };

  const handleSubmitProofForm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!evidence.trim() || !allRulesChecked) return;
    requireLoginOrRun(async () => {
      setBusyAction('proof');
      const ok = await onSubmitProof(mission.id, evidence.trim(), completedCount);
      setBusyAction(null);
      if (ok) setEvidence('');
    });
  };

  return (
    <div className="max-w-7xl mx-auto px-4 md:px-8 pt-6 pb-24 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={() => navigate('/missoes')}
          className="px-3.5 py-2 rounded-lg bg-market-card border border-market-border text-xs font-semibold text-white hover:border-market-green/50 inline-flex items-center gap-2 cursor-pointer"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Voltar às Missões</span>
        </button>

        <div className="text-xs text-market-text-muted tabular-nums font-mono-kz">
          Escrow Ativo: <strong className="text-market-green">{formatKz(escrowRemainingKz)}</strong>
          {(mission.subsidyPoolKz ?? 0) > 0 && (
            <span className="ml-3">
              · Fundo Subsídios: <strong className="text-sky-400">{formatKz(mission.subsidyPoolKz ?? 0)}</strong>
            </span>
          )}
        </div>
      </div>

      {missionNotifications.length > 0 && (
        <div className="market-card p-4 border-market-green/40 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 text-xs text-white">
            <Bell className="w-4 h-4 text-market-green shrink-0" />
            <span>{missionNotifications[0].message}</span>
          </div>
          <button
            type="button"
            onClick={() => onMarkNotificationsRead(missionNotifications[0].id)}
            className="text-xs font-bold text-market-green hover:underline cursor-pointer"
          >
            Marcar como lida
          </button>
        </div>
      )}

      {/* Main Mission Header & Required Action Bar */}
      <div className="market-card p-5 sm:p-6 space-y-5">
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-2 text-xs text-market-text-muted">
            <span className="font-semibold" style={{ color: meta.accentHex }}>
              {meta.label}
            </span>
            <span>·</span>
            <span
              className={cn(
                'font-semibold',
                mission.status === 'OPEN' ? 'text-market-green' : 'text-amber-400'
              )}
            >
              {mission.status === 'OPEN'
                ? 'Aberta'
                : mission.status === 'EXPIRED'
                  ? 'Prazo Expirado'
                  : 'Concluída'}
            </span>
            <span>·</span>
            <span>Criada por {mission.creatorName}</span>
          </div>

          <h1 className="text-xl sm:text-2xl font-bold text-white leading-snug">
            {mission.title}
          </h1>

          <p className="text-sm text-market-text-main leading-relaxed">{mission.description}</p>
        </div>

        {/* Required Metrics Strip */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 pt-2 border-t border-market-border">
          <div className="p-3 rounded-xl bg-market-bg border border-market-border">
            <div className="text-[11px] text-market-text-muted">Participantes</div>
            <div className="text-sm font-bold text-white tabular-nums mt-0.5 flex items-center gap-1.5">
              <Users className="w-3.5 h-3.5 text-market-green" />
              <span>
                {mission.participantsCount ?? participants.length} ({mission.remainingSlots}/{mission.totalSlots} vagas)
              </span>
            </div>
          </div>
          <div className="p-3 rounded-xl bg-market-bg border border-market-border">
            <div className="text-[11px] text-market-text-muted">Gostos</div>
            <div className="text-sm font-bold text-white tabular-nums mt-0.5 flex items-center gap-1.5">
              <Heart className="w-3.5 h-3.5 text-market-red" />
              <span>{mission.likesCount ?? 0}</span>
            </div>
          </div>
          <div className="p-3 rounded-xl bg-market-bg border border-market-border">
            <div className="text-[11px] text-market-text-muted">Comentários</div>
            <div className="text-sm font-bold text-white tabular-nums mt-0.5 flex items-center gap-1.5">
              <MessageSquare className="w-3.5 h-3.5 text-sky-400" />
              <span>{mission.commentsCount ?? 0}</span>
            </div>
          </div>
          <div className="p-3 rounded-xl bg-market-bg border border-market-border">
            <div className="text-[11px] text-market-text-muted">Valor da Recompensa</div>
            <div className="text-sm font-bold text-market-green font-mono-kz tabular-nums mt-0.5">
              {formatKz(breakdown.grossPrizeKz)}
            </div>
          </div>
          <div className="p-3 rounded-xl bg-market-bg border border-market-border">
            <div className="text-[11px] text-market-text-muted">Financiamento</div>
            <div className="text-sm font-bold text-white tabular-nums mt-0.5">
              {fundingPct}% ({formatKz(fundedTotal)})
            </div>
          </div>
          <div className="p-3 rounded-xl bg-market-bg border border-market-border">
            <div className="text-[11px] text-market-text-muted">Prazo da Missão</div>
            <div className="text-sm font-bold text-white tabular-nums mt-0.5 flex items-center gap-1.5">
              <CalendarClock className="w-3.5 h-3.5 text-amber-400" />
              <span>{mission.deadlineLabel || '14 dias'}</span>
            </div>
          </div>
        </div>

        {/* Required 6 Action Buttons */}
        <div className="flex flex-wrap items-center gap-2.5 pt-2">
          <button
            type="button"
            disabled={mission.remainingSlots <= 0 || mission.status === 'EXPIRED' || busyAction === 'participate'}
            onClick={() =>
              requireLoginOrRun(async () => {
                setBusyAction('participate');
                await onParticipate(mission.id, requestSubsidyOnJoin);
                setBusyAction(null);
              })
            }
            className={cn(
              'px-4 py-2.5 rounded-lg text-xs font-bold inline-flex items-center gap-2 cursor-pointer whitespace-nowrap disabled:opacity-40',
              viewerIsParticipant
                ? 'bg-market-green/20 border border-market-green/40 text-market-green'
                : 'market-button-primary'
            )}
          >
            <CheckCircle2 className="w-4 h-4" />
            <span>{viewerIsParticipant ? 'A Participar' : 'Participar'}</span>
          </button>

          <button
            type="button"
            onClick={() => requireLoginOrRun(() => onToggleLike(mission.id))}
            className={cn(
              'px-3.5 py-2.5 rounded-lg border text-xs font-bold inline-flex items-center gap-2 cursor-pointer whitespace-nowrap transition-colors',
              viewerHasLiked
                ? 'bg-market-red/15 border-market-red/40 text-market-red'
                : 'bg-market-bg border-market-border text-white hover:border-market-red/40'
            )}
          >
            <Heart className={cn('w-4 h-4', viewerHasLiked && 'fill-current')} />
            <span>Gostar ({mission.likesCount ?? 0})</span>
          </button>

          <button
            type="button"
            onClick={() => {
              commentBoxRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
              commentBoxRef.current?.focus();
            }}
            className="px-3.5 py-2.5 rounded-lg bg-market-bg border border-market-border hover:border-sky-400/50 text-xs font-bold text-white inline-flex items-center gap-2 cursor-pointer whitespace-nowrap"
          >
            <MessageSquare className="w-4 h-4 text-sky-400" />
            <span>Comentar ({mission.commentsCount ?? 0})</span>
          </button>

          <button
            type="button"
            onClick={() =>
              fundSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' })
            }
            className="px-3.5 py-2.5 rounded-lg bg-market-bg border border-market-border hover:border-market-green/50 text-xs font-bold text-white inline-flex items-center gap-2 cursor-pointer whitespace-nowrap"
          >
            <Coins className="w-4 h-4 text-market-green" />
            <span>Financiar</span>
          </button>

          <button
            type="button"
            onClick={handleShare}
            className="px-3.5 py-2.5 rounded-lg bg-market-bg border border-market-border hover:border-white/40 text-xs font-bold text-white inline-flex items-center gap-2 cursor-pointer whitespace-nowrap"
          >
            {copiedLink ? <Copy className="w-4 h-4 text-market-green" /> : <Share2 className="w-4 h-4" />}
            <span>{copiedLink ? 'Link Copiado' : 'Partilhar'}</span>
          </button>

          <button
            type="button"
            onClick={() => requireLoginOrRun(() => onToggleSave(mission.id))}
            className={cn(
              'px-3.5 py-2.5 rounded-lg border text-xs font-bold inline-flex items-center gap-2 cursor-pointer whitespace-nowrap transition-colors',
              viewerHasSaved
                ? 'bg-market-green/15 border-market-green/40 text-market-green'
                : 'bg-market-bg border-market-border text-white hover:border-market-green/40'
            )}
          >
            <Bookmark className={cn('w-4 h-4', viewerHasSaved && 'fill-current')} />
            <span>{viewerHasSaved ? 'Guardada' : 'Guardar'}</span>
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-3 text-xs text-market-text-muted pt-1">
          <span className="inline-flex items-center gap-1">
            <MapPin className="w-3.5 h-3.5" />
            <span>{mission.locationLabel}</span>
          </span>
          {mission.optionalRewardDescription && (
            <>
              <span>·</span>
              <span className="text-sky-300">Bónus opcional: {mission.optionalRewardDescription}</span>
            </>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left 8 Columns */}
        <div className="lg:col-span-8 space-y-6">
          {/* Rules & Requirements */}
          <div className="market-card p-5 sm:p-6 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-market-green" />
                <h2 className="text-base font-bold text-white">Regras &amp; Requisitos</h2>
              </div>
              <span className="text-xs font-mono-kz text-market-text-muted tabular-nums">
                {completedCount}/{rules.length} confirmadas
              </span>
            </div>

            <p className="text-xs text-market-text-muted bg-market-bg rounded-xl p-3 border border-market-border">
              {mission.verificationRules}
            </p>

            {mission.requirements && mission.requirements.length > 0 && (
              <div className="space-y-1.5">
                <div className="text-xs font-semibold text-white">Requisitos</div>
                <ul className="list-disc list-inside text-xs text-market-text-muted space-y-1">
                  {mission.requirements.map((reqItem, i) => (
                    <li key={i}>{reqItem}</li>
                  ))}
                </ul>
              </div>
            )}

            <div className="space-y-2">
              {rules.map((ruleText, idx) => {
                const checked = checkedRules[idx] ?? false;
                return (
                  <button
                    key={idx}
                    type="button"
                    onClick={() =>
                      setCheckedRules((prev) => prev.map((v, i) => (i === idx ? !v : v)))
                    }
                    className={cn(
                      'w-full p-3 rounded-xl border text-left flex items-center gap-3 transition-colors cursor-pointer',
                      checked
                        ? 'bg-market-green/10 border-market-green/30 text-white'
                        : 'bg-market-bg border-market-border text-market-text-muted hover:text-white'
                    )}
                  >
                    <span
                      className={cn(
                        'w-5 h-5 rounded-md flex items-center justify-center shrink-0 border transition-colors',
                        checked
                          ? 'bg-market-green border-market-green text-market-bg'
                          : 'border-market-border bg-transparent'
                      )}
                    >
                      {checked && <Check className="w-3.5 h-3.5 stroke-[2.8]" />}
                    </span>
                    <span className="text-xs sm:text-sm font-medium">{ruleText}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Community Funding & Progress */}
          <div ref={fundSectionRef} className="market-card p-5 sm:p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Coins className="w-4 h-4 text-market-green" />
                <h2 className="text-base font-bold text-white">
                  Progresso do Financiamento Comunitário
                </h2>
              </div>
              <span className="text-xs font-mono-kz text-market-green tabular-nums">
                {formatKz(fundedTotal)} / {formatKz(fundingGoal)} ({fundingPct}%)
              </span>
            </div>

            <div className="h-2 rounded-full bg-market-bg border border-market-border overflow-hidden">
              <div
                style={{ width: `${fundingPct}%` }}
                className="h-full bg-market-green transition-all duration-300"
              />
            </div>

            <form onSubmit={handleSubmitFund} className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
              <select
                value={fundKind}
                onChange={(e) =>
                  setFundKind(e.target.value as 'PRIZE_CONTRIBUTION' | 'PARTICIPANT_SUBSIDY')
                }
                className="market-input text-xs py-2"
              >
                <option value="PRIZE_CONTRIBUTION">Reforçar Prémio</option>
                {mission.allowParticipantSubsidy && (
                  <option value="PARTICIPANT_SUBSIDY">Subsídio Participantes</option>
                )}
              </select>
              <input
                type="number"
                min={500}
                step={500}
                value={fundAmount}
                onChange={(e) => setFundAmount(e.target.value)}
                placeholder="Montante (Kz)"
                className="market-input text-xs py-2 font-mono-kz tabular-nums"
              />
              <input
                type="text"
                value={fundNote}
                onChange={(e) => setFundNote(e.target.value)}
                placeholder="Nota de apoio (opcional)"
                className="market-input text-xs py-2"
              />
              <button
                type="submit"
                disabled={busyAction === 'fund'}
                className="market-button-primary py-2 text-xs cursor-pointer whitespace-nowrap"
              >
                Financiar Agora
              </button>
            </form>

            {fundings.length > 0 && (
              <div className="divide-y divide-market-border rounded-xl bg-market-bg border border-market-border">
                {fundings.slice(0, 6).map((f) => (
                  <div
                    key={f.id}
                    className="px-3.5 py-2.5 flex items-center justify-between text-xs gap-2"
                  >
                    <div>
                      <span className="font-semibold text-white">{f.funderName}</span>
                      <span className="text-market-text-muted ml-2">
                        · {f.kind === 'PRIZE_CONTRIBUTION' ? 'Prémio' : 'Subsídio'}
                        {f.note ? ` · "${f.note}"` : ''}
                      </span>
                    </div>
                    <span className="font-mono-kz font-bold text-market-green tabular-nums shrink-0">
                      +{formatKz(f.amountKz)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Creator / Collaborators & Submission Evaluation Panel */}
          {(canEvaluate || participants.length > 0) && (
            <div className="market-card p-5 sm:p-6 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-base font-bold text-white">
                  Participantes, Colaboradores &amp; Avaliação
                </h2>
                <span className="text-xs text-market-text-muted tabular-nums">
                  {participants.length} participantes · {missionProofs.length} submissões
                </span>
              </div>

              {(isCreator || isMod) && (
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    if (!collabUserId.trim() || !collabUserName.trim()) return;
                    setBusyAction('collab');
                    const ok = await onInviteCollaborator(
                      mission.id,
                      collabUserId.trim(),
                      collabUserName.trim(),
                      collabRole
                    );
                    setBusyAction(null);
                    if (ok) {
                      setCollabUserId('');
                      setCollabUserName('');
                    }
                  }}
                  className="p-3.5 rounded-xl bg-market-bg border border-market-border space-y-2.5"
                >
                  <div className="text-xs font-semibold text-white flex items-center gap-1.5">
                    <UserPlus className="w-3.5 h-3.5 text-market-green" />
                    Convidar Colaborador para Avaliar Submissões
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-4 gap-2">
                    <input
                      type="text"
                      value={collabUserId}
                      onChange={(e) => setCollabUserId(e.target.value)}
                      placeholder="ID (ex: google-ana@ao)"
                      className="market-input text-xs py-2"
                    />
                    <input
                      type="text"
                      value={collabUserName}
                      onChange={(e) => setCollabUserName(e.target.value)}
                      placeholder="Nome do colaborador"
                      className="market-input text-xs py-2"
                    />
                    <select
                      value={collabRole}
                      onChange={(e) => setCollabRole(e.target.value as 'CO_HOST' | 'REVIEWER')}
                      className="market-input text-xs py-2"
                    >
                      <option value="REVIEWER">Avaliador</option>
                      <option value="CO_HOST">Co-Anfitrião</option>
                    </select>
                    <button
                      type="submit"
                      disabled={busyAction === 'collab'}
                      className="market-button-primary py-2 text-xs cursor-pointer"
                    >
                      Convidar
                    </button>
                  </div>
                  {(mission.collaborators ?? []).length > 0 && (
                    <div className="text-[11px] text-market-text-muted pt-1">
                      Colaboradores:{' '}
                      {(mission.collaborators ?? [])
                        .map((c) => `${c.userName} (${c.role})`)
                        .join(' · ')}
                    </div>
                  )}
                </form>
              )}

              {/* Participants list */}
              {participants.length > 0 && (
                <div className="space-y-2">
                  <div className="text-xs font-semibold text-market-text-muted">
                    Participantes Inscritos ({participants.length})
                  </div>
                  <div className="divide-y divide-market-border rounded-xl bg-market-bg border border-market-border">
                    {participants.map((p) => (
                      <div
                        key={p.id}
                        className="px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs"
                      >
                        <div>
                          <span className="font-semibold text-white">{p.userName}</span>
                          <span className="text-market-text-muted ml-2">
                            · Estado: {p.status}
                            {p.subsidyRequested ? ' · Pediu subsídio' : ''}
                            {(p.subsidyGrantedKz ?? 0) > 0
                              ? ` · Recebeu ${formatKz(p.subsidyGrantedKz ?? 0)}`
                              : ''}
                          </span>
                        </div>
                        {canEvaluate &&
                          p.userId !== state.user.id &&
                          (mission.subsidyPoolKz ?? 0) >= 100 && (
                            <div className="flex items-center gap-1.5">
                              <input
                                type="number"
                                min={100}
                                max={mission.subsidyPoolKz ?? 0}
                                value={subsidyGrantAmount}
                                onChange={(e) => setSubsidyGrantAmount(e.target.value)}
                                className="market-input w-20 py-1 text-[11px] font-mono-kz"
                              />
                              <button
                                type="button"
                                onClick={() =>
                                  onGrantSubsidy(
                                    mission.id,
                                    p.userId,
                                    Math.round(Number(subsidyGrantAmount) || 0)
                                  )
                                }
                                className="px-2.5 py-1 rounded bg-sky-500/20 border border-sky-500/40 text-sky-300 text-[11px] font-bold cursor-pointer"
                              >
                                Atribuir Subsídio
                              </button>
                            </div>
                          )}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Proofs Evaluation */}
              {missionProofs.length > 0 && (
                <div className="space-y-2">
                  <div className="text-xs font-semibold text-market-text-muted">
                    Submissões para Avaliação ({missionProofs.length})
                  </div>
                  <div className="space-y-2.5">
                    {missionProofs.map((prf) => {
                      const isSelf = prf.participantId === state.user.id;
                      return (
                        <div
                          key={prf.id}
                          className="p-3.5 rounded-xl bg-market-bg border border-market-border space-y-2 text-xs"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div>
                              <span className="font-bold text-white">{prf.participantName}</span>
                              <span className="text-market-text-muted ml-2">
                                · {new Date(prf.submittedAt).toLocaleString('pt-AO')}
                              </span>
                            </div>
                            <span
                              className={cn(
                                'font-bold',
                                prf.status === ProofStatus.APPROVED
                                  ? 'text-market-green'
                                  : prf.status === ProofStatus.REJECTED
                                    ? 'text-market-red'
                                    : 'text-amber-400'
                              )}
                            >
                              {prf.status === ProofStatus.APPROVED
                                ? `Aprovado (${formatKz(prf.netPaidKz)})`
                                : prf.status === ProofStatus.REJECTED
                                  ? 'Rejeitado'
                                  : 'Pendente'}
                            </span>
                          </div>
                          <p className="text-market-text-main">{prf.evidenceSummary}</p>

                          {canEvaluate && prf.status === ProofStatus.PENDING && (
                            <div className="flex flex-wrap items-center gap-2 pt-1">
                              {isSelf ? (
                                <span className="text-[11px] text-amber-400">
                                  Regra de imparcialidade: não pode aprovar a sua própria submissão.
                                </span>
                              ) : (
                                <>
                                  <button
                                    type="button"
                                    disabled={busyAction === prf.id}
                                    onClick={async () => {
                                      setBusyAction(prf.id);
                                      await onApproveProof(prf.id);
                                      setBusyAction(null);
                                    }}
                                    className="px-3 py-1.5 rounded-lg bg-market-green text-market-bg font-bold inline-flex items-center gap-1 cursor-pointer"
                                  >
                                    <Check className="w-3.5 h-3.5" />
                                    <span>Aprovar (93% / 5% / 2%)</span>
                                  </button>
                                  <button
                                    type="button"
                                    disabled={busyAction === prf.id}
                                    onClick={async () => {
                                      setBusyAction(prf.id);
                                      await onRejectProof(prf.id);
                                      setBusyAction(null);
                                    }}
                                    className="px-3 py-1.5 rounded-lg bg-market-red/15 border border-market-red/30 text-market-red font-bold inline-flex items-center gap-1 cursor-pointer"
                                  >
                                    <XCircle className="w-3.5 h-3.5" />
                                    <span>Rejeitar</span>
                                  </button>
                                </>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Dedicated Per-Mission Comments & Replies Section */}
          <div className="market-card p-5 sm:p-6 space-y-5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <MessageSquare className="w-4 h-4 text-sky-400" />
                <h2 className="text-base font-bold text-white">
                  Comentários desta Missão ({mission.commentsCount ?? visibleComments.length})
                </h2>
              </div>
              <span className="text-xs text-market-text-muted">
                Conversa exclusiva desta missão
              </span>
            </div>

            <form onSubmit={handleSubmitComment} className="space-y-2.5">
              <textarea
                ref={commentBoxRef}
                rows={3}
                value={commentText}
                onChange={(e) => setCommentText(e.target.value)}
                placeholder={
                  state.user.isLoggedIn
                    ? 'Escreva uma dúvida, sugestão ou atualização sobre esta missão...'
                    : 'Inicie sessão para comentar nesta missão...'
                }
                className="market-input text-xs sm:text-sm"
              />
              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={busyAction === 'comment' || commentText.trim().length < 2}
                  className="market-button-primary px-4 py-2 text-xs inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>Publicar Comentário</span>
                </button>
              </div>
            </form>

            {reportTarget && (
              <form
                onSubmit={handleSubmitReport}
                className="p-3.5 rounded-xl bg-market-bg border border-amber-500/40 space-y-2"
              >
                <div className="flex items-center justify-between text-xs">
                  <span className="font-bold text-amber-400">Denunciar conteúdo à moderação</span>
                  <button
                    type="button"
                    onClick={() => setReportTarget(null)}
                    className="text-market-text-muted hover:text-white cursor-pointer"
                  >
                    Cancelar
                  </button>
                </div>
                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    required
                    type="text"
                    value={reportReason}
                    onChange={(e) => setReportReason(e.target.value)}
                    placeholder="Motivo da denúncia (ex: spam, linguagem ofensiva)..."
                    className="market-input flex-1 py-2 text-xs"
                  />
                  <button
                    type="submit"
                    disabled={busyAction === 'report' || reportReason.trim().length < 4}
                    className="px-3.5 py-2 rounded-lg bg-amber-500 text-market-bg text-xs font-bold cursor-pointer"
                  >
                    Enviar Denúncia
                  </button>
                </div>
              </form>
            )}

            {visibleComments.length === 0 ? (
              <div className="p-6 rounded-xl bg-market-bg border border-market-border text-center text-xs text-market-text-muted">
                Ainda não existem comentários nesta missão. Seja o primeiro a conversar!
              </div>
            ) : (
              <div className="space-y-3">
                {visibleComments.map((c) => {
                  const replies = repliesByComment.get(c.id) ?? [];
                  const isAuthor = c.authorId === state.user.id;
                  return (
                    <div
                      key={c.id}
                      className="p-4 rounded-xl bg-market-bg border border-market-border space-y-3"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                        <div className="flex items-center gap-2">
                          <span className="font-bold text-white">{c.authorName}</span>
                          {c.authorId === mission.creatorId && (
                            <span className="text-[11px] font-semibold text-market-green">
                              · Criador
                            </span>
                          )}
                          <span className="text-[11px] text-market-text-muted tabular-nums">
                            ·{' '}
                            {new Date(c.createdAt).toLocaleString('pt-AO', {
                              day: '2-digit',
                              month: '2-digit',
                              year: 'numeric',
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                          </span>
                        </div>

                        <div className="flex items-center gap-3 text-[11px] text-market-text-muted">
                          {!c.isDeleted && !c.isHidden && (
                            <>
                              <button
                                type="button"
                                onClick={() => {
                                  setReplyTargetId(replyTargetId === c.id ? null : c.id);
                                  setReplyText('');
                                }}
                                className="hover:text-white cursor-pointer"
                              >
                                Responder
                              </button>
                              {!isAuthor && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setReportTarget({
                                      commentId: c.id,
                                      targetType: 'COMMENT',
                                      targetId: c.id,
                                    })
                                  }
                                  className="hover:text-amber-400 inline-flex items-center gap-1 cursor-pointer"
                                >
                                  <Flag className="w-3 h-3" />
                                  <span>Denunciar</span>
                                </button>
                              )}
                            </>
                          )}
                          {(isAuthor || isMod) && !c.isDeleted && (
                            <button
                              type="button"
                              onClick={() => onDeleteComment(mission.id, c.id)}
                              className="hover:text-market-red inline-flex items-center gap-1 cursor-pointer"
                            >
                              <Trash2 className="w-3 h-3" />
                              <span>Eliminar</span>
                            </button>
                          )}
                        </div>
                      </div>

                      <p className="text-xs sm:text-sm text-market-text-main leading-relaxed">
                        {c.isDeleted
                          ? '[Comentário eliminado pelo autor — auditoria preservada]'
                          : c.isHidden
                            ? `[Ocultado pela moderação: ${c.hiddenReason || 'violação de regras'}]`
                            : c.content}
                      </p>

                      {replyTargetId === c.id && (
                        <form
                          onSubmit={(e) => handleSubmitReply(e, c.id)}
                          className="flex flex-col sm:flex-row gap-2 pl-3 border-l-2 border-market-green/40"
                        >
                          <input
                            required
                            type="text"
                            value={replyText}
                            onChange={(e) => setReplyText(e.target.value)}
                            placeholder={`Responder a ${c.authorName}...`}
                            className="market-input flex-1 py-1.5 text-xs"
                          />
                          <button
                            type="submit"
                            disabled={busyAction === `reply-${c.id}`}
                            className="market-button-primary px-3 py-1.5 text-xs cursor-pointer whitespace-nowrap"
                          >
                            Enviar Resposta
                          </button>
                        </form>
                      )}

                      {replies.length > 0 && (
                        <div className="space-y-2 pl-4 border-l-2 border-market-border">
                          {replies.map((r) => {
                            const isReplyAuthor = r.authorId === state.user.id;
                            return (
                              <div key={r.id} className="pt-1 space-y-1 text-xs">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  <div className="flex items-center gap-2">
                                    <span className="font-semibold text-white">{r.authorName}</span>
                                    <span className="text-[11px] text-market-text-muted tabular-nums">
                                      ·{' '}
                                      {new Date(r.createdAt).toLocaleString('pt-AO', {
                                        day: '2-digit',
                                        month: '2-digit',
                                        hour: '2-digit',
                                        minute: '2-digit',
                                      })}
                                    </span>
                                  </div>
                                  <div className="flex items-center gap-2.5 text-[11px] text-market-text-muted">
                                    {!isReplyAuthor && !r.isDeleted && !r.isHidden && (
                                      <button
                                        type="button"
                                        onClick={() =>
                                          setReportTarget({
                                            commentId: c.id,
                                            targetType: 'REPLY',
                                            targetId: r.id,
                                          })
                                        }
                                        className="hover:text-amber-400 cursor-pointer"
                                      >
                                        Denunciar
                                      </button>
                                    )}
                                    {(isReplyAuthor || isMod) && !r.isDeleted && (
                                      <button
                                        type="button"
                                        onClick={() => onDeleteReply(mission.id, r.id)}
                                        className="hover:text-market-red cursor-pointer"
                                      >
                                        Eliminar
                                      </button>
                                    )}
                                  </div>
                                </div>
                                <p className="text-market-text-main">
                                  {r.isDeleted
                                    ? '[Resposta eliminada pelo autor]'
                                    : r.isHidden
                                      ? '[Ocultada pela moderação]'
                                      : r.content}
                                </p>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* Right 4 Columns Sticky Payout & Proof Submission */}
        <div className="lg:col-span-4 lg:sticky lg:top-20 space-y-4">
          <div className="market-card p-5 space-y-5">
            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs text-market-text-muted">
                <span>Vagas Disponíveis</span>
                <span className="font-mono-kz text-white font-semibold tabular-nums">
                  {mission.remainingSlots}/{mission.totalSlots}
                </span>
              </div>
              <div className="h-2 rounded-full bg-market-bg border border-market-border overflow-hidden">
                <div
                  style={{
                    width: `${
                      mission.totalSlots > 0
                        ? Math.round((mission.remainingSlots / mission.totalSlots) * 100)
                        : 0
                    }%`,
                  }}
                  className="h-full rounded-full bg-market-green transition-all duration-300"
                />
              </div>
            </div>

            {/* 2% / 5% / 93% Distribution Panel */}
            <div className="rounded-xl bg-market-bg border border-market-border p-4 space-y-2 text-xs font-mono-kz tabular-nums">
              <div className="flex justify-between text-market-text-muted">
                <span>Fundo Elegível p/ Vaga (100%)</span>
                <span className="text-white font-semibold">{formatKz(breakdown.grossPrizeKz)}</span>
              </div>
              <div className="flex justify-between text-market-text-muted">
                <span>MarketPay (2%)</span>
                <span className="text-amber-400">{formatKz(breakdown.platformFeeKz)}</span>
              </div>
              <div className="flex justify-between text-market-text-muted">
                <span>Criador da Missão (5%)</span>
                <span className="text-sky-400">{formatKz(breakdown.creatorShareKz)}</span>
              </div>
              <div className="flex justify-between text-market-green font-bold pt-2 border-t border-market-border text-sm">
                <span>Vencedor(es) (93%)</span>
                <span>{formatKz(breakdown.winnerNetKz)}</span>
              </div>
            </div>

            {mission.allowParticipantSubsidy && !viewerIsParticipant && (
              <label className="flex items-center gap-2 text-xs text-market-text-muted cursor-pointer">
                <input
                  type="checkbox"
                  checked={requestSubsidyOnJoin}
                  onChange={(e) => setRequestSubsidyOnJoin(e.target.checked)}
                  className="accent-market-green"
                />
                Solicitar subsídio de participante ao inscrever-se
              </label>
            )}

            <form onSubmit={handleSubmitProofForm} className="space-y-3.5">
              <div>
                <label className="block text-xs font-semibold text-market-text-main mb-1.5">
                  Enviar Prova / Comprovativo de Execução
                </label>
                <textarea
                  required
                  rows={3}
                  value={evidence}
                  onChange={(e) => setEvidence(e.target.value)}
                  placeholder="Descreva a evidência, link de vídeo/foto, coordenadas ou relatório..."
                  className="market-input text-xs sm:text-sm"
                />
              </div>

              {!allRulesChecked && (
                <p className="text-[11px] text-amber-400">
                  Confirme todas as regras obrigatórias na lista à esquerda antes de enviar.
                </p>
              )}

              <button
                type="submit"
                disabled={
                  mission.remainingSlots <= 0 ||
                  mission.status === 'EXPIRED' ||
                  !allRulesChecked ||
                  busyAction === 'proof'
                }
                className="market-button-primary w-full py-3 text-sm inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-40"
              >
                <Send className="w-4 h-4" />
                <span>
                  {mission.remainingSlots > 0
                    ? `Submeter Prova · ${formatKz(breakdown.winnerNetKz)}`
                    : 'Vagas Esgotadas'}
                </span>
              </button>
            </form>

            <div className="pt-3 border-t border-market-border space-y-2 text-[11px] text-market-text-muted">
              <div className="flex items-center gap-1.5 font-semibold text-white">
                <Link2 className="w-3.5 h-3.5 text-market-green" />
                <span>Link direto desta missão</span>
              </div>
              <div className="font-mono-kz truncate text-market-text-muted">{shareUrl}</div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
