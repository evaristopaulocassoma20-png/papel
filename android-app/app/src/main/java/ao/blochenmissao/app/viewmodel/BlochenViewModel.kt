package ao.blochenmissao.app.viewmodel

import android.app.Application
import androidx.lifecycle.AndroidViewModel
import ao.blochenmissao.app.data.LocalRepository
import ao.blochenmissao.app.domain.AmmEngine
import ao.blochenmissao.app.model.AppPersistedState
import ao.blochenmissao.app.model.MarketPosition
import ao.blochenmissao.app.model.MarketSide
import ao.blochenmissao.app.model.Mission
import ao.blochenmissao.app.model.MissionCategory
import ao.blochenmissao.app.model.MissionProof
import ao.blochenmissao.app.model.PaymentMethod
import ao.blochenmissao.app.model.PredictionMarket
import ao.blochenmissao.app.model.ProbPoint
import ao.blochenmissao.app.model.ProofStatus
import ao.blochenmissao.app.model.TransactionType
import ao.blochenmissao.app.model.UserProfile
import ao.blochenmissao.app.model.WalletTransaction
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import java.util.UUID
import kotlin.math.roundToLong

class BlochenViewModel(application: Application) : AndroidViewModel(application) {
    private val repository = LocalRepository(application.applicationContext)

    private val _state = MutableStateFlow(repository.loadState())
    val state: StateFlow<AppPersistedState> = _state.asStateFlow()

    private val _toastMessage = MutableStateFlow<String?>(null)
    val toastMessage: StateFlow<String?> = _toastMessage.asStateFlow()

    fun dismissToast() {
        _toastMessage.value = null
    }

    private fun showToast(msg: String) {
        _toastMessage.value = msg
    }

    private fun commit(transform: (AppPersistedState) -> AppPersistedState) {
        _state.update { current ->
            val next = transform(current)
            repository.saveState(next)
            next
        }
    }

    fun signInWithGoogle(name: String = "Evaristo Cassoma", email: String = "evaristo.cassoma@gmail.com") {
        val initials = name.split(" ")
            .filter { it.isNotBlank() }
            .take(2)
            .joinToString("") { it.first().uppercase() }
            .ifEmpty { "BM" }

        commit { s ->
            s.copy(
                user = UserProfile(
                    id = "google-${email.hashCode()}",
                    name = name,
                    email = email,
                    initials = initials,
                    location = "Luanda, AO",
                    isLoggedIn = true
                )
            )
        }
        showToast("Sessão iniciada como $name")
    }

    fun signOut() {
        commit { s -> s.copy(user = UserProfile()) }
        showToast("Sessão terminada.")
    }

    fun deposit(amountKz: Long, method: PaymentMethod) {
        if (amountKz < 500L) return
        commit { s ->
            val tx = WalletTransaction(
                id = "tx-${UUID.randomUUID()}",
                type = TransactionType.DEPOSIT,
                title = "Depósito via ${method.displayName}",
                amountKz = amountKz,
                feeKz = 0L,
                timestampMillis = System.currentTimeMillis(),
                methodLabel = method.displayName
            )
            s.copy(
                walletBalanceKz = s.walletBalanceKz + amountKz,
                transactions = listOf(tx) + s.transactions
            )
        }
        showToast("Carregamento de ${AmmEngine.formatKz(amountKz)} confirmado.")
    }

    fun createMission(
        title: String,
        category: MissionCategory,
        description: String,
        verificationRules: String,
        rewardPerSlotKz: Long,
        totalSlots: Int,
        locationLabel: String
    ): Boolean {
        val s = _state.value
        if (!s.user.isLoggedIn) {
            showToast("Entre com Google para criar missões.")
            return false
        }
        if (rewardPerSlotKz < AmmEngine.MIN_MISSION_REWARD_KZ || totalSlots < 1) {
            showToast("Recompensa mínima obrigatória: 1.500 Kz.")
            return false
        }
        val totalEscrow = rewardPerSlotKz * totalSlots
        if (totalEscrow > s.walletBalanceKz) {
            showToast("Saldo insuficiente para bloquear ${AmmEngine.formatKz(totalEscrow)}.")
            return false
        }

        val mission = Mission(
            id = "m-${UUID.randomUUID()}",
            title = title,
            category = category,
            description = description,
            verificationRules = verificationRules,
            rewardPerSlotKz = rewardPerSlotKz,
            totalSlots = totalSlots,
            remainingSlots = totalSlots,
            creatorId = s.user.id,
            creatorName = s.user.name,
            locationLabel = locationLabel
        )
        val tx = WalletTransaction(
            id = "tx-${UUID.randomUUID()}",
            type = TransactionType.ESCROW_LOCK,
            title = "Escrow: $title",
            amountKz = -totalEscrow,
            feeKz = 0L,
            timestampMillis = System.currentTimeMillis(),
            methodLabel = "Escrow Blochen"
        )
        commit { cur ->
            cur.copy(
                walletBalanceKz = cur.walletBalanceKz - totalEscrow,
                escrowLockedKz = cur.escrowLockedKz + totalEscrow,
                missions = listOf(mission) + cur.missions,
                transactions = listOf(tx) + cur.transactions
            )
        }
        showToast("Missão publicada! ${AmmEngine.formatKz(totalEscrow)} bloqueados em Escrow.")
        return true
    }

    fun submitProof(missionId: String, evidenceSummary: String) {
        val s = _state.value
        val mission = s.missions.find { it.id == missionId } ?: return
        if (mission.remainingSlots <= 0) {
            showToast("Esta missão não tem vagas disponíveis.")
            return
        }

        val gross = mission.rewardPerSlotKz
        val net = (gross * 0.95).roundToLong()
        val fee = gross - net

        val proof = MissionProof(
            id = "prf-${UUID.randomUUID()}",
            missionId = mission.id,
            missionTitle = mission.title,
            participantId = s.user.id,
            participantName = if (s.user.isLoggedIn) s.user.name else "Participante Luanda",
            evidenceSummary = evidenceSummary,
            submittedAtMillis = System.currentTimeMillis(),
            status = ProofStatus.PENDING,
            grossAmountKz = gross,
            feeRetainedKz = fee,
            netPaidKz = net
        )
        commit { cur ->
            cur.copy(proofs = listOf(proof) + cur.proofs)
        }
        showToast("Prova enviada para aprovação!")
    }

    fun approveProof(proofId: String) {
        val s = _state.value
        val proof = s.proofs.find { it.id == proofId && it.status == ProofStatus.PENDING } ?: return
        val mission = s.missions.find { it.id == proof.missionId }
        if (mission == null || mission.remainingSlots <= 0) {
            showToast("Todas as vagas desta missão já foram preenchidas.")
            return
        }
        val net = (proof.grossAmountKz * 0.95).roundToLong()
        val fee = proof.grossAmountKz - net

        commit { cur ->
            val updatedProofs = cur.proofs.map {
                if (it.id == proofId) it.copy(status = ProofStatus.APPROVED, netPaidKz = net, feeRetainedKz = fee)
                else it
            }
            val updatedMissions = cur.missions.map { m ->
                if (m.id == proof.missionId && m.remainingSlots > 0) m.copy(remainingSlots = m.remainingSlots - 1)
                else m
            }
            val tx = WalletTransaction(
                id = "tx-${UUID.randomUUID()}",
                type = TransactionType.MISSION_PAYOUT,
                title = "Pagamento 95%: ${proof.missionTitle}",
                amountKz = net,
                feeKz = fee,
                timestampMillis = System.currentTimeMillis(),
                methodLabel = "Taxa 5% retida"
            )
            cur.copy(
                walletBalanceKz = cur.walletBalanceKz + net,
                escrowLockedKz = (cur.escrowLockedKz - proof.grossAmountKz).coerceAtLeast(0L),
                proofs = updatedProofs,
                missions = updatedMissions,
                transactions = listOf(tx) + cur.transactions
            )
        }
        showToast("Prova aprovada! ${AmmEngine.formatKz(net)} pagos (5% taxa retida).")
    }

    fun rejectProof(proofId: String) {
        commit { cur ->
            cur.copy(
                proofs = cur.proofs.map {
                    if (it.id == proofId) it.copy(status = ProofStatus.REJECTED) else it
                }
            )
        }
        showToast("Prova rejeitada.")
    }

    fun placeBet(marketId: String, side: MarketSide, amountKz: Long) {
        val s = _state.value
        val market = s.markets.find { it.id == marketId } ?: return
        if (amountKz > s.walletBalanceKz) {
            showToast("Saldo insuficiente na carteira.")
            return
        }
        val quote = AmmEngine.quoteTrade(market, side, amountKz)
        if (!quote.isAllowed) {
            showToast(quote.blockReason ?: "Ordem bloqueada pela proteção anti-manipulação.")
            return
        }

        commit { cur ->
            val updatedMarkets = cur.markets.map { m ->
                if (m.id != marketId) m else m.copy(
                    poolA = quote.newPoolA,
                    poolB = quote.newPoolB,
                    totalLiquidityKz = m.totalLiquidityKz + amountKz,
                    totalVolumeKz = m.totalVolumeKz + amountKz,
                    history = m.history + ProbPoint(System.currentTimeMillis(), quote.probAAfter)
                )
            }
            val existing = cur.positions.find { it.marketId == marketId && it.userId == cur.user.id }
            val updatedPositions = if (existing == null) {
                cur.positions + MarketPosition(
                    marketId = marketId,
                    userId = cur.user.id,
                    sharesA = if (side == MarketSide.A) quote.sharesOut else 0.0,
                    sharesB = if (side == MarketSide.B) quote.sharesOut else 0.0,
                    investedKz = amountKz
                )
            } else {
                cur.positions.map { p ->
                    if (p.marketId == marketId && p.userId == cur.user.id) {
                        p.copy(
                            sharesA = p.sharesA + if (side == MarketSide.A) quote.sharesOut else 0.0,
                            sharesB = p.sharesB + if (side == MarketSide.B) quote.sharesOut else 0.0,
                            investedKz = p.investedKz + amountKz
                        )
                    } else p
                }
            }
            val tx = WalletTransaction(
                id = "tx-${UUID.randomUUID()}",
                type = TransactionType.MARKET_BET,
                title = "Mercado: ${if (side == MarketSide.A) market.optionALabel else market.optionBLabel}",
                amountKz = -amountKz,
                feeKz = quote.spreadFeeKz,
                timestampMillis = System.currentTimeMillis(),
                methodLabel = "AMM x*y=k"
            )
            cur.copy(
                walletBalanceKz = cur.walletBalanceKz - amountKz,
                markets = updatedMarkets,
                positions = updatedPositions,
                transactions = listOf(tx) + cur.transactions
            )
        }
        showToast("Cotas adquiridas com sucesso!")
    }

    fun createMarket(
        question: String,
        optionA: String,
        optionB: String,
        closingDate: String,
        initialLiquidityKz: Long
    ) {
        val s = _state.value
        if (!s.user.isLoggedIn || initialLiquidityKz > s.walletBalanceKz || initialLiquidityKz < 5_000L) {
            showToast("Verifique o login e saldo mínimo de 5.000 Kz.")
            return
        }
        val half = initialLiquidityKz / 2.0
        val market = PredictionMarket(
            id = "mkt-${UUID.randomUUID()}",
            question = question,
            optionALabel = optionA,
            optionBLabel = optionB,
            closingDate = closingDate,
            poolA = half,
            poolB = half,
            totalLiquidityKz = initialLiquidityKz,
            totalVolumeKz = initialLiquidityKz,
            creatorId = s.user.id,
            history = listOf(ProbPoint(System.currentTimeMillis(), 0.5))
        )
        val tx = WalletTransaction(
            id = "tx-${UUID.randomUUID()}",
            type = TransactionType.MARKET_LIQUIDITY,
            title = "Liquidez Inicial: $question",
            amountKz = -initialLiquidityKz,
            feeKz = 0L,
            timestampMillis = System.currentTimeMillis(),
            methodLabel = "Pool AMM 50/50"
        )
        commit { cur ->
            cur.copy(
                walletBalanceKz = cur.walletBalanceKz - initialLiquidityKz,
                markets = listOf(market) + cur.markets,
                transactions = listOf(tx) + cur.transactions
            )
        }
        showToast("Mercado criado com ${AmmEngine.formatKz(initialLiquidityKz)} de liquidez!")
    }

    fun resolveMarket(marketId: String, winningSide: MarketSide) {
        val s = _state.value
        val market = s.markets.find { it.id == marketId && !it.isResolved } ?: return
        val netPool = (market.totalLiquidityKz * 0.95).roundToLong()
        val fee = market.totalLiquidityKz - netPool
        val userPos = s.positions.find { it.marketId == marketId && it.userId == s.user.id }
        val userWinningShares = if (winningSide == MarketSide.A) userPos?.sharesA ?: 0.0 else userPos?.sharesB ?: 0.0
        val payout = if (userWinningShares > 0.0) {
            (userWinningShares * 0.95).roundToLong().coerceAtMost(netPool)
        } else 0L

        commit { cur ->
            val updatedMarkets = cur.markets.map {
                if (it.id == marketId) it.copy(isResolved = true, winningSide = winningSide) else it
            }
            val extraTx = if (payout > 0L) {
                listOf(
                    WalletTransaction(
                        id = "tx-${UUID.randomUUID()}",
                        type = TransactionType.MARKET_PAYOUT,
                        title = "Prémio Mercado (líquido 95%)",
                        amountKz = payout,
                        feeKz = fee,
                        timestampMillis = System.currentTimeMillis(),
                        methodLabel = "Resolução AMM"
                    )
                )
            } else emptyList()

            cur.copy(
                walletBalanceKz = cur.walletBalanceKz + payout,
                markets = updatedMarkets,
                transactions = extraTx + cur.transactions
            )
        }
        showToast("Mercado resolvido! Taxa de 5% aplicada na distribuição.")
    }
}
