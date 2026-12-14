package com.northpay.softpos.ui

import androidx.compose.animation.EnterTransition
import androidx.compose.animation.ExitTransition
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.slideInVertically
import androidx.compose.animation.slideOutVertically
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawing
import androidx.compose.foundation.layout.statusBars
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.ReceiptLong
import androidx.compose.material.icons.outlined.Inventory2
import androidx.compose.material.icons.outlined.Menu
import androidx.compose.material.icons.outlined.PointOfSale
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Icon
import androidx.compose.material3.NavigationBar
import androidx.compose.material3.NavigationBarItem
import androidx.compose.material3.NavigationBarItemDefaults
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.dp
import androidx.hilt.lifecycle.viewmodel.compose.hiltViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.navigation.NavDestination.Companion.hierarchy
import androidx.navigation.NavGraph.Companion.findStartDestination
import androidx.navigation.NavHostController
import androidx.navigation.NavType
import androidx.navigation.compose.NavHost
import androidx.navigation.compose.composable
import androidx.navigation.compose.currentBackStackEntryAsState
import androidx.navigation.compose.rememberNavController
import androidx.navigation.navArgument
import com.northpay.core.designsystem.component.HorizontalHairline
import com.northpay.core.designsystem.component.NpTextButton
import com.northpay.core.designsystem.theme.NpColors
import com.northpay.core.designsystem.theme.NpType
import com.northpay.feature.checkout.CashRoute
import com.northpay.feature.checkout.CheckoutRoute
import com.northpay.feature.checkout.TenderRoute
import com.northpay.feature.history.TransactionDetailRoute
import com.northpay.feature.history.TransactionsRoute
import com.northpay.feature.items.ItemsRoute
import com.northpay.feature.more.MoreRoute
import com.northpay.feature.more.StaffLockScreen
import com.northpay.feature.onboarding.ActivationRoute
import com.northpay.feature.pos.BanglaQrRoute
import com.northpay.feature.pos.TapToPayRoute
import com.northpay.feature.receipts.ReceiptRoute
import com.northpay.softpos.R
import com.northpay.core.ui.R as UiR

private object Routes {
    const val CHECKOUT = "checkout"
    const val TRANSACTIONS = "transactions"
    const val ITEMS = "items"
    const val MORE = "more"
    const val TENDER = "tender"
    const val TAP = "tap"
    const val QR = "qr"
    const val CASH = "cash"
    const val RECEIPT = "receipt"
    const val TXN = "transaction/{id}"
    fun txn(id: String) = "transaction/$id"
}

private enum class Tab(val route: String, val icon: ImageVector, val label: Int) {
    Checkout(Routes.CHECKOUT, Icons.Outlined.PointOfSale, UiR.string.nav_checkout),
    Transactions(Routes.TRANSACTIONS, Icons.AutoMirrored.Outlined.ReceiptLong, UiR.string.nav_transactions),
    Items(Routes.ITEMS, Icons.Outlined.Inventory2, UiR.string.nav_items),
    More(Routes.MORE, Icons.Outlined.Menu, UiR.string.nav_more),
}

@Composable
fun NorthPayRoot(vm: AppViewModel = hiltViewModel()) {
    val activated by vm.activated.collectAsStateWithLifecycle()
    val locked by vm.locked.collectAsStateWithLifecycle()
    val ended by vm.ended.collectAsStateWithLifecycle()

    Box(Modifier.fillMaxSize().background(NpColors.Surface)) {
        when {
            !activated -> Box(Modifier.windowInsetsPadding(WindowInsets.safeDrawing)) { ActivationRoute(onActivated = {}) }
            locked -> Box(Modifier.windowInsetsPadding(WindowInsets.safeDrawing)) { StaffLockScreen(onSubmit = vm::unlock) }
            else -> MainShell()
        }
    }

    ended?.let { code ->
        AlertDialog(
            onDismissRequest = vm::dismissEnded,
            containerColor = NpColors.Surface,
            shape = RoundedCornerShape(12.dp),
            title = { Text(stringResource(R.string.session_ended_title), style = NpType.Section) },
            text = { Text(stringResource(R.string.session_ended_body, code), style = NpType.Body) },
            confirmButton = { NpTextButton(stringResource(UiR.string.action_done), vm::dismissEnded) },
        )
    }
}

@Composable
private fun MainShell() {
    val nav = rememberNavController()
    val entry by nav.currentBackStackEntryAsState()
    val route = entry?.destination?.route
    val showBar = Tab.entries.any { it.route == route }

    Scaffold(
        containerColor = NpColors.Surface,
        contentWindowInsets = WindowInsets(0, 0, 0, 0),
        bottomBar = { if (showBar) BottomBar(nav) },
    ) { padding ->
        NavHost(
            nav, startDestination = Routes.CHECKOUT, modifier = Modifier.padding(padding),
            enterTransition = { fadeIn() }, exitTransition = { fadeOut() },
        ) {
            composable(Routes.CHECKOUT) { Top { CheckoutRoute(onOpenTender = { nav.navigate(Routes.TENDER) }) } }
            composable(Routes.TRANSACTIONS) { Top { TransactionsRoute(onOpen = { nav.navigate(Routes.txn(it)) }) } }
            composable(Routes.ITEMS) { Top { ItemsRoute() } }
            composable(Routes.MORE) { Top { MoreRoute() } }

            composable(Routes.TENDER, enterTransition = { slideInVertically { it / 8 } + fadeIn() }, exitTransition = { fadeOut() }) {
                Safe {
                    TenderRoute(
                        onBack = { nav.popBackStack() },
                        onTapToPay = { nav.navigate(Routes.TAP) },
                        onBanglaQr = { nav.navigate(Routes.QR) },
                        onCash = { nav.navigate(Routes.CASH) },
                        onPaid = { complete -> afterPayment(nav, complete) },
                    )
                }
            }
            composable(Routes.CASH) { Safe { CashRoute(onBack = { nav.popBackStack() }, onPaid = { complete -> afterPayment(nav, complete) }) } }
            composable(Routes.TAP, enterTransition = { fadeIn() }, exitTransition = { ExitTransition.None }) {
                TapToPayRoute(
                    onCancel = { nav.popBackStack() },
                    onApproved = { complete -> afterPayment(nav, complete) },
                    onSwitchToQr = { nav.navigate(Routes.QR) { popUpTo(Routes.TENDER) } },
                )
            }
            composable(Routes.QR, enterTransition = { slideInVertically { it / 8 } + fadeIn() }, exitTransition = { slideOutVertically { it / 8 } + fadeOut() }) {
                Safe { BanglaQrRoute(onCancel = { nav.popBackStack() }, onApproved = { complete -> afterPayment(nav, complete) }) }
            }
            composable(Routes.RECEIPT, enterTransition = { EnterTransition.None }) {
                Safe {
                    ReceiptRoute(onNewSale = {
                        nav.navigate(Routes.CHECKOUT) { popUpTo(nav.graph.findStartDestination().id) { inclusive = true } }
                    })
                }
            }
            composable(Routes.TXN, arguments = listOf(navArgument("id") { type = NavType.StringType })) { e ->
                Safe { TransactionDetailRoute(id = e.arguments?.getString("id").orEmpty(), onBack = { nav.popBackStack() }) }
            }
        }
    }
}

/** Tab screens: below the status bar (the bottom bar handles the navigation bar). */
@Composable
private fun Top(content: @Composable () -> Unit) = Box(Modifier.fillMaxSize().windowInsetsPadding(WindowInsets.statusBars)) { content() }

/** Full-screen flows without the bottom bar. The Tap to Pay takeover draws edge-to-edge itself. */
@Composable
private fun Safe(content: @Composable () -> Unit) = Box(Modifier.fillMaxSize().windowInsetsPadding(WindowInsets.safeDrawing)) { content() }

/** A tender finished: receipt when the sale is fully paid, back to Select Payment Type for a split. */
private fun afterPayment(nav: NavHostController, complete: Boolean) {
    if (complete) nav.navigate(Routes.RECEIPT) { popUpTo(Routes.CHECKOUT) }
    else nav.popBackStack(Routes.TENDER, inclusive = false)
}

@Composable
private fun BottomBar(nav: NavHostController) {
    val entry by nav.currentBackStackEntryAsState()
    Column(Modifier.background(NpColors.Surface)) {
        HorizontalHairline()
        NavigationBar(containerColor = NpColors.Surface, tonalElevation = 0.dp) {
            Tab.entries.forEach { tab ->
                val selected = entry?.destination?.hierarchy?.any { it.route == tab.route } == true
                NavigationBarItem(
                    selected = selected,
                    onClick = {
                        nav.navigate(tab.route) {
                            popUpTo(nav.graph.findStartDestination().id) { saveState = true }
                            launchSingleTop = true
                            restoreState = true
                        }
                    },
                    icon = { Icon(tab.icon, contentDescription = null) },
                    label = { Text(stringResource(tab.label), style = NpType.Caption) },
                    colors = NavigationBarItemDefaults.colors(
                        selectedIconColor = NpColors.Ink, selectedTextColor = NpColors.Ink,
                        unselectedIconColor = NpColors.InkSecondary, unselectedTextColor = NpColors.InkSecondary,
                        indicatorColor = Color.Transparent,
                    ),
                )
            }
        }
    }
}
