package com.northpay.core.common.money

/** The two languages the terminal supports, toggleable in-app. */
enum class AppLanguage(val tag: String) {
    EN("en"),
    BN("bn");

    companion object {
        fun fromTag(tag: String?): AppLanguage = entries.firstOrNull { tag?.startsWith(it.tag) == true } ?: EN
    }
}
