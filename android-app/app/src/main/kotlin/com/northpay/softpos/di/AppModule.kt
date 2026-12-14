package com.northpay.softpos.di

import android.content.Context
import android.os.Build
import com.northpay.core.common.AppInfo
import com.northpay.core.data.CashLedger
import com.northpay.core.data.CatalogRepository
import com.northpay.core.data.SaleRepository
import com.northpay.core.data.SettingsRepository
import com.northpay.core.network.HttpClientFactory
import com.northpay.core.network.NorthPayApi
import com.northpay.core.network.PaymentGateway
import com.northpay.core.network.Payments
import com.northpay.core.network.TerminalCredentials
import com.northpay.core.nfc.certified.MpocSdkKernelAdapter
import com.northpay.core.nfc.certified.NotIntegratedMpocSdk
import com.northpay.core.nfc.kernel.KernelPolicy
import com.northpay.core.nfc.kernel.SoftPosKernelAdapter
import com.northpay.core.nfc.reader.ReaderModeTagSource
import com.northpay.core.nfc.sandbox.MockEmvNfcAdapter
import com.northpay.core.nfc.sandbox.SimulatedTapSource
import com.northpay.core.nfc.session.NfcSessionManager
import com.northpay.core.security.crypto.KeystoreAead
import com.northpay.core.security.crypto.SecureTokenStore
import com.northpay.core.security.crypto.SharedPreferencesBackend
import com.northpay.core.security.integrity.AndroidSystemProbe
import com.northpay.core.security.integrity.DeviceIntegrityGuard
import com.northpay.core.security.integrity.GooglePlayIntegrityProvider
import com.northpay.core.security.integrity.IntegrityChecks
import com.northpay.core.security.integrity.IntegrityPolicy
import com.northpay.core.security.integrity.PlayIntegrityProvider
import com.northpay.core.security.integrity.SandboxPlayIntegrityProvider
import com.northpay.core.security.signing.DeviceSigner
import com.northpay.core.security.signing.KeystoreDeviceSigner
import com.northpay.core.security.signing.RequestSigning
import com.northpay.core.security.tls.TlsPinningConfig
import com.northpay.feature.pos.AndroidPaymentFeedback
import com.northpay.feature.pos.PaymentFeedback
import com.northpay.softpos.BuildConfig
import dagger.Module
import dagger.Provides
import dagger.hilt.InstallIn
import dagger.hilt.android.qualifiers.ApplicationContext
import dagger.hilt.components.SingletonComponent
import java.io.File
import javax.inject.Singleton

/**
 * Wires the app. The kernel choice is the important one: debug (sandbox) builds get the
 * [MockEmvNfcAdapter]; release builds get the certified MPoC SDK adapter, and [KernelPolicy]
 * refuses to start a release build with an uncertified kernel.
 */
@Module
@InstallIn(SingletonComponent::class)
object AppModule {
    @Provides @Singleton
    fun appInfo(@ApplicationContext ctx: Context): AppInfo = AppInfo(
        packageName = ctx.packageName,
        versionName = BuildConfig.VERSION_NAME,
        deviceModel = "${Build.MANUFACTURER} ${Build.MODEL}",
        osVersion = "Android ${Build.VERSION.RELEASE}",
        sandbox = BuildConfig.SANDBOX,
        devTools = BuildConfig.DEBUG && BuildConfig.SANDBOX,
    )

    // ── security ──
    @Provides @Singleton
    fun secureStore(@ApplicationContext ctx: Context) = SecureTokenStore(SharedPreferencesBackend(ctx, "np_terminal"), KeystoreAead("np_terminal_aead"))

    @Provides @Singleton
    fun credentials(store: SecureTokenStore) = TerminalCredentials(store)

    @Provides @Singleton
    fun deviceSigner(): DeviceSigner = KeystoreDeviceSigner()

    @Provides @Singleton
    fun playIntegrity(@ApplicationContext ctx: Context, app: AppInfo): PlayIntegrityProvider =
        if (BuildConfig.SANDBOX) SandboxPlayIntegrityProvider(app.packageName) else GooglePlayIntegrityProvider(ctx, BuildConfig.PLAY_INTEGRITY_CLOUD_PROJECT)

    @Provides @Singleton
    fun integrityGuard(@ApplicationContext ctx: Context, provider: PlayIntegrityProvider) = DeviceIntegrityGuard(
        IntegrityChecks(AndroidSystemProbe(ctx)),
        if (BuildConfig.SANDBOX) IntegrityPolicy.SANDBOX else IntegrityPolicy.PRODUCTION,
        provider,
    )

    // ── network ──
    @Provides @Singleton
    fun api(signer: DeviceSigner, credentials: TerminalCredentials): NorthPayApi {
        val pins = if (BuildConfig.TLS_PINS.isBlank()) TlsPinningConfig.DISABLED else TlsPinningConfig.parse(BuildConfig.TLS_PINS)
        return NorthPayApi(BuildConfig.API_BASE_URL, HttpClientFactory.create(RequestSigning(signer), { credentials.token }, pins))
    }

    @Provides @Singleton
    fun payments(api: NorthPayApi): Payments = PaymentGateway(api)

    // ── card reading ──
    @Provides @Singleton
    fun simulatedTaps() = SimulatedTapSource()

    @Provides @Singleton
    fun readerMode(@ApplicationContext ctx: Context) = ReaderModeTagSource(ctx)

    @Provides @Singleton
    fun kernel(reader: ReaderModeTagSource, taps: SimulatedTapSource): SoftPosKernelAdapter {
        val kernel = if (BuildConfig.SANDBOX) MockEmvNfcAdapter(reader, taps) else MpocSdkKernelAdapter(NotIntegratedMpocSdk())
        return KernelPolicy.requireAllowed(kernel, releaseBuild = !BuildConfig.DEBUG)
    }

    @Provides @Singleton
    fun nfcSession(kernel: SoftPosKernelAdapter) = NfcSessionManager(kernel)

    @Provides @Singleton
    fun feedback(@ApplicationContext ctx: Context): PaymentFeedback = AndroidPaymentFeedback(ctx)

    // ── merchant data ──
    @Provides @Singleton
    fun sale() = SaleRepository()

    @Provides @Singleton
    fun catalog(@ApplicationContext ctx: Context) = CatalogRepository(File(ctx.filesDir, "catalog.json"))

    @Provides @Singleton
    fun cash(@ApplicationContext ctx: Context) = CashLedger(File(ctx.filesDir, "cash_sales.json"))

    @Provides @Singleton
    fun settings(@ApplicationContext ctx: Context) = SettingsRepository(ctx.getSharedPreferences("np_settings", Context.MODE_PRIVATE))
}
