package ao.blochenmissao.app.model

import androidx.compose.ui.graphics.Color
import ao.blochenmissao.app.ui.theme.ArcanePurple
import ao.blochenmissao.app.ui.theme.BlueFlameCyan
import ao.blochenmissao.app.ui.theme.CrimsonGuardianRed
import ao.blochenmissao.app.ui.theme.CyberReaperGreen
import ao.blochenmissao.app.ui.theme.RunicAcolyteAmber
import kotlinx.serialization.Serializable

@Serializable
enum class MissionCategory(
    val label: String,
    val shortLabel: String,
    val archetype: String
) {
    BUG_BOUNTY(
        label = "Bug Bounty & Segurança Digital",
        shortLabel = "Bug Bounty",
        archetype = "Cyber-Reaper"
    ),
    DESAFIOS_URBANOS(
        label = "Desafios Urbanos",
        shortLabel = "Desafios Urbanos",
        archetype = "Guardião Escarlate"
    ),
    FISCALIZACAO_CIVICA(
        label = "Fiscalização Cívica & Segurança Comunitária",
        shortLabel = "Fiscalização Cívica",
        archetype = "Acólito Rúnico"
    ),
    MARKETING_REDES(
        label = "Marketing & Redes Sociais",
        shortLabel = "Marketing",
        archetype = "Chama Azul"
    ),
    SERVICOS_GERAIS(
        label = "Serviços Gerais",
        shortLabel = "Serviços Gerais",
        archetype = "Arcano Roxo"
    );

    fun accentColor(): Color = when (this) {
        BUG_BOUNTY -> CyberReaperGreen
        DESAFIOS_URBANOS -> CrimsonGuardianRed
        FISCALIZACAO_CIVICA -> RunicAcolyteAmber
        MARKETING_REDES -> BlueFlameCyan
        SERVICOS_GERAIS -> ArcanePurple
    }
}

@Serializable
data class UserProfile(
    val id: String = "guest-luanda",
    val name: String = "Visitante Luanda",
    val email: String = "",
    val initials: String = "VL",
    val location: String = "Luanda, AO",
    val isLoggedIn: Boolean = false
)

@Serializable
data class Mission(
    val id: String,
    val title: String,
    val category: MissionCategory,
    val description: String,
    val verificationRules: String,
    val rewardPerSlotKz: Long,
    val totalSlots: Int,
    val remainingSlots: Int,
    val creatorId: String,
    val creatorName: String,
    val locationLabel: String,
    val createdAtMillis: Long = System.currentTimeMillis()
)

@Serializable
enum class ProofStatus {
    PENDING,
    APPROVED,
    REJECTED
}

@Serializable
data class MissionProof(
    val id: String,
    val missionId: String,
    val missionTitle: String,
    val participantId: String,
    val participantName: String,
    val evidenceSummary: String,
    val submittedAtMillis: Long,
    val status: ProofStatus,
    val grossAmountKz: Long,
    val feeRetainedKz: Long,
    val netPaidKz: Long
)

@Serializable
enum class MarketSide {
    A,
    B
}

@Serializable
data class ProbPoint(
    val timestampMillis: Long,
    val probA: Double
)

@Serializable
data class MarketPosition(
    val marketId: String,
    val userId: String,
    val sharesA: Double,
    val sharesB: Double,
    val investedKz: Long
)

@Serializable
data class PredictionMarket(
    val id: String,
    val question: String,
    val optionALabel: String,
    val optionBLabel: String,
    val closingDate: String,
    val poolA: Double,
    val poolB: Double,
    val totalLiquidityKz: Long,
    val totalVolumeKz: Long,
    val creatorId: String,
    val isResolved: Boolean = false,
    val winningSide: MarketSide? = null,
    val history: List<ProbPoint> = emptyList()
)

@Serializable
enum class PaymentMethod(val displayName: String, val subtitle: String) {
    MULTICAIXA_EXPRESS("Multicaixa Express", "Referência instantânea · 9xx xxx xxx"),
    TRANSFERENCIA_IBAN("Transferência IBAN", "AO06 0040 0000 8491 0291 1014 2"),
    UNITEL_MONEY("Unitel Money", "Carteira móvel instantânea")
}

@Serializable
enum class TransactionType {
    DEPOSIT,
    ESCROW_LOCK,
    MISSION_PAYOUT,
    MARKET_BET,
    MARKET_LIQUIDITY,
    MARKET_PAYOUT
}

@Serializable
data class WalletTransaction(
    val id: String,
    val type: TransactionType,
    val title: String,
    val amountKz: Long,
    val feeKz: Long,
    val timestampMillis: Long,
    val methodLabel: String? = null
)

@Serializable
data class AppPersistedState(
    val user: UserProfile = UserProfile(),
    val walletBalanceKz: Long = 50_000L,
    val escrowLockedKz: Long = 0L,
    val missions: List<Mission> = emptyList(),
    val proofs: List<MissionProof> = emptyList(),
    val markets: List<PredictionMarket> = emptyList(),
    val positions: List<MarketPosition> = emptyList(),
    val transactions: List<WalletTransaction> = emptyList()
)
