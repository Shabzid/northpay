# PCI MPoC integration guide

This guide is for the engineer who plugs a certified SoftPOS SDK into NorthPay so that real cards can be accepted. It covers:

- where the SDK goes;
- the code to write;
- what the backend needs;
- what to test before going live.

**PCI MPoC** is the PCI Security Standards Council's standard for accepting cards on a commercial phone. NorthPay itself is not a certified kernel. The repository ships a sandbox kernel that is safe for development and demos. Live card acceptance requires an MPoC-certified SDK from your acquiring bank or a SoftPOS vendor, covering the schemes you will accept: Visa, Mastercard, UnionPay and TakaPay.

## 1. What the SDK owns, and what NorthPay owns

```mermaid
flowchart LR
    subgraph SDK["Certified MPoC SDK (vendor)"]
        RF[NFC reader / RF protocol]
        KER[EMV kernels<br/>Visa C-3 · Mastercard C-2<br/>UnionPay C-7 · TakaPay]
        PIN[PIN-on-Glass<br/>PIN encryption]
        ATT[SDK runtime attestation<br/>+ monitoring backend]
    end
    subgraph NP["NorthPay app"]
        BR[MpocSdkBridge<br/>your adapter]
        AD[MpocSdkKernelAdapter]
        NSM[NfcSessionManager<br/>timeout, retries, cooldown]
        UI[Tap / PIN / result screens]
    end
    RF --> KER --> BR
    PIN --> BR
    BR --> AD --> NSM --> UI
```

| Concern | Owned by | Notes |
|---|---|---|
| Reading the card (PPSE, GPO, READ RECORD, ODA) | SDK | NorthPay never sends card APDUs in production. |
| ARQC generation, unpredictable number | SDK | Returned as hex so the backend can block replays. |
| PIN entry and PIN block encryption | SDK | NorthPay only receives ciphertext (`PinResult.Captured.encryptedPinData`). |
| SDK tamper detection, attestation, monitoring | SDK + vendor backend | In addition to NorthPay's own `DeviceIntegrityGuard` and Play Integrity. |
| Amount, CVM limit, MCC, TID | NorthPay | Passed in `KernelTransactionRequest`. |
| Tap timeout (30 s), "Try again", cooldown, cancel | NorthPay | `NfcSessionManager`, independent of the SDK. |
| Online authorisation, risk, clearing, settlement | NorthPay backend + acquirer host | The encrypted blob is forwarded unopened to the acquirer. |

## 2. The single swap point

Everything above the kernel talks to one interface, `SoftPosKernelAdapter` (`android-app/core/nfc/src/main/kotlin/com/northpay/core/nfc/kernel/SoftPosKernelAdapter.kt`):

```kotlin
interface SoftPosKernelAdapter {
    val descriptor: KernelDescriptor            // id, vendor, version, certified, supportedSchemes
    fun availability(): ReaderAvailability      // READY, NFC_DISABLED, NFC_UNSUPPORTED, SIMULATED_ONLY
    suspend fun readCard(request: KernelTransactionRequest, onEvent: (KernelEvent) -> Unit): KernelOutcome
    suspend fun completeOnlinePin(card: KernelCardResult, pin: PinResult.Captured): KernelCardResult
}
```

There are two implementations:

| Class | Used in | Can read live cards? |
|---|---|---|
| `MockEmvNfcAdapter` (`core/nfc/sandbox`) | Debug builds (`BuildConfig.SANDBOX = true`) | No. It sends only SELECT commands to a real card, and the Dev Bar simulates taps. |
| `MpocSdkKernelAdapter` (`core/nfc/certified`) | Release builds | Yes, once wrapped around a real `MpocSdkBridge`. |

The app chooses between them in `app/src/main/kotlin/com/northpay/softpos/di/AppModule.kt`:

```kotlin
@Provides @Singleton
fun kernel(reader: ReaderModeTagSource, taps: SimulatedTapSource): SoftPosKernelAdapter {
    val kernel = if (BuildConfig.SANDBOX) MockEmvNfcAdapter(reader, taps) else MpocSdkKernelAdapter(NotIntegratedMpocSdk())
    return KernelPolicy.requireAllowed(kernel, releaseBuild = !BuildConfig.DEBUG)
}
```

Two safety nets stop a release build from taking payments without certification:

- `KernelPolicy.requireAllowed` throws if a release build gets a kernel whose `descriptor.certified` is false. The sandbox kernel can never run in production.
- `NotIntegratedMpocSdk` is bound until a vendor SDK is integrated. It cannot read a card, so a release build fails closed instead of falling back to the sandbox.

## 3. Integration steps

### Step 1: add the vendor SDK

Put the vendor's AAR or Maven coordinates in a new module, for example `core/nfc-vendor`, so the vendor dependency doesn't leak into the rest of the app. Add the SDK's ProGuard / R8 rules to `app/proguard-rules.pro`. Most MPoC SDKs require obfuscation to remain certified.

### Step 2: implement `MpocSdkBridge`

`MpocSdkBridge` lives in `core/nfc/certified/MpocSdkBridge.kt`. Map the SDK's API to these five members:

```kotlin
class VendorXMpocSdk(private val sdk: VendorXSdk) : MpocSdkBridge {
    override val vendor = "vendor-x"
    override val sdkVersion = sdk.version
    override val schemes = setOf(CardScheme.VISA, CardScheme.MASTERCARD, CardScheme.UNIONPAY, CardScheme.TAKAPAY)

    override fun isReady() = when (sdk.readerState()) {
        VendorReaderState.READY -> ReaderAvailability.READY
        VendorReaderState.NFC_OFF -> ReaderAvailability.NFC_DISABLED
        else -> ReaderAvailability.NFC_UNSUPPORTED
    }

    override suspend fun transact(request: KernelTransactionRequest, onEvent: (KernelEvent) -> Unit): MpocSdkBridge.SdkOutcome {
        val result = sdk.startContactless(
            amountMinor = request.amount.value,      // poisha
            currency = request.currencyNumeric,      // "050" BDT
            cvmRequiredLimitMinor = request.cvmLimit.value,
            mcc = request.merchantCategoryCode,
            terminalId = request.terminalId,
            listener = { e -> onEvent(e.toKernelEvent()) },
        )
        return result.toSdkOutcome()               // see the mapping table below
    }

    override suspend fun captureOnlinePin(card: KernelCardResult): PinResult = sdk.requestOnlinePin().toPinResult()
    override suspend fun attachPin(card: KernelCardResult, pin: PinResult.Captured) =
        card.copy(cvm = CvmMethod.ONLINE_PIN, encryptedEmvBlob = sdk.rebuildOnlinePayload(pin.encryptedPinData))
}
```

Map the SDK's result to `KernelCardResult` (`core/model`). The backend validates every field and rejects anything else:

| `KernelCardResult` field | Source | Rule |
|---|---|---|
| `scheme` | Selected AID | `VISA`, `MASTERCARD`, `UNIONPAY`, `TAKAPAY` |
| `walletType` | SDK's wallet / token indicator (form factor 9F6E, token requestor ID) | `APPLE_PAY`, `GOOGLE_PAY`, `SAMSUNG_PAY`, or null for a physical card |
| `maskedPan` | SDK's masked PAN | First 6 + last 4 only, e.g. `476173******0119`. Never the full PAN. |
| `panToken` | SDK / acquirer token (network token reference) | 16–128 chars, irreversible |
| `aid` | Selected AID (4F) | Hex |
| `applicationLabel` | 50 | ≤ 16 chars |
| `tvr` | 95 | 10 hex chars |
| `cvm` | CVM result | `NO_CVM`, `ONLINE_PIN`, `CDCVM`, `SIGNATURE` |
| `encryptedEmvBlob` | SDK's encrypted online payload (DE 55) | Opaque; NorthPay forwards it unopened |
| `arqc` | 9F26 | 16 hex chars |
| `unpredictableNumber` | 9F37 | 8 hex chars |

Map the outcomes as follows:

| SDK outcome | NorthPay |
|---|---|
| Online request, no PIN | `SdkOutcome.Approved(card, pinRequired = false)` |
| Online request, online PIN required | `SdkOutcome.Approved(card, pinRequired = true)` (the app shows PIN-on-Glass) |
| Wallet with CDCVM | `Approved(card.copy(cvm = CDCVM), pinRequired = false)` |
| Card removed too early / collision / RF error | `Other(KernelOutcome.TryAgain(…))` |
| No supported application / not a payment card | `Other(KernelOutcome.EndApplication(…))` |
| Offline decline | `Other(KernelOutcome.Declined(reason))` |

**Never** log, persist, put in a crash report or copy into a `KernelCardResult` any of these: the full PAN, Track 2, expiry date, cardholder name, CVV / CVC or a clear PIN. `CardDataGuard` (`core/common/pci`) and `SecureLog` scrub card-number patterns as a last line of defence. They are not a substitute for not reading the data.

### Step 3: bind it

```kotlin
val kernel = if (BuildConfig.SANDBOX) MockEmvNfcAdapter(reader, taps) else MpocSdkKernelAdapter(VendorXMpocSdk(vendorSdk))
```

Keep `KernelPolicy.requireAllowed`. Do not set `certified = true` on anything other than the vendor adapter.

### Step 4: PIN-on-Glass

`SoftPosKernelAdapter.pinEntry` says who draws the PIN keypad:

| `pinEntry` | Kernel | What the app does when a PIN is needed |
|---|---|---|
| `APP_SANDBOX_PAD` | `MockEmvNfcAdapter` (default) | Shows its own randomised 3×4 pad (`SandboxPinPad`), wipes the digits and passes a random reference. Sandbox only. |
| `KERNEL` | `MpocSdkKernelAdapter` | Shows no keypad. It calls `captureOnlinePin`, which runs **the SDK's certified PIN screen** through `MpocSdkBridge.captureOnlinePin`. It receives only ciphertext, then calls `completeOnlinePin` to attach it. |

`KernelPolicy` refuses a release build whose kernel is not `KERNEL`, so the in-app pad can never take a live PIN (covered by `KernelPolicyTest`). `MpocSdkKernelAdapter` already sets `KERNEL`, so you only implement `captureOnlinePin` and `attachPin` in your bridge.

The app's surrounding controls stay on in production: `FLAG_SECURE` and overlay protection (`filterTouchesWhenObscured`).

### Step 5: backend

The phone sends exactly the same request in sandbox and production, so no app changes are needed. On the server:

1. **Acquirer adapter.** Implement `AcquirerSwitchAdapter` (`backend/src/acquirer/types.ts`) for your acquiring bank's host, either ISO 8583 over TCP or REST. The ISO 8583 field mapping is in `acquirer/iso8583.ts` and unit-tested. It deliberately never produces DE 2 (PAN), 14 (expiry), 35 (Track 2), 45 (Track 1) or 52 (PIN block). The acquirer's HSM decrypts the SDK's encrypted payload and fills those in downstream. Register the adapter in `src/container.ts` and add its name to `ACQUIRER_ADAPTER` in `src/config.ts`.
2. **Play Integrity.** Set `INTEGRITY_VERIFIER=google`, `ANDROID_PACKAGE_NAME`, `ANDROID_CERT_DIGESTS` (your release signing cert) and, if your risk policy needs it, `REQUIRE_STRONG_INTEGRITY=true`.
3. **Turn off the sandbox.** Set `SANDBOX_MODE=false` and remove `SANDBOX_FIXED_OTP`; the server refuses to start in production with it set. `/v1/sandbox/*` routes are then not registered.
4. **Keys.** Move `JWT_SECRET`, `PAN_TOKEN_HMAC_KEY`, `FIELD_ENCRYPTION_KEY` and `RECEIPT_SIGNING_KEY` to a KMS or HSM.
5. **Bangla QR.** Set `BANGLA_QR_ACQUIRER_ID` and confirm the NPSB GUID and template tag with your sponsor bank.

### Step 6: app release configuration

In `android-app/app/build.gradle.kts` (release build type):

- `API_BASE_URL`: your production API host.
- `TLS_PINS`: at least two SHA-256 SPKI pins per host, the live key plus an offline backup. `TlsPinningConfig` refuses fewer.
- `PLAY_INTEGRITY_CLOUD_PROJECT`: your Google Cloud project number.

## 4. Verification checklist

Run these with test cards from each scheme's certification kit on the vendor's test host before asking for a production key:

- [ ] Each scheme approves under the CVM limit: Visa, Mastercard, UnionPay, TakaPay.
- [ ] Above ৳5,000, a physical card asks for PIN-on-Glass; without a PIN the backend declines with 55.
- [ ] Apple Pay, Google Pay and Samsung Pay above ৳5,000 are approved with CDCVM and no PIN prompt. `walletType` shows in the portal receipt.
- [ ] TakaPay routes to NPSB with the domestic fee profile.
- [ ] Removing the card early gives "Try again". No card within 30 s times out and turns the reader off.
- [ ] Cancelling mid-tap leaves the reader off: no second tap is accepted.
- [ ] The same card twice within the cooldown is blocked. A replayed ARQC gets 409 `REPLAY_DETECTED`.
- [ ] Switch timeout (91) causes an automatic reversal, and the sale shows FAILED.
- [ ] Void before clearing reverses at the host. A refund after clearing goes through the refund message.
- [ ] Logs, crash reports, analytics and backups contain no full PAN, Track 2, expiry, CVV or PIN. Search them with the PCI regexes in `packages/shared-types/src/pci.ts`.
- [ ] A rooted, debuggable or emulator device is blocked. A killed terminal is rejected on its next request.
- [ ] A release build with `NotIntegratedMpocSdk` or the mock kernel refuses to start the tap flow.
- [ ] Run `pnpm test` (backend) and `./gradlew testDebugUnitTest` (Android) after integration.

## 5. Sandbox reference (what the mock does)

`MockEmvNfcAdapter` lets you exercise every flow without a certified SDK:

- **Dev Bar taps:** in a debug build the tap screen shows buttons for each test card and wallet (`core/nfc/sandbox/TestCards.kt`). It also has **Require PIN**, **Decline** (51) and **Read Error** buttons.
- **Real NFC, sandbox only:** with a real card the mock sends only SELECT PPSE / SELECT AID to find the scheme and AID. It never reads records, so no PAN is ever read.
- **Backend:** the sandbox acquirer answers by amount (the last two poisha digits: `.05`, `.51`, `.54`, `.55`, `.91`, `.96`) and by spec test triggers. It returns a decision in well under 2 seconds.

Run `pnpm --filter @northpay/backend simulate` to watch the backend accept the exact payload a certified SDK would produce, for every scheme and wallet.
