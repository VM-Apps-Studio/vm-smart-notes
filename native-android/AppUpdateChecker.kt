package com.vmappsstudio.vmsmartnotes

import android.app.Activity
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.os.Environment
import android.os.Handler
import android.os.Looper
import android.provider.Settings
import androidx.core.content.FileProvider
import org.json.JSONObject
import java.io.BufferedInputStream
import java.io.File
import java.io.FileOutputStream
import java.net.HttpURLConnection
import java.net.URL
import java.util.concurrent.Executors

/**
 * VM Apps Studio Hybrid In-App Auto-Update Checker.
 * Runs ONLY when the user explicitly taps "Check for Updates".
 * No automatic background checks on app startup.
 */
object AppUpdateChecker {

    const val APP_KEY = "vm-smart-notes"
    const val DEFAULT_VERSION_NAME = "1.1.0"
    const val RELEASES_REPO = "VM-Apps-Studio/vm-app-releases"
    const val MANIFEST_URL =
        "https://raw.githubusercontent.com/VM-Apps-Studio/vm-app-releases/main/versions.json"

    private val executor = Executors.newSingleThreadExecutor()
    private val mainHandler = Handler(Looper.getMainLooper())

    data class VersionInfo(
        val versionCode: Long,
        val versionName: String,
    )

    data class UpdateCheckResult(
        val updateAvailable: Boolean,
        val currentVersionCode: Long,
        val currentVersionName: String,
        val latestVersionCode: Long,
        val latestVersionName: String,
        val apkUrl: String,
        val releaseNotes: String,
    )

    fun getCurrentVersion(activity: Activity): VersionInfo {
        return try {
            val pm = activity.packageManager
            val pkgName = activity.packageName
            val pInfo = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                pm.getPackageInfo(pkgName, PackageManager.PackageInfoFlags.of(0))
            } else {
                @Suppress("DEPRECATION")
                pm.getPackageInfo(pkgName, 0)
            }
            val code = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
                pInfo.longVersionCode
            } else {
                @Suppress("DEPRECATION")
                pInfo.versionCode.toLong()
            }
            VersionInfo(
                versionCode = code,
                versionName = pInfo.versionName ?: DEFAULT_VERSION_NAME,
            )
        } catch (e: Exception) {
            VersionInfo(versionCode = 1L, versionName = DEFAULT_VERSION_NAME)
        }
    }

    /**
     * Fetches versions.json and compares remote versionCode for [APP_KEY]
     * against the currently installed versionCode.
     */
    fun checkForUpdates(
        activity: Activity,
        onResult: (UpdateCheckResult) -> Unit,
        onError: (String) -> Unit,
    ) {
        val current = getCurrentVersion(activity)
        executor.execute {
            var conn: HttpURLConnection? = null
            try {
                val url = URL("$MANIFEST_URL?t=${System.currentTimeMillis()}")
                conn = (url.openConnection() as HttpURLConnection).apply {
                    requestMethod = "GET"
                    connectTimeout = 10_000
                    readTimeout = 10_000
                    setRequestProperty("Cache-Control", "no-cache")
                    setRequestProperty("Accept", "application/json")
                }

                val code = conn.responseCode
                if (code !in 200..299) {
                    throw Exception("HTTP $code")
                }

                val body = conn.inputStream.bufferedReader(Charsets.UTF_8).use { it.readText() }
                val root = JSONObject(body)
                val appObj = root.optJSONObject(APP_KEY)
                    ?: throw Exception("Entry '$APP_KEY' not found in versions.json")

                val remoteCode = appObj.optLong("versionCode", 0L)
                val remoteName = appObj.optString("versionName", DEFAULT_VERSION_NAME)
                val apkUrl = appObj.optString("apkUrl", "")
                    .ifBlank { appObj.optString("downloadUrl", "") }
                val notes = appObj.optString("releaseNotes", "")

                val result = UpdateCheckResult(
                    updateAvailable = remoteCode > current.versionCode && apkUrl.isNotBlank(),
                    currentVersionCode = current.versionCode,
                    currentVersionName = current.versionName,
                    latestVersionCode = remoteCode,
                    latestVersionName = remoteName,
                    apkUrl = apkUrl,
                    releaseNotes = notes,
                )

                mainHandler.post { onResult(result) }
            } catch (e: Exception) {
                val msg = e.message ?: "Unable to check for updates"
                mainHandler.post { onError(msg) }
            } finally {
                conn?.disconnect()
            }
        }
    }

    /**
     * Checks Android 8+ "Install unknown apps" permission and either opens
     * settings or downloads the APK and launches the system package installer.
     */
    fun downloadAndInstall(
        activity: Activity,
        apkUrl: String,
        versionName: String,
        onComplete: () -> Unit,
        onPermissionRequired: () -> Unit,
        onError: (String) -> Unit,
    ) {
        if (apkUrl.isBlank()) {
            onError("Missing APK download URL")
            return
        }

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            if (!activity.packageManager.canRequestPackageInstalls()) {
                val intent = Intent(
                    Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                    Uri.parse("package:${activity.packageName}"),
                )
                activity.startActivity(intent)
                onPermissionRequired()
                return
            }
        }

        executor.execute {
            var conn: HttpURLConnection? = null
            try {
                val url = URL(apkUrl)
                conn = (url.openConnection() as HttpURLConnection).apply {
                    instanceFollowRedirects = true
                    connectTimeout = 15_000
                    readTimeout = 60_000
                }
                val responseCode = conn.responseCode
                if (responseCode !in 200..299) {
                    throw Exception("Download failed (HTTP $responseCode)")
                }

                val safeVersion = versionName.replace(Regex("[^a-zA-Z0-9._-]"), "_")
                val dir = activity.getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS)
                    ?: File(activity.cacheDir, "updates").apply { mkdirs() }
                val apkFile = File(dir, "$APP_KEY-$safeVersion.apk")

                BufferedInputStream(conn.inputStream).use { input ->
                    FileOutputStream(apkFile).use { output ->
                        val buffer = ByteArray(8192)
                        var bytesRead: Int
                        while (input.read(buffer).also { bytesRead = it } != -1) {
                            output.write(buffer, 0, bytesRead)
                        }
                        output.flush()
                    }
                }

                mainHandler.post {
                    installApk(activity, apkFile, onError)
                    onComplete()
                }
            } catch (e: Exception) {
                val msg = e.message ?: "APK download failed"
                mainHandler.post { onError(msg) }
            } finally {
                conn?.disconnect()
            }
        }
    }

    private fun installApk(
        activity: Activity,
        apkFile: File,
        onError: (String) -> Unit,
    ) {
        try {
            val uri = FileProvider.getUriForFile(
                activity,
                "${activity.packageName}.fileprovider",
                apkFile,
            )
            val intent = Intent(Intent.ACTION_VIEW).apply {
                setDataAndType(uri, "application/vnd.android.package-archive")
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
            }
            activity.startActivity(intent)
        } catch (e: Exception) {
            onError(e.message ?: "Unable to launch package installer")
        }
    }
}
