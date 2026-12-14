package com.northpay.core.model

import kotlinx.serialization.Serializable

/**
 * Settlement account (backend discriminated union on `type`). Bank fields are set for BANK, wallet
 * fields for MFS; nulls are omitted on the wire.
 */
@Serializable
data class SettlementAccountInput(
    val type: String,
    val accountName: String,
    val bankName: String? = null,
    val branchName: String? = null,
    val routingNumber: String? = null,
    val accountNumber: String? = null,
    val mfsProvider: MfsProvider? = null,
    val walletNumber: String? = null,
) {
    companion object {
        fun bank(bankName: String, branchName: String, routingNumber: String, accountName: String, accountNumber: String) =
            SettlementAccountInput("BANK", accountName, bankName, branchName, routingNumber, accountNumber)

        fun mfs(provider: MfsProvider, accountName: String, walletNumber: String) =
            SettlementAccountInput("MFS", accountName, mfsProvider = provider, walletNumber = walletNumber)
    }
}

/** `POST /v1/onboarding/merchants`: merchant eKYC submission. */
@Serializable
data class MerchantRegistrationRequest(
    val legalName: String,
    val tradeName: String,
    val tradeLicenseNo: String,
    val tinNo: String,
    val binNo: String? = null,
    val ownerName: String,
    val ownerNid: String,
    val mobile: String,
    val email: String? = null,
    val mcc: String,
    val addressLine: String,
    val city: String,
    val district: String,
    val postalCode: String? = null,
    val settlementAccount: SettlementAccountInput,
    val password: String,
)

@Serializable
data class MerchantRegistrationResponse(val id: String, val mid: String, val status: MerchantStatus, val tradeName: String)
