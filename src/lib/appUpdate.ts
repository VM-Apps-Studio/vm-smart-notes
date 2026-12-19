export const APP_KEY = 'vm-smart-notes';
export const MANIFEST_URL =
  'https://raw.githubusercontent.com/VM-Apps-Studio/vm-app-releases/main/versions.json';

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

export async function getInstalledVersionLabel(): Promise<string> {
  const plugin = getNativePlugin();
  if (plugin) {
    try {
      const info = await plugin.getCurrentVersion();
      return `v${info.versionName} (${info.versionCode})`;
    } catch {
      // Fallback below
    }
  }
  return 'v1.0.0';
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
  const latestVersionName = String(entry.versionName || '1.0.0');
  const apkUrl = String(entry.apkUrl || entry.downloadUrl || '');
  const releaseNotes = String(entry.releaseNotes || '');

  return {
    updateAvailable: latestVersionCode > 1 && Boolean(apkUrl),
    currentVersionCode: 1,
    currentVersionName: '1.0.0',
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
