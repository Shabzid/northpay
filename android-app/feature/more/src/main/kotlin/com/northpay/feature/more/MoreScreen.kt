package com.northpay.feature.more

import androidx.appcompat.app.AppCompatDelegate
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
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.CheckCircle
import androidx.compose.material.icons.filled.Error
import androidx.compose.material.icons.filled.Warning
import androidx.compose.material.icons.outlined.Lock
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.RadioButton
import androidx.compose.material3.RadioButtonDefaults
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.unit.dp
import androidx.core.os.LocaleListCompat
import androidx.hilt.lifecycle.viewmodel.compose.hiltViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.northpay.core.commerce.BusinessMode
import com.northpay.core.common.money.AppLanguage
import com.northpay.core.data.AppSettings
import com.northpay.core.designsystem.component.HorizontalHairline
import com.northpay.core.designsystem.component.NpButton
import com.northpay.core.designsystem.component.NpButtonStyle
import com.northpay.core.designsystem.component.NpCard
import com.northpay.core.designsystem.component.NpListRow
import com.northpay.core.designsystem.component.NpSectionHeader
import com.northpay.core.designsystem.component.NpSegmentedTabs
import com.northpay.core.designsystem.component.NpSwitch
import com.northpay.core.designsystem.component.NpTextButton
import com.northpay.core.designsystem.component.NpTopBar
import com.northpay.core.designsystem.component.NpWordmark
import com.northpay.core.designsystem.component.localDigits
import com.northpay.core.designsystem.preview.NpPreviews
import com.northpay.core.designsystem.theme.LocalAppLanguage
import com.northpay.core.designsystem.theme.NorthPayTheme
import com.northpay.core.designsystem.theme.NpColors
import com.northpay.core.designsystem.theme.NpSpacing
import com.northpay.core.designsystem.theme.NpType
import com.northpay.core.model.AttestationStatus
import com.northpay.core.model.CurrencyInfo
import com.northpay.core.model.MerchantInfo
import com.northpay.core.model.TerminalConfig
import com.northpay.core.model.TerminalStatus
import com.northpay.core.nfc.kernel.ReaderAvailability
import com.northpay.core.security.integrity.IntegrityFinding
import com.northpay.core.security.integrity.IntegrityReport
import com.northpay.core.ui.component.UiError
import com.northpay.core.ui.component.text
import com.northpay.core.ui.security.SecureScreen
import com.northpay.core.ui.R as UiR

@Composable
fun MoreRoute(viewModel: MoreViewModel = hiltViewModel()) {
    val state by viewModel.state.collectAsStateWithLifecycle()
    MoreScreen(
        state = state,
        onEvent = viewModel::onEvent,
        // Per-app language: AppCompat stores it (autoStoreLocales) and recreates the activity.
        onLanguage = { AppCompatDelegate.setApplicationLocales(LocaleListCompat.forLanguageTags(it.tag)) },
    )
}

@Composable
fun MoreScreen(state: MoreUiState, onEvent: (MoreEvent) -> Unit, onLanguage: (AppLanguage) -> Unit) {
    var settingPasscode by rememberSaveable { mutableStateOf(false) }
    Column(Modifier.fillMaxSize().background(NpColors.SurfaceSecondary)) {
        NpTopBar(stringResource(R.string.more_title))
        Column(
            Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(bottom = NpSpacing.xl),
            horizontalAlignment = Alignment.CenterHorizontally,
        ) {
            val section = Modifier.widthIn(max = 720.dp).fillMaxWidth()

            NpSectionHeader(stringResource(R.string.more_language), section)
            Box(section.background(NpColors.Surface).padding(NpSpacing.screen)) {
                NpSegmentedTabs(AppLanguage.entries, LocalAppLanguage.current, onLanguage, label = { if (it == AppLanguage.EN) "English" else "বাংলা" })
            }

            NpSectionHeader(stringResource(R.string.more_business_mode), section)
            Column(section.background(NpColors.Surface)) {
                BusinessMode.entries.forEach { mode ->
                    val selected = state.settings.businessMode == mode
                    NpListRow(
                        title = mode.title(),
                        subtitle = mode.description(),
                        modifier = Modifier.selectable(selected = selected, role = Role.RadioButton, onClick = { onEvent(MoreEvent.SetMode(mode)) }),
                        leading = { RadioButton(selected, onClick = null, colors = RadioButtonDefaults.colors(selectedColor = NpColors.Cobalt)) },
                    )
                }
                NpListRow(
                    title = stringResource(R.string.more_vat_default),
                    trailing = { NpSwitch(state.settings.vatByDefault, { onEvent(MoreEvent.SetVatDefault(it)) }) },
                    divider = false,
                )
            }

            NpSectionHeader(stringResource(R.string.more_health), section) {
                NpTextButton(stringResource(R.string.health_recheck), { onEvent(MoreEvent.RecheckHealth) })
            }
            HealthCard(state.health, section.padding(horizontal = NpSpacing.screen))

            NpSectionHeader(stringResource(R.string.more_settlement), section)
            Column(section.background(NpColors.Surface)) {
                NpListRow(
                    title = stringResource(R.string.more_settlement_bank),
                    subtitle = stringResource(R.string.more_settlement_bank_value, state.config?.merchant?.mid ?: "—"),
                )
                NpListRow(title = stringResource(R.string.more_settlement_cycles), divider = false)
            }

            NpSectionHeader(stringResource(R.string.more_staff), section)
            Column(section.background(NpColors.Surface)) {
                NpListRow(
                    title = stringResource(R.string.staff_lock_enable),
                    subtitle = stringResource(R.string.staff_lock_desc),
                    trailing = {
                        NpSwitch(state.settings.staffLockEnabled, { on -> if (on) settingPasscode = true else onEvent(MoreEvent.DisableStaffLock) })
                    },
                    divider = state.settings.staffLockEnabled,
                )
                if (state.settings.staffLockEnabled) {
                    Box(Modifier.padding(NpSpacing.screen)) {
                        NpButton(stringResource(R.string.staff_lock_now), { onEvent(MoreEvent.LockNow) }, style = NpButtonStyle.Secondary, icon = Icons.Outlined.Lock)
                    }
                }
            }

            NpSectionHeader(stringResource(R.string.more_terminal), section)
            Column(section.background(NpColors.Surface)) {
                state.config?.let { c ->
                    InfoRow(stringResource(R.string.more_merchant), c.merchant.tradeName)
                    InfoRow(stringResource(UiR.string.label_mid), c.merchant.mid)
                    InfoRow(stringResource(UiR.string.label_tid), c.tid)
                }
                InfoRow(stringResource(R.string.more_app_version), localDigits(state.versionName) + if (state.sandbox) " · SANDBOX" else "", divider = false)
            }

            if (state.devTools) {
                NpSectionHeader(stringResource(R.string.more_developer), section)
                Column(section.background(NpColors.Surface)) {
                    NpListRow(
                        title = stringResource(R.string.more_dev_bar),
                        subtitle = stringResource(R.string.more_dev_bar_desc),
                        trailing = { NpSwitch(state.settings.devBarVisible, { onEvent(MoreEvent.SetDevBar(it)) }) },
                        divider = false,
                    )
                }
            }

            Box(Modifier.fillMaxWidth().padding(vertical = NpSpacing.xl), contentAlignment = Alignment.Center) {
                NpWordmark(height = 24.dp)
            }
        }
    }
    if (settingPasscode) {
        SecureScreen()
        AlertDialog(
            onDismissRequest = { settingPasscode = false },
            containerColor = NpColors.Surface,
            shape = RoundedCornerShape(12.dp),
            text = { SetPasscodeFlow(onSet = { onEvent(MoreEvent.EnableStaffLock(it)); settingPasscode = false }) },
            confirmButton = {},
            dismissButton = { NpTextButton(stringResource(UiR.string.action_cancel), { settingPasscode = false }) },
        )
    }
}

@Composable
private fun InfoRow(label: String, value: String, divider: Boolean = true) {
    NpListRow(title = label, trailing = { Text(value, style = NpType.Mono, color = NpColors.InkSecondary) }, divider = divider)
}

@Composable
private fun BusinessMode.title() = stringResource(
    when (this) {
        BusinessMode.QUICK_SALE -> R.string.mode_quick_sale
        BusinessMode.RETAIL -> R.string.mode_retail
        BusinessMode.CAFE_RESTAURANT -> R.string.mode_cafe
        BusinessMode.SERVICES -> R.string.mode_services
    },
)

@Composable
private fun BusinessMode.description() = stringResource(
    when (this) {
        BusinessMode.QUICK_SALE -> R.string.mode_quick_sale_desc
        BusinessMode.RETAIL -> R.string.mode_retail_desc
        BusinessMode.CAFE_RESTAURANT -> R.string.mode_cafe_desc
        BusinessMode.SERVICES -> R.string.mode_services_desc
    },
)

@Composable
private fun IntegrityFinding.Category.label() = stringResource(
    when (this) {
        IntegrityFinding.Category.ROOT -> R.string.finding_ROOT
        IntegrityFinding.Category.BOOTLOADER -> R.string.finding_BOOTLOADER
        IntegrityFinding.Category.DEBUGGER -> R.string.finding_DEBUGGER
        IntegrityFinding.Category.EMULATOR -> R.string.finding_EMULATOR
    },
)

@Composable
private fun HealthCard(h: HealthUi, modifier: Modifier) {
    NpCard(modifier, padding = 0.dp) {
        HealthRow(
            stringResource(R.string.health_nfc), h.nfcLevel,
            when (h.nfc) {
                ReaderAvailability.READY -> stringResource(R.string.health_nfc_ready)
                ReaderAvailability.NFC_DISABLED -> stringResource(R.string.health_nfc_off)
                ReaderAvailability.NFC_UNSUPPORTED -> stringResource(R.string.health_nfc_none)
                ReaderAvailability.SIMULATED_ONLY -> stringResource(R.string.health_nfc_sim)
                null -> null
            },
        )
        HorizontalHairline()
        val categories = h.findingCategories.map { it.label() }.joinToString(", ")
        HealthRow(
            stringResource(R.string.health_integrity), h.integrityLevel,
            when (h.integrity?.verdict) {
                IntegrityReport.Verdict.ALLOW -> stringResource(R.string.health_integrity_ok)
                IntegrityReport.Verdict.WARN -> stringResource(R.string.health_integrity_warn, localDigits(h.findingCategories.size.toString()), categories)
                IntegrityReport.Verdict.BLOCK -> stringResource(R.string.health_integrity_block, categories)
                null -> null
            },
        )
        HorizontalHairline()
        HealthRow(
            stringResource(R.string.health_acquirer), h.acquirerLevel,
            when (val a = h.acquirer) {
                AcquirerStatus.Checking -> stringResource(R.string.health_acquirer_checking)
                AcquirerStatus.Connected -> stringResource(R.string.health_acquirer_ok)
                is AcquirerStatus.Failed -> a.error.text()
            },
        )
        HorizontalHairline()
        HealthRow(
            stringResource(R.string.health_kernel), if (h.kernelCertified) HealthLevel.OK else HealthLevel.WARN,
            stringResource(if (h.kernelCertified) R.string.health_kernel_certified else R.string.health_kernel_sandbox, h.kernelName),
        )
    }
}

@Composable
private fun HealthRow(title: String, level: HealthLevel, detail: String?) {
    Row(Modifier.fillMaxWidth().padding(horizontal = NpSpacing.md, vertical = NpSpacing.sm), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(NpSpacing.sm)) {
        Box(Modifier.size(24.dp), contentAlignment = Alignment.Center) {
            when (level) {
                HealthLevel.CHECKING -> CircularProgressIndicator(Modifier.size(18.dp), strokeWidth = 2.dp, color = NpColors.InkSecondary)
                HealthLevel.OK -> Icon(Icons.Filled.CheckCircle, null, tint = NpColors.Emerald)
                HealthLevel.WARN -> Icon(Icons.Filled.Warning, null, tint = NpColors.Amber)
                HealthLevel.BAD -> Icon(Icons.Filled.Error, null, tint = NpColors.Crimson)
            }
        }
        Column(Modifier.weight(1f)) {
            Text(title, style = NpType.BodyStrong)
            if (detail != null) Text(detail, style = NpType.BodySmall, color = NpColors.InkSecondary)
        }
    }
}

internal val previewConfig = TerminalConfig(
    terminalId = "t1", tid = "NP000101", status = TerminalStatus.ACTIVE, batchNumber = 12, attestationStatus = AttestationStatus.PASS,
    merchant = MerchantInfo("m1", "NP0000000000001", "Dhaka Fresh Mart", "Dhaka", "5411", 500_000),
    currency = CurrencyInfo("BDT", "050", "৳"), qrTtlSeconds = 300,
)

@NpPreviews
@Composable
private fun MorePreview() = NorthPayTheme {
    MoreScreen(
        MoreUiState(
            settings = AppSettings(staffLockEnabled = true),
            config = previewConfig,
            versionName = "0.3.0",
            sandbox = true,
            devTools = true,
            health = HealthUi(
                nfc = ReaderAvailability.READY,
                integrity = IntegrityReport(setOf(IntegrityFinding.DEBUGGER_ATTACHED), emptySet()),
                acquirer = AcquirerStatus.Failed(UiError.Network),
                kernelName = "NorthPay Mock EMV",
            ),
        ),
        onEvent = {}, onLanguage = {},
    )
}
