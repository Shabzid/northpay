package com.northpay.feature.items

import android.content.Intent
import android.net.Uri
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.PickVisualMediaRequest
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Check
import androidx.compose.material.icons.filled.Star
import androidx.compose.material.icons.outlined.AddPhotoAlternate
import androidx.compose.material.icons.outlined.Inventory2
import androidx.compose.material.icons.outlined.StarOutline
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.Text
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.hilt.lifecycle.viewmodel.compose.hiltViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.northpay.core.commerce.CatalogItem
import com.northpay.core.commerce.SampleCatalog
import com.northpay.core.designsystem.component.HorizontalHairline
import com.northpay.core.designsystem.component.NpButton
import com.northpay.core.designsystem.component.NpButtonStyle
import com.northpay.core.designsystem.component.NpChip
import com.northpay.core.designsystem.component.NpChipRow
import com.northpay.core.designsystem.component.NpIconTile
import com.northpay.core.designsystem.component.NpListRow
import com.northpay.core.designsystem.component.NpNavIcon
import com.northpay.core.designsystem.component.NpSearchField
import com.northpay.core.designsystem.component.NpSectionHeader
import com.northpay.core.designsystem.component.NpTextButton
import com.northpay.core.designsystem.component.NpTextField
import com.northpay.core.designsystem.component.NpTopBar
import com.northpay.core.designsystem.component.bdt
import com.northpay.core.designsystem.component.localDigits
import com.northpay.core.designsystem.preview.NpComponentPreviews
import com.northpay.core.designsystem.preview.NpPreviews
import com.northpay.core.designsystem.theme.NorthPayTheme
import com.northpay.core.designsystem.theme.NpColors
import com.northpay.core.designsystem.theme.NpShapes
import com.northpay.core.designsystem.theme.NpSpacing
import com.northpay.core.designsystem.theme.NpType
import com.northpay.core.ui.component.UriImage
import com.northpay.core.ui.R as UiR

@Composable
fun ItemsRoute(viewModel: ItemsViewModel = hiltViewModel()) {
    val state by viewModel.state.collectAsStateWithLifecycle()
    ItemsScreen(state, viewModel::onEvent)
}

@Composable
fun ItemsScreen(state: ItemsUiState, onEvent: (ItemsEvent) -> Unit) {
    Column(Modifier.fillMaxSize().background(NpColors.Surface)) {
        NpTopBar(stringResource(R.string.items_title)) {
            NpTextButton("+ " + stringResource(R.string.items_create), { onEvent(ItemsEvent.Create) }, Modifier.padding(end = 4.dp))
        }
        LazyColumn(Modifier.fillMaxSize(), contentPadding = PaddingValues(bottom = NpSpacing.xl), horizontalAlignment = Alignment.CenterHorizontally) {
            item(key = "search") {
                Column(Modifier.widthIn(max = 840.dp).fillMaxWidth()) {
                    NpSearchField(state.query, { onEvent(ItemsEvent.Query(it)) }, stringResource(R.string.items_search), Modifier.padding(horizontal = NpSpacing.screen, vertical = NpSpacing.xs))
                    NpSectionHeader(stringResource(R.string.items_count, localDigits(state.items.size.toString())))
                    HorizontalHairline()
                }
            }
            if (state.items.isEmpty()) {
                item(key = "empty") {
                    Column(Modifier.fillMaxWidth().padding(48.dp), horizontalAlignment = Alignment.CenterHorizontally) {
                        NpIconTile(Icons.Outlined.Inventory2, size = 56.dp, tint = NpColors.InkSecondary)
                        Spacer(Modifier.height(NpSpacing.md))
                        Text(
                            if (state.query.isBlank()) stringResource(R.string.items_empty) else stringResource(R.string.items_no_match, state.query),
                            style = NpType.Body, color = NpColors.InkSecondary, textAlign = TextAlign.Center,
                        )
                        if (state.query.isBlank()) {
                            Spacer(Modifier.height(NpSpacing.md))
                            NpButton(stringResource(R.string.items_create), { onEvent(ItemsEvent.Create) }, fillWidth = false)
                        }
                    }
                }
            }
            items(state.items, key = { it.id }) { item ->
                NpListRow(
                    title = item.name,
                    subtitle = item.category,
                    modifier = Modifier.widthIn(max = 840.dp),
                    leading = { ItemThumb(item, 48.dp) },
                    trailing = {
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            Text(bdt(item.pricePoisha), style = NpType.Amount)
                            IconButton({ onEvent(ItemsEvent.ToggleFavorite(item.id)) }, Modifier.size(48.dp)) {
                                Icon(
                                    if (item.favorite) Icons.Filled.Star else Icons.Outlined.StarOutline,
                                    contentDescription = stringResource(if (item.favorite) R.string.items_unfavorite else R.string.items_favorite),
                                    tint = if (item.favorite) NpColors.Amber else NpColors.InkSecondary,
                                )
                            }
                        }
                    },
                    onClick = { onEvent(ItemsEvent.Edit(item)) },
                )
            }
        }
    }
    state.draft?.let { ItemEditorSheet(it, state.categories, onEvent) }
}

@Composable
internal fun ItemThumb(item: CatalogItem, size: Dp) {
    Box(Modifier.size(size).clip(NpShapes.small).background(NpColors.Swatches[item.swatch.mod(NpColors.Swatches.size)]), contentAlignment = Alignment.Center) {
        UriImage(item.imageUri, Modifier.fillMaxSize(), maxPx = 192) {
            Text(item.initials, Modifier.align(Alignment.Center), style = NpType.BodyStrong, color = NpColors.Ink.copy(alpha = 0.75f))
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun ItemEditorSheet(draft: ItemDraft, categories: List<String>, onEvent: (ItemsEvent) -> Unit) {
    val sheet = rememberModalBottomSheetState(skipPartiallyExpanded = true)
    ModalBottomSheet(
        onDismissRequest = { onEvent(ItemsEvent.DismissEditor) },
        sheetState = sheet,
        containerColor = NpColors.Surface,
        shape = NpShapes.sheet,
        dragHandle = null,
    ) {
        ItemEditor(draft, categories, onEvent)
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
internal fun ItemEditor(draft: ItemDraft, categories: List<String>, onEvent: (ItemsEvent) -> Unit) {
    val context = LocalContext.current
    val update = { d: ItemDraft -> onEvent(ItemsEvent.UpdateDraft(d)) }
    var touched by rememberSaveable { mutableStateOf(false) }
    var confirmDelete by remember { mutableStateOf(false) }
    val defaultCategory = stringResource(R.string.item_default_category)
    val picker = rememberLauncherForActivityResult(ActivityResultContracts.PickVisualMedia()) { uri: Uri? ->
        if (uri != null) {
            // Keep read access across restarts (photo picker and the API 29 document fallback both allow it).
            runCatching { context.contentResolver.takePersistableUriPermission(uri, Intent.FLAG_GRANT_READ_URI_PERMISSION) }
            update(draft.copy(imageUri = uri.toString()))
        }
    }
    Column(Modifier.fillMaxWidth().navigationBarsPadding().imePadding()) {
        NpTopBar(
            stringResource(if (draft.isNew) R.string.items_create else R.string.items_edit),
            navigation = NpNavIcon.Close,
            onNavigate = { onEvent(ItemsEvent.DismissEditor) },
        ) {
            NpTextButton(stringResource(UiR.string.action_save), { touched = true; if (draft.isValid) onEvent(ItemsEvent.Save(defaultCategory)) }, Modifier.padding(end = 4.dp))
        }
        Column(
            Modifier.weight(1f, fill = false).verticalScroll(rememberScrollState()).padding(NpSpacing.screen),
            verticalArrangement = Arrangement.spacedBy(NpSpacing.sm),
        ) {
            Row(horizontalArrangement = Arrangement.spacedBy(NpSpacing.md), verticalAlignment = Alignment.CenterVertically) {
                val preview = runCatching { CatalogItem("p", draft.name.ifBlank { "?" }, draft.pricePoisha ?: 1, draft.category, draft.swatch, draft.imageUri) }.getOrNull()
                Box(
                    Modifier.size(96.dp).clip(NpShapes.small).border(1.dp, NpColors.Hairline, NpShapes.small)
                        .clickable(role = Role.Button) { picker.launch(PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageOnly)) },
                    contentAlignment = Alignment.Center,
                ) {
                    if (preview != null) ItemThumb(preview, 96.dp)
                    if (draft.imageUri == null) {
                        Icon(Icons.Outlined.AddPhotoAlternate, null, Modifier.align(Alignment.BottomEnd).padding(6.dp).size(20.dp), tint = NpColors.Ink.copy(alpha = 0.6f))
                    }
                }
                Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                    Text(stringResource(R.string.item_photo), style = NpType.Caption, color = NpColors.InkSecondary)
                    NpTextButton(
                        stringResource(if (draft.imageUri == null) R.string.item_photo_add else R.string.item_photo_change),
                        { picker.launch(PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageOnly)) },
                    )
                    if (draft.imageUri != null) NpTextButton(stringResource(R.string.item_photo_remove), { update(draft.copy(imageUri = null)) }, color = NpColors.Crimson)
                }
            }
            NpTextField(
                draft.name, { update(draft.copy(name = it.take(60))) },
                label = stringResource(R.string.item_name),
                isError = touched && !draft.nameValid,
            )
            NpTextField(
                draft.priceText, { update(draft.copy(priceText = it.filter { c -> c.isDigit() || c == '.' }.take(12))) },
                label = stringResource(R.string.item_price),
                prefix = "৳ ",
                keyboardType = KeyboardType.Decimal,
                isError = touched && !draft.priceValid,
                supporting = if (touched && !draft.priceValid) stringResource(R.string.item_price_invalid) else null,
                tabular = true,
            )
            NpTextField(draft.category, { update(draft.copy(category = it.take(30))) }, label = stringResource(R.string.item_category), placeholder = stringResource(R.string.item_category_hint))
            if (categories.isNotEmpty()) {
                NpChipRow(contentPadding = PaddingValues(0.dp)) {
                    categories.forEach { c -> NpChip(c, selected = draft.category.equals(c, ignoreCase = true), onClick = { update(draft.copy(category = c)) }) }
                }
            }
            Text(stringResource(R.string.item_color), style = NpType.Caption, color = NpColors.InkSecondary)
            FlowRow(horizontalArrangement = Arrangement.spacedBy(NpSpacing.xs), verticalArrangement = Arrangement.spacedBy(NpSpacing.xs)) {
                NpColors.Swatches.forEachIndexed { i, color ->
                    val selected = draft.swatch == i
                    val label = stringResource(R.string.item_color_n, i + 1)
                    Box(
                        Modifier.size(48.dp).clip(CircleShape).background(color)
                            .border(if (selected) 2.dp else 1.dp, if (selected) NpColors.Ink else NpColors.Hairline, CircleShape)
                            .clickable(role = Role.RadioButton) { update(draft.copy(swatch = i)) }
                            .semantics { this.selected = selected; contentDescription = label },
                        contentAlignment = Alignment.Center,
                    ) { if (selected) Icon(Icons.Filled.Check, null, tint = NpColors.Ink, modifier = Modifier.size(20.dp)) }
                }
            }
            Spacer(Modifier.height(NpSpacing.xs))
            NpButton(
                stringResource(UiR.string.action_save),
                { touched = true; if (draft.isValid) onEvent(ItemsEvent.Save(defaultCategory)) },
                enabled = !touched || draft.isValid,
            )
            if (!draft.isNew) NpButton(stringResource(R.string.item_delete), { confirmDelete = true }, style = NpButtonStyle.Outline)
        }
    }
    if (confirmDelete) {
        AlertDialog(
            onDismissRequest = { confirmDelete = false },
            containerColor = NpColors.Surface,
            shape = RoundedCornerShape(12.dp),
            title = { Text(stringResource(R.string.item_delete), style = NpType.Section) },
            text = { Text(stringResource(R.string.item_delete_confirm, draft.name), style = NpType.Body) },
            confirmButton = { NpButton(stringResource(UiR.string.action_delete), { confirmDelete = false; onEvent(ItemsEvent.Delete) }, style = NpButtonStyle.Danger, fillWidth = false) },
            dismissButton = { NpTextButton(stringResource(UiR.string.action_cancel), { confirmDelete = false }) },
        )
    }
}

@NpPreviews
@Composable
private fun ItemsPreview() = NorthPayTheme {
    ItemsScreen(ItemsUiState(items = SampleCatalog.items, total = SampleCatalog.items.size, categories = SampleCatalog.items.map { it.category }.distinct()), onEvent = {})
}

@NpComponentPreviews
@Composable
private fun ItemEditorPreview() = NorthPayTheme {
    Column(Modifier.background(NpColors.Surface)) {
        ItemEditor(ItemDraft(name = "Masala Cha", priceText = "30.00", category = "Café", swatch = 2), listOf("Café", "Grocery", "Snacks"), onEvent = {})
    }
}
