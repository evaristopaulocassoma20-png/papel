package ao.blochenmissao.app.domain

import ao.blochenmissao.app.model.MarketSide
import ao.blochenmissao.app.model.PredictionMarket
import kotlin.math.abs
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToLong

object AmmEngine {
    const val MIN_MISSION_REWARD_KZ = 1_500L
    const val PLATFORM_FEE_RATE = 0.05
    const val MAX_POOL_IMPACT_RATIO = 0.15 // Max 15% da liquidez do pool por ordem
    const val MAX_PRICE_SWING = 0.12       // Max 12% de variação de probabilidade por aposta

    data class TradeQuote(
        val side: MarketSide,
        val amountKz: Long,
        val spreadRate: Double,
        val spreadFeeKz: Long,
        val effectiveInKz: Double,
        val sharesOut: Double,
        val probABefore: Double,
        val probAAfter: Double,
        val priceImpact: Double,
        val newPoolA: Double,
        val newPoolB: Double,
        val isAllowed: Boolean,
        val blockReason: String? = null
    )

    fun formatKz(amount: Long): String {
        val absStr = abs(amount).toString()
        val grouped = absStr.reversed().chunked(3).joinToString(".").reversed()
        val prefix = if (amount < 0) "-" else ""
        return "$prefix$grouped Kz"
    }

    fun getProbA(poolA: Double, poolB: Double): Double {
        val total = poolA + poolB
        if (total <= 0.0) return 0.5
        return (poolB / total).coerceIn(0.01, 0.99)
    }

    fun quoteTrade(
        market: PredictionMarket,
        side: MarketSide,
        amountKz: Long
    ): TradeQuote {
        val probABefore = getProbA(market.poolA, market.poolB)

        if (market.isResolved) {
            return TradeQuote(
                side = side,
                amountKz = amountKz,
                spreadRate = 0.0,
                spreadFeeKz = 0L,
                effectiveInKz = 0.0,
                sharesOut = 0.0,
                probABefore = probABefore,
                probAAfter = probABefore,
                priceImpact = 0.0,
                newPoolA = market.poolA,
                newPoolB = market.poolB,
                isAllowed = false,
                blockReason = "Este mercado já foi resolvido."
            )
        }

        if (amountKz < 500L) {
            return TradeQuote(
                side = side,
                amountKz = amountKz,
                spreadRate = 0.015,
                spreadFeeKz = 0L,
                effectiveInKz = 0.0,
                sharesOut = 0.0,
                probABefore = probABefore,
                probAAfter = probABefore,
                priceImpact = 0.0,
                newPoolA = market.poolA,
                newPoolB = market.poolB,
                isAllowed = false,
                blockReason = "Aposta mínima de 500 Kz por ordem."
            )
        }

        val targetPool = if (side == MarketSide.A) market.poolB else market.poolA
        val poolImpactRatio = amountKz.toDouble() / max(1.0, targetPool)

        val spreadRate = min(0.05, 0.015 + poolImpactRatio * 0.22)
        val spreadFeeKz = (amountKz * spreadRate).roundToLong()
        val effectiveIn = (amountKz - spreadFeeKz).toDouble()

        val k = market.poolA * market.poolB
        val newPoolA: Double
        val newPoolB: Double
        val sharesOut: Double

        if (side == MarketSide.A) {
            newPoolB = market.poolB + effectiveIn
            newPoolA = k / newPoolB
            val deltaA = market.poolA - newPoolA
            sharesOut = effectiveIn + deltaA
        } else {
            newPoolA = market.poolA + effectiveIn
            newPoolB = k / newPoolA
            val deltaB = market.poolB - newPoolB
            sharesOut = effectiveIn + deltaB
        }

        val probAAfter = getProbA(newPoolA, newPoolB)
        val priceImpact = abs(probAAfter - probABefore)

        val blockReason = when {
            poolImpactRatio > MAX_POOL_IMPACT_RATIO -> {
                val maxAllowed = (targetPool * MAX_POOL_IMPACT_RATIO).toLong()
                "Proteção Anti-Manipulação: ordem limitada a 15% da liquidez (máx. ${formatKz(maxAllowed)})."
            }
            priceImpact > MAX_PRICE_SWING -> {
                "Trava Anti-Bot: variação máxima permitida é de 12% por aposta."
            }
            else -> null
        }

        return TradeQuote(
            side = side,
            amountKz = amountKz,
            spreadRate = spreadRate,
            spreadFeeKz = spreadFeeKz,
            effectiveInKz = effectiveIn,
            sharesOut = sharesOut,
            probABefore = probABefore,
            probAAfter = probAAfter,
            priceImpact = priceImpact,
            newPoolA = newPoolA,
            newPoolB = newPoolB,
            isAllowed = blockReason == null,
            blockReason = blockReason
        )
    }
}
