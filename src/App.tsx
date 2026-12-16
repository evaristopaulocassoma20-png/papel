/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import {
  AppState,
  LpEntityType,
  MarketRealtimeEvent,
  MarketSide,
  OrderAction,
  OrderKind,
  PaymentMethod,
  PlatformFeeConfig,
  ProgramApplicationStatus,
  UserRole,
} from './types/blochen';
import { applyRealtimeMarketEvent } from './domain/realtimeSync';
import { loadLocalState, saveLocalState } from './data/seedData';
import { Navbar, SearchModal, Footer } from './components/cassoma/Navbar';
import { HomePage } from './components/cassoma/HomePage';
import { MarketDetailView } from './components/cassoma/MarketDetailView';
import { PortfolioView } from './components/cassoma/PortfolioView';
import {
  ActivityPage,
  LeaderboardPage,
  LearnPage,
} from './components/cassoma/ActivityAndLeaderboard';
import { CreateMarketPage } from './components/cassoma/CreateMarketPage';
import { UserProfilePage, LoginPage } from './components/cassoma/UserProfileAndLogin';
import { AdminDashboard } from './components/cassoma/AdminDashboard';
import { CommunityMissionsPage } from './components/cassoma/CommunityMissionsPage';
import { MissionDetailPage } from './components/MissionDetailPage';
import type { CreateMissionPayload } from './components/CreateMissionSheet';

interface ToastItem {
  id: string;
  message: string;
  variant: 'success' | 'error' | 'info';
}

export default function App() {
  const [state, setState] = useState<AppState>(() => loadLocalState());
  const [selectedCategory, setSelectedCategory] = useState<string>('Todos');
  const [searchQuery, setSearchQuery] = useState('');
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const addToast = useCallback(
    (message: string, variant: 'success' | 'error' | 'info' = 'success') => {
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      setToasts((prev) => [...prev.slice(-3), { id, message, variant }]);
      setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, 3800);
    },
    []
  );

  useEffect(() => {
    saveLocalState(state);
  }, [state]);

  const refreshStateFromServer = useCallback(async () => {
    try {
      const res = await fetch('/api/state');
      if (!res.ok) return;
      const serverState = (await res.json()) as AppState | null;
      if (serverState && Array.isArray(serverState.markets)) {
        setState(serverState);
      }
    } catch {
      // Keep local state if server is temporarily unreachable
    }
  }, []);

  // Hydrate authoritative backend state on mount
  useEffect(() => {
    refreshStateFromServer();
  }, [refreshStateFromServer]);

  // Real-time WebSocket (/ws) + SSE (/api/events) subscription for instant multi-user sync
  useEffect(() => {
    let active = true;
    let ws: WebSocket | null = null;
    let sse: EventSource | null = null;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;

    let syncTimer: ReturnType<typeof setTimeout> | null = null;

    const scheduleStateSync = () => {
      if (syncTimer) clearTimeout(syncTimer);
      syncTimer = setTimeout(() => {
        if (active) refreshStateFromServer();
      }, 180);
    };

    const handleRealtimePayload = (rawData: string) => {
      if (!active) return;
      try {
        const event = JSON.parse(rawData) as MarketRealtimeEvent | { type: string };
        if (!event || !event.type || event.type === 'connected') return;
        if (event.type === 'state:reset') {
          refreshStateFromServer();
          return;
        }
        const marketEv = event as MarketRealtimeEvent;
        setState((prev) => applyRealtimeMarketEvent(prev, marketEv));
        if (marketEv.type === 'market:updated' && (marketEv.executedQuantity ?? 0) > 0) {
          scheduleStateSync();
        }
      } catch {
        // Ignore malformed event payloads
      }
    };

    const startSseFallback = () => {
      if (!active || sse || typeof EventSource === 'undefined') return;
      try {
        sse = new EventSource('/api/events');
        sse.onmessage = (ev) => handleRealtimePayload(ev.data);
        sse.onerror = () => {
          sse?.close();
          sse = null;
        };
      } catch {
        // Ignore SSE fallback failures
      }
    };

    const connectWebSocket = () => {
      if (!active) return;
      try {
        const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
        ws = new WebSocket(`${protocol}//${window.location.host}/ws`);
        ws.onopen = () => {
          if (sse) {
            sse.close();
            sse = null;
          }
        };
        ws.onmessage = (ev) => handleRealtimePayload(String(ev.data));
        ws.onclose = () => {
          ws = null;
          if (!active) return;
          startSseFallback();
          reconnectTimer = setTimeout(connectWebSocket, 2500);
        };
        ws.onerror = () => {
          ws?.close();
        };
      } catch {
        startSseFallback();
      }
    };

    connectWebSocket();

    return () => {
      active = false;
      if (syncTimer) clearTimeout(syncTimer);
      if (reconnectTimer) clearTimeout(reconnectTimer);
      if (ws) ws.close();
      if (sse) sse.close();
    };
  }, [refreshStateFromServer]);

  const apiRequest = useCallback(
    async (
      url: string,
      method: 'POST' | 'PATCH' | 'DELETE',
      body?: unknown,
      fallbackSuccessMsg?: string
    ): Promise<boolean> => {
      try {
        const headers: Record<string, string> = {};
        if (body !== undefined) {
          headers['Content-Type'] = 'application/json';
        }
        if (method === 'POST' || method === 'PATCH') {
          headers['Idempotency-Key'] = `idem-${Date.now()}-${Math.random()
            .toString(36)
            .slice(2, 10)}`;
        }
        const res = await fetch(url, {
          method,
          headers: Object.keys(headers).length > 0 ? headers : undefined,
          body: body !== undefined ? JSON.stringify(body) : undefined,
        });
        const data = await res.json();
        if (!res.ok) {
          addToast(data?.error ?? 'Operação recusada pelo servidor.', 'error');
          return false;
        }
        if (data?.state) {
          const nextState = data.state as AppState;
          if (url === '/api/sandbox/reset') {
            setState(nextState);
          } else {
            // Preserve any newer market version already delivered by WebSocket
            setState((prev) => {
              const prevById = new Map(prev.markets.map((m) => [m.id, m]));
              return {
                ...nextState,
                markets: nextState.markets.map((m) => {
                  const existing = prevById.get(m.id);
                  if (existing && (existing.version ?? 0) > (m.version ?? 0)) {
                    return existing;
                  }
                  return m;
                }),
              };
            });
          }
        }
        if (data?.message || fallbackSuccessMsg) {
          addToast(data?.message ?? fallbackSuccessMsg!, 'success');
        }
        return true;
      } catch {
        addToast('Erro de comunicação com o backend autoritativo.', 'error');
        return false;
      }
    },
    [addToast]
  );

  // Auth & Wallet handlers
  const handleLogin = async (name: string, email: string) => {
    await apiRequest('/api/auth/login', 'POST', { name, email });
  };

  const handleLogout = async () => {
    await apiRequest('/api/auth/logout', 'POST');
  };

  const handleDeposit = async (amountKz: number, method: PaymentMethod) => {
    await apiRequest('/api/wallet/deposit', 'POST', { amountKz, method });
  };

  const handleWithdraw = async (
    amountKz: number,
    method: PaymentMethod,
    destination: string
  ) => {
    await apiRequest('/api/wallet/withdraw', 'POST', { amountKz, method, destination });
  };

  const handleAdvanceTransfer = async (transferId: string) => {
    await apiRequest(`/api/wallet/transfer/${transferId}/advance`, 'POST');
  };

  const handleResetSandbox = async () => {
    await apiRequest('/api/sandbox/reset', 'POST');
  };

  // Market Trading & Lifecycle handlers
  const handlePlaceOrder = async (payload: {
    marketId: string;
    action: OrderAction;
    orderKind: OrderKind;
    side: MarketSide;
    contracts: number;
    budgetKz?: number;
    limitPriceKz?: number;
    expectedVersion?: number;
  }): Promise<boolean> => {
    return await apiRequest(`/api/markets/${payload.marketId}/order`, 'POST', payload);
  };

  const handleCancelOrder = async (marketId: string, orderId: string) => {
    await apiRequest(`/api/markets/${marketId}/order/${orderId}`, 'DELETE');
  };

  const handleCreateMarket = async (payload: {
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
  }): Promise<boolean> => {
    return await apiRequest('/api/markets', 'POST', payload);
  };

  const handleToggleMarketLpAuth = async (
    marketId: string,
    allowLpLiquidity: boolean
  ): Promise<boolean> => {
    return await apiRequest(`/api/markets/${marketId}/lp-authorization`, 'POST', {
      allowLpLiquidity,
    });
  };

  const handleCloseMarket = async (marketId: string) => {
    await apiRequest(`/api/markets/${marketId}/close`, 'POST');
  };

  const handlePauseMarket = async (marketId: string) => {
    await apiRequest(`/api/markets/${marketId}/pause`, 'POST');
  };

  const handleDisputeMarket = async (marketId: string, reason: string) => {
    await apiRequest(`/api/markets/${marketId}/dispute`, 'POST', { reason });
  };

  const handleResolveMarket = async (
    marketId: string,
    winningSide: MarketSide,
    resolutionEvidence: string
  ) => {
    await apiRequest(`/api/markets/${marketId}/resolve`, 'POST', {
      winningSide,
      resolutionEvidence,
    });
  };

  const handleSettleMarket = async (marketId: string) => {
    await apiRequest(`/api/markets/${marketId}/settle`, 'POST');
  };

  const handleCancelMarket = async (marketId: string) => {
    await apiRequest(`/api/markets/${marketId}/cancel`, 'POST');
  };

  const handleMintPairs = async (marketId: string, pairs: number) => {
    await apiRequest(`/api/markets/${marketId}/mint`, 'POST', { pairs });
  };

  const handleRedeemPairs = async (marketId: string, pairs: number) => {
    await apiRequest('/api/positions/redeem', 'POST', { marketId, pairs });
  };

  const handleSwitchRole = async (role: UserRole) => {
    await apiRequest('/api/auth/role', 'POST', { role });
  };

  const handleAllocateTreasury = async (marketId: string, amountKz: number) => {
    await apiRequest('/api/treasury/allocate', 'POST', { marketId, amountKz });
  };

  // LP Program Handlers
  const handleApplyLp = async (payload: {
    entityType: LpEntityType;
    legalName: string;
    taxIdOrBi: string;
    contactPhone: string;
    contactEmail: string;
    bankMethod: PaymentMethod;
    bankDestination: string;
    termsAccepted: boolean;
  }): Promise<boolean> => apiRequest('/api/lp/apply', 'POST', payload);

  const handleDepositLpCapital = async (amountKz: number): Promise<boolean> =>
    apiRequest('/api/lp/deposit', 'POST', { amountKz });

  const handlePlaceLpOrder = async (payload: {
    marketId: string;
    action: OrderAction;
    side: MarketSide;
    contracts: number;
    limitPriceKz: number;
    expectedVersion?: number;
  }): Promise<boolean> => apiRequest('/api/lp/orders', 'POST', payload);

  const handleModifyLpOrder = async (
    orderId: string,
    payload: { priceKz: number; contracts: number }
  ): Promise<boolean> => apiRequest(`/api/lp/orders/${orderId}`, 'PATCH', payload);

  const handleCancelLpOrder = async (orderId: string): Promise<boolean> =>
    apiRequest(`/api/lp/orders/${orderId}`, 'DELETE');

  // Market Creator Handlers
  const handleApplyCreator = async (payload: {
    fullName: string;
    taxIdOrBi: string;
    contactPhone: string;
    contactEmail: string;
    bio: string;
    expertise: string;
    termsAccepted: boolean;
  }): Promise<boolean> => apiRequest('/api/creators/apply', 'POST', payload);

  const handleSubmitCreatorMarket = async (payload: {
    question: string;
    description: string;
    category: string;
    openingDate: string;
    closingDate: string;
    resolutionRules: string;
    officialSource: string;
    references: string;
    optionALabel: string;
    optionBLabel: string;
  }): Promise<boolean> => apiRequest('/api/creators/markets', 'POST', payload);

  // Payouts & Dual-Approval Handlers
  const handleRequestPayout = async (payload: {
    category: 'LIQUIDITY_PROVIDER' | 'MARKET_CREATOR';
    method: PaymentMethod;
    destination: string;
    amountKz: number;
  }): Promise<boolean> => apiRequest('/api/payouts/request', 'POST', payload);

  const handleVerifyPayout = async (id: string): Promise<boolean> =>
    apiRequest(`/api/payouts/${id}/verify`, 'POST');

  const handleApprovePayout = async (id: string): Promise<boolean> =>
    apiRequest(`/api/payouts/${id}/approve`, 'POST');

  const handleSettlePayout = async (id: string, receiptNote?: string): Promise<boolean> =>
    apiRequest(`/api/payouts/${id}/settle`, 'POST', { receiptNote });

  const handleRejectPayout = async (id: string, reason: string): Promise<boolean> =>
    apiRequest(`/api/payouts/${id}/reject`, 'POST', { reason });

  const handleCancelPayout = async (id: string): Promise<boolean> =>
    apiRequest(`/api/payouts/${id}/cancel`, 'POST');

  // Admin Governance Handlers
  const handleUpdateLpStatus = async (
    id: string,
    status: ProgramApplicationStatus,
    reason: string
  ): Promise<boolean> => apiRequest(`/api/admin/lps/${id}/status`, 'POST', { status, reason });

  const handleUpdateLpLimits = async (
    id: string,
    payload: {
      maxMarketExposureKz: number;
      maxCommittedCapitalKz: number;
      allowedMarketIds?: 'ALL' | string[];
    }
  ): Promise<boolean> => apiRequest(`/api/admin/lps/${id}/limits`, 'POST', payload);

  const handleGrantLpIncentive = async (
    id: string,
    amountKz: number,
    reason: string
  ): Promise<boolean> => apiRequest(`/api/admin/lps/${id}/incentive`, 'POST', { amountKz, reason });

  const handleUpdateCreatorStatus = async (
    id: string,
    status: ProgramApplicationStatus,
    reason: string
  ): Promise<boolean> => apiRequest(`/api/admin/creators/${id}/status`, 'POST', { status, reason });

  const handleUpdateCreatorCommission = async (
    id: string,
    payload: {
      commissionRate?: number;
      commissionSuspended?: boolean;
      reason?: string;
      evidence?: string;
    }
  ): Promise<boolean> => apiRequest(`/api/admin/creators/${id}/commission`, 'POST', payload);

  const handleReviewCreatorMarket = async (
    marketId: string,
    payload: {
      decision?: 'APPROVE' | 'REJECT';
      reason?: string;
      evidence?: string;
      creatorCommissionRate?: number;
      creatorCommissionSuspended?: boolean;
    }
  ): Promise<boolean> => apiRequest(`/api/admin/markets/${marketId}/review`, 'POST', payload);

  const handleUpdateFees = async (
    payload: Partial<PlatformFeeConfig> & { reason: string; scope: string }
  ): Promise<boolean> => apiRequest('/api/admin/fees', 'POST', payload);

  const handleReconcileMarket = async (
    marketId: string,
    backUnbackedSellOrders = true
  ): Promise<void> => {
    await apiRequest(`/api/admin/markets/${marketId}/reconcile`, 'POST', {
      backUnbackedSellOrders,
    });
  };

  // MarketPay Community Missions Handlers
  const handleCreateMission = async (payload: CreateMissionPayload): Promise<boolean> =>
    apiRequest('/api/missions', 'POST', payload);

  const handleToggleMissionLike = async (missionId: string): Promise<boolean> =>
    apiRequest(`/api/missions/${missionId}/like`, 'POST');

  const handleToggleMissionSave = async (missionId: string): Promise<boolean> =>
    apiRequest(`/api/missions/${missionId}/save`, 'POST');

  const handleParticipateMission = async (
    missionId: string,
    subsidyRequested = false
  ): Promise<boolean> =>
    apiRequest(`/api/missions/${missionId}/participate`, 'POST', { subsidyRequested });

  const handleFundMission = async (
    missionId: string,
    kind: 'PRIZE_CONTRIBUTION' | 'PARTICIPANT_SUBSIDY',
    amountKz: number,
    note?: string
  ): Promise<boolean> =>
    apiRequest(`/api/missions/${missionId}/fund`, 'POST', { kind, amountKz, note });

  const handleInviteMissionCollaborator = async (
    missionId: string,
    userId: string,
    userName: string,
    role: 'CO_HOST' | 'REVIEWER'
  ): Promise<boolean> =>
    apiRequest(`/api/missions/${missionId}/collaborators`, 'POST', {
      userId,
      userName,
      role,
    });

  const handleGrantMissionSubsidy = async (
    missionId: string,
    userId: string,
    amountKz: number
  ): Promise<boolean> =>
    apiRequest(`/api/missions/${missionId}/subsidies/grant`, 'POST', { userId, amountKz });

  const handleAddMissionComment = async (missionId: string, content: string): Promise<boolean> =>
    apiRequest(`/api/missions/${missionId}/comments`, 'POST', { content });

  const handleAddMissionReply = async (
    missionId: string,
    commentId: string,
    content: string
  ): Promise<boolean> =>
    apiRequest(`/api/missions/${missionId}/comments/${commentId}/replies`, 'POST', { content });

  const handleDeleteMissionComment = async (
    missionId: string,
    commentId: string
  ): Promise<boolean> =>
    apiRequest(`/api/missions/${missionId}/comments/${commentId}`, 'DELETE');

  const handleDeleteMissionReply = async (
    missionId: string,
    replyId: string
  ): Promise<boolean> =>
    apiRequest(`/api/missions/${missionId}/replies/${replyId}`, 'DELETE');

  const handleReportMissionComment = async (
    missionId: string,
    commentId: string,
    targetType: 'COMMENT' | 'REPLY',
    targetId: string,
    reason: string
  ): Promise<boolean> =>
    apiRequest(`/api/missions/${missionId}/comments/${commentId}/report`, 'POST', {
      targetType,
      targetId,
      reason,
    });

  const handleSubmitMissionProof = async (
    missionId: string,
    evidenceSummary: string,
    rulesCompletedCount: number,
    referredBy?: string
  ): Promise<boolean> =>
    apiRequest(`/api/missions/${missionId}/proofs`, 'POST', {
      evidenceSummary,
      rulesCompletedCount,
      referredBy,
    });

  const handleApproveMissionProof = async (proofId: string): Promise<boolean> =>
    apiRequest(`/api/proofs/${proofId}/approve`, 'POST');

  const handleRejectMissionProof = async (
    proofId: string,
    reason?: string
  ): Promise<boolean> =>
    apiRequest(`/api/proofs/${proofId}/reject`, 'POST', { reason });

  const handleMarkMissionNotificationsRead = async (
    notificationId?: string
  ): Promise<boolean> =>
    apiRequest('/api/missions/notifications/read', 'POST', { notificationId });

  const handleModerateMissionReport = async (
    reportId: string,
    action: 'HIDE_CONTENT' | 'RESTORE_CONTENT' | 'DISMISS' | 'HIDE_AND_SUSPEND',
    note?: string
  ): Promise<void> => {
    await apiRequest(`/api/admin/missions/reports/${reportId}/moderate`, 'POST', {
      action,
      note,
    });
  };

  const handleToggleUserSuspension = async (
    userId: string,
    suspended: boolean,
    reason?: string
  ): Promise<void> => {
    await apiRequest(`/api/admin/users/${userId}/suspend`, 'POST', { suspended, reason });
  };

  return (
    <BrowserRouter>
      <div className="min-h-screen bg-market-bg text-market-text-main flex flex-col">
        <Navbar
          user={state.user}
          walletBalanceKz={state.walletBalanceKz}
          onOpenSearch={() => setIsSearchOpen(true)}
        />

        <main className="flex-1">
          <Routes>
            <Route
              path="/"
              element={
                <HomePage
                  markets={state.markets}
                  search={searchQuery}
                  activeCategory={selectedCategory}
                  onCategoryChange={setSelectedCategory}
                  onSearchChange={setSearchQuery}
                  addToast={addToast}
                />
              }
            />
            <Route
              path="/market/:id"
              element={
                <MarketDetailView
                  markets={state.markets}
                  positions={state.positions}
                  user={state.user}
                  walletBalanceKz={state.walletBalanceKz}
                  reservedBalanceKz={state.reservedBalanceKz}
                  risk={state.risk}
                  feeConfig={state.feeConfig}
                  reconciliations={state.reconciliations}
                  addToast={addToast}
                  onPlaceOrder={handlePlaceOrder}
                  onCancelOrder={handleCancelOrder}
                  onMintPairs={handleMintPairs}
                  onRedeemPairs={handleRedeemPairs}
                  onPauseMarket={handlePauseMarket}
                  onCloseMarket={handleCloseMarket}
                  onDisputeMarket={handleDisputeMarket}
                  onResolveMarket={handleResolveMarket}
                  onSettleMarket={handleSettleMarket}
                  onCancelMarket={handleCancelMarket}
                />
              }
            />
            <Route
              path="/portfolio"
              element={
                <PortfolioView
                  state={state}
                  onCancelOrder={handleCancelOrder}
                  onRedeemPairs={handleRedeemPairs}
                  onAdvanceTransfer={handleAdvanceTransfer}
                  onApplyLp={handleApplyLp}
                  onDepositLpCapital={handleDepositLpCapital}
                  onPlaceLpOrder={handlePlaceLpOrder}
                  onModifyLpOrder={handleModifyLpOrder}
                  onCancelLpOrder={handleCancelLpOrder}
                  onRequestPayout={handleRequestPayout}
                  onCancelPayout={handleCancelPayout}
                  onApplyCreator={handleApplyCreator}
                  onSubmitCreatorMarket={handleSubmitCreatorMarket}
                  onToggleMarketLpAuth={handleToggleMarketLpAuth}
                />
              }
            />
            <Route path="/dashboard" element={<Navigate to="/portfolio" replace />} />
            <Route path="/activity" element={<ActivityPage markets={state.markets} />} />
            <Route path="/leaderboard" element={<LeaderboardPage state={state} />} />
            <Route path="/learn" element={<LearnPage />} />
            <Route path="/ebook" element={<Navigate to="/learn" replace />} />
            <Route
              path="/criar-mercado"
              element={
                <CreateMarketPage
                  user={state.user}
                  walletBalanceKz={state.walletBalanceKz}
                  feeConfig={state.feeConfig}
                  onCreateMarket={handleCreateMarket}
                />
              }
            />
            <Route
              path="/profile"
              element={
                <UserProfilePage
                  state={state}
                  onDeposit={handleDeposit}
                  onWithdraw={handleWithdraw}
                  onAdvanceTransfer={handleAdvanceTransfer}
                  onSwitchRole={handleSwitchRole}
                  onResetSandbox={handleResetSandbox}
                  onLogout={handleLogout}
                />
              }
            />
            <Route
              path="/login"
              element={<LoginPage isLoggedIn={state.user.isLoggedIn} onLogin={handleLogin} />}
            />
            <Route
              path="/missoes"
              element={
                <CommunityMissionsPage
                  state={state}
                  onCreateMission={handleCreateMission}
                  onToggleLike={handleToggleMissionLike}
                  onToggleSave={handleToggleMissionSave}
                  onMarkNotificationsRead={handleMarkMissionNotificationsRead}
                  addToast={addToast}
                />
              }
            />
            <Route
              path="/missoes/:id"
              element={
                <MissionDetailPage
                  state={state}
                  onToggleLike={handleToggleMissionLike}
                  onToggleSave={handleToggleMissionSave}
                  onParticipate={handleParticipateMission}
                  onFundMission={handleFundMission}
                  onInviteCollaborator={handleInviteMissionCollaborator}
                  onGrantSubsidy={handleGrantMissionSubsidy}
                  onAddComment={handleAddMissionComment}
                  onAddReply={handleAddMissionReply}
                  onDeleteComment={handleDeleteMissionComment}
                  onDeleteReply={handleDeleteMissionReply}
                  onReportComment={handleReportMissionComment}
                  onSubmitProof={handleSubmitMissionProof}
                  onApproveProof={handleApproveMissionProof}
                  onRejectProof={handleRejectMissionProof}
                  onMarkNotificationsRead={handleMarkMissionNotificationsRead}
                  addToast={addToast}
                />
              }
            />
            <Route
              path="/admin/*"
              element={
                <AdminDashboard
                  state={state}
                  onRefreshState={refreshStateFromServer}
                  onSwitchRole={handleSwitchRole}
                  onAllocateTreasury={handleAllocateTreasury}
                  onPauseMarket={handlePauseMarket}
                  onCloseMarket={handleCloseMarket}
                  onResolveMarket={handleResolveMarket}
                  onSettleMarket={handleSettleMarket}
                  onCancelMarket={handleCancelMarket}
                  onAdvanceTransfer={handleAdvanceTransfer}
                  onUpdateLpStatus={handleUpdateLpStatus}
                  onUpdateLpLimits={handleUpdateLpLimits}
                  onGrantLpIncentive={handleGrantLpIncentive}
                  onUpdateCreatorStatus={handleUpdateCreatorStatus}
                  onUpdateCreatorCommission={handleUpdateCreatorCommission}
                  onReviewCreatorMarket={handleReviewCreatorMarket}
                  onVerifyPayout={handleVerifyPayout}
                  onApprovePayout={handleApprovePayout}
                  onSettlePayout={handleSettlePayout}
                  onRejectPayout={handleRejectPayout}
                  onUpdateFees={handleUpdateFees}
                  onReconcileMarket={handleReconcileMarket}
                  onModerateMissionReport={handleModerateMissionReport}
                  onToggleUserSuspension={handleToggleUserSuspension}
                />
              }
            />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </main>

        <Footer />

        <SearchModal
          isOpen={isSearchOpen}
          onClose={() => setIsSearchOpen(false)}
          onSearch={(q) => setSearchQuery(q)}
          markets={state.markets}
        />

        {/* CASSOMASLIME Toast Container */}
        {toasts.length > 0 && (
          <div className="fixed bottom-6 right-6 z-[120] flex flex-col gap-2 max-w-sm">
            {toasts.map((t) => (
              <div
                key={t.id}
                className={
                  t.variant === 'error'
                    ? 'px-4 py-3 rounded-xl bg-market-card border border-market-red/40 text-market-red text-xs font-bold shadow-2xl'
                    : t.variant === 'info'
                      ? 'px-4 py-3 rounded-xl bg-market-card border border-market-blue/40 text-sky-300 text-xs font-bold shadow-2xl'
                      : 'px-4 py-3 rounded-xl bg-market-card border border-market-green/40 text-market-green text-xs font-bold shadow-2xl'
                }
              >
                {t.message}
              </div>
            ))}
          </div>
        )}
      </div>
    </BrowserRouter>
  );
}
