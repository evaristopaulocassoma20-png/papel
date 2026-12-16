import React, { useState } from 'react';
import { motion } from 'motion/react';
import { X, AlertCircle, ShieldAlert } from 'lucide-react';
import { CATEGORY_META, MissionCategory } from '../types/blochen';
import {
  computeMissionPayoutBreakdown,
  formatKz,
  MIN_MISSION_REWARD_KZ,
} from '../domain/ammEngine';

export interface CreateMissionPayload {
  title: string;
  category: MissionCategory;
  description: string;
  verificationRules: string;
  requirements: string[];
  rewardPerSlotKz: number;
  totalSlots: number;
  deadlineDays: number;
  locationLabel: string;
  optionalRewardDescription?: string;
  allowCommunityFunding: boolean;
  fundingGoalKz: number;
  allowParticipantSubsidy: boolean;
  subsidyRequestedKz: number;
}

interface CreateMissionSheetProps {
  walletBalanceKz: number;
  isLoggedIn: boolean;
  onClose: () => void;
  onCreate: (payload: CreateMissionPayload) => Promise<boolean> | void;
  onOpenDeposit: () => void;
}

export const CreateMissionSheet: React.FC<CreateMissionSheetProps> = ({
  walletBalanceKz,
  isLoggedIn,
  onClose,
  onCreate,
  onOpenDeposit,
}) => {
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<MissionCategory>(MissionCategory.DESAFIOS_URBANOS);
  const [description, setDescription] = useState('');
  const [verificationRules, setVerificationRules] = useState('');
  const [requirementsText, setRequirementsText] = useState('');
  const [locationLabel, setLocationLabel] = useState('Luanda, Angola');
  const [rewardInput, setRewardInput] = useState('5000');
  const [slotsInput, setSlotsInput] = useState('2');
  const [deadlineDaysInput, setDeadlineDaysInput] = useState('14');
  const [optionalRewardDescription, setOptionalRewardDescription] = useState('');
  const [allowCommunityFunding, setAllowCommunityFunding] = useState(true);
  const [fundingGoalInput, setFundingGoalInput] = useState('10000');
  const [allowParticipantSubsidy, setAllowParticipantSubsidy] = useState(false);
  const [subsidyRequestedInput, setSubsidyRequestedInput] = useState('2000');
  const [submitting, setSubmitting] = useState(false);

  const rewardKz = Math.max(0, Number(rewardInput.replace(/\D/g, '')) || 0);
  const slots = Math.max(1, Number(slotsInput.replace(/\D/g, '')) || 1);
  const deadlineDays = Math.max(1, Math.min(365, Number(deadlineDaysInput.replace(/\D/g, '')) || 14));
  const fundingGoalKz = Math.max(0, Number(fundingGoalInput.replace(/\D/g, '')) || 0);
  const subsidyRequestedKz = Math.max(0, Number(subsidyRequestedInput.replace(/\D/g, '')) || 0);

  const totalEscrowKz = rewardKz * slots;
  const sampleBasePrize = rewardKz > 0 ? rewardKz : fundingGoalKz;
  const breakdown = computeMissionPayoutBreakdown(sampleBasePrize);

  const validSelfFund = rewardKz >= MIN_MISSION_REWARD_KZ;
  const validCrowdfund = allowCommunityFunding && fundingGoalKz >= MIN_MISSION_REWARD_KZ;
  const isRewardValid = validSelfFund || validCrowdfund;
  const hasEnoughBalance = totalEscrowKz <= walletBalanceKz;

  const requirements = requirementsText
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line.length >= 3);

  const canSubmit =
    isLoggedIn &&
    !submitting &&
    title.trim().length >= 5 &&
    description.trim().length >= 10 &&
    verificationRules.trim().length >= 8 &&
    isRewardValid &&
    slots >= 1 &&
    hasEnoughBalance;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canSubmit) return;
    setSubmitting(true);
    const ok = await onCreate({
      title: title.trim(),
      category,
      description: description.trim(),
      verificationRules: verificationRules.trim(),
      requirements,
      rewardPerSlotKz: rewardKz,
      totalSlots: slots,
      deadlineDays,
      locationLabel: locationLabel.trim() || 'Luanda, Angola',
      optionalRewardDescription: optionalRewardDescription.trim() || undefined,
      allowCommunityFunding,
      fundingGoalKz: fundingGoalKz > 0 ? fundingGoalKz : totalEscrowKz,
      allowParticipantSubsidy,
      subsidyRequestedKz: allowParticipantSubsidy ? subsidyRequestedKz : 0,
    });
    setSubmitting(false);
    if (ok !== false) {
      onClose();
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
      <motion.form
        initial={{ opacity: 0, y: 20, scale: 0.98 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        exit={{ opacity: 0, y: 16, scale: 0.98 }}
        transition={{ duration: 0.2 }}
        onClick={(e) => e.stopPropagation()}
        onSubmit={handleSubmit}
        className="w-full sm:max-w-2xl max-h-[92vh] overflow-y-auto rounded-t-2xl sm:rounded-2xl market-card p-5 sm:p-6 space-y-4 shadow-2xl"
      >
        <div className="w-10 h-1 rounded-full bg-market-border mx-auto sm:hidden" />

        <div className="flex items-center justify-between gap-4">
          <div>
            <h2 className="text-lg font-bold text-white tracking-tight">
              Criar Nova Missão Comunitária
            </h2>
            <p className="text-xs text-market-text-muted">
              Qualquer utilizador registado pode criar missões sem aprovação especial. Distribuição: 93% Vencedor · 5% Criador · 2% MarketPay.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg bg-market-bg border border-market-border text-market-text-muted hover:text-white transition-colors shrink-0"
            aria-label="Fechar"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="space-y-3.5">
          <div>
            <label className="block text-xs font-semibold text-market-text-muted mb-1">
              Título da Missão / Desafio
            </label>
            <input
              required
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Ex: Mapear 5 paragens com iluminação pública avariada"
              className="market-input h-11"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-market-text-muted mb-1.5">
              Categoria
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {Object.values(MissionCategory).map((cat) => {
                const meta = CATEGORY_META[cat];
                const active = category === cat;
                return (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setCategory(cat)}
                    className={`h-10 px-3 rounded-xl border text-left text-xs font-semibold flex items-center gap-2 transition-colors ${
                      active
                        ? 'bg-market-card-lighter border-market-green text-white'
                        : 'bg-market-bg border-market-border text-market-text-muted hover:text-white'
                    }`}
                  >
                    <span
                      className="w-2 h-2 rounded-full shrink-0"
                      style={{ backgroundColor: meta.accentHex }}
                    />
                    <span className="truncate">{meta.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-market-text-muted mb-1">
              Descrição Detalhada
            </label>
            <textarea
              required
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Explique o objetivo da missão e o impacto esperado..."
              className="market-input py-2.5"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-market-text-muted mb-1">
                Regras Obrigatórias de Comprovação
              </label>
              <textarea
                required
                rows={3}
                value={verificationRules}
                onChange={(e) => setVerificationRules(e.target.value)}
                placeholder="Ex: Vídeo contínuo sem cortes com data, hora e localização em Luanda..."
                className="market-input py-2.5 text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-market-text-muted mb-1">
                Requisitos dos Participantes (1 por linha, opcional)
              </label>
              <textarea
                rows={3}
                value={requirementsText}
                onChange={(e) => setRequirementsText(e.target.value)}
                placeholder={'Residir ou deslocar-se em Luanda\nEnviar link HD público ou comprovativo'}
                className="market-input py-2.5 text-xs"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div>
              <label className="block text-xs font-semibold text-market-text-muted mb-1">
                Prémio / Vaga (Kz)
              </label>
              <input
                type="number"
                min={0}
                step={500}
                value={rewardInput}
                onChange={(e) => setRewardInput(e.target.value)}
                className="market-input h-11 font-mono-kz font-bold tabular-nums"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-market-text-muted mb-1">
                Participantes
              </label>
              <input
                required
                type="number"
                min={1}
                max={500}
                value={slotsInput}
                onChange={(e) => setSlotsInput(e.target.value)}
                className="market-input h-11 font-mono-kz font-bold tabular-nums"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-market-text-muted mb-1">
                Prazo (dias)
              </label>
              <input
                required
                type="number"
                min={1}
                max={365}
                value={deadlineDaysInput}
                onChange={(e) => setDeadlineDaysInput(e.target.value)}
                className="market-input h-11 font-mono-kz font-bold tabular-nums"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-market-text-muted mb-1">
                Localização
              </label>
              <input
                type="text"
                value={locationLabel}
                onChange={(e) => setLocationLabel(e.target.value)}
                className="market-input h-11"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-market-text-muted mb-1">
              Recompensa Opcional / Bónus (ex: menção, certificado, brinde — opcional)
            </label>
            <input
              type="text"
              value={optionalRewardDescription}
              onChange={(e) => setOptionalRewardDescription(e.target.value)}
              placeholder="Ex: Destaque oficial + acesso prioritário à comunidade"
              className="market-input h-10 text-xs"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="rounded-xl bg-market-bg border border-market-border p-3 space-y-2">
              <label className="flex items-center gap-2 text-xs font-semibold text-white cursor-pointer">
                <input
                  type="checkbox"
                  checked={allowCommunityFunding}
                  onChange={(e) => setAllowCommunityFunding(e.target.checked)}
                  className="accent-market-green"
                />
                Solicitar Financiamento Comunitário
              </label>
              {allowCommunityFunding && (
                <div>
                  <label className="block text-[11px] text-market-text-muted mb-1">
                    Meta de financiamento (Kz)
                  </label>
                  <input
                    type="number"
                    min={MIN_MISSION_REWARD_KZ}
                    step={500}
                    value={fundingGoalInput}
                    onChange={(e) => setFundingGoalInput(e.target.value)}
                    className="market-input h-9 text-xs font-mono-kz tabular-nums"
                  />
                </div>
              )}
            </div>

            <div className="rounded-xl bg-market-bg border border-market-border p-3 space-y-2">
              <label className="flex items-center gap-2 text-xs font-semibold text-white cursor-pointer">
                <input
                  type="checkbox"
                  checked={allowParticipantSubsidy}
                  onChange={(e) => setAllowParticipantSubsidy(e.target.checked)}
                  className="accent-market-green"
                />
                Solicitar Subsídio para Participantes
              </label>
              {allowParticipantSubsidy && (
                <div>
                  <label className="block text-[11px] text-market-text-muted mb-1">
                    Meta de subsídio p/ transporte/material (Kz)
                  </label>
                  <input
                    type="number"
                    min={500}
                    step={500}
                    value={subsidyRequestedInput}
                    onChange={(e) => setSubsidyRequestedInput(e.target.value)}
                    className="market-input h-9 text-xs font-mono-kz tabular-nums"
                  />
                </div>
              )}
            </div>
          </div>
        </div>

        <div className="rounded-xl bg-market-bg border border-market-border p-4 space-y-2 text-xs tabular-nums">
          <div className="flex justify-between text-market-text-muted">
            <span>
              Escrow inicial do criador ({slots} × {formatKz(rewardKz)})
            </span>
            <span className="font-mono-kz text-white">{formatKz(totalEscrowKz)}</span>
          </div>
          <div className="flex justify-between text-market-text-muted">
            <span>Vencedor(es) · 93%</span>
            <span className="font-mono-kz text-market-green">{formatKz(breakdown.winnerNetKz)}</span>
          </div>
          <div className="flex justify-between text-market-text-muted">
            <span>Criador da missão · 5%</span>
            <span className="font-mono-kz text-sky-400">{formatKz(breakdown.creatorShareKz)}</span>
          </div>
          <div className="flex justify-between text-market-text-muted">
            <span>MarketPay · 2%</span>
            <span className="font-mono-kz text-amber-400">{formatKz(breakdown.platformFeeKz)}</span>
          </div>
          <div className="flex justify-between items-center pt-2 border-t border-market-border text-sm font-bold">
            <span className="text-white">Total a Bloquear Agora no Escrow</span>
            <span className="font-mono-kz text-market-green">{formatKz(totalEscrowKz)}</span>
          </div>
        </div>

        {!isLoggedIn && (
          <div className="flex items-center gap-2 p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 text-xs text-amber-300">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>Inicie sessão na sua conta para criar e financiar missões comunitárias.</span>
          </div>
        )}

        {!isRewardValid && (
          <div className="flex items-center gap-2 p-3 rounded-xl bg-market-red/10 border border-market-red/30 text-xs text-market-red">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>
              Defina um prémio por vaga de pelo menos 1.500 Kz ou ative financiamento comunitário com meta mínima de 1.500 Kz.
            </span>
          </div>
        )}

        {!hasEnoughBalance && (
          <div className="flex items-center justify-between gap-2 p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 text-xs text-amber-300">
            <div className="flex items-center gap-2">
              <ShieldAlert className="w-4 h-4 shrink-0" />
              <span>Saldo insuficiente ({formatKz(walletBalanceKz)} disponíveis).</span>
            </div>
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenDeposit();
              }}
              className="underline font-bold text-white shrink-0"
            >
              Carregar
            </button>
          </div>
        )}

        <button
          type="submit"
          disabled={!canSubmit}
          className="w-full h-12 rounded-xl market-button-primary text-sm cursor-pointer disabled:opacity-40"
        >
          {totalEscrowKz > 0
            ? `Bloquear ${formatKz(totalEscrowKz)} e Publicar Missão`
            : 'Publicar Missão Comunitária'}
        </button>
      </motion.form>
    </motion.div>
  );
};
