package com.northpay.core.common.time

import java.time.Instant
import java.time.ZoneId
import java.time.format.DateTimeFormatter

/** Business dates and receipt timestamps are always Asia/Dhaka (UTC+6), whatever the device zone. */
object DhakaTime {
    val ZONE: ZoneId = ZoneId.of("Asia/Dhaka")
    private val DISPLAY = DateTimeFormatter.ofPattern("dd MMM yyyy, hh:mm a").withZone(ZONE)
    private val TIME = DateTimeFormatter.ofPattern("hh:mm a").withZone(ZONE)
    private val DATE = DateTimeFormatter.ISO_LOCAL_DATE.withZone(ZONE)

    fun display(instant: Instant): String = DISPLAY.format(instant)
    fun time(instant: Instant): String = TIME.format(instant)
    fun businessDate(instant: Instant): String = DATE.format(instant)
    fun parse(iso: String): Instant = Instant.parse(iso)
}
