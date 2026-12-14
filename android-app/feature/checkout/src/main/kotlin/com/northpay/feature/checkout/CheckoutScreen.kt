package com.northpay.feature.checkout

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.sizeIn
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.lazy.grid.GridCells
import androidx.compose.foundation.lazy.grid.LazyVerticalGrid
import androidx.compose.foundation.lazy.grid.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.Notes
import androidx.compose.material.icons.outlined.ShoppingBag
import androidx.compose.material.icons.outlined.Star
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.Text
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.hilt.lifecycle.viewmodel.compose.hiltViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.northpay.core.commerce.CatalogItem
import com.northpay.core.commerce.SampleCatalog
import com.northpay.core.designsystem.component.AmountDisplay
import com.northpay.core.designsystem.component.HorizontalHairline
import com.northpay.core.designsystem.component.NpButton
import com.northpay.core.designsystem.component.NpChip
import com.northpay.core.designsystem.component.NpChipRow
import com.northpay.core.designsystem.component.NpPill
import com.northpay.core.designsystem.component.NpSearchField
import com.northpay.core.designsystem.component.NpSegmentedTabs
import com.northpay.core.designsystem.component.VerticalHairline
import com.northpay.core.designsystem.component.bdt
import com.northpay.core.designsystem.component.localDigits
import com.northpay.core.designsystem.preview.NpPreviews
import com.northpay.core.designsystem.theme.NorthPayTheme
import com.northpay.core.designsystem.theme.NpColors
import com.northpay.core.designsystem.theme.NpSpacing
import com.northpay.core.designsystem.theme.NpType
import com.northpay.core.designsystem.theme.isExpandedWidth

@Composable
fun CheckoutRoute(onOpenTender: () -> Unit, viewModel: CheckoutViewModel = hiltViewModel()) {
    val state by viewModel.state.collectAsStateWithLifecycle()
    val haptics = LocalHapticFeedback.current
    viewModel.customAmountLabel = stringResource(R.string.checkout_custom_amount)
    LaunchedEffect(viewModel) {
        viewModel.effect.collect {
            when (it) {
                CheckoutEffect.OpenTender -> onOpenTender()
                CheckoutEffect.Rejected -> haptics.performHapticFeedback(HapticFeedbackType.Reject)
            }
        }
    }
    CheckoutScreen(state, viewModel::onEvent)
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun CheckoutScreen(state: CheckoutUiState, onEvent: (CheckoutEvent) -> Unit) {
    val expanded = isExpandedWidth()
    var cartOpen by rememberSaveable { mutableStateOf(false) }

    if (expanded) {
        Row(Modifier.fillMaxSize().background(NpColors.Surface)) {
            Column(Modifier.weight(0.58f).fillMaxHeight()) {
                CheckoutHeader(state, onEvent, showCartPill = false, onOpenCart = {})
                CheckoutBody(state, onEvent, expanded = true, showCharge = false)
            }
            VerticalHairline()
            CartContent(state, onEvent, Modifier.weight(0.42f))
        }
    } else {
        Column(Modifier.fillMaxSize().background(NpColors.Surface)) {
            CheckoutHeader(state, onEvent, showCartPill = true, onOpenCart = { cartOpen = true })
            CheckoutBody(state, onEvent, expanded = false, showCharge = true)
        }
        if (cartOpen) {
            ModalBottomSheet(
                onDismissRequest = { cartOpen = false },
                sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true),
                containerColor = NpColors.Surface,
                shape = RoundedCornerShape(topStart = 12.dp, topEnd = 12.dp),
            ) {
                CartContent(state, { e -> onEvent(e); if (e == CheckoutEvent.Charge || e == CheckoutEvent.ClearSale) cartOpen = false }, Modifier.fillMaxHeight(0.92f))
            }
        }
    }
}

@Composable
private fun CheckoutHeader(state: CheckoutUiState, onEvent: (CheckoutEvent) -> Unit, showCartPill: Boolean, onOpenCart: () -> Unit) {
    Column(Modifier.fillMaxWidth().padding(horizontal = NpSpacing.screen).padding(top = 8.dp, bottom = 8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
        if (showCartPill) {
            Box(Modifier.fillMaxWidth(), contentAlignment = Alignment.Center) {
                val n = state.itemCount
                NpPill(
                    text = if (n > 0) stringResource(R.string.checkout_current_sale, localDigits(n.toString())) else stringResource(R.string.checkout_review_sale),
                    onClick = onOpenCart,
                    icon = Icons.Outlined.ShoppingBag,
                    filled = n > 0,
                )
            }
        }
        NpSegmentedTabs(
            options = CheckoutTab.entries,
            selected = state.tab,
            onSelect = { onEvent(CheckoutEvent.SelectTab(it)) },
            label = { stringResource(if (it == CheckoutTab.KEYPAD) R.string.checkout_tab_keypad else R.string.checkout_tab_library) },
        )
    }
    HorizontalHairline()
}

@Composable
private fun androidx.compose.foundation.layout.ColumnScope.CheckoutBody(state: CheckoutUiState, onEvent: (CheckoutEvent) -> Unit, expanded: Boolean, showCharge: Boolean) {
    when (state.tab) {
        CheckoutTab.KEYPAD -> KeypadPane(state, onEvent, Modifier.weight(1f), expanded)
        CheckoutTab.LIBRARY -> LibraryPane(state, onEvent, Modifier.weight(1f), expanded)
    }
    if (showCharge) {
        NpButton(
            text = stringResource(R.string.checkout_charge, bdt(state.chargeTotals.total)),
            onClick = { onEvent(CheckoutEvent.Charge) },
            enabled = state.canCharge,
            modifier = Modifier.padding(NpSpacing.screen),
        )
    }
}

@Composable
private fun KeypadPane(state: CheckoutUiState, onEvent: (CheckoutEvent) -> Unit, modifier: Modifier, expanded: Boolean) {
    Column(modifier.fillMaxWidth()) {
        Column(
            Modifier.weight(1f).fillMaxWidth().padding(horizontal = NpSpacing.screen),
            verticalArrangement = Arrangement.Center,
            horizontalAlignment = Alignment.CenterHorizontally,
        ) {
            AmountDisplay(state.entry.poisha, style = if (expanded) NpType.DisplayAmount.copy(fontSize = NpType.DisplayAmount.fontSize * 1.1f) else NpType.DisplayAmount, animate = false)
            Spacer(Modifier.height(4.dp))
            val saleTotal = state.cart.totals().total
            Text(
                if (saleTotal > 0) stringResource(R.string.checkout_sale_total, bdt(saleTotal)) else " ",
                style = NpType.BodySmall, color = NpColors.InkSecondary,
            )
            Spacer(Modifier.height(12.dp))
            NoteField(state.note) { onEvent(CheckoutEvent.Note(it)) }
        }
        RegisterKeypad(
            onKey = {
                when (it) {
                    is PadKey.Digit -> onEvent(CheckoutEvent.Digit(it.d))
                    PadKey.Clear -> onEvent(CheckoutEvent.Clear)
                    PadKey.Add -> onEvent(CheckoutEvent.AddToSale)
                }
            },
            rowHeight = if (expanded) 88.dp else 68.dp,
        )
        HorizontalHairline()
    }
}

@Composable
private fun NoteField(value: String, onChange: (String) -> Unit) {
    val placeholder = stringResource(R.string.checkout_add_note)
    Row(
        Modifier.widthIn(max = 360.dp).fillMaxWidth().clip(RoundedCornerShape(8.dp)).background(NpColors.SurfaceSecondary).padding(horizontal = 12.dp, vertical = 10.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Icon(Icons.AutoMirrored.Outlined.Notes, null, Modifier.size(18.dp), tint = NpColors.InkSecondary)
        Spacer(Modifier.size(8.dp))
        Box(Modifier.weight(1f)) {
            if (value.isEmpty()) Text(placeholder, style = NpType.Body, color = NpColors.InkSecondary)
            BasicTextField(
                value, onChange, Modifier.fillMaxWidth().semantics { contentDescription = placeholder },
                textStyle = NpType.Body.copy(color = NpColors.Ink), singleLine = true, cursorBrush = SolidColor(NpColors.Cobalt),
            )
        }
    }
}

@Composable
private fun LibraryPane(state: CheckoutUiState, onEvent: (CheckoutEvent) -> Unit, modifier: Modifier, expanded: Boolean) {
    val haptics = LocalHapticFeedback.current
    Column(modifier.fillMaxWidth()) {
        NpSearchField(state.query, { onEvent(CheckoutEvent.Query(it)) }, stringResource(R.string.checkout_search_items), Modifier.padding(horizontal = NpSpacing.screen, vertical = 8.dp))
        NpChipRow(contentPadding = PaddingValues(horizontal = NpSpacing.screen)) {
            NpChip(stringResource(R.string.checkout_filter_all), state.filter == LibraryFilter.All, { onEvent(CheckoutEvent.Filter(LibraryFilter.All)) })
            NpChip(stringResource(R.string.checkout_filter_favorites), state.filter == LibraryFilter.Favorites, { onEvent(CheckoutEvent.Filter(LibraryFilter.Favorites)) })
            state.categories.forEach { c -> NpChip(c, state.filter == LibraryFilter.Category(c), { onEvent(CheckoutEvent.Filter(LibraryFilter.Category(c))) }) }
        }
        Spacer(Modifier.height(8.dp))
        if (state.items.isEmpty()) {
            Box(Modifier.fillMaxSize().padding(32.dp), contentAlignment = Alignment.Center) {
                Text(stringResource(R.string.checkout_library_empty), style = NpType.Body, color = NpColors.InkSecondary, textAlign = TextAlign.Center)
            }
        } else {
            LazyVerticalGrid(
                columns = GridCells.Fixed(if (expanded) 4 else 2),
                contentPadding = PaddingValues(NpSpacing.screen),
                horizontalArrangement = Arrangement.spacedBy(12.dp),
                verticalArrangement = Arrangement.spacedBy(12.dp),
                modifier = Modifier.fillMaxSize(),
            ) {
                items(state.items, key = { it.id }) { item ->
                    ItemTile(item, state.cart.quantityOf(item.id)) {
                        haptics.performHapticFeedback(HapticFeedbackType.KeyboardTap)
                        onEvent(CheckoutEvent.AddItem(item))
                    }
                }
            }
        }
    }
}

@Composable
fun ItemTile(item: CatalogItem, quantity: Int, modifier: Modifier = Modifier, onClick: () -> Unit) {
    val inSale = if (quantity > 0) stringResource(R.string.checkout_in_sale, localDigits(quantity.toString())) else null
    Column(
        modifier
            .clip(RoundedCornerShape(8.dp))
            .border(1.dp, NpColors.Hairline, RoundedCornerShape(8.dp))
            .clickable(onClick = onClick)
            .semantics { contentDescription = listOfNotNull(item.name, inSale).joinToString(", ") },
    ) {
        Box(Modifier.fillMaxWidth().aspectRatio(1.35f).background(NpColors.Swatches[item.swatch.mod(NpColors.Swatches.size)])) {
            com.northpay.core.ui.component.UriImage(item.imageUri, Modifier.fillMaxSize()) {
                Text(item.initials, Modifier.align(Alignment.Center), style = NpType.Title, color = NpColors.Ink.copy(alpha = 0.75f))
            }
            if (item.favorite) Icon(Icons.Outlined.Star, null, Modifier.padding(8.dp).size(16.dp).align(Alignment.TopStart), tint = NpColors.Ink.copy(alpha = 0.6f))
            if (quantity > 0) {
                Box(
                    Modifier.padding(8.dp).align(Alignment.TopEnd).sizeIn(minWidth = 26.dp, minHeight = 26.dp).clip(CircleShape).background(NpColors.Black).padding(horizontal = 6.dp),
                    contentAlignment = Alignment.Center,
                ) { Text(localDigits(quantity.toString()), style = NpType.Caption.copy(fontFeatureSettings = "tnum"), color = NpColors.Surface) }
            }
        }
        HorizontalHairline()
        Column(Modifier.padding(horizontal = 10.dp, vertical = 8.dp)) {
            Text(item.name, style = NpType.BodySmall.copy(fontWeight = androidx.compose.ui.text.font.FontWeight.Medium), maxLines = 1, overflow = TextOverflow.Ellipsis)
            Text(bdt(item.pricePoisha), style = NpType.Amount.copy(fontSize = NpType.BodySmall.fontSize), color = NpColors.InkSecondary)
        }
    }
}

// ── Previews ──
internal fun previewState(tab: CheckoutTab = CheckoutTab.KEYPAD): CheckoutUiState {
    val cart = com.northpay.core.commerce.Cart()
        .addItem("seed-masala-cha", "Masala Cha", 3_000, 2, id = "a")
        .addItem("seed-masala-cha", "Masala Cha", 3_000, 2)
        .addItem("seed-oil", "Soybean Oil 1L", 18_500, 1, id = "b")
        .addCustomAmount(100_000, "Custom amount", id = "c")
        .withVat(true)
    val entry = com.northpay.core.commerce.KeypadEntry(125_000)
    return CheckoutUiState(
        tab = tab, entry = entry, cart = cart,
        chargeTotals = cart.addCustomAmount(entry.poisha, "", id = "p").totals(),
        categories = SampleCatalog.items.map { it.category }.distinct().sorted(),
        items = SampleCatalog.items,
    )
}

@NpPreviews
@Composable
private fun CheckoutKeypadPreview() = NorthPayTheme { CheckoutScreen(previewState(), {}) }

@NpPreviews
@Composable
private fun CheckoutLibraryPreview() = NorthPayTheme { CheckoutScreen(previewState(CheckoutTab.LIBRARY), {}) }

@NpPreviews
@Composable
private fun CheckoutEmptyPreview() = NorthPayTheme { CheckoutScreen(CheckoutUiState(items = SampleCatalog.items), {}) }
