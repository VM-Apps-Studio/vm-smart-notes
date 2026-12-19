export const APP_KEY = 'vm-smart-notes';
export const APP_VERSION = '1.1.0';
export const MANIFEST_URL =
  'https://raw.githubusercontent.com/VM-Apps-Studio/vm-app-releases/main/versions.json';

export interface InstalledVersionInfo {
  versionName: string;
  versionCode: number | null;
}

export interface AppUpdateCheckResult {
  updateAvailable: boolean;
  currentVersionCode: number;
  currentVersionName: string;
  latestVersionCode: number;
  latestVersionName: string;
  apkUrl: string;
  releaseNotes: string;
}

interface NativeAppUpdatePlugin {
  getCurrentVersion(): Promise<{ versionCode: number; versionName: string }>;
  checkForUpdates(): Promise<AppUpdateCheckResult>;
  downloadAndInstall(options: {
    apkUrl: string;
    versionName: string;
  }): Promise<{ status: 'installer_launched' | 'permission_required' }>;
}

function getNativePlugin(): NativeAppUpdatePlugin | null {
  const cap = (window as any)?.Capacitor;
  const plugin = cap?.Plugins?.AppUpdate;
  return plugin || null;
}

export async function getInstalledVersionInfo(): Promise<InstalledVersionInfo> {
  const plugin = getNativePlugin();
  if (plugin) {
    try {
      const info = await plugin.getCurrentVersion();
      return {
        versionName: info.versionName || APP_VERSION,
        versionCode: Number(info.versionCode) || null,
      };
    } catch {
      // Fallback below
    }
  }
  return { versionName: APP_VERSION, versionCode: null };
}

export async function getInstalledVersionLabel(): Promise<string> {
  const info = await getInstalledVersionInfo();
  return info.versionCode ? `v${info.versionName} • Build ${info.versionCode}` : `v${info.versionName}`;
}

export async function checkForAppUpdates(): Promise<AppUpdateCheckResult> {
  const plugin = getNativePlugin();
  if (plugin) {
    return plugin.checkForUpdates();
  }

  // Fallback for browser/PWA when native plugin is not present
  const res = await fetch(`${MANIFEST_URL}?t=${Date.now()}`, {
    cache: 'no-store',
  });
  if (!res.ok) {
    throw new Error(`HTTP ${res.status}`);
  }
  const data = await res.json();
  const entry = data?.[APP_KEY];
  if (!entry) {
    throw new Error(`Entry '${APP_KEY}' not found`);
  }
  const latestVersionCode = Number(entry.versionCode || 0);
  const latestVersionName = String(entry.versionName || APP_VERSION);
  const apkUrl = String(entry.apkUrl || entry.downloadUrl || '');
  const releaseNotes = String(entry.releaseNotes || '');

  return {
    updateAvailable: latestVersionCode > 1 && Boolean(apkUrl),
    currentVersionCode: 1,
    currentVersionName: APP_VERSION,
    latestVersionCode,
    latestVersionName,
    apkUrl,
    releaseNotes,
  };
}

export async function downloadAndInstallUpdate(
  apkUrl: string,
  versionName: string,
): Promise<'installer_launched' | 'permission_required' | 'browser_opened'> {
  const plugin = getNativePlugin();
  if (plugin) {
    const res = await plugin.downloadAndInstall({ apkUrl, versionName });
    return res.status;
  }
  window.open(apkUrl, '_blank', 'noopener,noreferrer');
  return 'browser_opened';
}
