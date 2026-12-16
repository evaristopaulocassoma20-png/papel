package ao.blochenmissao.app.ui.screens

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import ao.blochenmissao.app.domain.AmmEngine
import ao.blochenmissao.app.model.MarketSide
import ao.blochenmissao.app.model.PredictionMarket
import ao.blochenmissao.app.ui.theme.BgPrimary
import ao.blochenmissao.app.ui.theme.BlueFlameCyan
import ao.blochenmissao.app.ui.theme.BorderHairline
import ao.blochenmissao.app.ui.theme.CrimsonGuardianRed
import ao.blochenmissao.app.ui.theme.CyberReaperGreen
import ao.blochenmissao.app.ui.theme.KzMonoStyle
import ao.blochenmissao.app.ui.theme.SurfaceCard
import ao.blochenmissao.app.ui.theme.TextPrimary
import ao.blochenmissao.app.ui.theme.TextSecondary

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun MarketsScreen(
    markets: List<PredictionMarket>,
    walletBalanceKz: Long,
    isLoggedIn: Boolean,
    onPlaceBet: (marketId: String, side: MarketSide, amountKz: Long) -> Unit,
    onCreateMarket: (question: String, optionA: String, optionB: String, closingDate: String, initialLiquidityKz: Long) -> Unit,
    onResolveMarket: (marketId: String, winningSide: MarketSide) -> Unit,
    onRequireLogin: () -> Unit
) {
    var selectedMarketId by remember(markets) { mutableStateOf(markets.firstOrNull()?.id ?: "") }
    val activeMarket = markets.find { it.id == selectedMarketId } ?: markets.firstOrNull() ?: return

    var selectedSide by remember { mutableStateOf(MarketSide.A) }
    var amountText by remember { mutableStateOf("5000") }
    var showCreateSheet by remember { mutableStateOf(false) }

    val amountKz = amountText.toLongOrNull() ?: 0L
    val quote = remember(activeMarket, selectedSide, amountKz) {
        AmmEngine.quoteTrade(activeMarket, selectedSide, amountKz)
    }

    val probA = (AmmEngine.getProbA(activeMarket.poolA, activeMarket.poolB) * 100).toInt()
    val probB = 100 - probA

    LazyColumn(
        modifier = Modifier.fillMaxSize(),
        contentPadding = PaddingValues(start = 16.dp, end = 16.dp, top = 12.dp, bottom = 104.dp),
        verticalArrangement = Arrangement.spacedBy(14.dp)
    ) {
        item {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween
            ) {
                Column(modifier = Modifier.weight(1f)) {
                    Text("Mercados Preditivos AMM", color = TextPrimary, fontSize = 18.sp, fontWeight = FontWeight.Bold)
                    Text("Curva x · y = k com proteção anti-manipulação", color = TextSecondary, fontSize = 11.sp)
                }
                Button(
                    onClick = {
                        if (!isLoggedIn) onRequireLogin() else showCreateSheet = true
                    },
                    colors = ButtonDefaults.buttonColors(containerColor = BlueFlameCyan, contentColor = BgPrimary)
                ) {
                    Text("+ Mercado", fontSize = 12.sp, fontWeight = FontWeight.Bold)
                }
            }
        }

        if (markets.size > 1) {
            item {
                LazyRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    items(markets, key = { it.id }) { m ->
                        val active = m.id == activeMarket.id
                        Box(
                            modifier = Modifier
                                .clip(RoundedCornerShape(12.dp))
                                .background(if (active) BlueFlameCyan.copy(alpha = 0.16f) else SurfaceCard)
                                .border(1.dp, if (active) BlueFlameCyan else BorderHairline, RoundedCornerShape(12.dp))
                                .clickable { selectedMarketId = m.id }
                                .padding(horizontal = 12.dp, vertical = 8.dp)
                        ) {
                            Text(
                                text = "${m.optionALabel} vs ${m.optionBLabel}",
                                color = if (active) TextPrimary else TextSecondary,
                                fontSize = 12.sp,
                                fontWeight = FontWeight.SemiBold
                            )
                        }
                    }
                }
            }
        }

        item {
            Surface(
                color = SurfaceCard,
                shape = RoundedCornerShape(18.dp),
                modifier = Modifier
                    .fillMaxWidth()
                    .border(1.dp, BorderHairline, RoundedCornerShape(18.dp))
            ) {
                Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    Text(
                        text = "AMM Constant Product (x · y = k) · Anti-Bot Ativo",
                        color = BlueFlameCyan,
                        fontSize = 11.sp,
                        fontWeight = FontWeight.SemiBold
                    )
                    Text(
                        text = activeMarket.question,
                        color = TextPrimary,
                        fontSize = 19.sp,
                        fontWeight = FontWeight.Bold
                    )
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween
                    ) {
                        Text(
                            text = "${activeMarket.optionALabel} $probA%",
                            style = KzMonoStyle,
                            color = CyberReaperGreen,
                            fontSize = 16.sp
                        )
                        Text(
                            text = "${activeMarket.optionBLabel} $probB%",
                            style = KzMonoStyle,
                            color = CrimsonGuardianRed,
                            fontSize = 16.sp
                        )
                    }
                    LinearProgressIndicator(
                        progress = { probA / 100f },
                        color = CyberReaperGreen,
                        trackColor = CrimsonGuardianRed.copy(alpha = 0.45f),
                        modifier = Modifier
                            .fillMaxWidth()
                            .height(8.dp)
                            .clip(RoundedCornerShape(99.dp))
                    )
                    Text(
                        text = "Liquidez: ${AmmEngine.formatKz(activeMarket.totalLiquidityKz)} · Encerra: ${activeMarket.closingDate}",
                        style = KzMonoStyle,
                        color = TextSecondary,
                        fontSize = 11.sp
                    )
                }
            }
        }

        item {
            Surface(
                color = SurfaceCard,
                shape = RoundedCornerShape(18.dp),
                modifier = Modifier
                    .fillMaxWidth()
                    .border(1.dp, BorderHairline, RoundedCornerShape(18.dp))
            ) {
                Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                    Text("Comprar Cotas", color = TextPrimary, fontSize = 16.sp, fontWeight = FontWeight.Bold)

                    Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                        Box(
                            modifier = Modifier
                                .weight(1f)
                                .clip(RoundedCornerShape(12.dp))
                                .background(if (selectedSide == MarketSide.A) CyberReaperGreen.copy(alpha = 0.16f) else BgPrimary)
                                .border(1.dp, if (selectedSide == MarketSide.A) CyberReaperGreen else BorderHairline, RoundedCornerShape(12.dp))
                                .clickable { selectedSide = MarketSide.A }
                                .padding(12.dp)
                        ) {
                            Text("${activeMarket.optionALabel} ($probA%)", color = CyberReaperGreen, fontWeight = FontWeight.Bold)
                        }
                        Box(
                            modifier = Modifier
                                .weight(1f)
                                .clip(RoundedCornerShape(12.dp))
                                .background(if (selectedSide == MarketSide.B) CrimsonGuardianRed.copy(alpha = 0.16f) else BgPrimary)
                                .border(1.dp, if (selectedSide == MarketSide.B) CrimsonGuardianRed else BorderHairline, RoundedCornerShape(12.dp))
                                .clickable { selectedSide = MarketSide.B }
                                .padding(12.dp)
                        ) {
                            Text("${activeMarket.optionBLabel} ($probB%)", color = CrimsonGuardianRed, fontWeight = FontWeight.Bold)
                        }
                    }

                    OutlinedTextField(
                        value = amountText,
                        onValueChange = { amountText = it.filter { ch -> ch.isDigit() } },
                        label = { Text("Montante em Kwanzas (Saldo: ${AmmEngine.formatKz(walletBalanceKz)})") },
                        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                        singleLine = true,
                        modifier = Modifier.fillMaxWidth()
                    )

                    Text(
                        text = "Cotas estimadas: ${String.format("%.1f", quote.sharesOut)} · Spread: ${AmmEngine.formatKz(quote.spreadFeeKz)}",
                        style = KzMonoStyle,
                        color = TextSecondary,
                        fontSize = 12.sp
                    )

                    if (!quote.isAllowed && quote.blockReason != null) {
                        Text(
                            text = quote.blockReason,
                            color = CrimsonGuardianRed,
                            fontSize = 12.sp,
                            fontWeight = FontWeight.SemiBold
                        )
                    }

                    Button(
                        onClick = { onPlaceBet(activeMarket.id, selectedSide, amountKz) },
                        enabled = quote.isAllowed && amountKz <= walletBalanceKz && !activeMarket.isResolved,
                        colors = ButtonDefaults.buttonColors(containerColor = CyberReaperGreen, contentColor = BgPrimary),
                        modifier = Modifier
                            .fillMaxWidth()
                            .height(48.dp)
                    ) {
                        Text("Confirmar Ordem · ${AmmEngine.formatKz(amountKz)}", fontWeight = FontWeight.Bold)
                    }

                    if (!activeMarket.isResolved) {
                        Spacer(modifier = Modifier.height(4.dp))
                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            OutlinedButton(
                                onClick = { onResolveMarket(activeMarket.id, MarketSide.A) },
                                modifier = Modifier.weight(1f)
                            ) {
                                Text("Resolver ${activeMarket.optionALabel}", fontSize = 11.sp)
                            }
                            OutlinedButton(
                                onClick = { onResolveMarket(activeMarket.id, MarketSide.B) },
                                modifier = Modifier.weight(1f)
                            ) {
                                Text("Resolver ${activeMarket.optionBLabel}", fontSize = 11.sp)
                            }
                        }
                    }
                }
            }
        }
    }

    if (showCreateSheet) {
        var q by remember { mutableStateOf("") }
        var optA by remember { mutableStateOf("Sim") }
        var optB by remember { mutableStateOf("Não") }
        var closing by remember { mutableStateOf("31 Dez 2027") }
        var liqText by remember { mutableStateOf("10000") }
        val liq = liqText.toLongOrNull() ?: 0L

        ModalBottomSheet(onDismissRequest = { showCreateSheet = false }, containerColor = SurfaceCard) {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 20.dp, vertical = 10.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp)
            ) {
                Text("Criar Mercado Preditivo", color = TextPrimary, fontSize = 18.sp, fontWeight = FontWeight.Bold)
                OutlinedTextField(value = q, onValueChange = { q = it }, label = { Text("Pergunta") }, modifier = Modifier.fillMaxWidth())
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    OutlinedTextField(value = optA, onValueChange = { optA = it }, label = { Text("Opção A") }, modifier = Modifier.weight(1f))
                    OutlinedTextField(value = optB, onValueChange = { optB = it }, label = { Text("Opção B") }, modifier = Modifier.weight(1f))
                }
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    OutlinedTextField(value = closing, onValueChange = { closing = it }, label = { Text("Encerramento") }, modifier = Modifier.weight(1f))
                    OutlinedTextField(
                        value = liqText,
                        onValueChange = { liqText = it.filter { c -> c.isDigit() } },
                        label = { Text("Liquidez (Kz)") },
                        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                        modifier = Modifier.weight(1f)
                    )
                }
                Button(
                    onClick = {
                        onCreateMarket(q, optA, optB, closing, liq)
                        showCreateSheet = false
                    },
                    enabled = q.isNotBlank() && liq >= 5_000L && liq <= walletBalanceKz,
                    colors = ButtonDefaults.buttonColors(containerColor = BlueFlameCyan, contentColor = BgPrimary),
                    modifier = Modifier.fillMaxWidth().height(48.dp)
                ) {
                    Text("Depositar ${AmmEngine.formatKz(liq)} e Abrir Mercado", fontWeight = FontWeight.Bold)
                }
                Spacer(modifier = Modifier.height(16.dp))
            }
        }
    }
}
