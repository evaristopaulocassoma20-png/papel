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
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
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
import ao.blochenmissao.app.model.PaymentMethod
import ao.blochenmissao.app.ui.theme.BgPrimary
import ao.blochenmissao.app.ui.theme.BorderHairline
import ao.blochenmissao.app.ui.theme.CyberReaperGreen
import ao.blochenmissao.app.ui.theme.KzMonoStyle
import ao.blochenmissao.app.ui.theme.SurfaceCard
import ao.blochenmissao.app.ui.theme.TextPrimary
import ao.blochenmissao.app.ui.theme.TextSecondary

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun DepositSheet(
    onDismiss: () -> Unit,
    onConfirmDeposit: (amountKz: Long, method: PaymentMethod) -> Unit
) {
    var selectedMethod by remember { mutableStateOf(PaymentMethod.MULTICAIXA_EXPRESS) }
    var amountText by remember { mutableStateOf("20000") }
    val amount = amountText.toLongOrNull() ?: 0L

    ModalBottomSheet(onDismissRequest = onDismiss, containerColor = SurfaceCard) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 20.dp, vertical = 8.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp)
        ) {
            Text("Carregar Conta (Kz)", color = TextPrimary, fontSize = 18.sp, fontWeight = FontWeight.Bold)

            PaymentMethod.entries.forEach { method ->
                val active = method == selectedMethod
                Box(
                    modifier = Modifier
                        .fillMaxWidth()
                        .clip(RoundedCornerShape(12.dp))
                        .background(if (active) CyberReaperGreen.copy(alpha = 0.12f) else BgPrimary)
                        .border(1.dp, if (active) CyberReaperGreen else BorderHairline, RoundedCornerShape(12.dp))
                        .clickable { selectedMethod = method }
                        .padding(12.dp)
                ) {
                    Column {
                        Text(method.displayName, color = TextPrimary, fontWeight = FontWeight.SemiBold, fontSize = 14.sp)
                        Text(method.subtitle, color = TextSecondary, fontSize = 11.sp)
                    }
                }
            }

            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                listOf(5_000L, 20_000L, 50_000L, 100_000L).forEach { preset ->
                    Box(
                        modifier = Modifier
                            .weight(1f)
                            .clip(RoundedCornerShape(10.dp))
                            .background(BgPrimary)
                            .border(1.dp, BorderHairline, RoundedCornerShape(10.dp))
                            .clickable { amountText = preset.toString() }
                            .padding(vertical = 10.dp)
                    ) {
                        Text(
                            text = "${preset / 1000}k",
                            style = KzMonoStyle,
                            color = TextPrimary,
                            fontSize = 12.sp,
                            modifier = Modifier.padding(horizontal = 10.dp)
                        )
                    }
                }
            }

            OutlinedTextField(
                value = amountText,
                onValueChange = { amountText = it.filter { c -> c.isDigit() } },
                label = { Text("Montante em Kwanzas") },
                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                singleLine = true,
                modifier = Modifier.fillMaxWidth()
            )

            Button(
                onClick = {
                    onConfirmDeposit(amount, selectedMethod)
                    onDismiss()
                },
                enabled = amount >= 500L,
                colors = ButtonDefaults.buttonColors(containerColor = CyberReaperGreen, contentColor = BgPrimary),
                modifier = Modifier
                    .fillMaxWidth()
                    .height(48.dp)
            ) {
                Text("Confirmar ${AmmEngine.formatKz(amount)}", fontWeight = FontWeight.Bold)
            }
            Spacer(modifier = Modifier.height(16.dp))
        }
    }
}
