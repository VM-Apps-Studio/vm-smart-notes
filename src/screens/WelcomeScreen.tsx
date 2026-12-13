import React, { useState } from 'react';
import { Globe, ShieldCheck } from 'lucide-react';
import appLogo from '../assets/logo.png';
import { LanguageCode } from '../types/models';
import { t } from '../lib/i18n';

interface WelcomeScreenProps {
  lang: LanguageCode;
  googleClientId: string;
  onChangeLanguage: (lang: LanguageCode) => void;
  onGoogleSignIn: (clientId: string) => Promise<void>;
  onUseOffline: () => void;
}

export const WelcomeScreen: React.FC<WelcomeScreenProps> = ({
  lang,
  googleClientId,
  onChangeLanguage,
  onGoogleSignIn,
  onUseOffline,
}) => {
  const [clientId, setClientId] = useState(googleClientId);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [showClientInput, setShowClientInput] = useState(false);

  const handleGoogleClick = async () => {
    if (!clientId.trim()) {
      setShowClientInput(true);
      setError(t(lang, 'googleClientIdHint'));
      return;
    }
    setLoading(true);
    setError('');
    try {
      await onGoogleSignIn(clientId.trim());
    } catch (e: any) {
      setError(e?.message || 'Sign in failed');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      style={{
        minHeight: '100dvh',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '20px',
        background: 'var(--bg-app)',
      }}
    >
      <div className="card" style={{ maxWidth: '440px', width: '100%', padding: '24px', display: 'flex', flexDirection: 'column', gap: '16px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <img src={appLogo} alt="VM Smart Notes" style={{ width: '44px', height: '44px', borderRadius: '10px', objectFit: 'cover' }} />
            <div>
              <h1 style={{ margin: 0, fontSize: '20px' }}>{t(lang, 'appName')}</h1>
              <div style={{ fontSize: '12px', color: 'var(--text-muted)' }}>{t(lang, 'tagline')}</div>
            </div>
          </div>

          <button
            type="button"
            className="btn"
            style={{ minHeight: '36px', padding: '4px 10px', fontSize: '13px' }}
            onClick={() => onChangeLanguage(lang === 'hi' ? 'en' : 'hi')}
            aria-label={t(lang, 'languageLabel')}
          >
            <Globe size={15} />
            {lang === 'hi' ? 'English' : 'हिन्दी'}
          </button>
        </div>

        <div style={{ padding: '12px', borderRadius: '10px', background: 'var(--bg-subtle)', fontSize: '13px', lineHeight: 1.5, display: 'flex', gap: '10px' }}>
          <ShieldCheck size={20} style={{ color: 'var(--success)', flexShrink: 0, marginTop: '2px' }} />
          <span>{t(lang, 'drivePrivacyNote')}</span>
        </div>

        {showClientInput && (
          <div>
            <label style={{ display: 'block', fontSize: '13px', fontWeight: 600, marginBottom: '6px' }}>
              {t(lang, 'googleClientIdLabel')}
            </label>
            <input
              type="text"
              className="input"
              value={clientId}
              onChange={(e) => setClientId(e.target.value)}
              placeholder="123456-abc.apps.googleusercontent.com"
            />
          </div>
        )}

        {error && (
          <div style={{ padding: '10px', borderRadius: '8px', background: 'var(--danger-bg)', color: 'var(--danger)', fontSize: '13px' }}>
            {error}
          </div>
        )}

        <button
          type="button"
          className="btn btn-primary"
          onClick={handleGoogleClick}
          disabled={loading}
          style={{ width: '100%', fontWeight: 600 }}
        >
          {loading ? '...' : t(lang, 'continueWithGoogle')}
        </button>

        <button
          type="button"
          className="btn"
          onClick={onUseOffline}
          style={{ width: '100%' }}
        >
          {t(lang, 'useWithoutSignIn')}
        </button>
      </div>
    </div>
  );
};
