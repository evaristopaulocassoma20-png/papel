package ao.blochenmissao.app.ui.screens

import androidx.compose.animation.animateContentSize
import androidx.compose.animation.core.Spring
import androidx.compose.animation.core.spring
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
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Search
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import ao.blochenmissao.app.domain.AmmEngine
import ao.blochenmissao.app.model.Mission
import ao.blochenmissao.app.model.MissionCategory
import ao.blochenmissao.app.model.PredictionMarket
import ao.blochenmissao.app.ui.components.CategoryEmblemCanvas
import ao.blochenmissao.app.ui.components.StaggeredRevealItem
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
fun ExploreScreen(
    missions: List<Mission>,
    featuredMarket: PredictionMarket?,
    selectedCategory: MissionCategory?,
    searchQuery: String,
    onSelectCategory: (MissionCategory?) -> Unit,
    onSearchChange: (String) -> Unit,
    onOpenMarkets: () -> Unit,
    onSubmitProof: (missionId: String, summary: String) -> Unit
) {
    var activeMission by remember { mutableStateOf<Mission?>(null) }

    val filtered = remember(missions, selectedCategory, searchQuery) {
        val q = searchQuery.trim().lowercase()
        missions.filter { m ->
            val catOk = selectedCategory == null || m.category == selectedCategory
            val qOk = q.isEmpty() ||
                m.title.lowercase().contains(q) ||
                m.description.lowercase().contains(q) ||
                m.locationLabel.lowercase().contains(q)
            catOk && qOk
        }
    }

    LazyColumn(
        modifier = Modifier.fillMaxSize(),
        contentPadding = PaddingValues(start = 16.dp, end = 16.dp, top = 12.dp, bottom = 104.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp)
    ) {
        item {
            OutlinedTextField(
                value = searchQuery,
                onValueChange = onSearchChange,
                placeholder = { Text("Procurar missão, bairro ou bug bounty...", fontSize = 13.sp) },
                leadingIcon = { Icon(Icons.Rounded.Search, contentDescription = null) },
                singleLine = true,
                shape = RoundedCornerShape(16.dp),
                modifier = Modifier
                    .fillMaxWidth()
                    .animateContentSize(spring(dampingRatio = Spring.DampingRatioLowBouncy))
            )
        }

        item {
            LazyRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                item {
                    CategoryFilterButton(
                        label = "Todas (${missions.size})",
                        selected = selectedCategory == null,
                        onClick = { onSelectCategory(null) }
                    )
                }
                items(MissionCategory.entries) { cat ->
                    CategoryFilterButton(
                        label = cat.shortLabel,
                        selected = selectedCategory == cat,
                        onClick = { onSelectCategory(cat) }
                    )
                }
            }
        }

        if (featuredMarket != null) {
            item {
                val probA = (AmmEngine.getProbA(featuredMarket.poolA, featuredMarket.poolB) * 100).toInt()
                val probB = 100 - probA
                Surface(
                    color = SurfaceCard,
                    shape = RoundedCornerShape(18.dp),
                    modifier = Modifier
                        .fillMaxWidth()
                        .border(1.dp, BlueFlameCyan.copy(alpha = 0.35f), RoundedCornerShape(18.dp))
                        .clickable { onOpenMarkets() }
                ) {
                    Column(modifier = Modifier.padding(16.dp)) {
                        Text(
                            text = "Mercado Preditivo · Liquidez ${AmmEngine.formatKz(featuredMarket.totalLiquidityKz)}",
                            color = BlueFlameCyan,
                            fontSize = 11.sp,
                            fontWeight = FontWeight.SemiBold
                        )
                        Spacer(modifier = Modifier.height(6.dp))
                        Text(
                            text = featuredMarket.question,
                            color = TextPrimary,
                            fontSize = 16.sp,
                            fontWeight = FontWeight.Bold
                        )
                        Spacer(modifier = Modifier.height(10.dp))
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.SpaceBetween
                        ) {
                            Text(
                                text = "${featuredMarket.optionALabel} $probA%",
                                style = KzMonoStyle,
                                color = CyberReaperGreen,
                                fontSize = 12.sp
                            )
                            Text(
                                text = "${featuredMarket.optionBLabel} $probB%",
                                style = KzMonoStyle,
                                color = CrimsonGuardianRed,
                                fontSize = 12.sp
                            )
                        }
                        Spacer(modifier = Modifier.height(6.dp))
                        LinearProgressIndicator(
                            progress = { probA / 100f },
                            color = CyberReaperGreen,
                            trackColor = CrimsonGuardianRed.copy(alpha = 0.45f),
                            modifier = Modifier
                                .fillMaxWidth()
                                .height(6.dp)
                                .clip(RoundedCornerShape(99.dp))
                        )
                    }
                }
            }
        }

        itemsIndexed(filtered, key = { _, m -> m.id }) { index, mission ->
            StaggeredRevealItem(index = index) {
                MissionCard(
                    mission = mission,
                    onClick = { activeMission = mission }
                )
            }
        }
    }

    if (activeMission != null) {
        val m = activeMission!!
        var proofText by remember(m.id) {
            mutableStateOf("Vídeo contínuo em HD com data, hora e localização em Luanda.")
        }
        ModalBottomSheet(
            onDismissRequest = { activeMission = null },
            containerColor = SurfaceCard
        ) {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 20.dp, vertical = 12.dp),
                verticalArrangement = Arrangement.spacedBy(12.dp)
            ) {
                Text(
                    text = m.category.label,
                    color = m.category.accentColor(),
                    fontSize = 12.sp,
                    fontWeight = FontWeight.SemiBold
                )
                Text(
                    text = m.title,
                    color = TextPrimary,
                    fontSize = 18.sp,
                    fontWeight = FontWeight.Bold
                )
                Text(text = m.description, color = TextSecondary, fontSize = 13.sp)
                Text(
                    text = "Regras: ${m.verificationRules}",
                    color = TextPrimary,
                    fontSize = 12.sp
                )
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween
                ) {
                    Text(
                        text = "Bruto: ${AmmEngine.formatKz(m.rewardPerSlotKz)}",
                        style = KzMonoStyle,
                        color = TextPrimary,
                        fontSize = 14.sp
                    )
                    Text(
                        text = "Líquido (95%): ${AmmEngine.formatKz((m.rewardPerSlotKz * 0.95).toLong())}",
                        style = KzMonoStyle,
                        color = CyberReaperGreen,
                        fontSize = 14.sp
                    )
                }
                Text(
                    text = "${m.remainingSlots}/${m.totalSlots} vagas · Taxa plataforma: 5% no pagamento",
                    style = KzMonoStyle,
                    color = TextSecondary,
                    fontSize = 12.sp
                )
                OutlinedTextField(
                    value = proofText,
                    onValueChange = { proofText = it },
                    label = { Text("Resumo / Link da Prova") },
                    modifier = Modifier.fillMaxWidth()
                )
                Button(
                    onClick = {
                        onSubmitProof(m.id, proofText)
                        activeMission = null
                    },
                    enabled = m.remainingSlots > 0,
                    colors = ButtonDefaults.buttonColors(
                        containerColor = CyberReaperGreen,
                        contentColor = BgPrimary
                    ),
                    modifier = Modifier
                        .fillMaxWidth()
                        .height(48.dp)
                ) {
                    Text("Enviar Prova / Simular Participação", fontWeight = FontWeight.Bold)
                }
                Spacer(modifier = Modifier.height(16.dp))
            }
        }
    }
}

@Composable
private fun CategoryFilterButton(
    label: String,
    selected: Boolean,
    onClick: () -> Unit
) {
    Box(
        modifier = Modifier
            .height(38.dp)
            .clip(RoundedCornerShape(12.dp))
            .background(if (selected) TextPrimary else SurfaceCard)
            .border(1.dp, BorderHairline, RoundedCornerShape(12.dp))
            .clickable { onClick() }
            .padding(horizontal = 14.dp),
        contentAlignment = Alignment.Center
    ) {
        Text(
            text = label,
            color = if (selected) BgPrimary else TextSecondary,
            fontSize = 12.sp,
            fontWeight = FontWeight.SemiBold
        )
    }
}

@Composable
private fun MissionCard(
    mission: Mission,
    onClick: () -> Unit
) {
    val accent = mission.category.accentColor()
    Surface(
        color = SurfaceCard,
        shape = RoundedCornerShape(18.dp),
        modifier = Modifier
            .fillMaxWidth()
            .border(1.dp, BorderHairline, RoundedCornerShape(18.dp))
            .clickable { onClick() }
    ) {
        Column(modifier = Modifier.padding(16.dp)) {
            Row(verticalAlignment = Alignment.Top) {
                CategoryEmblemCanvas(category = mission.category, size = 44.dp)
                Spacer(modifier = Modifier.width(12.dp))
                Column(modifier = Modifier.weight(1f)) {
                    Text(
                        text = "${mission.category.shortLabel} · ${mission.creatorName}",
                        color = accent,
                        fontSize = 11.sp,
                        fontWeight = FontWeight.SemiBold,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis
                    )
                    Spacer(modifier = Modifier.height(4.dp))
                    Text(
                        text = mission.title,
                        color = TextPrimary,
                        fontSize = 15.sp,
                        fontWeight = FontWeight.Bold,
                        maxLines = 2,
                        overflow = TextOverflow.Ellipsis
                    )
                }
            }
            Spacer(modifier = Modifier.height(10.dp))
            Text(
                text = mission.description,
                color = TextSecondary,
                fontSize = 12.sp,
                maxLines = 2,
                overflow = TextOverflow.Ellipsis
            )
            Spacer(modifier = Modifier.height(12.dp))
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically
            ) {
                Text(
                    text = "${mission.locationLabel} · ${mission.remainingSlots}/${mission.totalSlots} vagas",
                    color = TextSecondary,
                    fontSize = 11.sp
                )
                Text(
                    text = AmmEngine.formatKz(mission.rewardPerSlotKz),
                    style = KzMonoStyle,
                    color = CyberReaperGreen,
                    fontSize = 15.sp
                )
            }
        }
    }
}
