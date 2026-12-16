package ao.blochenmissao.app.ui.components

import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.animateColorAsState
import androidx.compose.animation.animateContentSize
import androidx.compose.animation.core.FastOutSlowInEasing
import androidx.compose.animation.core.Spring
import androidx.compose.animation.core.animateDpAsState
import androidx.compose.animation.core.spring
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.slideInVertically
import androidx.compose.animation.slideOutVertically
import androidx.compose.foundation.Canvas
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
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Add
import androidx.compose.material.icons.rounded.Explore
import androidx.compose.material.icons.rounded.Person
import androidx.compose.material.icons.rounded.ShowChart
import androidx.compose.material3.Icon
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import ao.blochenmissao.app.model.MissionCategory
import ao.blochenmissao.app.ui.theme.ArcanePurple
import ao.blochenmissao.app.ui.theme.BgPrimary
import ao.blochenmissao.app.ui.theme.BlueFlameCyan
import ao.blochenmissao.app.ui.theme.BorderHairline
import ao.blochenmissao.app.ui.theme.CrimsonGuardianRed
import ao.blochenmissao.app.ui.theme.CyberReaperGreen
import ao.blochenmissao.app.ui.theme.RunicAcolyteAmber
import ao.blochenmissao.app.ui.theme.SurfaceCard
import ao.blochenmissao.app.ui.theme.TextPrimary
import ao.blochenmissao.app.ui.theme.TextSecondary
import kotlinx.coroutines.delay

enum class AppDestination(val label: String) {
    MISSIONS("Missões"),
    MARKETS("Mercados"),
    PROFILE("Perfil")
}

@Composable
fun StaggeredRevealItem(
    index: Int,
    content: @Composable () -> Unit
) {
    var visible by remember { mutableStateOf(false) }
    LaunchedEffect(Unit) {
        delay((index.coerceAtMost(8) * 60L))
        visible = true
    }

    AnimatedVisibility(
        visible = visible,
        enter = fadeIn(animationSpec = tween(300, easing = FastOutSlowInEasing)) +
            slideInVertically(
                initialOffsetY = { it / 4 },
                animationSpec = tween(300, easing = FastOutSlowInEasing)
            )
    ) {
        content()
    }
}

@Composable
fun CategoryEmblemCanvas(
    category: MissionCategory,
    size: Dp = 44.dp
) {
    val accent = category.accentColor()
    Box(
        modifier = Modifier
            .size(size)
            .clip(RoundedCornerShape(12.dp))
            .background(accent.copy(alpha = 0.12f))
            .border(1.dp, accent.copy(alpha = 0.30f), RoundedCornerShape(12.dp)),
        contentAlignment = Alignment.Center
    ) {
        Canvas(modifier = Modifier.size(size * 0.65f)) {
            val w = this.size.width
            val h = this.size.height
            when (category) {
                MissionCategory.BUG_BOUNTY -> {
                    // Cyber-Reaper: Hood + glowing neon green eyes + scythe arc
                    drawCircle(color = BgPrimary, radius = w * 0.35f)
                    drawCircle(
                        color = CyberReaperGreen,
                        radius = w * 0.35f,
                        style = Stroke(width = 3f)
                    )
                    drawOval(
                        color = CyberReaperGreen,
                        topLeft = Offset(w * 0.30f, h * 0.36f),
                        size = androidx.compose.ui.geometry.Size(w * 0.13f, h * 0.24f)
                    )
                    drawOval(
                        color = CyberReaperGreen,
                        topLeft = Offset(w * 0.57f, h * 0.36f),
                        size = androidx.compose.ui.geometry.Size(w * 0.13f, h * 0.24f)
                    )
                }
                MissionCategory.DESAFIOS_URBANOS -> {
                    // Guardião Escarlate: Horned crimson hood & white mask
                    val hood = Path().apply {
                        moveTo(w * 0.2f, h * 0.12f)
                        lineTo(w * 0.38f, h * 0.32f)
                        lineTo(w * 0.62f, h * 0.32f)
                        lineTo(w * 0.8f, h * 0.12f)
                        lineTo(w * 0.78f, h * 0.78f)
                        lineTo(w * 0.5f, h * 0.88f)
                        lineTo(w * 0.22f, h * 0.78f)
                        close()
                    }
                    drawPath(hood, color = CrimsonGuardianRed)
                    drawCircle(color = Color.White, radius = w * 0.22f, center = Offset(w * 0.5f, h * 0.54f))
                }
                MissionCategory.FISCALIZACAO_CIVICA -> {
                    // Acólito Rúnico/Ósseo: Bone mask + amber horns
                    drawArc(
                        color = RunicAcolyteAmber,
                        startAngle = 190f,
                        sweepAngle = 160f,
                        useCenter = false,
                        style = Stroke(width = 4.5f, cap = StrokeCap.Round)
                    )
                    drawCircle(color = Color(0xFFF1E8D6), radius = w * 0.26f, center = Offset(w * 0.5f, h * 0.56f))
                    drawCircle(color = RunicAcolyteAmber, radius = w * 0.06f, center = Offset(w * 0.41f, h * 0.54f))
                    drawCircle(color = RunicAcolyteAmber, radius = w * 0.06f, center = Offset(w * 0.59f, h * 0.54f))
                }
                MissionCategory.MARKETING_REDES -> {
                    // Chama Azul: Electric blue flame hood
                    drawCircle(color = Color(0xFF0F263D), radius = w * 0.34f)
                    drawCircle(color = BlueFlameCyan, radius = w * 0.34f, style = Stroke(width = 3.5f))
                    drawCircle(color = Color.White, radius = w * 0.18f)
                }
                MissionCategory.SERVICOS_GERAIS -> {
                    // Arcano Roxo: Pointed hat + orb
                    val hat = Path().apply {
                        moveTo(w * 0.5f, h * 0.12f)
                        lineTo(w * 0.82f, h * 0.58f)
                        lineTo(w * 0.18f, h * 0.58f)
                        close()
                    }
                    drawPath(hat, color = ArcanePurple)
                    drawCircle(color = Color.White, radius = w * 0.16f, center = Offset(w * 0.5f, h * 0.72f))
                }
            }
        }
    }
}

@Composable
fun ElevatedFloatingBottomBar(
    selected: AppDestination,
    pendingApprovalCount: Int,
    onSelect: (AppDestination) -> Unit,
    onCreateClick: () -> Unit,
    modifier: Modifier = Modifier
) {
    Box(
        modifier = modifier
            .fillMaxWidth()
            .padding(horizontal = 12.dp, vertical = 10.dp),
        contentAlignment = Alignment.Center
    ) {
        Surface(
            color = SurfaceCard.copy(alpha = 0.96f),
            shape = RoundedCornerShape(22.dp),
            tonalElevation = 8.dp,
            shadowElevation = 16.dp,
            modifier = Modifier
                .fillMaxWidth()
                .height(64.dp)
                .border(1.dp, BorderHairline, RoundedCornerShape(22.dp))
        ) {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 8.dp),
                horizontalArrangement = Arrangement.SpaceEvenly,
                verticalAlignment = Alignment.CenterVertically
            ) {
                NavTabItem(
                    label = AppDestination.MISSIONS.label,
                    icon = Icons.Rounded.Explore,
                    isSelected = selected == AppDestination.MISSIONS,
                    accent = CyberReaperGreen,
                    onClick = { onSelect(AppDestination.MISSIONS) }
                )

                NavTabItem(
                    label = AppDestination.MARKETS.label,
                    icon = Icons.Rounded.ShowChart,
                    isSelected = selected == AppDestination.MARKETS,
                    accent = BlueFlameCyan,
                    onClick = { onSelect(AppDestination.MARKETS) }
                )

                // Elevated Center "Criar +" Button with Pill Expansion spring feel
                Column(
                    horizontalAlignment = Alignment.CenterHorizontally,
                    modifier = Modifier
                        .offset(y = (-8).dp)
                        .clip(RoundedCornerShape(16.dp))
                        .clickable { onCreateClick() }
                        .padding(horizontal = 8.dp)
                ) {
                    Box(
                        modifier = Modifier
                            .size(44.dp)
                            .clip(CircleShape)
                            .background(CyberReaperGreen)
                            .border(3.dp, BgPrimary, CircleShape),
                        contentAlignment = Alignment.Center
                    ) {
                        Icon(
                            imageVector = Icons.Rounded.Add,
                            contentDescription = "Criar Missão",
                            tint = BgPrimary,
                            modifier = Modifier.size(24.dp)
                        )
                    }
                    Text(
                        text = "Criar +",
                        color = CyberReaperGreen,
                        fontSize = 10.sp,
                        fontWeight = FontWeight.Bold
                    )
                }

                NavTabItem(
                    label = AppDestination.PROFILE.label,
                    icon = Icons.Rounded.Person,
                    isSelected = selected == AppDestination.PROFILE,
                    accent = ArcanePurple,
                    badgeCount = pendingApprovalCount,
                    onClick = { onSelect(AppDestination.PROFILE) }
                )
            }
        }
    }
}

@Composable
private fun NavTabItem(
    label: String,
    icon: ImageVector,
    isSelected: Boolean,
    accent: Color,
    badgeCount: Int = 0,
    onClick: () -> Unit
) {
    val bgColor by animateColorAsState(
        targetValue = if (isSelected) accent else Color.Transparent,
        animationSpec = tween(220),
        label = "navBg"
    )
    val liftOffset by animateDpAsState(
        targetValue = if (isSelected) (-3).dp else 0.dp,
        animationSpec = spring(dampingRatio = Spring.DampingRatioLowBouncy),
        label = "navLift"
    )

    Column(
        horizontalAlignment = Alignment.CenterHorizontally,
        modifier = Modifier
            .clip(RoundedCornerShape(12.dp))
            .clickable { onClick() }
            .padding(horizontal = 10.dp, vertical = 4.dp)
            .animateContentSize()
    ) {
        Box(
            modifier = Modifier
                .offset(y = liftOffset)
                .width(38.dp)
                .height(26.dp)
                .clip(CircleShape)
                .background(bgColor),
            contentAlignment = Alignment.Center
        ) {
            Icon(
                imageVector = icon,
                contentDescription = label,
                tint = if (isSelected) BgPrimary else TextSecondary,
                modifier = Modifier.size(18.dp)
            )
            if (badgeCount > 0) {
                Box(
                    modifier = Modifier
                        .align(Alignment.TopEnd)
                        .size(14.dp)
                        .clip(CircleShape)
                        .background(RunicAcolyteAmber),
                    contentAlignment = Alignment.Center
                ) {
                    Text(
                        text = badgeCount.toString(),
                        color = BgPrimary,
                        fontSize = 8.sp,
                        fontWeight = FontWeight.Bold
                    )
                }
            }
        }
        Spacer(modifier = Modifier.height(2.dp))
        Text(
            text = label,
            color = if (isSelected) TextPrimary else TextSecondary,
            fontSize = 10.sp,
            fontWeight = if (isSelected) FontWeight.Bold else FontWeight.Medium
        )
    }
}

@Composable
fun AnimatedToastBanner(
    message: String?,
    onDismiss: () -> Unit
) {
    LaunchedEffect(message) {
        if (message != null) {
            delay(3200)
            onDismiss()
        }
    }

    AnimatedVisibility(
        visible = message != null,
        enter = fadeIn(tween(200)) + slideInVertically { -it },
        exit = fadeOut(tween(180)) + slideOutVertically { -it }
    ) {
        if (message != null) {
            Surface(
                color = SurfaceCard,
                shape = RoundedCornerShape(14.dp),
                shadowElevation = 12.dp,
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 16.dp, vertical = 8.dp)
                    .border(1.dp, CyberReaperGreen.copy(alpha = 0.45f), RoundedCornerShape(14.dp))
                    .clickable { onDismiss() }
            ) {
                Row(
                    modifier = Modifier.padding(horizontal = 14.dp, vertical = 12.dp),
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Text(
                        text = message,
                        color = TextPrimary,
                        fontSize = 13.sp,
                        fontWeight = FontWeight.Medium
                    )
                }
            }
        }
    }
}
