package com.northpay.feature.checkout

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Delete
import androidx.compose.material.icons.filled.Discount
import androidx.compose.material.icons.filled.PersonAdd
import androidx.compose.material.icons.automirrored.outlined.ReceiptLong
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Icon
import androidx.compose.material3.SwipeToDismissBox
import androidx.compose.material3.SwipeToDismissBoxValue
import androidx.compose.material3.Text
import androidx.compose.material3.rememberSwipeToDismissBoxState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import com.northpay.core.commerce.CartLine
import com.northpay.core.commerce.Customer
import com.northpay.core.commerce.Discount
import com.northpay.core.common.money.BdtFormatter
import com.northpay.core.designsystem.component.HorizontalHairline
import com.northpay.core.designsystem.component.NpButton
import com.northpay.core.designsystem.component.NpIconTile
import com.northpay.core.designsystem.component.NpListRow
import com.northpay.core.designsystem.component.NpSegmentedTabs
import com.northpay.core.designsystem.component.NpStepper
import com.northpay.core.designsystem.component.NpSwitch
import com.northpay.core.designsystem.component.NpTextButton
import com.northpay.core.designsystem.component.NpTextField
import com.northpay.core.designsystem.component.bdt
import com.northpay.core.designsystem.component.localDigits
import com.northpay.core.designsystem.theme.NpColors
import com.northpay.core.designsystem.theme.NpSpacing
import com.northpay.core.designsystem.theme.NpType
import com.northpay.core.ui.R as UiR

/**
 * The Current Sale: lines with − / + steppers and swipe-to-remove, adjustments (discount, VAT,
 * customer) and a pinned summary with Charge. Shared by the phone sheet and the tablet side pane.
 */
@Composable
fun CartContent(state: CheckoutUiState, onEvent: (CheckoutEvent) -> Unit, modifier: Modifier = Modifier, showTitle: Boolean = true) {
    var discountOpen by rememberSaveable { mutableStateOf(false) }
    var customerOpen by rememberSaveable { mutableStateOf(false) }
    val cart = state.cart
    val totals = cart.totals()

    Column(modifier.fillMaxSize().background(NpColors.Surface)) {
        if (showTitle) {
            Row(Modifier.fillMaxWidth().padding(horizontal = NpSpacing.screen, vertical = 12.dp), verticalAlignment = Alignment.CenterVertically) {
                Text(stringResource(R.string.cart_title), Modifier.weight(1f), style = NpType.Section)
                if (!cart.isEmpty) NpTextButton(stringResource(R.string.checkout_clear_sale), { onEvent(CheckoutEvent.ClearSale) }, color = NpColors.Crimson)
            }
            HorizontalHairline()
        }
        LazyColumn(Modifier.weight(1f).fillMaxWidth()) {
            if (cart.isEmpty) {
                item {
                    Column(Modifier.fillMaxWidth().padding(vertical = 48.dp), horizontalAlignment = Alignment.CenterHorizontally) {
                        Icon(Icons.AutoMirrored.Outlined.ReceiptLong, null, Modifier.size(40.dp), tint = NpColors.InkDisabled)
                        Spacer(Modifier.height(8.dp))
                        Text(stringResource(R.string.cart_empty), style = NpType.Body, color = NpColors.InkSecondary, textAlign = TextAlign.Center)
                    }
                }
            }
            items(cart.lines, key = { it.id }) { line -> SwipeableLine(line, onEvent) }
            if (!cart.isEmpty) {
                item {
                    val discount = cart.discount
                    NpListRow(
                        title = when (discount) {
                            null -> stringResource(R.string.cart_add_discount)
                            is Discount.Percent -> stringResource(R.string.cart_discount_percent, localDigits(BdtFormatter.toDecimalString(com.northpay.core.common.money.Poisha(discount.bps.toLong())).removeSuffix(".00")))
                            is Discount.Fixed -> stringResource(R.string.cart_discount)
                        },
                        leading = { NpIconTile(Icons.Filled.Discount) },
                        trailing = if (discount != null) { { Text("−" + bdt(totals.discount), style = NpType.Amount) } } else null,
                        onClick = { discountOpen = true },
                        chevron = discount == null,
                    )
                    NpListRow(
                        title = stringResource(R.string.cart_vat),
                        leading = { NpIconTile(Icons.AutoMirrored.Outlined.ReceiptLong) },
                        trailing = { NpSwitch(cart.vatEnabled, { onEvent(CheckoutEvent.SetVat(it)) }) },
                    )
                    NpListRow(
                        title = cart.customer?.let { it.name ?: it.mobile ?: it.email } ?: stringResource(R.string.cart_add_customer),
                        subtitle = cart.customer?.let { stringResource(R.string.cart_customer) },
                        leading = { NpIconTile(Icons.Filled.PersonAdd) },
                        onClick = { customerOpen = true },
                        chevron = true,
                    )
                }
            }
        }
        CartSummary(state, onEvent)
    }

    if (discountOpen) DiscountDialog(cart.discount, onDismiss = { discountOpen = false }) { onEvent(CheckoutEvent.SetDiscount(it)); discountOpen = false }
    if (customerOpen) CustomerDialog(cart.customer, onDismiss = { customerOpen = false }) { onEvent(CheckoutEvent.SetCustomer(it)); customerOpen = false }
}

@Composable
private fun SwipeableLine(line: CartLine, onEvent: (CheckoutEvent) -> Unit) {
    val dismiss = rememberSwipeToDismissBoxState()
    LaunchedEffect(dismiss.currentValue) {
        if (dismiss.currentValue == SwipeToDismissBoxValue.EndToStart) onEvent(CheckoutEvent.Remove(line.id))
    }
    SwipeToDismissBox(
        state = dismiss,
        enableDismissFromStartToEnd = false,
        backgroundContent = {
            Box(Modifier.fillMaxSize().background(NpColors.Crimson).padding(horizontal = 20.dp), contentAlignment = Alignment.CenterEnd) {
                Icon(Icons.Filled.Delete, stringResource(UiR.string.action_remove), tint = NpColors.Surface)
            }
        },
    ) {
        NpListRow(
            title = line.name,
            subtitle = stringResource(R.string.cart_item_qty, localDigits(line.quantity.toString()), bdt(line.unitPoisha)),
            modifier = Modifier.background(NpColors.Surface),
            leading = {
                Box(Modifier.size(40.dp).clip(RoundedCornerShape(8.dp)).background(NpColors.Swatches[line.swatch.mod(NpColors.Swatches.size)]))
            },
            trailing = {
                Column(horizontalAlignment = Alignment.End, verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    Text(bdt(line.lineTotal), style = NpType.Amount)
                    NpStepper(
                        line.quantity,
                        onDecrement = { onEvent(CheckoutEvent.Decrement(line.id)) },
                        onIncrement = { onEvent(CheckoutEvent.Increment(line.id)) },
                        decrementLabel = stringResource(R.string.cart_decrease),
                        incrementLabel = stringResource(R.string.cart_increase),
                    )
                }
            },
        )
    }
}

@Composable
private fun CartSummary(state: CheckoutUiState, onEvent: (CheckoutEvent) -> Unit) {
    val t = state.cart.totals()
    Column(Modifier.fillMaxWidth().background(NpColors.Surface)) {
        HorizontalHairline()
        Column(Modifier.padding(horizontal = NpSpacing.screen, vertical = 12.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
            SummaryLine(stringResource(R.string.cart_subtotal), bdt(t.subtotal))
            if (t.discount > 0) SummaryLine(stringResource(R.string.cart_discount), "−" + bdt(t.discount), color = NpColors.Emerald)
            if (state.cart.vatEnabled) SummaryLine(stringResource(R.string.cart_vat), bdt(t.vat))
            SummaryLine(stringResource(R.string.cart_total), bdt(t.total), strong = true)
        }
        NpButton(
            text = stringResource(R.string.checkout_charge, bdt(state.chargeTotals.total)),
            onClick = { onEvent(CheckoutEvent.Charge) },
            enabled = state.canCharge,
            modifier = Modifier.padding(start = NpSpacing.screen, end = NpSpacing.screen, bottom = NpSpacing.screen),
        )
    }
}

@Composable
internal fun SummaryLine(label: String, value: String, strong: Boolean = false, color: androidx.compose.ui.graphics.Color = NpColors.Ink) {
    Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
        Text(label, Modifier.weight(1f), style = if (strong) NpType.Section else NpType.Body, color = if (strong) NpColors.Ink else NpColors.InkSecondary)
        Text(value, style = if (strong) NpType.AmountLarge else NpType.Amount, color = color)
    }
}

private enum class DiscountKind { PERCENT, FIXED }

@Composable
private fun DiscountDialog(current: Discount?, onDismiss: () -> Unit, onApply: (Discount?) -> Unit) {
    var kind by rememberSaveable { mutableStateOf(if (current is Discount.Fixed) DiscountKind.FIXED else DiscountKind.PERCENT) }
    var text by rememberSaveable {
        mutableStateOf(
            when (current) {
                is Discount.Percent -> BdtFormatter.toDecimalString(com.northpay.core.common.money.Poisha(current.bps.toLong()))
                is Discount.Fixed -> BdtFormatter.toDecimalString(com.northpay.core.common.money.Poisha(current.poisha))
                null -> ""
            },
        )
    }
    val parsed = remember(text, kind) { parseDiscount(text, kind == DiscountKind.PERCENT) }
    AlertDialog(
        onDismissRequest = onDismiss,
        containerColor = NpColors.Surface,
        shape = RoundedCornerShape(12.dp),
        title = { Text(stringResource(R.string.discount_title), style = NpType.Section) },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                NpSegmentedTabs(DiscountKind.entries, kind, { kind = it }, label = {
                    stringResource(if (it == DiscountKind.PERCENT) R.string.discount_type_percent else R.string.discount_type_fixed)
                })
                NpTextField(
                    text, { text = it.filter { c -> c.isDigit() || c == '.' || c in '০'..'৯' }.take(10) },
                    label = stringResource(R.string.discount_value),
                    prefix = if (kind == DiscountKind.FIXED) "৳ " else null,
                    keyboardType = KeyboardType.Decimal,
                    isError = text.isNotEmpty() && parsed == null,
                    supporting = if (text.isNotEmpty() && parsed == null) stringResource(R.string.discount_invalid) else null,
                    tabular = true,
                )
                if (current != null) NpTextButton(stringResource(R.string.discount_remove), { onApply(null) }, color = NpColors.Crimson)
            }
        },
        confirmButton = { NpTextButton(stringResource(UiR.string.action_save), { onApply(parsed) }, enabled = parsed != null) },
        dismissButton = { NpTextButton(stringResource(UiR.string.action_cancel), onDismiss, color = NpColors.InkSecondary) },
    )
}

/** "12.5" as percent -> Percent(1250 bps); "50" as fixed -> Fixed(5000 poisha). Null when invalid. */
internal fun parseDiscount(text: String, percent: Boolean): Discount? = runCatching {
    val p = BdtFormatter.parse(text).value // reuses the money parser: 2 decimals, Bangla digits OK
    when {
        p <= 0 -> null
        percent -> if (p <= 10_000) Discount.Percent(p.toInt()) else null
        else -> Discount.Fixed(p)
    }
}.getOrNull()

@Composable
private fun CustomerDialog(current: Customer?, onDismiss: () -> Unit, onApply: (Customer?) -> Unit) {
    var name by rememberSaveable { mutableStateOf(current?.name.orEmpty()) }
    var mobile by rememberSaveable { mutableStateOf(current?.mobile?.removePrefix("+880").orEmpty()) }
    var email by rememberSaveable { mutableStateOf(current?.email.orEmpty()) }
    val mobileOk = mobile.isEmpty() || mobile.matches(Regex("1[3-9]\\d{8}"))
    val emailOk = email.isEmpty() || email.matches(Regex("[^@\\s]+@[^@\\s]+\\.[^@\\s]+"))
    val any = name.isNotBlank() || mobile.isNotEmpty() || email.isNotEmpty()
    AlertDialog(
        onDismissRequest = onDismiss,
        containerColor = NpColors.Surface,
        shape = RoundedCornerShape(12.dp),
        title = { Text(stringResource(R.string.customer_title), style = NpType.Section) },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                NpTextField(name, { name = it.take(60) }, label = stringResource(R.string.customer_name))
                NpTextField(mobile, { mobile = it.filter(Char::isDigit).removePrefix("0").take(10) }, label = stringResource(R.string.customer_mobile), prefix = "+880 ", keyboardType = KeyboardType.Phone, isError = !mobileOk, tabular = true)
                NpTextField(email, { email = it.trim().take(120) }, label = stringResource(R.string.customer_email), keyboardType = KeyboardType.Email, isError = !emailOk)
                if (current != null) NpTextButton(stringResource(R.string.customer_remove), { onApply(null) }, color = NpColors.Crimson)
            }
        },
        confirmButton = {
            NpTextButton(stringResource(UiR.string.action_save), {
                onApply(Customer(name.trim().ifEmpty { null }, mobile.takeIf { it.isNotEmpty() }?.let { "+880$it" }, email.ifEmpty { null }))
            }, enabled = any && mobileOk && emailOk)
        },
        dismissButton = { NpTextButton(stringResource(UiR.string.action_cancel), onDismiss, color = NpColors.InkSecondary) },
    )
}

