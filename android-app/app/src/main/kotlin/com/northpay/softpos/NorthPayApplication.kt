package com.northpay.softpos

import android.app.Application
import com.northpay.softpos.sync.BackOfficeSync
import dagger.hilt.android.HiltAndroidApp
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import javax.inject.Inject

@HiltAndroidApp
class NorthPayApplication : Application() {
    @Inject lateinit var sync: BackOfficeSync

    /** Process-lifetime scope for background sync; work is idempotent, so being killed mid-run is safe. */
    private val appScope = CoroutineScope(SupervisorJob() + Dispatchers.IO)

    override fun onCreate() {
        super.onCreate()
        sync.start(appScope)
    }
}
