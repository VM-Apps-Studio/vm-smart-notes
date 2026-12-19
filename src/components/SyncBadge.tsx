import React from 'react';
import { AlertCircle, CheckCircle2, CloudOff, RefreshCw } from 'lucide-react';
import { LanguageCode, SyncState } from '../types/models';
import { t } from '../lib/i18n';

interface SyncBadgeProps {
  syncState: SyncState;
  isSignedIn: boolean;
  isOnline: boolean;
  lang: LanguageCode;
  onClick?: () => void;
}

export const SyncBadge: React.FC<SyncBadgeProps> = ({
  syncState,
  isSignedIn,
  isOnline,
  lang,
  onClick,
}) => {
  const pending = syncState.pendingQueue.length;

  let label = t(lang, 'syncIdle');
  let icon = <CloudOff size={16} />;
  let bg = 'var(--surface-high)';
  let color = 'var(--text-secondary)';

  if (!isOnline) {
    label =
      pending > 0
        ? `${t(lang, 'syncOffline')} (${pending} ${t(lang, 'syncPending')})`
        : t(lang, 'syncOffline');
    icon = <CloudOff size={16} />;
    bg = 'var(--warning-bg)';
    color = 'var(--warning)';
  } else if (syncState.status === 'syncing') {
    label = t(lang, 'syncSyncing');
    icon = <RefreshCw size={16} />;
    bg = 'var(--accent-soft)';
    color = 'var(--accent)';
  } else if (syncState.status === 'error') {
    label = t(lang, 'syncError');
    icon = <AlertCircle size={16} />;
    bg = 'var(--danger-bg)';
    color = 'var(--danger)';
  } else if (isSignedIn && syncState.status === 'synced' && pending === 0) {
    label = t(lang, 'syncSynced');
    icon = <CheckCircle2 size={16} />;
    bg = 'var(--success-bg)';
    color = 'var(--success)';
  } else if (isSignedIn && pending > 0) {
    label = `${pending} ${t(lang, 'syncPending')}`;
    icon = <RefreshCw size={16} />;
    bg = 'var(--warning-bg)';
    color = 'var(--warning)';
  }

  return (
    <button
      type="button"
      onClick={onClick}
      title={label}
      aria-label={label}
      style={{
        width: '34px',
        height: '34px',
        borderRadius: '999px',
        border: 'none',
        background: bg,
        color,
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        flexShrink: 0,
        cursor: onClick ? 'pointer' : 'default',
        padding: 0,
        position: 'relative',
      }}
    >
      {icon}
      {pending > 0 && (
        <span
          style={{
            position: 'absolute',
            top: '3px',
            right: '3px',
            width: '7px',
            height: '7px',
            borderRadius: '999px',
            background: 'var(--warning)',
          }}
        />
      )}
    </button>
  );
};
