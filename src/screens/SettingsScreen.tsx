import React, { useEffect, useState } from 'react';
import { AppSettings, LanguageCode, SyncState, ThemeMode, UserProfile } from '../types/models';
import { t } from '../lib/i18n';
import { formatDateTimeIN } from '../lib/noteUtils';
import { getDB } from '../lib/db';
import { generateRecoveryPhrase, hashPin } from '../lib/crypto';
import { downloadBlob } from '../lib/exportImport';
import { AppUpdateCheckResult, checkForAppUpdates, downloadAndInstallUpdate, getInstalledVersionLabel } from '../lib/appUpdate';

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
  onToast: (msg: string) => void;
}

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
  onToast,
}) => {
  const lang: LanguageCode = settings.language;
  const [storageBytes, setStorageBytes] = useState(0);
  const [pinInput, setPinInput] = useState('');
  const [recoveryPhrase, setRecoveryPhrase] = useState('');
  const [eraseText, setEraseText] = useState('');
  const [showSignOutModal, setShowSignOutModal] = useState(false);
  const [installedVersion, setInstalledVersion] = useState<string>('v1.0.0');
  const [updateChecking, setUpdateChecking] = useState(false);
  const [updateDownloading, setUpdateDownloading] = useState(false);
  const [updateResult, setUpdateResult] = useState<AppUpdateCheckResult | null>(null);
  const [updateStatusMsg, setUpdateStatusMsg] = useState('');
  const [notifStatus, setNotifStatus] = useState<string>(
    typeof Notification !== 'undefined' ? Notification.permission : 'denied'
  );

  useEffect(() => {
    (async () => {
      const db = await getDB();
      const atts = await db.getAll('attachments');
      const total = atts.reduce((acc, a) => acc + (a.deleted ? 0 : a.sizeBytes || 0), 0);
      setStorageBytes(total);
    })();
    getInstalledVersionLabel().then(setInstalledVersion).catch(() => {});
  }, []);

  const handleCheckForUpdates = async () => {
    setUpdateChecking(true);
    setUpdateStatusMsg(t(lang, 'checkingUpdates'));
    setUpdateResult(null);
    try {
      const res = await checkForAppUpdates();
      setUpdateResult(res);
      if (res.updateAvailable) {
        setUpdateStatusMsg(`${t(lang, 'updateAvailableTitle')}: v${res.latestVersionName} (${res.latestVersionCode})`);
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
      const status = await downloadAndInstallUpdate(updateResult.apkUrl, updateResult.latestVersionName);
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
    // Downloads the current standalone HTML document
    const html = '<!doctype html>\n' + document.documentElement.outerHTML;
    downloadBlob(new Blob([html], { type: 'text/html' }), 'vm-smart-notes.html');
  };

  return (
    <div style={{ maxWidth: '760px', margin: '0 auto', display: 'flex', flexDirection: 'column', gap: '16px', paddingBottom: '40px' }}>
      <h2 style={{ margin: 0 }}>{t(lang, 'settings')}</h2>

      {/* 1. Account & Google Drive Sync */}
      <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
        <h3 style={{ margin: 0, fontSize: '16px' }}>{t(lang, 'secAccount')}</h3>

        <label style={{ fontSize: '13px', fontWeight: 600 }}>{t(lang, 'googleClientIdLabel')}</label>
        <input
          type="text"
          className="input"
          value={settings.googleClientId}
          onChange={(e) => onUpdateSettings({ googleClientId: e.target.value })}
          placeholder="123456-abc.apps.googleusercontent.com"
        />
        <div style={{ fontSize: '12px', color: 'var(--text-muted)' }}>{t(lang, 'googleClientIdHint')}</div>

        {user ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', padding: '10px', borderRadius: '10px', background: 'var(--bg-subtle)' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
              {user.photoUrl && (
                <img src={user.photoUrl} alt={user.displayName} style={{ width: '36px', height: '36px', borderRadius: '999px' }} />
              )}
              <div>
                <div style={{ fontWeight: 600 }}>{user.displayName}</div>
                <div style={{ fontSize: '12px', color: 'var(--text-muted)' }}>{user.email}</div>
              </div>
            </div>
            <div style={{ fontSize: '13px', color: 'var(--text-secondary)' }}>
              {t(lang, 'lastSynced')}: {syncState.lastSyncAt ? formatDateTimeIN(syncState.lastSyncAt) : t(lang, 'neverSynced')} • {t(lang, 'notesSyncedCount')}: {syncState.syncedNotesCount}
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
              <button type="button" className="btn btn-primary" onClick={onSyncNow}>
                {t(lang, 'syncNow')}
              </button>
              <button type="button" className="btn" onClick={() => setShowSignOutModal(true)}>
                {t(lang, 'signOut')}
              </button>
              <button
                type="button"
                className="btn btn-danger"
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
            className="btn btn-primary"
            onClick={() => onSignIn(settings.googleClientId)}
          >
            {t(lang, 'continueWithGoogle')}
          </button>
        )}
      </section>

      {/* 2. Appearance & Typography */}
      <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
        <h3 style={{ margin: 0, fontSize: '16px' }}>{t(lang, 'secAppearance')}</h3>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
          {(['light', 'dark', 'system'] as ThemeMode[]).map((mode) => (
            <button
              key={mode}
              type="button"
              className={`btn ${settings.theme === mode ? 'btn-primary' : ''}`}
              onClick={() => onUpdateSettings({ theme: mode })}
            >
              {mode === 'light' ? t(lang, 'themeLight') : mode === 'dark' ? t(lang, 'themeDark') : t(lang, 'themeSystem')}
            </button>
          ))}
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
          <span style={{ fontSize: '14px', fontWeight: 500 }}>{t(lang, 'accentColor')}:</span>
          {['#4f46e5', '#0284c7', '#059669', '#d97706', '#dc2626', '#7c3aed'].map((col) => (
            <button
              key={col}
              type="button"
              aria-label={`Accent ${col}`}
              onClick={() => onUpdateSettings({ accentColour: col })}
              style={{
                width: '32px',
                height: '32px',
                borderRadius: '999px',
                background: col,
                border: settings.accentColour === col ? '3px solid var(--text-primary)' : '2px solid transparent',
                cursor: 'pointer',
              }}
            />
          ))}
        </div>

        {/* Font size slider 12-32px + +/- + Reset + Live preview */}
        <div>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '6px' }}>
            <span style={{ fontSize: '14px', fontWeight: 500 }}>
              {t(lang, 'defaultFontSizeLabel')}: {settings.defaultFontSize} px
            </span>
            <button type="button" className="btn" style={{ minHeight: '34px', fontSize: '12px' }} onClick={() => onUpdateSettings({ defaultFontSize: 16 })}>
              {t(lang, 'resetDefault')}
            </button>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <button type="button" className="btn" style={{ minHeight: '36px' }} onClick={() => onUpdateSettings({ defaultFontSize: Math.max(12, settings.defaultFontSize - 1) })}>
              -
            </button>
            <input
              type="range"
              min={12}
              max={32}
              value={settings.defaultFontSize}
              onChange={(e) => onUpdateSettings({ defaultFontSize: Number(e.target.value) })}
              aria-label={t(lang, 'defaultFontSizeLabel')}
              style={{ flex: 1 }}
            />
            <button type="button" className="btn" style={{ minHeight: '36px' }} onClick={() => onUpdateSettings({ defaultFontSize: Math.min(32, settings.defaultFontSize + 1) })}>
              +
            </button>
          </div>
          <div style={{ marginTop: '8px', padding: '10px', borderRadius: '8px', background: 'var(--bg-subtle)', fontSize: `${settings.defaultFontSize}px` }}>
            {lang === 'hi' ? 'नमस्ते! यह संपादक का लाइव फ़ॉन्ट पूर्वावलोकन है।' : 'Hello! Live editor font size preview.'}
          </div>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '10px' }}>
          <div>
            <label style={{ display: 'block', fontSize: '13px', marginBottom: '4px' }}>{t(lang, 'fontFamily')}</label>
            <select
              className="input"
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
            <label style={{ display: 'block', fontSize: '13px', marginBottom: '4px' }}>{t(lang, 'lineSpacingLabel')}</label>
            <select
              className="input"
              value={settings.lineSpacing}
              onChange={(e) => onUpdateSettings({ lineSpacing: Number(e.target.value) })}
            >
              <option value={1.3}>1.3</option>
              <option value={1.6}>1.6</option>
              <option value={1.9}>1.9</option>
            </select>
          </div>
        </div>
      </section>

      {/* 3. Language */}
      <section className="card" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '10px' }}>
        <h3 style={{ margin: 0, fontSize: '16px' }}>{t(lang, 'secLanguage')}</h3>
        <div style={{ display: 'flex', gap: '8px' }}>
          <button type="button" className={`btn ${lang === 'hi' ? 'btn-primary' : ''}`} onClick={() => onUpdateSettings({ language: 'hi' })}>
            {t(lang, 'hindi')}
          </button>
          <button type="button" className={`btn ${lang === 'en' ? 'btn-primary' : ''}`} onClick={() => onUpdateSettings({ language: 'en' })}>
            {t(lang, 'english')}
          </button>
        </div>
      </section>

      {/* 4. Editor */}
      <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
        <h3 style={{ margin: 0, fontSize: '16px' }}>{t(lang, 'secEditor')}</h3>
        {[
          { key: 'spellCheck', label: t(lang, 'spellCheckLabel') },
          { key: 'autoSave', label: t(lang, 'autoSaveLabel') },
          { key: 'markdownShortcuts', label: t(lang, 'markdownShortcutsLabel') },
          { key: 'codeLineNumbers', label: t(lang, 'codeLineNumbersDefault') },
          { key: 'codeWordWrap', label: t(lang, 'codeWordWrapDefault') },
        ].map((item) => (
          <label key={item.key} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', minHeight: '36px', cursor: 'pointer' }}>
            <span>{item.label}</span>
            <input
              type="checkbox"
              checked={Boolean((settings as any)[item.key])}
              onChange={(e) => onUpdateSettings({ [item.key]: e.target.checked } as any)}
              style={{ width: '20px', height: '20px', accentColor: 'var(--accent)' }}
            />
          </label>
        ))}
      </section>

      {/* 5. Security & App Lock */}
      <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
        <h3 style={{ margin: 0, fontSize: '16px' }}>{t(lang, 'secSecurity')}</h3>
        <div style={{ padding: '10px', borderRadius: '8px', background: 'var(--warning-bg)', color: 'var(--warning)', fontSize: '13px' }}>
          {t(lang, 'forgotPasscodeWarning')}
        </div>

        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
          <input
            type="password"
            inputMode="numeric"
            maxLength={8}
            className="input"
            style={{ maxWidth: '220px' }}
            value={pinInput}
            onChange={(e) => setPinInput(e.target.value)}
            placeholder={t(lang, 'setPin')}
          />
          <button type="button" className="btn btn-primary" onClick={handleSetPin}>
            {t(lang, 'save')} PIN
          </button>
          {settings.lockEnabled && (
            <button
              type="button"
              className="btn"
              onClick={() => onUpdateSettings({ lockEnabled: false, lockPinHash: undefined, lockPinSalt: undefined })}
            >
              {t(lang, 'delete')} PIN
            </button>
          )}
        </div>

        {recoveryPhrase && (
          <div style={{ padding: '10px', borderRadius: '8px', background: 'var(--success-bg)', color: 'var(--success)', fontSize: '13px' }}>
            <strong>{t(lang, 'recoveryPhraseLabel')}:</strong> <code>{recoveryPhrase}</code>
          </div>
        )}

        <div>
          <label style={{ display: 'block', fontSize: '13px', marginBottom: '4px' }}>{t(lang, 'lockDelay')}</label>
          <select
            className="input"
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
      </section>

      {/* 6. Notifications */}
      <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
        <h3 style={{ margin: 0, fontSize: '16px' }}>{t(lang, 'secNotifications')}</h3>
        <div style={{ fontSize: '14px' }}>
          {notifStatus === 'granted' ? t(lang, 'notificationsAllowed') : t(lang, 'notificationsBlocked')}
        </div>
        {notifStatus !== 'granted' && (
          <button type="button" className="btn" style={{ alignSelf: 'flex-start' }} onClick={handleRequestNotifications}>
            {t(lang, 'notificationsPrompt')}
          </button>
        )}
      </section>

      {/* 7. Trash & History */}
      <section className="card" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '10px' }}>
        <h3 style={{ margin: 0, fontSize: '16px', gridColumn: '1 / -1' }}>{t(lang, 'secTrashHistory')}</h3>
        <div>
          <label style={{ display: 'block', fontSize: '13px', marginBottom: '4px' }}>{t(lang, 'retentionDaysLabel')}</label>
          <input
            type="number"
            min={1}
            max={365}
            className="input"
            value={settings.retentionDays}
            onChange={(e) => onUpdateSettings({ retentionDays: Math.max(1, Number(e.target.value)) })}
          />
        </div>
        <div>
          <label style={{ display: 'block', fontSize: '13px', marginBottom: '4px' }}>{t(lang, 'snapshotLimitLabel')}</label>
          <input
            type="number"
            min={5}
            max={100}
            className="input"
            value={settings.snapshotLimit}
            onChange={(e) => onUpdateSettings({ snapshotLimit: Math.max(5, Number(e.target.value)) })}
          />
        </div>
      </section>

      {/* 8. Storage & Attachments */}
      <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
        <h3 style={{ margin: 0, fontSize: '16px' }}>{t(lang, 'secStorage')}</h3>
        <div style={{ fontSize: '14px' }}>
          {t(lang, 'storageUsedLabel')}: {(storageBytes / (1024 * 1024)).toFixed(2)} MB
        </div>
        <div>
          <label style={{ display: 'block', fontSize: '13px', marginBottom: '4px' }}>{t(lang, 'attachmentLimitLabel')}</label>
          <input
            type="number"
            min={1}
            max={50}
            className="input"
            style={{ maxWidth: '160px' }}
            value={settings.attachmentLimitMB}
            onChange={(e) => onUpdateSettings({ attachmentLimitMB: Math.max(1, Number(e.target.value)) })}
          />
        </div>
      </section>

      {/* 9. Backup, Export & App Files */}
      <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
        <h3 style={{ margin: 0, fontSize: '16px' }}>{t(lang, 'secBackupExport')}</h3>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
          <button type="button" className="btn btn-primary" onClick={onBackupJson}>
            {t(lang, 'backupMyDataBtn')}
          </button>
          <button type="button" className="btn" onClick={onOpenRestore}>
            {t(lang, 'restoreBackupBtn')}
          </button>
          <button type="button" className="btn" onClick={handleDownloadAppFiles}>
            {t(lang, 'downloadAppFilesBtn')}
          </button>
          {canInstallPwa && (
            <button type="button" className="btn" onClick={onInstallPwa}>
              {t(lang, 'installAppBtn')}
            </button>
          )}
        </div>
      </section>

      {/* 10. About & Erase All Data */}
      <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
        <h3 style={{ margin: 0, fontSize: '16px' }}>{t(lang, 'secAbout')}</h3>
        <div style={{ fontSize: '13px', color: 'var(--text-secondary)', lineHeight: 1.5 }}>
          {t(lang, 'appName')} {installedVersion} — {t(lang, 'whereDataLives')}
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', alignItems: 'flex-start' }}>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
            <button
              type="button"
              className="btn btn-primary"
              disabled={updateChecking || updateDownloading}
              onClick={handleCheckForUpdates}
            >
              {updateChecking ? t(lang, 'checkingUpdates') : t(lang, 'checkForUpdatesBtn')}
            </button>
            {updateResult?.updateAvailable && (
              <button
                type="button"
                className="btn"
                disabled={updateDownloading}
                onClick={handleDownloadUpdate}
              >
                {updateDownloading ? t(lang, 'downloadingUpdate') : t(lang, 'downloadAndInstallBtn')}
              </button>
            )}
          </div>
          {updateStatusMsg && (
            <div style={{ fontSize: '13px', color: 'var(--text-secondary)' }}>
              {updateStatusMsg}
              {updateResult?.updateAvailable && updateResult.releaseNotes ? ` — ${updateResult.releaseNotes}` : ''}
            </div>
          )}
        </div>
        <div style={{ borderTop: '1px solid var(--border)', paddingTop: '10px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
          <div style={{ fontSize: '13px', fontWeight: 600, color: 'var(--danger)' }}>{t(lang, 'eraseConfirmPrompt')}</div>
          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
            <input
              type="text"
              className="input"
              style={{ maxWidth: '180px' }}
              value={eraseText}
              onChange={(e) => setEraseText(e.target.value)}
              placeholder={t(lang, 'eraseConfirmWord')}
            />
            <button
              type="button"
              className="btn btn-danger"
              disabled={eraseText !== 'ERASE'}
              onClick={onEraseAllData}
            >
              {t(lang, 'eraseAllDataBtn')}
            </button>
          </div>
        </div>
      </section>

      {showSignOutModal && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.5)', zIndex: 70, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '16px' }}>
          <div className="card" style={{ maxWidth: '380px', width: '100%', display: 'flex', flexDirection: 'column', gap: '12px' }}>
            <h3 style={{ margin: 0 }}>{t(lang, 'signOut')}</h3>
            <button type="button" className="btn btn-primary" onClick={() => { setShowSignOutModal(false); onSignOut(false); }}>
              {lang === 'hi' ? 'स्थानीय नोट्स रखें और साइन आउट करें' : 'Keep local copy & sign out'}
            </button>
            <button type="button" className="btn btn-danger" onClick={() => { setShowSignOutModal(false); onSignOut(true); }}>
              {lang === 'hi' ? 'स्थानीय डेटा मिटाएँ और साइन आउट करें' : 'Erase local copy & sign out'}
            </button>
            <button type="button" className="btn" onClick={() => setShowSignOutModal(false)}>
              {t(lang, 'cancel')}
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
