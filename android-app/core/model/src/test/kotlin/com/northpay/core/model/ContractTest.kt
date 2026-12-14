package com.northpay.core.model

import com.northpay.core.common.pci.CardDataGuard
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.JsonArray
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFailsWith
import kotlin.test.assertFalse
import kotlin.test.assertNull

class ContractTest {
    private val card = KernelCardResult(
        scheme = CardScheme.VISA, maskedPan = "476173******0119", panToken = "sbx_0123456789abcdef0123",
        aid = "A0000000031010", applicationLabel = "VISA CREDIT", tvr = "0000000000", cvm = CvmMethod.NO_CVM,
        encryptedEmvBlob = "sandbox.blob",
    )

    private fun keys(e: JsonElement): List<String> = when (e) {
        is JsonObject -> e.keys.toList() + e.values.flatMap(::keys)
        is JsonArray -> e.flatMap(::keys)
        else -> emptyList()
    }

    @Test fun `contactless sale serialises with backend field names and no card data`() {
        val json = NorthPayJson.encodeToJsonElement(
            CreateSaleRequest.serializer(),
            CreateSaleRequest(PaymentRail.CONTACTLESS, 150_000, "np_abcdefghijklmnop", card),
        ).jsonObject
        assertEquals("CONTACTLESS", json["rail"]!!.jsonPrimitive.content)
        assertEquals(setOf("rail", "amountPoisha", "idempotencyKey", "card"), json.keys)
        assertNull(json["card"]!!.jsonObject["walletType"], "nulls are omitted: the backend objects are strict")
        assertFalse(keys(json).any(CardDataGuard::isForbiddenField))
        assertFalse(CardDataGuard.containsSensitiveCardData(json.toString()))
    }

    @Test fun `QR sale has no card and card rail requires one`() {
        val json = NorthPayJson.encodeToString(CreateSaleRequest.serializer(), CreateSaleRequest(PaymentRail.BANGLA_QR, 250_000, "np_abcdefghijklmnop"))
        assertEquals("""{"rail":"BANGLA_QR","amountPoisha":250000,"idempotencyKey":"np_abcdefghijklmnop"}""", json)
        assertFailsWith<IllegalArgumentException> { CreateSaleRequest(PaymentRail.CONTACTLESS, 1, "np_abcdefghijklmnop") }
    }

    @Test fun `MFS settlement account omits bank fields`() {
        val json = NorthPayJson.encodeToString(SettlementAccountInput.serializer(), SettlementAccountInput.mfs(MfsProvider.BKASH, "Rahim", "01711000001"))
        assertEquals("""{"type":"MFS","accountName":"Rahim","mfsProvider":"BKASH","walletNumber":"01711000001"}""", json)
    }

    @Test fun `parses a backend transaction and tolerates unknown fields`() {
        val t = NorthPayJson.decodeFromString(
            TransactionDto.serializer(),
            """{"id":"6c1b0f9e-1111-4c1e-9f00-000000000001","type":"SALE","rail":"CONTACTLESS","state":"CAPTURED",
               "merchantId":"m","terminalId":"t","idempotencyKey":"k","amountPoisha":150000,"refundedAmountPoisha":20000,
               "maskedPan":"476173******0119","rrn":"634812000001","authCode":"A1B2C3","initiatedAt":"2026-12-14T05:00:00.000Z",
               "settlementCycle":"T_PLUS_1","somethingNew":true}""",
        )
        assertEquals(130_000, t.refundablePoisha)
        assertEquals(true, t.isFinal)
    }

    @Test fun `cryptogram fields are hex only and never look like card data`() {
        val c = card.copy(arqc = "1A2B3C4D5E6F7081", unpredictableNumber = "9A8B7C6D")
        val json = NorthPayJson.encodeToJsonElement(KernelCardResult.serializer(), c).jsonObject
        assertEquals("1A2B3C4D5E6F7081", json["arqc"]!!.jsonPrimitive.content)
        assertFalse(keys(json).any(CardDataGuard::isForbiddenField))
        assertFalse(CardDataGuard.containsSensitiveCardData(json.toString()))
    }

    @Test fun `cash sale and TSI contracts`() {
        assertEquals(
            """{"amountPoisha":45000,"idempotencyKey":"cash_abcdefghijklmnop","tenderedPoisha":50000}""",
            NorthPayJson.encodeToString(CashSaleRequest.serializer(), CashSaleRequest(45_000, "cash_abcdefghijklmnop", 50_000)),
        )
        val tsi = NorthPayJson.decodeFromString(TsiResponse.serializer(), """{"transactionId":"x","status":"PAID","state":"CAPTURED","payerInstitution":"bKash","qrIncentiveEligible":true}""")
        assertEquals("PAID", tsi.status)
    }

    @Test fun `parses the error envelope`() {
        val e = NorthPayJson.decodeFromString(ApiErrorEnvelope.serializer(), """{"error":{"code":"TERMINAL_KILLED","message":"disabled"}}""")
        assertEquals("TERMINAL_KILLED", e.error.code)
    }
}
