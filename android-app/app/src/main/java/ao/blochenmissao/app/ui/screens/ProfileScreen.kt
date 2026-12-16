package ao.blochenmissao.app.ui.screens

import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Surface
import androidx.compose.material3.Tab
import androidx.compose.material3.TabRow
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import ao.blochenmissao.app.domain.AmmEngine
import ao.blochenmissao.app.model.AppPersistedState
import ao.blochenmissao.app.model.ProofStatus
import ao.blochenmissao.app.ui.theme.BgPrimary
import ao.blochenmissao.app.ui.theme.BlueFlameCyan
import ao.blochenmissao.app.ui.theme.BorderHairline
import ao.blochenmissao.app.ui.theme.CrimsonGuardianRed
import ao.blochenmissao.app.ui.theme.CyberReaperGreen
import ao.blochenmissao.app.ui.theme.KzMonoStyle
import ao.blochenmissao.app.ui.theme.RunicAcolyteAmber
import ao.blochenmissao.app.ui.theme.SurfaceCard
import ao.blochenmissao.app.ui.theme.TextPrimary
import ao.blochenmissao.app.ui.theme.TextSecondary

@Composable
fun ProfileScreen(
    state: AppPersistedState,
    onSignInGoogle: () -> Unit,
    onSignOut: () -> Unit,
    onSimulateProof: (missionId: String) -> Unit,
    onApproveProof: (proofId: String) -> Unit,
    onRejectProof: (proofId: String) -> Unit
) {
    var selectedTab by remember { mutableIntStateOf(0) }
    val userCreatedOpen = state.missions.filter { it.creatorId == state.user.id && it.remainingSlots > 0 }
    val openMissions = if (userCreatedOpen.isNotEmpty()) userCreatedOpen else state.missions.filter { it.remainingSlots > 0 }.take(8)
    val pendingProofs = state.proofs.filter { it.status == ProofStatus.PENDING }
    val completedProofs = state.proofs.filter { it.status == ProofStatus.APPROVED }

    LazyColumn(
        modifier = Modifier.fillMaxSize(),
        contentPadding = PaddingValues(start = 16.dp, end = 16.dp, top = 12.dp, bottom = 104.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp)
    ) {
        item {
            Surface(
                color = SurfaceCard,
                shape = RoundedCornerShape(18.dp),
                modifier = Modifier
                    .fillMaxWidth()
                    .border(1.dp, BorderHairline, RoundedCornerShape(18.dp))
            ) {
                Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween
                    ) {
                        Column {
                            Text(state.user.name, color = TextPrimary, fontSize = 18.sp, fontWeight = FontWeight.Bold)
                            Text(
                                text = if (state.user.isLoggedIn) state.user.email else "Modo visitante local",
                                color = TextSecondary,
                                fontSize = 12.sp
                            )
                        }
                        if (state.user.isLoggedIn) {
                            OutlinedButton(onClick = onSignOut) { Text("Sair", fontSize = 12.sp) }
                        } else {
                            Button(
                                onClick = onSignInGoogle,
                                colors = ButtonDefaults.buttonColors(containerColor = TextPrimary, contentColor = BgPrimary)
                            ) { Text("Entrar Google", fontSize = 12.sp) }
                        }
                    }

                    Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                        Column {
                            Text("Saldo", color = TextSecondary, fontSize = 11.sp)
                            Text(AmmEngine.formatKz(state.walletBalanceKz), style = KzMonoStyle, color = CyberReaperGreen)
                        }
                        Column {
                            Text("Escrow", color = TextSecondary, fontSize = 11.sp)
                            Text(AmmEngine.formatKz(state.escrowLockedKz), style = KzMonoStyle, color = TextPrimary)
                        }
                        Column {
                            Text("Concluídas", color = TextSecondary, fontSize = 11.sp)
                            Text("${completedProofs.size}", style = KzMonoStyle, color = BlueFlameCyan)
                        }
                    }
                }
            }
        }

        item {
            TabRow(selectedTabIndex = selectedTab, containerColor = SurfaceCard) {
                Tab(selected = selectedTab == 0, onClick = { selectedTab = 0 }, text = { Text("Em Aberto", fontSize = 12.sp) })
                Tab(selected = selectedTab == 1, onClick = { selectedTab = 1 }, text = { Text("Aprovação (${pendingProofs.size})", fontSize = 12.sp) })
                Tab(selected = selectedTab == 2, onClick = { selectedTab = 2 }, text = { Text("Concluídas", fontSize = 12.sp) })
            }
        }

        when (selectedTab) {
            0 -> items(openMissions, key = { it.id }) { m ->
                Surface(
                    color = SurfaceCard,
                    shape = RoundedCornerShape(14.dp),
                    modifier = Modifier
                        .fillMaxWidth()
                        .border(1.dp, BorderHairline, RoundedCornerShape(14.dp))
                ) {
                    Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        Text(m.title, color = TextPrimary, fontSize = 14.sp, fontWeight = FontWeight.Bold)
                        Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                            Text("${m.remainingSlots}/${m.totalSlots} vagas", color = TextSecondary, fontSize = 12.sp)
                            Text(AmmEngine.formatKz(m.rewardPerSlotKz), style = KzMonoStyle, color = CyberReaperGreen)
                        }
                        Button(
                            onClick = {
                                onSimulateProof(m.id)
                                selectedTab = 1
                            },
                            colors = ButtonDefaults.buttonColors(containerColor = CyberReaperGreen, contentColor = BgPrimary),
                            modifier = Modifier.fillMaxWidth()
                        ) {
                            Text("Simular Envio de Prova", fontWeight = FontWeight.Bold)
                        }
                    }
                }
            }

            1 -> items(pendingProofs, key = { it.id }) { proof ->
                Surface(
                    color = SurfaceCard,
                    shape = RoundedCornerShape(14.dp),
                    modifier = Modifier
                        .fillMaxWidth()
                        .border(1.dp, RunicAcolyteAmber.copy(alpha = 0.35f), RoundedCornerShape(14.dp))
                ) {
                    Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        Text(proof.missionTitle, color = TextPrimary, fontSize = 14.sp, fontWeight = FontWeight.Bold)
                        Text(proof.evidenceSummary, color = TextSecondary, fontSize = 12.sp)
                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            OutlinedButton(
                                onClick = { onRejectProof(proof.id) },
                                modifier = Modifier.weight(1f)
                            ) {
                                Text("Rejeitar", color = CrimsonGuardianRed)
                            }
                            Button(
                                onClick = {
                                    onApproveProof(proof.id)
                                    selectedTab = 2
                                },
                                colors = ButtonDefaults.buttonColors(containerColor = CyberReaperGreen, contentColor = BgPrimary),
                                modifier = Modifier.weight(1f)
                            ) {
                                Text("Aprovar (95%)", fontWeight = FontWeight.Bold)
                            }
                        }
                    }
                }
            }

            else -> items(completedProofs, key = { it.id }) { item ->
                Surface(
                    color = SurfaceCard,
                    shape = RoundedCornerShape(14.dp),
                    modifier = Modifier
                        .fillMaxWidth()
                        .border(1.dp, BorderHairline, RoundedCornerShape(14.dp))
                ) {
                    Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                        Text(item.missionTitle, color = TextPrimary, fontSize = 14.sp, fontWeight = FontWeight.Bold)
                        Text(
                            text = "Bruto: ${AmmEngine.formatKz(item.grossAmountKz)} · Taxa (5%): -${AmmEngine.formatKz(item.feeRetainedKz)} · Líquido (95%): ${AmmEngine.formatKz(item.netPaidKz)}",
                            style = KzMonoStyle,
                            color = CyberReaperGreen,
                            fontSize = 11.sp
                        )
                    }
                }
            }
        }
    }
}
