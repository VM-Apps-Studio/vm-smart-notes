package com.vmappsstudio.vmsmartnotes

import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin

@CapacitorPlugin(name = "AppUpdate")
class AppUpdatePlugin : Plugin() {

    @PluginMethod
    fun getCurrentVersion(call: PluginCall) {
        val currentActivity = activity
        if (currentActivity == null) {
            call.reject("Activity unavailable")
            return
        }
        val info = AppUpdateChecker.getCurrentVersion(currentActivity)
        val ret = JSObject().apply {
            put("versionCode", info.versionCode)
            put("versionName", info.versionName)
        }
        call.resolve(ret)
    }

    @PluginMethod
    fun checkForUpdates(call: PluginCall) {
        val currentActivity = activity
        if (currentActivity == null) {
            call.reject("Activity unavailable")
            return
        }
        AppUpdateChecker.checkForUpdates(
            activity = currentActivity,
            onResult = { result ->
                val ret = JSObject().apply {
                    put("updateAvailable", result.updateAvailable)
                    put("currentVersionCode", result.currentVersionCode)
                    put("currentVersionName", result.currentVersionName)
                    put("latestVersionCode", result.latestVersionCode)
                    put("latestVersionName", result.latestVersionName)
                    put("apkUrl", result.apkUrl)
                    put("releaseNotes", result.releaseNotes)
                }
                call.resolve(ret)
            },
            onError = { err ->
                call.reject(err)
            },
        )
    }

    @PluginMethod
    fun downloadAndInstall(call: PluginCall) {
        val currentActivity = activity
        if (currentActivity == null) {
            call.reject("Activity unavailable")
            return
        }
        val apkUrl = call.getString("apkUrl", "") ?: ""
        val versionName = call.getString("versionName", "latest") ?: "latest"

        AppUpdateChecker.downloadAndInstall(
            activity = currentActivity,
            apkUrl = apkUrl,
            versionName = versionName,
            onComplete = {
                val ret = JSObject().apply {
                    put("status", "installer_launched")
                }
                call.resolve(ret)
            },
            onPermissionRequired = {
                val ret = JSObject().apply {
                    put("status", "permission_required")
                }
                call.resolve(ret)
            },
            onError = { err ->
                call.reject(err)
            },
        )
    }
}
