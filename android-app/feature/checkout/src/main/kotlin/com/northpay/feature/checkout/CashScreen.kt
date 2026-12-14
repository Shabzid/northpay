package com.northpay.feature.checkout

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import androidx.hilt.lifecycle.viewmodel.compose.hiltViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.northpay.core.commerce.CashTender
import com.northpay.core.common.money.BdtFormatter
import com.northpay.core.designsystem.component.AmountDisplay
import com.northpay.core.designsystem.component.NpButton
import com.northpay.core.designsystem.component.NpCard
import com.northpay.core.designsystem.component.NpChip
import com.northpay.core.designsystem.component.NpNavIcon
import com.northpay.core.designsystem.component.NpTextField
import com.northpay.core.designsystem.component.NpTopBar
import com.northpay.core.designsystem.component.bdt
import com.northpay.core.designsystem.preview.NpPreviews
import com.northpay.core.designsystem.theme.NorthPayTheme
import com.northpay.core.designsystem.theme.NpColors
import com.northpay.core.designsystem.theme.NpSpacing
import com.northpay.core.designsystem.theme.NpType

@Composable
fun CashRoute(onBack: () -> Unit, onPaid: (saleComplete: Boolean) -> Unit, viewModel: CashViewModel = hiltViewModel()) {
    val state by viewModel.state.collectAsStateWithLifecycle()
    val label = stringResource(R.string.cash_label)
    LaunchedEffect(viewModel) { viewModel.effect.collect { if (it is CashEffect.Paid) onPaid(it.saleComplete) } }
    CashScreen(state, onBack, viewModel::setTendered) { viewModel.complete(label) }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
fun CashScreen(state: CashUiState, onBack: () -> Unit, onTendered: (Long?) -> Unit, onComplete: () -> Unit) {
    var custom by rememberSaveable { mutableStateOf("") }
    Column(Modifier.fillMaxSize().background(NpColors.Surface)) {
        NpTopBar(stringResource(R.string.cash_title), navigation = NpNavIcon.Back, onNavigate = onBack)
        Column(
            Modifier.weight(1f).verticalScroll(rememberScrollState()).padding(horizontal = NpSpacing.screen).widthIn(max = 560.dp).align(Alignment.CenterHorizontally),
        ) {
            Column(Modifier.fillMaxWidth().padding(vertical = 24.dp), horizontalAlignment = Alignment.CenterHorizontally) {
                Text(stringResource(R.string.cash_due), style = NpType.BodySmall, color = NpColors.InkSecondary)
                AmountDisplay(state.duePoisha)
            }
            FlowRow(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                state.quick.forEachIndexed { i, amount ->
                    NpChip(
                        text = if (i == 0 && amount == state.duePoisha) stringResource(R.string.cash_exact) else bdt(amount),
                        selected = state.tenderedPoisha == amount && custom.isEmpty(),
                        onClick = { custom = ""; onTendered(amount) },
                    )
                }
            }
            Spacer(Modifier.height(16.dp))
            NpTextField(
                custom,
                {
                    custom = it.filter { c -> c.isDigit() || c == '.' || c in '০'..'৯' }.take(12)
                    onTendered(runCatching { BdtFormatter.parse(custom).value }.getOrNull())
                },
                label = stringResource(R.string.cash_received), prefix = "৳ ", keyboardType = KeyboardType.Decimal, tabular = true,
            )
            Spacer(Modifier.height(16.dp))
            NpCard(Modifier.fillMaxWidth(), background = if (state.changePoisha != null) NpColors.EmeraldTint else NpColors.SurfaceSecondary) {
                Text(stringResource(R.string.cash_change_due), style = NpType.BodySmall, color = NpColors.InkSecondary)
                val change = state.changePoisha
                when {
                    change != null -> Text(bdt(change), style = NpType.DisplayAmountCompact, color = NpColors.Emerald)
                    state.tenderedPoisha != null -> Text(stringResource(R.string.cash_short, bdt(state.shortPoisha)), style = NpType.AmountLarge, color = NpColors.Crimson)
                    else -> Text(bdt(0), style = NpType.DisplayAmountCompact, color = NpColors.InkDisabled)
                }
            }
        }
        NpButton(stringResource(R.string.cash_complete), onComplete, enabled = state.canComplete, modifier = Modifier.padding(NpSpacing.screen))
    }
}

@NpPreviews
@Composable
private fun CashPreview() = NorthPayTheme {
    CashScreen(CashUiState(125_000, 200_000, CashTender.quickTenders(125_000)), {}, {}, {})
}
