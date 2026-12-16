package ao.blochenmissao.app

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.slideInHorizontally
import androidx.compose.animation.slideOutHorizontally
import androidx.compose.animation.togetherWith
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.viewmodel.compose.viewModel
import ao.blochenmissao.app.domain.AmmEngine
import ao.blochenmissao.app.model.MissionCategory
import ao.blochenmissao.app.ui.components.AnimatedToastBanner
import ao.blochenmissao.app.ui.components.AppDestination
import ao.blochenmissao.app.ui.components.ElevatedFloatingBottomBar
import ao.blochenmissao.app.ui.screens.CreateMissionSheet
import ao.blochenmissao.app.ui.screens.DepositSheet
import ao.blochenmissao.app.ui.screens.ExploreScreen
import ao.blochenmissao.app.ui.screens.MarketsScreen
import ao.blochenmissao.app.ui.screens.ProfileScreen
import ao.blochenmissao.app.ui.theme.BgPrimary
import ao.blochenmissao.app.ui.theme.BlochenMissaoTheme
import ao.blochenmissao.app.ui.theme.CyberReaperGreen
import ao.blochenmissao.app.ui.theme.KzMonoStyle
import ao.blochenmissao.app.ui.theme.SurfaceCard
import ao.blochenmissao.app.ui.theme.TextPrimary
import ao.blochenmissao.app.viewmodel.BlochenViewModel

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        setContent {
            BlochenMissaoTheme {
                BlochenMissaoRoot()
            }
        }
    }
}

@Composable
fun BlochenMissaoRoot(viewModel: BlochenViewModel = viewModel()) {
    val state by viewModel.state.collectAsState()
    val toast by viewModel.toastMessage.collectAsState()

    var destination by remember { mutableStateOf(AppDestination.MISSIONS) }
    var selectedCategory by remember { mutableStateOf<MissionCategory?>(null) }
    var searchQuery by remember { mutableStateOf("") }
    var showDepositSheet by remember { mutableStateOf(false) }
    var showCreateSheet by remember { mutableStateOf(false) }
    var showAuthDialog by remember { mutableStateOf(false) }
    var openCreateAfterAuth by remember { mutableStateOf(false) }

    val pendingCount = state.proofs.count { it.status.name == "PENDING" }

    Scaffold(
        containerColor = BgPrimary,
        topBar = {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .background(BgPrimary)
                    .statusBarsPadding()
                    .padding(horizontal = 16.dp, vertical = 10.dp),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically
            ) {
                Text(
                    text = "BlochenMissao",
                    color = CyberReaperGreen,
                    fontSize = 19.sp,
                    fontWeight = FontWeight.ExtraBold,
                    modifier = Modifier.clickable {
                        destination = AppDestination.MISSIONS
                        selectedCategory = null
                        searchQuery = ""
                    }
                )

                Row(verticalAlignment = Alignment.CenterVertically) {
                    Box(
                        modifier = Modifier
                            .clip(RoundedCornerShape(10.dp))
                            .background(SurfaceCard)
                            .clickable { showDepositSheet = true }
                            .padding(horizontal = 10.dp, vertical = 6.dp)
                    ) {
                        Text(
                            text = "${AmmEngine.formatKz(state.walletBalanceKz)} · Carregar",
                            style = KzMonoStyle,
                            color = TextPrimary,
                            fontSize = 11.sp
                        )
                    }
                    Spacer(modifier = Modifier.width(8.dp))
                    Button(
                        onClick = {
                            if (state.user.isLoggedIn) {
                                destination = AppDestination.PROFILE
                            } else {
                                openCreateAfterAuth = false
                                showAuthDialog = true
                            }
                        },
                        colors = ButtonDefaults.buttonColors(containerColor = TextPrimary, contentColor = BgPrimary)
                    ) {
                        Text(
                            text = if (state.user.isLoggedIn) state.user.initials else "Google",
                            fontSize = 11.sp,
                            fontWeight = FontWeight.Bold
                        )
                    }
                }
            }
        }
    ) { padding ->
        Box(
            modifier = Modifier
                .fillMaxSize()
                .padding(padding)
        ) {
            AnimatedContent(
                targetState = destination,
                transitionSpec = {
                    val forward = targetState.ordinal >= initialState.ordinal
                    slideInHorizontally { if (forward) it else -it } togetherWith
                        slideOutHorizontally { if (forward) -it else it }
                },
                label = "screenTransition"
            ) { tab ->
                when (tab) {
                    AppDestination.MISSIONS -> ExploreScreen(
                        missions = state.missions,
                        featuredMarket = state.markets.firstOrNull(),
                        selectedCategory = selectedCategory,
                        searchQuery = searchQuery,
                        onSelectCategory = { selectedCategory = it },
                        onSearchChange = { searchQuery = it },
                        onOpenMarkets = { destination = AppDestination.MARKETS },
                        onSubmitProof = { id, summary -> viewModel.submitProof(id, summary) }
                    )

                    AppDestination.MARKETS -> MarketsScreen(
                        markets = state.markets,
                        walletBalanceKz = state.walletBalanceKz,
                        isLoggedIn = state.user.isLoggedIn,
                        onPlaceBet = { id, side, amt -> viewModel.placeBet(id, side, amt) },
                        onCreateMarket = { q, a, b, date, liq ->
                            viewModel.createMarket(q, a, b, date, liq)
                        },
                        onResolveMarket = { id, side -> viewModel.resolveMarket(id, side) },
                        onRequireLogin = {
                            openCreateAfterAuth = false
                            showAuthDialog = true
                        }
                    )

                    AppDestination.PROFILE -> ProfileScreen(
                        state = state,
                        onSignInGoogle = {
                            openCreateAfterAuth = false
                            showAuthDialog = true
                        },
                        onSignOut = { viewModel.signOut() },
                        onSimulateProof = { id ->
                            viewModel.submitProof(id, "Prova simulada via perfil com carimbo local.")
                        },
                        onApproveProof = { id -> viewModel.approveProof(id) },
                        onRejectProof = { id -> viewModel.rejectProof(id) }
                    )
                }
            }

            ElevatedFloatingBottomBar(
                selected = destination,
                pendingApprovalCount = pendingCount,
                onSelect = { destination = it },
                onCreateClick = {
                    if (!state.user.isLoggedIn) {
                        openCreateAfterAuth = true
                        showAuthDialog = true
                    } else {
                        showCreateSheet = true
                    }
                },
                modifier = Modifier.align(Alignment.BottomCenter)
            )

            Column(modifier = Modifier.align(Alignment.TopCenter)) {
                AnimatedToastBanner(
                    message = toast,
                    onDismiss = { viewModel.dismissToast() }
                )
            }
        }
    }

    if (showDepositSheet) {
        DepositSheet(
            onDismiss = { showDepositSheet = false },
            onConfirmDeposit = { amt, method -> viewModel.deposit(amt, method) }
        )
    }

    if (showCreateSheet) {
        CreateMissionSheet(
            walletBalanceKz = state.walletBalanceKz,
            onDismiss = { showCreateSheet = false },
            onCreate = { title, cat, desc, rules, reward, slots, loc ->
                viewModel.createMission(title, cat, desc, rules, reward, slots, loc)
            }
        )
    }

    if (showAuthDialog) {
        var authName by remember { mutableStateOf("Evaristo Cassoma") }
        var authEmail by remember { mutableStateOf("evaristo.cassoma@gmail.com") }
        AlertDialog(
            onDismissRequest = {
                showAuthDialog = false
                openCreateAfterAuth = false
            },
            containerColor = SurfaceCard,
            title = { Text("Entrar com Google", color = TextPrimary, fontWeight = FontWeight.Bold) },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    OutlinedTextField(
                        value = authName,
                        onValueChange = { authName = it },
                        label = { Text("Nome") },
                        singleLine = true
                    )
                    OutlinedTextField(
                        value = authEmail,
                        onValueChange = { authEmail = it },
                        label = { Text("Email Google") },
                        singleLine = true
                    )
                }
            },
            confirmButton = {
                Button(
                    onClick = {
                        viewModel.signInWithGoogle(authName.trim(), authEmail.trim())
                        showAuthDialog = false
                        if (openCreateAfterAuth) {
                            openCreateAfterAuth = false
                            showCreateSheet = true
                        }
                    },
                    colors = ButtonDefaults.buttonColors(containerColor = CyberReaperGreen, contentColor = BgPrimary)
                ) {
                    Text("Continuar", fontWeight = FontWeight.Bold)
                }
            },
            dismissButton = {
                TextButton(onClick = {
                    showAuthDialog = false
                    openCreateAfterAuth = false
                }) {
                    Text("Cancelar")
                }
            }
        )
    }
}
