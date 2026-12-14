package com.northpay.core.model

import kotlinx.serialization.Serializable

/* Mirrors packages/shared-types/src/enums.ts. Names are identical so they cross the API unchanged. */

@Serializable enum class TerminalStatus { PENDING_ACTIVATION, ACTIVE, SUSPENDED, KILLED }
@Serializable enum class AttestationStatus { UNKNOWN, PASS, FAIL }
@Serializable enum class TxnState { INITIATED, AUTHORIZED, CAPTURED, VOIDED, REFUNDED, FAILED }
@Serializable enum class TxnType { SALE, REFUND }
@Serializable enum class PaymentRail { CONTACTLESS, BANGLA_QR, CASH }
@Serializable enum class PaymentMethod { NFC_CARD, NFC_WALLET, BANGLA_QR, CASH, PAYMENT_LINK }
/** Network the authorisation was routed over (by AID / BIN); a wallet keeps its card's network. */
@Serializable enum class SwitchRail { VISA_NET, MASTERCARD_BANKNET, UNIONPAY_NET, NPSB, CASH_LOCAL }
@Serializable enum class CardScheme { VISA, MASTERCARD, UNIONPAY, TAKAPAY, AMEX, UNKNOWN }
@Serializable enum class WalletType { GOOGLE_PAY, APPLE_PAY, SAMSUNG_PAY }
@Serializable enum class CvmMethod { NO_CVM, ONLINE_PIN, CDCVM, SIGNATURE }
@Serializable enum class MfsProvider { BKASH, NAGAD, ROCKET, UPAY, TAP }
@Serializable enum class MerchantStatus { PENDING, INFO_REQUESTED, APPROVED, SUSPENDED, REJECTED }
@Serializable enum class ReceiptChannel { SMS, WHATSAPP, EMAIL }

@Serializable
enum class SettlementCycle { IMMEDIATE, T_PLUS_1, NONE }
