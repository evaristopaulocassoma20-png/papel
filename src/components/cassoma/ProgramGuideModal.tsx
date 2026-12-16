import React from 'react';
import {
  BookOpen,
  CheckCircle2,
  Coins,
  Layers,
  Lock,
  ShieldCheck,
  TrendingUp,
  Wallet,
  X,
} from 'lucide-react';
import { PlatformFeeConfig } from '../../types/blochen';
import { formatKz, MIN_MARKET_CREATION_KZ } from '../../domain/ammEngine';

export type ProgramGuideMode = 'LP' | 'CREATOR';

interface ProgramGuideModalProps {
  mode: ProgramGuideMode | null;
  feeConfig: PlatformFeeConfig;
  onClose: () => void;
}

export const ProgramGuideModal: React.FC<ProgramGuideModalProps> = ({
  mode,
  feeConfig,
  onClose,
}) => {
  if (!mode) return null;

  const isLp = mode === 'LP';
  const creatorPct = Math.round((feeConfig.defaultCreatorCommissionRate || 0.2) * 100);
  const platformPct = 100 - creatorPct;

  return (
    <div className="fixed inset-0 z-[110] flex items-center justify-center p-4">
      <div
        onClick={onClose}
        className="absolute inset-0 bg-market-bg/85 backdrop-blur-sm"
      />
      <div className="relative w-full max-w-2xl bg-market-card border border-market-border rounded-2xl shadow-2xl overflow-hidden max-h-[88vh] flex flex-col">
        {/* Header */}
        <div className="px-6 py-4 border-b border-market-border flex items-center justify-between gap-3 bg-market-bg/50">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-lg bg-market-green/15 text-market-green flex items-center justify-center">
              {isLp ? <Layers className="w-5 h-5" /> : <TrendingUp className="w-5 h-5" />}
            </div>
            <div>
              <h2 className="text-base sm:text-lg font-bold text-white">
                {isLp
                  ? 'Como Funciona o Provedor de Liquidez (LP)'
                  : 'Como Funciona o Criador de Mercados'}
              </h2>
              <p className="text-xs text-market-text-muted">
                {isLp
                  ? 'Regras, rendimento, liquidez autorizada e pagamentos em Kwanzas'
                  : 'Criação com saldo próprio, rentabilidade, participantes e pagamentos'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-market-card-lighter text-market-text-muted hover:text-white transition-colors cursor-pointer"
            aria-label="Fechar guia"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="p-6 overflow-y-auto space-y-5 text-xs text-market-text-main leading-relaxed">
          {isLp ? (
            <>
              <div className="rounded-xl bg-market-bg border border-market-border p-4 space-y-2">
                <div className="flex items-center gap-2 font-bold text-white text-sm">
                  <Wallet className="w-4 h-4 text-market-green" />
                  1. Acesso Direto — Sem Novo Registo
                </div>
                <p className="text-market-text-muted">
                  Se já tem conta iniciada no MarketPay, <strong className="text-white">não precisa de criar uma nova conta LP</strong>. Basta transferir capital da sua carteira pessoal para a <strong className="text-market-green">Conta Provedor LP</strong> (mínimo 100 Kz por depósito). O capital LP fica estritamente separado do seu saldo pessoal e nunca toca na reserva protegida de 50.000 Kz.
                </p>
              </div>

              <div className="rounded-xl bg-market-bg border border-market-border p-4 space-y-2">
                <div className="flex items-center gap-2 font-bold text-white text-sm">
                  <ShieldCheck className="w-4 h-4 text-sky-400" />
                  2. Onde Pode Prover Liquidez
                </div>
                <p className="text-market-text-muted">
                  No separador <strong className="text-white">Provedor LP</strong> aparecem listados todos os mercados abertos que foram explicitamente <strong className="text-white">autorizados pelo Criador do Mercado ou pela Administração</strong> para receberem liquidez de Provedores LP. Se um criador desativar a autorização LP num mercado, novas ordens LP ficam bloqueadas nesse mercado.
                </p>
              </div>

              <div className="rounded-xl bg-market-bg border border-market-border p-4 space-y-2">
                <div className="flex items-center gap-2 font-bold text-white text-sm">
                  <TrendingUp className="w-4 h-4 text-market-green" />
                  3. Rentabilidade & Como o Provedor LP Ganha
                </div>
                <ul className="space-y-1.5 text-market-text-muted list-disc pl-4">
                  <li>
                    <strong className="text-white">Captura de Spread (CLOB):</strong> Coloque ofertas de compra e venda limitadas (ex.: comprar SIM a 46 Kz e vender a 53 Kz → lucro realizado de +7 Kz/share).
                  </li>
                  <li>
                    <strong className="text-white">Cruzamento de Pares (100 Kz):</strong> Quando oferece SIM a 58 Kz e outro participante compra NÃO a 42 Kz, o motor casa o par completo (58 + 42 = 100 Kz) sem duplicar liquidez.
                  </li>
                  <li>
                    <strong className="text-white">Liquidação na Resolução:</strong> Contratos vencedores mantidos em posição pagam exatamente <strong className="text-market-green">100 Kz</strong> cada no encerramento oficial; contratos perdedores valem 0 Kz.
                  </li>
                  <li>
                    <strong className="text-amber-400">Nota de Risco:</strong> O MarketPay não garante juros ou lucro fixo; os resultados dependem das execuções reais no CLOB e do resultado dos eventos.
                  </li>
                </ul>
              </div>

              <div className="rounded-xl bg-market-bg border border-market-border p-4 space-y-2">
                <div className="flex items-center gap-2 font-bold text-white text-sm">
                  <Coins className="w-4 h-4 text-amber-400" />
                  4. Taxas, Limites & Pagamentos (Levantamentos LP)
                </div>
                <ul className="space-y-1.5 text-market-text-muted list-disc pl-4">
                  <li>
                    Taxa configurada para ordens LP: <strong className="text-white">{(feeConfig.lpFeeRate * 100).toFixed(2)}%</strong> · Taxa de negociação geral: <strong className="text-white">{(feeConfig.tradingFeeRate * 100).toFixed(2)}%</strong>.
                  </li>
                  <li>
                    <strong className="text-white">Apenas Capital Disponível é Levantável:</strong> Dinheiro bloqueado em ordens abertas, capital em posições ou ganhos não realizados só ficam disponíveis para levantamento após execução, cancelamento ou liquidação do mercado.
                  </li>
                  <li>
                    Levantamentos acima de <strong className="text-white">{formatKz(feeConfig.dualApprovalThresholdKz)}</strong> exigem verificação financeira e dupla aprovação administrativa antes da liquidação para IBAN, Multicaixa Express, Unitel Money, Afrimoney, Kwik ou PayPay.
                  </li>
                </ul>
              </div>
            </>
          ) : (
            <>
              <div className="rounded-xl bg-market-bg border border-market-border p-4 space-y-2">
                <div className="flex items-center gap-2 font-bold text-white text-sm">
                  <Wallet className="w-4 h-4 text-market-green" />
                  1. Como Criar um Mercado (Sem Novo Registo)
                </div>
                <p className="text-market-text-muted">
                  Com a sua conta ativa no MarketPay, aceda ao menu <strong className="text-market-green">Criar Mercado</strong> e utilize diretamente o saldo disponível da sua carteira pessoal. O depósito inicial mínimo é de <strong className="text-white">{formatKz(MIN_MARKET_CREATION_KZ)}</strong> (emitindo {MIN_MARKET_CREATION_KZ / 100} pares SIM + NÃO garantidos a 100 Kz cada em cofre <code className="text-white">market_escrow</code>).
                </p>
              </div>

              <div className="rounded-xl bg-market-bg border border-market-border p-4 space-y-2">
                <div className="flex items-center gap-2 font-bold text-white text-sm">
                  <TrendingUp className="w-4 h-4 text-market-green" />
                  2. Rentabilidade — Como o Criador Ganha ou Perde
                </div>
                <ul className="space-y-1.5 text-market-text-muted list-disc pl-4">
                  <li>
                    <strong className="text-white">Comissão sobre Taxas ({creatorPct}%):</strong> Recebe <strong className="text-market-green">{creatorPct}%</strong> de todas as taxas líquidas de negociação geradas no seu mercado ({platformPct}% ficam para a plataforma). Sem negociação elegível, não há comissão.
                  </li>
                  <li>
                    <strong className="text-white">Retorno da Piscina LMSR:</strong> Os {formatKz(MIN_MARKET_CREATION_KZ)}+ depositados formam a liquidez inicial. Durante a vida do mercado, as compras injetam Kz na piscina e retiram shares; na liquidação final, recebe todo o caixa líquido da piscina mais 100 Kz por cada share vencedora restante na piscina.
                  </li>
                  <li>
                    <strong className="text-white">Painel Criador:</strong> Mostra em tempo real todos os mercados criados por si, o número de participantes únicos, o valor inicial depositado, o lucro ou prejuízo líquido estimado e o gráfico de movimentação e rentabilidade.
                  </li>
                </ul>
              </div>

              <div className="rounded-xl bg-market-bg border border-market-border p-4 space-y-2">
                <div className="flex items-center gap-2 font-bold text-white text-sm">
                  <Lock className="w-4 h-4 text-sky-400" />
                  3. Autorização LP & Regras Anti-Manipulação
                </div>
                <ul className="space-y-1.5 text-market-text-muted list-disc pl-4">
                  <li>
                    Ao criar ou gerir um mercado no painel <strong className="text-white">Criador</strong>, pode autorizar ou desativar a entrada de <strong className="text-white">Provedores LP</strong> para aprofundar o livro de ordens.
                  </li>
                  <li>
                    <strong className="text-white">Proibição de Auto-Resolução:</strong> Para garantir integridade, nenhum criador pode resolver unilateralmente o resultado do seu próprio mercado — a confirmação exige fonte oficial e validação administrativa.
                  </li>
                </ul>
              </div>

              <div className="rounded-xl bg-market-bg border border-market-border p-4 space-y-2">
                <div className="flex items-center gap-2 font-bold text-white text-sm">
                  <Coins className="w-4 h-4 text-amber-400" />
                  4. Pagamento das Comissões e Retorno
                </div>
                <p className="text-market-text-muted">
                  As comissões acumuladas ficam imediatamente disponíveis em <strong className="text-white">Comissão Disponível</strong> no separador Criador e podem ser levantadas (mínimo {formatKz(feeConfig.minWithdrawalKz)}) via IBAN, Multicaixa Express, Unitel Money, Afrimoney, Kwik ou PayPay. Pedidos acima de {formatKz(feeConfig.dualApprovalThresholdKz)} passam por dupla aprovação. O retorno da piscina é creditado na sua carteira pessoal automaticamente na liquidação (<code className="text-white">SETTLED</code>).
                </p>
              </div>
            </>
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-4 border-t border-market-border bg-market-bg/50 flex items-center justify-between gap-3">
          <span className="text-[11px] text-market-text-muted flex items-center gap-1.5">
            <BookOpen className="w-3.5 h-3.5 text-market-green" />
            Especificação Financeira MarketPay · Contabilidade 100 Kz/par
          </span>
          <button
            type="button"
            onClick={onClose}
            className="market-button-primary px-5 py-2 text-xs font-bold cursor-pointer inline-flex items-center gap-1.5"
          >
            <CheckCircle2 className="w-3.5 h-3.5" />
            Entendido
          </button>
        </div>
      </div>
    </div>
  );
};
