package ao.blochenmissao.app.ui.screens

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.OutlinedTextField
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
import ao.blochenmissao.app.model.MissionCategory
import ao.blochenmissao.app.ui.theme.BgPrimary
import ao.blochenmissao.app.ui.theme.BorderHairline
import ao.blochenmissao.app.ui.theme.CrimsonGuardianRed
import ao.blochenmissao.app.ui.theme.CyberReaperGreen
import ao.blochenmissao.app.ui.theme.KzMonoStyle
import ao.blochenmissao.app.ui.theme.RunicAcolyteAmber
import ao.blochenmissao.app.ui.theme.SurfaceCard
import ao.blochenmissao.app.ui.theme.TextPrimary
import ao.blochenmissao.app.ui.theme.TextSecondary

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun CreateMissionSheet(
    walletBalanceKz: Long,
    onDismiss: () -> Unit,
    onCreate: (
        title: String,
        category: MissionCategory,
        description: String,
        verificationRules: String,
        rewardKz: Long,
        slots: Int,
        location: String
    ) -> Unit
) {
    var title by remember { mutableStateOf("") }
    var category by remember { mutableStateOf(MissionCategory.DESAFIOS_URBANOS) }
    var description by remember { mutableStateOf("") }
    var rules by remember { mutableStateOf("") }
    var location by remember { mutableStateOf("Luanda, Angola") }
    var rewardText by remember { mutableStateOf("5000") }
    var slotsText by remember { mutableStateOf("2") }

    val rewardKz = rewardText.toLongOrNull() ?: 0L
    val slots = (slotsText.toIntOrNull() ?: 1).coerceAtLeast(1)
    val totalEscrow = rewardKz * slots
    val netWinner = (rewardKz * 0.95).toLong()

    val valid = title.isNotBlank() &&
        description.isNotBlank() &&
        rules.isNotBlank() &&
        rewardKz >= AmmEngine.MIN_MISSION_REWARD_KZ &&
        totalEscrow <= walletBalanceKz

    ModalBottomSheet(onDismissRequest = onDismiss, containerColor = SurfaceCard) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .verticalScroll(rememberScrollState())
                .padding(horizontal = 20.dp, vertical = 8.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp)
        ) {
            Text("Criar Nova Missão", color = TextPrimary, fontSize = 18.sp, fontWeight = FontWeight.Bold)

            OutlinedTextField(
                value = title,
                onValueChange = { title = it },
                label = { Text("Título da Missão/Serviço") },
                modifier = Modifier.fillMaxWidth()
            )

            Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                Text("Categoria", color = TextSecondary, fontSize = 12.sp)
                MissionCategory.entries.forEach { cat ->
                    val selected = cat == category
                    Box(
                        modifier = Modifier
                            .fillMaxWidth()
                            .clip(RoundedCornerShape(10.dp))
                            .background(if (selected) cat.accentColor().copy(alpha = 0.14f) else BgPrimary)
                            .border(1.dp, if (selected) cat.accentColor() else BorderHairline, RoundedCornerShape(10.dp))
                            .clickable { category = cat }
                            .padding(horizontal = 12.dp, vertical = 10.dp)
                    ) {
                        Text(cat.label, color = TextPrimary, fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
                    }
                }
            }

            OutlinedTextField(
                value = description,
                onValueChange = { description = it },
                label = { Text("Descrição detalhada") },
                modifier = Modifier.fillMaxWidth()
            )

            OutlinedTextField(
                value = rules,
                onValueChange = { rules = it },
                label = { Text("Regras obrigatórias de comprovação") },
                modifier = Modifier.fillMaxWidth()
            )

            Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                OutlinedTextField(
                    value = rewardText,
                    onValueChange = { rewardText = it.filter { c -> c.isDigit() } },
                    label = { Text("Valor (mín. 1.500 Kz)") },
                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                    modifier = Modifier.weight(1f)
                )
                OutlinedTextField(
                    value = slotsText,
                    onValueChange = { slotsText = it.filter { c -> c.isDigit() } },
                    label = { Text("Vagas") },
                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                    modifier = Modifier.weight(0.6f)
                )
            }

            OutlinedTextField(
                value = location,
                onValueChange = { location = it },
                label = { Text("Localização") },
                singleLine = true,
                modifier = Modifier.fillMaxWidth()
            )

            Box(
                modifier = Modifier
                    .fillMaxWidth()
                    .clip(RoundedCornerShape(12.dp))
                    .background(BgPrimary)
                    .padding(12.dp)
            ) {
                Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                    Text(
                        text = "Total a Bloquear: ${AmmEngine.formatKz(totalEscrow)}",
                        style = KzMonoStyle,
                        color = CyberReaperGreen,
                        fontSize = 14.sp
                    )
                    Text(
                        text = "Vencedor recebe 95% líquido (${AmmEngine.formatKz(netWinner)}). Taxa plataforma: 5%.",
                        color = RunicAcolyteAmber,
                        fontSize = 11.sp
                    )
                }
            }

            if (rewardKz < AmmEngine.MIN_MISSION_REWARD_KZ) {
                Text("Mínimo obrigatório: 1.500 Kz.", color = CrimsonGuardianRed, fontSize = 12.sp)
            }
            if (totalEscrow > walletBalanceKz) {
                Text("Saldo insuficiente na carteira.", color = CrimsonGuardianRed, fontSize = 12.sp)
            }

            Button(
                onClick = {
                    onCreate(title, category, description, rules, rewardKz, slots, location)
                    onDismiss()
                },
                enabled = valid,
                colors = ButtonDefaults.buttonColors(containerColor = CyberReaperGreen, contentColor = BgPrimary),
                modifier = Modifier
                    .fillMaxWidth()
                    .height(48.dp)
            ) {
                Text("Bloquear e Publicar Missão", fontWeight = FontWeight.Bold)
            }
            Spacer(modifier = Modifier.height(18.dp))
        }
    }
}
