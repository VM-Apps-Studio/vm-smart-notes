import React, { useEffect, useState } from 'react';
import { Eye, EyeOff, X } from 'lucide-react';
import { AppSettings, LanguageCode, SyncState, ThemeMode, UserProfile } from '../types/models';
import { t } from '../lib/i18n';
import { formatDateTimeIN } from '../lib/noteUtils';
import { getDB } from '../lib/db';
import { generateRecoveryPhrase, hashPin } from '../lib/crypto';
import { downloadBlob } from '../lib/exportImport';
import {
  APP_VERSION,
  AppUpdateCheckResult,
  checkForAppUpdates,
  downloadAndInstallUpdate,
  getInstalledVersionInfo,
  InstalledVersionInfo,
} from '../lib/appUpdate';

interface SettingsScreenProps {
  settings: AppSettings;
  user: UserProfile | null;
  syncState: SyncState;
  canInstallPwa: boolean;
  onUpdateSettings: (patch: Partial<AppSettings>) => void;
  onSignIn: (clientId: string) => Promise<void>;
  onSyncNow: () => Promise<void>;
  onSignOut: (eraseLocal: boolean) => Promise<void>;
  onDeleteCloudBackup: () => Promise<void>;
  onBackupJson: () => Promise<void>;
  onOpenRestore: () => void;
  onInstallPwa: () => void;
  onEraseAllData: () => Promise<void>;
  autoCheckUpdateTrigger?: number;
  onToast: (msg: string) => void;
}

const ACCENT_SWATCHES = [
  { id: 'dynamic', primary: '#4f46e5', secondary: '#0ea5e9', value: '#4f46e5', label: 'Auto' },
  { id: 'blue', primary: '#2563eb', secondary: '#60a5fa', value: '#2563eb', label: 'Blue' },
  { id: 'teal', primary: '#0d9488', secondary: '#2dd4bf', value: '#0d9488', label: 'Teal' },
  { id: 'green', primary: '#059669', secondary: '#34d399', value: '#059669', label: 'Green' },
  { id: 'purple', primary: '#7c3aed', secondary: '#a78bfa', value: '#7c3aed', label: 'Purple' },
  { id: 'saffron', primary: '#d97706', secondary: '#fbbf24', value: '#d97706', label: 'Saffron' },
  { id: 'rose', primary: '#e11d48', secondary: '#fb7185', value: '#e11d48', label: 'Rose' },
];

export const SettingsScreen: React.FC<SettingsScreenProps> = ({
  settings,
  user,
  syncState,
  canInstallPwa,
  onUpdateSettings,
  onSignIn,
  onSyncNow,
  onSignOut,
  onDeleteCloudBackup,
  onBackupJson,
  onOpenRestore,
  onInstallPwa,
  onEraseAllData,
  autoCheckUpdateTrigger = 0,
  onToast,
}) => {
  const lang: LanguageCode = settings.language;
  const [storageBytes, setStorageBytes] = useState(0);
  const [pinInput, setPinInput] = useState('');
  const [showPin, setShowPin] = useState(false);
  const [recoveryPhrase, setRecoveryPhrase] = useState('');
  const [eraseText, setEraseText] = useState('');
  const [showSignOutModal, setShowSignOutModal] = useState(false);
  const [versionInfo, setVersionInfo] = useState<InstalledVersionInfo>({ versionName: APP_VERSION, versionCode: null });
  const aboutRef = React.useRef<HTMLElement | null>(null);
  const [updateChecking, setUpdateChecking] = useState(false);
  const [updateDownloading, setUpdateDownloading] = useState(false);
  const [updateResult, setUpdateResult] = useState<AppUpdateCheckResult | null>(null);
  const [updateStatusMsg, setUpdateStatusMsg] = useState('');
  const [notifStatus, setNotifStatus] = useState<string>(
    typeof Notification !== 'undefined' ? Notification.permission : 'denied',
  );

  useEffect(() => {
    (async () => {
      const db = await getDB();
      const atts = await db.getAll('attachments');
      const total = atts.reduce((acc, a) => acc + (a.deleted ? 0 : a.sizeBytes || 0), 0);
      setStorageBytes(total);
    })();
    getInstalledVersionInfo().then(setVersionInfo).catch(() => {});
  }, []);

  const handleSetPin = async () => {
    if (!/^\d{4,8}$/.test(pinInput)) {
      onToast(t(lang, 'setPin'));
      return;
    }
    const { hash, salt } = await hashPin(pinInput);
    const phrase = generateRecoveryPhrase();
    const { hash: recHash } = await hashPin(phrase, salt);
    setRecoveryPhrase(phrase);
    onUpdateSettings({
      lockEnabled: true,
      lockPinHash: hash,
      lockPinSalt: salt,
      lockRecoveryPhraseHash: recHash,
    });
    setPinInput('');
    onToast(t(lang, 'saved'));
  };

  const handleRequestNotifications = async () => {
    if (typeof Notification === 'undefined') return;
    const res = await Notification.requestPermission();
    setNotifStatus(res);
  };

  const handleDownloadAppFiles = () => {
    const html = '<!doctype html>\n' + document.documentElement.outerHTML;
    downloadBlob(new Blob([html], { type: 'text/html' }), 'vm-smart-notes.html');
  };

  const handleCheckForUpdates = async () => {
    setUpdateChecking(true);
    setUpdateStatusMsg(t(lang, 'checkingUpdates'));
    setUpdateResult(null);
    try {
      const res = await checkForAppUpdates();
      setUpdateResult(res);
      if (res.updateAvailable) {
        setUpdateStatusMsg(
          `${t(lang, 'updateAvailableTitle')}: v${res.latestVersionName} (${res.latestVersionCode})`,
        );
      } else {
        setUpdateStatusMsg(t(lang, 'upToDateMsg'));
      }
    } catch {
      setUpdateStatusMsg(t(lang, 'updateErrorMsg'));
    } finally {
      setUpdateChecking(false);
    }
  };

  const handleDownloadUpdate = async () => {
    if (!updateResult?.apkUrl) return;
    setUpdateDownloading(true);
    setUpdateStatusMsg(t(lang, 'downloadingUpdate'));
    try {
      const status = await downloadAndInstallUpdate(
        updateResult.apkUrl,
        updateResult.latestVersionName,
      );
      if (status === 'permission_required') {
        setUpdateStatusMsg(t(lang, 'installPermissionPrompt'));
      } else {
        onToast(t(lang, 'downloadingUpdate'));
      }
    } catch {
      setUpdateStatusMsg(t(lang, 'updateErrorMsg'));
    } finally {
      setUpdateDownloading(false);
    }
  };


  useEffect(() => {
    if (autoCheckUpdateTrigger > 0) {
      aboutRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      handleCheckForUpdates();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoCheckUpdateTrigger]);

  const renderSwitchRow = (
    label: string,
    checked: boolean,
    onToggle: (next: boolean) => void,
    subtitle?: string,
  ) => (
    <div className="v2-row">
      <div style={{ minWidth: 0, display: 'flex', flexDirection: 'column', gap: '2px' }}>
        <span style={{ fontSize: '14px', fontWeight: 500 }}>{label}</span>
        {subtitle && (
          <span style={{ fontSize: '12px', color: 'var(--text-muted)' }}>{subtitle}</span>
        )}
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={label}
        className="v2-switch"
        onClick={() => onToggle(!checked)}
      />
    </div>
  );

  return (
    <div className="v2-settings">
      <h2 style={{ margin: '0 4px', fontSize: '22px', fontWeight: 700, lineHeight: 1.3 }}>
        {t(lang, 'settings')}
      </h2>

      {/* 1. Account & Google Drive Sync */}
      <section className="v2-group">
        <div className="v2-group-header">{t(lang, 'secAccount')}</div>
        <div className="v2-group-card">
          <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
            <label style={{ fontSize: '13px', fontWeight: 600 }}>
              {t(lang, 'googleClientIdLabel')}
            </label>
            <div className="v2-input-wrap">
              <input
                type="text"
                className="v2-input"
                value={settings.googleClientId}
                onChange={(e) => onUpdateSettings({ googleClientId: e.target.value })}
                placeholder="123456-abc.apps.googleusercontent.com"
              />
              {settings.googleClientId && (
                <div className="v2-input-actions">
                  <button
                    type="button"
                    className="v2-input-icon-btn"
                    aria-label="Clear"
                    onClick={() => onUpdateSettings({ googleClientId: '' })}
                  >
                    <X size={16} />
                  </button>
                </div>
              )}
            </div>
            <div style={{ fontSize: '12px', color: 'var(--text-muted)' }}>
              {t(lang, 'googleClientIdHint')}
            </div>
          </div>

          {user ? (
            <div
              style={{
                display: 'flex',
                flexDirection: 'column',
                gap: '10px',
                padding: '12px',
                borderRadius: '14px',
                background: 'var(--surface-high)',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                {user.photoUrl && (
                  <img
                    src={user.photoUrl}
                    alt={user.displayName}
                    style={{ width: '38px', height: '38px', borderRadius: '999px' }}
                  />
                )}
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontWeight: 600 }}>{user.displayName}</div>
                  <div style={{ fontSize: '12px', color: 'var(--text-muted)' }}>{user.email}</div>
                </div>
              </div>
              <div style={{ fontSize: '12.5px', color: 'var(--text-secondary)' }}>
                {t(lang, 'lastSynced')}:{' '}
                {syncState.lastSyncAt ? formatDateTimeIN(syncState.lastSyncAt) : t(lang, 'neverSynced')}{' '}
                • {t(lang, 'notesSyncedCount')}: {syncState.syncedNotesCount}
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
                <button type="button" className="v2-btn v2-btn-primary" onClick={onSyncNow}>
                  {t(lang, 'syncNow')}
                </button>
                <button type="button" className="v2-btn" onClick={() => setShowSignOutModal(true)}>
                  {t(lang, 'signOut')}
                </button>
                <button
                  type="button"
                  className="v2-btn v2-btn-danger"
                  onClick={() => {
                    if (window.confirm(t(lang, 'disconnectDeleteCloud') + '?')) {
                      onDeleteCloudBackup();
                    }
                  }}
                >
                  {t(lang, 'disconnectDeleteCloud')}
                </button>
              </div>
            </div>
          ) : (
            <button
              type="button"
              className="v2-btn v2-btn-primary"
              style={{ width: '100%' }}
              onClick={() => onSignIn(settings.googleClientId)}
            >
              {t(lang, 'continueWithGoogle')}
            </button>
          )}
        </div>
      </section>

      {/* 2. Appearance & Typography */}
      <section className="v2-group">
        <div className="v2-group-header">{t(lang, 'secAppearance')}</div>
        <div className="v2-group-card">
          {/* 1-line Pill Segmented Control */}
          <div className="v2-segmented" role="tablist" aria-label={t(lang, 'secAppearance')}>
            {(['light', 'dark', 'system'] as ThemeMode[]).map((mode) => (
              <button
                key={mode}
                type="button"
                role="tab"
                aria-selected={settings.theme === mode}
                className={`v2-seg-btn ${settings.theme === mode ? 'active' : ''}`}
                onClick={() => onUpdateSettings({ theme: mode })}
              >
                {mode === 'light'
                  ? t(lang, 'themeLight')
                  : mode === 'dark'
                    ? t(lang, 'themeDark')
                    : t(lang, 'themeSystem')}
              </button>
            ))}
          </div>

          {/* 1-row 6+1 Dual-Tone Swatches */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
            <span style={{ fontSize: '13px', fontWeight: 500, color: 'var(--text-secondary)' }}>
              {t(lang, 'accentColor')}
            </span>
            <div className="v2-swatches">
              {ACCENT_SWATCHES.map((sw) => {
                const isActive = settings.accentColour.toLowerCase() === sw.value.toLowerCase();
                return (
                  <button
                    key={sw.id}
                    type="button"
                    aria-label={sw.label}
                    title={sw.label}
                    className={`v2-swatch ${isActive ? 'active' : ''}`}
                    onClick={() => onUpdateSettings({ accentColour: sw.value })}
                    style={{
                      background: `linear-gradient(135deg, ${sw.primary} 50%, ${sw.secondary} 50%)`,
                    }}
                  />
                );
              })}
            </div>
          </div>

          <div className="v2-row-divider" />

          {/* Separate AMOLED Pure Black Toggle */}
          {renderSwitchRow(
            t(lang, 'amoledBlackLabel'),
            Boolean(settings.amoledDark),
            (next) => onUpdateSettings({ amoledDark: next }),
            t(lang, 'amoledBlackDesc'),
          )}

          <div className="v2-row-divider" />

          {/* Font Size Slider + Live Preview */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
            <div className="v2-row" style={{ minHeight: '36px' }}>
              <span style={{ fontSize: '14px', fontWeight: 500 }}>
                {t(lang, 'defaultFontSizeLabel')}: {settings.defaultFontSize} px
              </span>
              <button
                type="button"
                className="v2-btn"
                style={{ minHeight: '34px', padding: '0 12px', fontSize: '12px' }}
                onClick={() => onUpdateSettings({ defaultFontSize: 16 })}
              >
                {t(lang, 'resetDefault')}
              </button>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <button
                type="button"
                className="v2-btn"
                style={{ width: '40px', minHeight: '38px', padding: 0 }}
                onClick={() =>
                  onUpdateSettings({ defaultFontSize: Math.max(12, settings.defaultFontSize - 1) })
                }
              >
                −
              </button>
              <input
                type="range"
                min={12}
                max={32}
                value={settings.defaultFontSize}
                onChange={(e) => onUpdateSettings({ defaultFontSize: Number(e.target.value) })}
                aria-label={t(lang, 'defaultFontSizeLabel')}
                style={{ flex: 1, accentColor: 'var(--accent)' }}
              />
              <button
                type="button"
                className="v2-btn"
                style={{ width: '40px', minHeight: '38px', padding: 0 }}
                onClick={() =>
                  onUpdateSettings({ defaultFontSize: Math.min(32, settings.defaultFontSize + 1) })
                }
              >
                +
              </button>
            </div>
            <div className="v2-preview-card">
              <div
                style={{
                  fontSize: `${Math.min(settings.defaultFontSize, 26)}px`,
                  lineHeight: settings.lineSpacing,
                }}
              >
                {lang === 'hi'
                  ? 'नमस्ते! यह लाइव फ़ॉन्ट पूर्वावलोकन है।'
                  : 'Hello! Live editor font size preview.'}
              </div>
              <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                <span
                  style={{
                    fontSize: '11px',
                    fontWeight: 600,
                    padding: '3px 10px',
                    borderRadius: '999px',
                    background: 'var(--accent-soft)',
                    color: 'var(--accent)',
                  }}
                >
                  {t(lang, 'livePreviewLabel')}
                </span>
                <span
                  style={{
                    fontSize: '11px',
                    fontWeight: 600,
                    padding: '3px 10px',
                    borderRadius: '999px',
                    background: 'var(--surface-highest)',
                    color: 'var(--text-secondary)',
                  }}
                >
                  {settings.defaultFontSize} px
                </span>
              </div>
            </div>
          </div>

          <div className="v2-row-divider" />

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: '10px' }}>
            <div>
              <label style={{ display: 'block', fontSize: '12.5px', color: 'var(--text-secondary)', marginBottom: '4px' }}>
                {t(lang, 'fontFamily')}
              </label>
              <select
                className="v2-select"
                value={settings.defaultFontFamily}
                onChange={(e) => onUpdateSettings({ defaultFontFamily: e.target.value })}
              >
                <option value="system">Sans / हिन्दी</option>
                <option value="serif">Serif</option>
                <option value="mono">Monospace</option>
                <option value="handwriting">Handwriting</option>
              </select>
            </div>
            <div>
              <label style={{ display: 'block', fontSize: '12.5px', color: 'var(--text-secondary)', marginBottom: '4px' }}>
                {t(lang, 'lineSpacingLabel')}
              </label>
              <select
                className="v2-select"
                value={settings.lineSpacing}
                onChange={(e) => onUpdateSettings({ lineSpacing: Number(e.target.value) })}
              >
                <option value={1.3}>1.3</option>
                <option value={1.6}>1.6</option>
                <option value={1.9}>1.9</option>
              </select>
            </div>
          </div>
        </div>
      </section>

      {/* 3. Language */}
      <section className="v2-group">
        <div className="v2-group-header">{t(lang, 'secLanguage')}</div>
        <div className="v2-group-card">
          <div className="v2-segmented" role="tablist" aria-label={t(lang, 'secLanguage')}>
            <button
              type="button"
              role="tab"
              aria-selected={lang === 'hi'}
              className={`v2-seg-btn ${lang === 'hi' ? 'active' : ''}`}
              onClick={() => onUpdateSettings({ language: 'hi' })}
            >
              {t(lang, 'hindi')}
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={lang === 'en'}
              className={`v2-seg-btn ${lang === 'en' ? 'active' : ''}`}
              onClick={() => onUpdateSettings({ language: 'en' })}
            >
              {t(lang, 'english')}
            </button>
          </div>
        </div>
      </section>

      {/* 4. Editor */}
      <section className="v2-group">
        <div className="v2-group-header">{t(lang, 'secEditor')}</div>
        <div className="v2-group-card" style={{ gap: '8px' }}>
          {[
            { key: 'spellCheck', label: t(lang, 'spellCheckLabel') },
            { key: 'autoSave', label: t(lang, 'autoSaveLabel') },
            { key: 'markdownShortcuts', label: t(lang, 'markdownShortcutsLabel') },
            { key: 'codeLineNumbers', label: t(lang, 'codeLineNumbersDefault') },
            { key: 'codeWordWrap', label: t(lang, 'codeWordWrapDefault') },
          ].map((item, idx, arr) => (
            <React.Fragment key={item.key}>
              {renderSwitchRow(
                item.label,
                Boolean((settings as any)[item.key]),
                (next) => onUpdateSettings({ [item.key]: next } as any),
              )}
              {idx < arr.length - 1 && <div className="v2-row-divider" />}
            </React.Fragment>
          ))}
        </div>
      </section>

      {/* 5. Security & App Lock */}
      <section className="v2-group">
        <div className="v2-group-header">{t(lang, 'secSecurity')}</div>
        <div className="v2-group-card">
          <div
            style={{
              padding: '10px 12px',
              borderRadius: '12px',
              background: 'var(--warning-bg)',
              color: 'var(--warning)',
              fontSize: '12.5px',
            }}
          >
            {t(lang, 'forgotPasscodeWarning')}
          </div>

          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center' }}>
            <div className="v2-input-wrap has-two-actions" style={{ flex: '1 1 200px' }}>
              <input
                type={showPin ? 'text' : 'password'}
                inputMode="numeric"
                maxLength={8}
                className="v2-input"
                value={pinInput}
                onChange={(e) => setPinInput(e.target.value)}
                placeholder={t(lang, 'setPin')}
              />
              <div className="v2-input-actions">
                {pinInput && (
                  <button
                    type="button"
                    className="v2-input-icon-btn"
                    aria-label="Clear"
                    onClick={() => setPinInput('')}
                  >
                    <X size={16} />
                  </button>
                )}
                <button
                  type="button"
                  className="v2-input-icon-btn"
                  aria-label="Toggle PIN visibility"
                  onClick={() => setShowPin((v) => !v)}
                >
                  {showPin ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              </div>
            </div>
            <button type="button" className="v2-btn v2-btn-primary" onClick={handleSetPin}>
              {t(lang, 'save')} PIN
            </button>
            {settings.lockEnabled && (
              <button
                type="button"
                className="v2-btn v2-btn-danger"
                onClick={() =>
                  onUpdateSettings({ lockEnabled: false, lockPinHash: undefined, lockPinSalt: undefined })
                }
              >
                {t(lang, 'delete')} PIN
              </button>
            )}
          </div>

          {recoveryPhrase && (
            <div
              style={{
                padding: '10px 12px',
                borderRadius: '12px',
                background: 'var(--success-bg)',
                color: 'var(--success)',
                fontSize: '13px',
              }}
            >
              <strong>{t(lang, 'recoveryPhraseLabel')}:</strong> <code>{recoveryPhrase}</code>
            </div>
          )}

          <div>
            <label style={{ display: 'block', fontSize: '12.5px', color: 'var(--text-secondary)', marginBottom: '4px' }}>
              {t(lang, 'lockDelay')}
            </label>
            <select
              className="v2-select"
              style={{ maxWidth: '240px' }}
              value={settings.lockDelaySeconds}
              onChange={(e) => onUpdateSettings({ lockDelaySeconds: Number(e.target.value) })}
            >
              <option value={0}>{t(lang, 'delayImmediate')}</option>
              <option value={30}>{t(lang, 'delay30s')}</option>
              <option value={60}>{t(lang, 'delay1m')}</option>
              <option value={300}>{t(lang, 'delay5m')}</option>
            </select>
          </div>
        </div>
      </section>

      {/* 6. Notifications */}
      <section className="v2-group">
        <div className="v2-group-header">{t(lang, 'secNotifications')}</div>
        <div className="v2-group-card">
          <div className="v2-row">
            <span style={{ fontSize: '14px' }}>
              {notifStatus === 'granted' ? t(lang, 'notificationsAllowed') : t(lang, 'notificationsBlocked')}
            </span>
            {notifStatus !== 'granted' && (
              <button type="button" className="v2-btn" onClick={handleRequestNotifications}>
                {t(lang, 'notificationsPrompt')}
              </button>
            )}
          </div>
        </div>
      </section>

      {/* 7. Trash, History & Storage */}
      <section className="v2-group">
        <div className="v2-group-header">
          {t(lang, 'secTrashHistory')} & {t(lang, 'secStorage')}
        </div>
        <div className="v2-group-card">
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: '10px' }}>
            <div>
              <label style={{ display: 'block', fontSize: '12.5px', color: 'var(--text-secondary)', marginBottom: '4px' }}>
                {t(lang, 'retentionDaysLabel')}
              </label>
              <input
                type="number"
                min={1}
                max={365}
                className="v2-input"
                value={settings.retentionDays}
                onChange={(e) => onUpdateSettings({ retentionDays: Math.max(1, Number(e.target.value)) })}
              />
            </div>
            <div>
              <label style={{ display: 'block', fontSize: '12.5px', color: 'var(--text-secondary)', marginBottom: '4px' }}>
                {t(lang, 'snapshotLimitLabel')}
              </label>
              <input
                type="number"
                min={5}
                max={100}
                className="v2-input"
                value={settings.snapshotLimit}
                onChange={(e) => onUpdateSettings({ snapshotLimit: Math.max(5, Number(e.target.value)) })}
              />
            </div>
            <div>
              <label style={{ display: 'block', fontSize: '12.5px', color: 'var(--text-secondary)', marginBottom: '4px' }}>
                {t(lang, 'attachmentLimitLabel')}
              </label>
              <input
                type="number"
                min={1}
                max={50}
                className="v2-input"
                value={settings.attachmentLimitMB}
                onChange={(e) => onUpdateSettings({ attachmentLimitMB: Math.max(1, Number(e.target.value)) })}
              />
            </div>
          </div>
          <div style={{ fontSize: '13px', color: 'var(--text-secondary)' }}>
            {t(lang, 'storageUsedLabel')}: <strong>{(storageBytes / (1024 * 1024)).toFixed(2)} MB</strong>
          </div>
        </div>
      </section>

      {/* 8. Backup, Export & App Files */}
      <section className="v2-group">
        <div className="v2-group-header">{t(lang, 'secBackupExport')}</div>
        <div className="v2-group-card">
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
            <button type="button" className="v2-btn v2-btn-primary" onClick={onBackupJson}>
              {t(lang, 'backupMyDataBtn')}
            </button>
            <button type="button" className="v2-btn" onClick={onOpenRestore}>
              {t(lang, 'restoreBackupBtn')}
            </button>
            <button type="button" className="v2-btn" onClick={handleDownloadAppFiles}>
              {t(lang, 'downloadAppFilesBtn')}
            </button>
            {canInstallPwa && (
              <button type="button" className="v2-btn" onClick={onInstallPwa}>
                {t(lang, 'installAppBtn')}
              </button>
            )}
          </div>
        </div>
      </section>

      {/* 9. About, Updates & Danger Zone */}
      <section ref={aboutRef} className="v2-group">
        <div className="v2-group-header">{t(lang, 'secAbout')}</div>
        <div className="v2-group-card">
          <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
            <strong style={{ fontSize: '15px' }}>{t(lang, 'appName')}</strong>
            <span
              className="chip"
              style={{
                background: 'var(--accent-soft)',
                color: 'var(--accent)',
                fontWeight: 700,
              }}
            >
              v{versionInfo.versionName}
            </span>
            {versionInfo.versionCode && (
              <span style={{ fontSize: '12px', color: 'var(--text-muted)' }}>
                Build {versionInfo.versionCode}
              </span>
            )}
          </div>
          <div style={{ fontSize: '13px', color: 'var(--text-secondary)', lineHeight: 1.5 }}>
            {t(lang, 'whereDataLives')}
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', alignItems: 'flex-start' }}>
            <button
              type="button"
              className="v2-btn v2-btn-primary"
              disabled={updateChecking || updateDownloading}
              onClick={updateResult?.updateAvailable ? handleDownloadUpdate : handleCheckForUpdates}
            >
              {updateChecking
                ? t(lang, 'checkingUpdates')
                : updateDownloading
                  ? t(lang, 'downloadingUpdate')
                  : updateResult?.updateAvailable
                    ? t(lang, 'downloadAndInstallBtn')
                    : t(lang, 'checkForUpdatesBtn')}
            </button>
            {updateStatusMsg && (
              <div style={{ fontSize: '12.5px', color: 'var(--text-secondary)' }}>
                {updateStatusMsg}
                {updateResult?.updateAvailable && updateResult.releaseNotes
                  ? ` — ${updateResult.releaseNotes}`
                  : ''}
              </div>
            )}
          </div>

          <div className="v2-row-divider" />

          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
            <div style={{ fontSize: '13px', fontWeight: 600, color: 'var(--danger)' }}>
              {t(lang, 'eraseConfirmPrompt')}
            </div>
            <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
              <div className="v2-input-wrap" style={{ flex: '1 1 160px', maxWidth: '220px' }}>
                <input
                  type="text"
                  className="v2-input"
                  value={eraseText}
                  onChange={(e) => setEraseText(e.target.value)}
                  placeholder={t(lang, 'eraseConfirmWord')}
                />
                {eraseText && (
                  <div className="v2-input-actions">
                    <button
                      type="button"
                      className="v2-input-icon-btn"
                      aria-label="Clear"
                      onClick={() => setEraseText('')}
                    >
                      <X size={16} />
                    </button>
                  </div>
                )}
              </div>
              <button
                type="button"
                className="v2-btn v2-btn-danger"
                disabled={eraseText !== 'ERASE'}
                onClick={onEraseAllData}
              >
                {t(lang, 'eraseAllDataBtn')}
              </button>
            </div>
          </div>
        </div>
      </section>

      {showSignOutModal && (
        <div className="v2-dialog-backdrop" onClick={() => setShowSignOutModal(false)}>
          <div className="v2-dialog" onClick={(e) => e.stopPropagation()}>
            <h3 style={{ margin: 0, fontSize: '18px' }}>{t(lang, 'signOut')}</h3>
            <button
              type="button"
              className="v2-btn v2-btn-primary"
              style={{ width: '100%' }}
              onClick={() => {
                setShowSignOutModal(false);
                onSignOut(false);
              }}
            >
              {lang === 'hi' ? 'स्थानीय नोट्स रखें और साइन आउट करें' : 'Keep local copy & sign out'}
            </button>
            <button
              type="button"
              className="v2-btn v2-btn-danger"
              style={{ width: '100%' }}
              onClick={() => {
                setShowSignOutModal(false);
                onSignOut(true);
              }}
            >
              {lang === 'hi' ? 'स्थानीय डेटा मिटाएँ और साइन आउट करें' : 'Erase local copy & sign out'}
            </button>
            <button
              type="button"
              className="v2-btn"
              style={{ width: '100%' }}
              onClick={() => setShowSignOutModal(false)}
            >
              {t(lang, 'cancel')}
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
