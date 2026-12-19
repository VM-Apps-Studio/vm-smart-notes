import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Archive,
  Bell,
  Book,
  CheckSquare,
  ChevronLeft,
  Clock,
  Code2,
  Download,
  FileText,
  FolderOpen,
  Globe,
  HardDrive,
  HelpCircle,
  History,
  Home,
  Lock,
  Menu,
  MoreVertical,
  Pin,
  Plus,
  Search,
  Settings as SettingsIcon,
  Share2,
  Star,
  Tag as TagIcon,
  Trash2,
  Unlock,
  RefreshCw,
  X,
} from 'lucide-react';
import {
  ActiveScreen,
  AppSettings,
  Category,
  ConflictNotice,
  LanguageCode,
  Notebook,
  Note,
  Reminder,
  Snapshot,
  SpecialFilter,
  SyncState,
  Tag,
  UserProfile,
} from './types/models';
import {
  DEFAULT_SETTINGS,
  eraseAllLocalData,
  getDB,
  getDeviceId,
  getSettings,
  getSyncState,
  getUserProfile,
  saveSettings,
  saveSyncState,
  saveUserProfile,
  seedInitialData,
} from './lib/db';
import { t } from './lib/i18n';
import appLogo from './assets/logo.png';
import {
  countWordsAndChars,
  createEmptyDoc,
  extractChecklistsFromContent,
  extractPlainText,
  formatDateTimeIN,
  generateId,
  getDisplayTitle,
  nowIso,
} from './lib/noteUtils';
import { NoteSearchIndex } from './lib/search';
import { decryptNoteContent, encryptNoteContent, verifyPin } from './lib/crypto';
import { deleteCloudBackup, queueSyncOp, runDriveSync, signInWithGoogle } from './lib/driveSync';
import {
  downloadBlob,
  exportFullBackupJson,
  exportNotebookAsZip,
  noteToHtml,
  noteToMarkdown,
  parseImportedTextToNote,
} from './lib/exportImport';
import { SyncBadge } from './components/SyncBadge';
import { NoteCard } from './components/NoteCard';
import { NoteEditor } from './editor/NoteEditor';
import { WelcomeScreen } from './screens/WelcomeScreen';
import { SettingsScreen } from './screens/SettingsScreen';
import { APP_VERSION, getInstalledVersionInfo } from './lib/appUpdate';
import { SearchScreen } from './screens/SearchScreen';
import { TasksScreen } from './screens/TasksScreen';
import {
  BackupExportScreen,
  HelpScreen,
  NotebooksManagerScreen,
  SyncConflictsScreen,
  TagsManagerScreen,
  TrashScreen,
  VersionHistoryScreen,
} from './screens/ManagersScreens';

export default function App() {
  const [ready, setReady] = useState(false);
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const [user, setUser] = useState<UserProfile | null>(null);
  const [syncState, setSyncState] = useState<SyncState>({
    driveManifestVersion: 0,
    pendingQueue: [],
    status: 'idle',
    syncedNotesCount: 0,
  });
  const [deviceId, setDeviceId] = useState('');
  const [notebooks, setNotebooks] = useState<Notebook[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [tags, setTags] = useState<Tag[]>([]);
  const [notes, setNotes] = useState<Note[]>([]);
  const [reminders, setReminders] = useState<Reminder[]>([]);
  const [conflicts, setConflicts] = useState<ConflictNotice[]>([]);

  const [screen, setScreen] = useState<ActiveScreen>('home');
  const [specialFilter, setSpecialFilter] = useState<SpecialFilter>('all');
  const [selectedNotebookId, setSelectedNotebookId] = useState<string | null>(null);
  const [selectedCategoryId, setSelectedCategoryId] = useState<string | null>(null);
  const [selectedTagId, setSelectedTagId] = useState<string | null>(null);
  const [activeNoteId, setActiveNoteId] = useState<string | null>(null);
  const [editorInitialQuery, setEditorInitialQuery] = useState<string | undefined>(undefined);
  const [saveStatus, setSaveStatus] = useState<'saved' | 'saving' | 'idle'>('saved');

  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [topSearchOpen, setTopSearchOpen] = useState(false);
  const [globalSearchQuery, setGlobalSearchQuery] = useState('');
  const prevScreenRef = useRef<ActiveScreen>('home');
  const [appVerLabel, setAppVerLabel] = useState<string>(`v${APP_VERSION}`);
  const [updateCheckTrigger, setUpdateCheckTrigger] = useState(0);
  const [newMenuOpen, setNewMenuOpen] = useState(false);
  const [noteActionsOpen, setNoteActionsOpen] = useState(false);
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const [isOnline, setIsOnline] = useState(typeof navigator !== 'undefined' ? navigator.onLine : true);
  const [deferredInstallPrompt, setDeferredInstallPrompt] = useState<any>(null);

  // Security & Unlock state
  const [appLocked, setAppLocked] = useState(false);
  const [pinAttempt, setPinAttempt] = useState('');
  const [pinError, setPinError] = useState('');
  const [unlockedNoteIds, setUnlockedNoteIds] = useState<Set<string>>(new Set());
  const [decryptedCache, setDecryptedCache] = useState<Record<string, Note>>({});
  const [unlockModalNoteId, setUnlockModalNoteId] = useState<string | null>(null);
  const [unlockNotePin, setUnlockNotePin] = useState('');
  const [activeSnapshots, setActiveSnapshots] = useState<Snapshot[]>([]);
  const [dueReminders, setDueReminders] = useState<Reminder[]>([]);
  const [reminderModalOpen, setReminderModalOpen] = useState(false);
  const [remDate, setRemDate] = useState('');
  const [remTime, setRemTime] = useState('09:00');
  const [remRepeat, setRemRepeat] = useState<'none' | 'daily' | 'weekly' | 'monthly'>('none');

  const searchIndexRef = useRef(new NoteSearchIndex());
  const autoSyncTimerRef = useRef<number | null>(null);
  const lastSnapshotTimeRef = useRef<Record<string, number>>({});
  const backgroundTimeRef = useRef<number | null>(null);

  const lang: LanguageCode = settings.language;

  const showToast = useCallback((msg: string) => {
    setToastMsg(msg);
    window.setTimeout(() => setToastMsg((curr) => (curr === msg ? null : curr)), 2600);
  }, []);

  const loadAllFromDb = useCallback(async () => {
    await seedInitialData();
    const db = await getDB();
    const [st, usr, syn, dev, nbs, cats, tgs, nts, rems, confs, atts] = await Promise.all([
      getSettings(),
      getUserProfile(),
      getSyncState(),
      getDeviceId(),
      db.getAll('notebooks'),
      db.getAll('categories'),
      db.getAll('tags'),
      db.getAll('notes'),
      db.getAll('reminders'),
      db.getAll('conflicts'),
      db.getAll('attachments'),
    ]);

    // Clean up expired Trash notes
    const cutoff = Date.now() - st.retentionDays * 86400000;
    const validNotes: Note[] = [];
    for (const n of nts) {
      if (n.deleted && n.deletedAt && new Date(n.deletedAt).getTime() < cutoff) {
        await db.delete('notes', n.id);
      } else {
        validNotes.push(n);
      }
    }

    setSettings(st);
    setUser(usr);
    setSyncState(syn);
    setDeviceId(dev);
    setNotebooks(nbs.sort((a, b) => a.sortOrder - b.sortOrder));
    setCategories(cats.sort((a, b) => a.sortOrder - b.sortOrder));
    setTags(tgs);
    setNotes(validNotes);
    setReminders(rems);
    setConflicts(confs);
    searchIndexRef.current.rebuild(validNotes, nbs, cats, tgs, atts);

    if (st.lockEnabled && st.lockPinHash) {
      setAppLocked(true);
    }
    if (!usr && !st.hasChosenOffline) {
      setScreen('welcome');
    } else {
      setScreen('home');
    }
    setReady(true);
  }, []);

  useEffect(() => {
    loadAllFromDb();
  }, [loadAllFromDb]);

  useEffect(() => {
    getInstalledVersionInfo().then((info) => setAppVerLabel(`v${info.versionName}`)).catch(() => {});
  }, []);

  // Apply theme, accent, and document language
  useEffect(() => {
    const root = document.documentElement;
    const sysDark = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
    const resolvedTheme = settings.theme === 'system' ? (sysDark ? 'dark' : 'light') : settings.theme;
    root.setAttribute('data-theme', resolvedTheme);
    root.setAttribute('data-amoled', resolvedTheme === 'dark' && settings.amoledDark ? 'true' : 'false');
    root.setAttribute('data-code-theme', settings.codeTheme);
    root.style.setProperty('--accent', settings.accentColour);
    root.lang = settings.language;
  }, [settings.theme, settings.amoledDark, settings.codeTheme, settings.accentColour, settings.language]);

  // Online/offline listeners & PWA install prompt
  useEffect(() => {
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    const onInstallPrompt = (e: any) => {
      e.preventDefault();
      setDeferredInstallPrompt(e);
    };
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    window.addEventListener('beforeinstallprompt', onInstallPrompt);

    if ('serviceWorker' in navigator && window.location.protocol.startsWith('http')) {
      navigator.serviceWorker.register('./sw.js').catch(() => {});
    }

    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
      window.removeEventListener('beforeinstallprompt', onInstallPrompt);
    };
  }, []);

  // Android back button handling
  useEffect(() => {
    const onPop = () => {
      if (sidebarOpen) {
        setSidebarOpen(false);
      } else if (newMenuOpen) {
        setNewMenuOpen(false);
      } else if (screen === 'editor') {
        setScreen('notes');
      } else if (screen !== 'home' && screen !== 'welcome') {
        setScreen('home');
      }
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, [sidebarOpen, newMenuOpen, screen]);

  // App lock on background/resume
  useEffect(() => {
    const onVis = () => {
      if (document.hidden) {
        backgroundTimeRef.current = Date.now();
      } else if (settings.lockEnabled && settings.lockPinHash && backgroundTimeRef.current) {
        const elapsedSec = (Date.now() - backgroundTimeRef.current) / 1000;
        if (elapsedSec >= settings.lockDelaySeconds) {
          setAppLocked(true);
        }
      }
    };
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, [settings.lockEnabled, settings.lockPinHash, settings.lockDelaySeconds]);

  // In-app reminder check every 30s
  useEffect(() => {
    const check = () => {
      const nowMs = Date.now();
      const due = reminders.filter(
        (r) => !r.done && !r.deleted && new Date(r.snoozedUntil || r.dueAt).getTime() <= nowMs
      );
      setDueReminders(due);
      if (due.length > 0 && typeof Notification !== 'undefined' && Notification.permission === 'granted') {
        try {
          new Notification(t(lang, 'appName'), { body: due[0].title });
        } catch {
          // ignore
        }
      }
    };
    check();
    const timer = window.setInterval(check, 30000);
    return () => window.clearInterval(timer);
  }, [reminders, lang]);

  // Handle URL shortcuts & share target once ready
  useEffect(() => {
    if (!ready) return;
    const params = new URLSearchParams(window.location.search);
    const action = params.get('action');
    const shareTitle = params.get('share_title');
    const shareText = params.get('share_text');
    const shareUrl = params.get('share_url');
    if (action === 'new-note') {
      handleCreateNote('text');
    } else if (action === 'new-checklist') {
      handleCreateNote('checklist');
    } else if (action === 'search') {
      setScreen('search');
    } else if (shareTitle || shareText || shareUrl) {
      const combined = [shareText, shareUrl].filter(Boolean).join('\n');
      handleCreateNote('text', shareTitle || '', combined);
    }
  }, [ready]);

  const updateSettings = async (patch: Partial<AppSettings>) => {
    const next = { ...settings, ...patch };
    setSettings(next);
    await saveSettings(next);
  };

  const triggerSync = useCallback(async () => {
    if (!user || !settings.googleClientId) return;
    try {
      const res = await runDriveSync(settings.googleClientId);
      const st = await getSyncState();
      setSyncState(st);
      await loadAllFromDb();
      if (res.conflicts.length > 0) {
        showToast(t(lang, 'conflictDetected'));
      }
    } catch (err: any) {
      const st = await getSyncState();
      setSyncState(st);
      if (err?.message === 'AUTH_REVOKED') {
        showToast(t(lang, 'continueWithGoogle'));
      }
    }
  }, [user, settings.googleClientId, loadAllFromDb, showToast, lang]);

  const scheduleDriveSync = useCallback(() => {
    if (!user || !settings.googleClientId) return;
    if (autoSyncTimerRef.current) window.clearTimeout(autoSyncTimerRef.current);
    autoSyncTimerRef.current = window.setTimeout(() => {
      triggerSync();
    }, 5000);
  }, [user, settings.googleClientId, triggerSync]);

  // Sync on online return
  useEffect(() => {
    if (isOnline && user && settings.googleClientId) {
      triggerSync();
    }
  }, [isOnline]);

  const handleGoogleSignIn = async (clientId: string) => {
    await updateSettings({ googleClientId: clientId, hasChosenOffline: true });
    const { user: loggedUser } = await signInWithGoogle(clientId, true);
    setUser(loggedUser);
    setScreen('home');
    await triggerSync();
  };

  const saveSnapshotIfNeeded = async (note: Note, reason: Snapshot['reason']) => {
    const nowMs = Date.now();
    const lastMs = lastSnapshotTimeRef.current[note.id] || 0;
    if (reason === 'auto' && nowMs - lastMs < 5 * 60 * 1000) return;
    lastSnapshotTimeRef.current[note.id] = nowMs;

    const db = await getDB();
    const snap: Snapshot = {
      id: generateId(),
      noteId: note.id,
      createdAt: nowIso(),
      title: note.title,
      contentJson: note.content,
      plainText: note.plainText,
      reason,
    };
    await db.put('snapshots', snap);

    const allForNote = (await db.getAllFromIndex('snapshots', 'by-note', note.id)).sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );
    if (allForNote.length > settings.snapshotLimit) {
      for (const old of allForNote.slice(settings.snapshotLimit)) {
        await db.delete('snapshots', old.id);
      }
    }
  };

  const handleCreateNote = async (
    initialBlock: 'text' | 'checklist' | 'code' | 'question' = 'text',
    initialTitle = '',
    initialText = ''
  ) => {
    const ts = nowIso();
    const doc = createEmptyDoc(initialBlock);
    if (initialText) {
      doc.content = [
        { type: 'paragraph', attrs: { blockId: generateId() }, content: [{ type: 'text', text: initialText }] },
      ];
    }
    const plain = extractPlainText(doc);
    const { wordCount, charCount } = countWordsAndChars(plain);
    const { done, total } = extractChecklistsFromContent('temp', initialTitle, selectedNotebookId || 'nb-general', doc);
    const nbId = selectedNotebookId || notebooks.find((n) => !n.deleted)?.id || 'nb-general';

    const newNote: Note = {
      id: generateId(),
      title: initialTitle,
      content: doc,
      plainText: plain,
      notebookId: nbId,
      categoryId: selectedCategoryId || null,
      tagIds: selectedTagId ? [selectedTagId] : [],
      pinned: false,
      favourite: false,
      archived: false,
      locked: false,
      collapsedBlockIds: {},
      createdAt: ts,
      updatedAt: ts,
      revision: 1,
      deviceId,
      deleted: false,
      wordCount,
      charCount,
      checklistDone: done,
      checklistTotal: total,
      manualOrder: Date.now(),
    };

    const db = await getDB();
    await db.put('notes', newNote);
    await queueSyncOp({ entityType: 'note', entityId: newNote.id, action: 'upsert' });
    const nextNotes = [newNote, ...notes];
    setNotes(nextNotes);
    searchIndexRef.current.rebuild(nextNotes, notebooks, categories, tags, []);
    setActiveNoteId(newNote.id);
    setEditorInitialQuery(undefined);
    setNewMenuOpen(false);
    setScreen('editor');
    scheduleDriveSync();
  };

  const handleUpdateNote = async (noteId: string, patch: Partial<Note>) => {
    const existing = decryptedCache[noteId] || notes.find((n) => n.id === noteId);
    if (!existing) return;

    const updatedContent = patch.content ?? existing.content;
    const updatedTitle = patch.title !== undefined ? patch.title : existing.title;
    const plainText = extractPlainText(updatedContent);
    const { wordCount, charCount } = countWordsAndChars(plainText);
    const { done, total } = extractChecklistsFromContent(
      noteId,
      updatedTitle,
      patch.notebookId ?? existing.notebookId,
      updatedContent
    );

    const updated: Note = {
      ...existing,
      ...patch,
      title: updatedTitle,
      content: updatedContent,
      plainText,
      wordCount,
      charCount,
      checklistDone: done,
      checklistTotal: total,
      updatedAt: nowIso(),
      revision: existing.revision + 1,
      deviceId,
    };

    let recordToSave = updated;
    if (updated.locked && settings.lockPinHash) {
      // Encrypt before saving to IndexedDB or Drive
      const pinForEnc = sessionStorage.getItem('mynotes_session_pin') || settings.lockPinHash;
      const encryptedPayload = await encryptNoteContent(updated.content, updated.plainText, updated.title, pinForEnc);
      setDecryptedCache((p) => ({ ...p, [noteId]: updated }));
      recordToSave = {
        ...updated,
        content: { type: 'doc', content: [] },
        plainText: '',
        encryptedPayload,
      };
    }

    const db = await getDB();
    await db.put('notes', recordToSave);
    await queueSyncOp({ entityType: 'note', entityId: noteId, action: 'upsert' });
    const st = await getSyncState();
    setSyncState(st);

    const nextNotes = notes.map((n) => (n.id === noteId ? recordToSave : n));
    setNotes(nextNotes);
    searchIndexRef.current.rebuild(nextNotes, notebooks, categories, tags, []);
    setSaveStatus('saved');
    await saveSnapshotIfNeeded(updated, 'auto');
    scheduleDriveSync();
  };

  const handleOpenNote = async (noteId: string, searchQuery?: string) => {
    const target = notes.find((n) => n.id === noteId);
    if (!target) return;
    if (target.locked && !unlockedNoteIds.has(noteId)) {
      setUnlockModalNoteId(noteId);
      setUnlockNotePin('');
      return;
    }
    setActiveNoteId(noteId);
    setEditorInitialQuery(searchQuery);
    setScreen('editor');
    setSidebarOpen(false);
  };

  const handleUnlockNoteSubmit = async () => {
    if (!unlockModalNoteId) return;
    const target = notes.find((n) => n.id === unlockModalNoteId);
    if (!target) return;

    if (settings.lockPinHash && settings.lockPinSalt) {
      const ok = await verifyPin(unlockNotePin, settings.lockPinHash, settings.lockPinSalt);
      if (!ok) {
        showToast(t(lang, 'wrongPin'));
        return;
      }
    }
    sessionStorage.setItem('mynotes_session_pin', unlockNotePin);
    if (target.encryptedPayload) {
      try {
        const dec = await decryptNoteContent(target.encryptedPayload, unlockNotePin);
        setDecryptedCache((p) => ({
          ...p,
          [target.id]: { ...target, title: dec.title, content: dec.content, plainText: dec.plainText },
        }));
      } catch {
        // fallback if encrypted with hash
        try {
          const dec = await decryptNoteContent(target.encryptedPayload, settings.lockPinHash || '');
          setDecryptedCache((p) => ({
            ...p,
            [target.id]: { ...target, title: dec.title, content: dec.content, plainText: dec.plainText },
          }));
        } catch {
          showToast(t(lang, 'wrongPin'));
          return;
        }
      }
    }
    setUnlockedNoteIds((prev) => new Set(prev).add(target.id));
    setActiveNoteId(target.id);
    setUnlockModalNoteId(null);
    setScreen('editor');
  };

  const handleToggleLockNote = async (note: Note) => {
    if (!settings.lockPinHash) {
      showToast(t(lang, 'setPin'));
      setScreen('settings');
      return;
    }
    const nextLocked = !note.locked;
    if (nextLocked) {
      const pin = sessionStorage.getItem('mynotes_session_pin') || settings.lockPinHash;
      const encryptedPayload = await encryptNoteContent(note.content, note.plainText, note.title, pin);
      const lockedRecord: Note = {
        ...note,
        locked: true,
        encryptedPayload,
        content: { type: 'doc', content: [] },
        plainText: '',
        updatedAt: nowIso(),
        revision: note.revision + 1,
      };
      const db = await getDB();
      await db.put('notes', lockedRecord);
      setNotes((prev) => prev.map((n) => (n.id === note.id ? lockedRecord : n)));
      setUnlockedNoteIds((prev) => {
        const copy = new Set(prev);
        copy.delete(note.id);
        return copy;
      });
      setScreen('notes');
      showToast(t(lang, 'lock'));
    } else {
      const dec = decryptedCache[note.id] || note;
      const unlockedRecord: Note = {
        ...dec,
        locked: false,
        encryptedPayload: undefined,
        updatedAt: nowIso(),
        revision: note.revision + 1,
      };
      const db = await getDB();
      await db.put('notes', unlockedRecord);
      setNotes((prev) => prev.map((n) => (n.id === note.id ? unlockedRecord : n)));
      showToast(t(lang, 'unlock'));
    }
  };

  const handleMoveToTrash = async (noteId: string) => {
    if (!window.confirm(t(lang, 'delete') + '?')) return;
    await handleUpdateNote(noteId, { deleted: true, deletedAt: nowIso() });
    if (activeNoteId === noteId) {
      setActiveNoteId(null);
      setScreen('notes');
    }
  };

  const filteredNotes = useMemo(() => {
    let list = notes.filter((n) => !n.deleted);
    if (screen === 'archive') {
      list = list.filter((n) => n.archived);
    } else if (screen === 'locked') {
      list = list.filter((n) => n.locked);
    } else {
      list = list.filter((n) => !n.archived);
      if (specialFilter === 'pinned') list = list.filter((n) => n.pinned);
      if (specialFilter === 'favourites') list = list.filter((n) => n.favourite);
      if (specialFilter === 'notebook' && selectedNotebookId) list = list.filter((n) => n.notebookId === selectedNotebookId);
      if (specialFilter === 'category' && selectedCategoryId) list = list.filter((n) => n.categoryId === selectedCategoryId);
      if (specialFilter === 'tag' && selectedTagId) list = list.filter((n) => n.tagIds.includes(selectedTagId));
    }

    return [...list].sort((a, b) => {
      if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
      if (settings.sortBy === 'title') return getDisplayTitle(a).localeCompare(getDisplayTitle(b));
      if (settings.sortBy === 'created') return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
      if (settings.sortBy === 'manual') return a.manualOrder - b.manualOrder;
      return new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime();
    });
  }, [notes, screen, specialFilter, selectedNotebookId, selectedCategoryId, selectedTagId, settings.sortBy]);

  const activeNoteRaw = notes.find((n) => n.id === activeNoteId) || null;
  const activeNote = activeNoteRaw
    ? activeNoteRaw.locked && decryptedCache[activeNoteRaw.id]
      ? decryptedCache[activeNoteRaw.id]
      : activeNoteRaw
    : null;

  if (!ready) {
    return (
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: '100dvh' }}>
        <span>Loading...</span>
      </div>
    );
  }

  if (appLocked && settings.lockPinHash && settings.lockPinSalt) {
    return (
      <div style={{ minHeight: '100dvh', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '20px', background: 'var(--bg-app)' }}>
        <div className="card" style={{ maxWidth: '340px', width: '100%', display: 'flex', flexDirection: 'column', gap: '12px' }}>
          <h2 style={{ margin: 0 }}>{t(lang, 'appLock')}</h2>
          <input
            type="password"
            inputMode="numeric"
            maxLength={8}
            className="input"
            value={pinAttempt}
            onChange={(e) => setPinAttempt(e.target.value)}
            placeholder={t(lang, 'enterPin')}
          />
          {pinError && <div style={{ color: 'var(--danger)', fontSize: '13px' }}>{pinError}</div>}
          <button
            type="button"
            className="btn btn-primary"
            onClick={async () => {
              const ok = await verifyPin(pinAttempt, settings.lockPinHash!, settings.lockPinSalt!);
              if (ok) {
                sessionStorage.setItem('mynotes_session_pin', pinAttempt);
                setAppLocked(false);
                setPinAttempt('');
                setPinError('');
              } else {
                setPinError(t(lang, 'wrongPin'));
              }
            }}
          >
            {t(lang, 'unlock')}
          </button>
        </div>
      </div>
    );
  }

  if (screen === 'welcome') {
    return (
      <WelcomeScreen
        lang={lang}
        googleClientId={settings.googleClientId}
        onChangeLanguage={(l) => updateSettings({ language: l })}
        onGoogleSignIn={handleGoogleSignIn}
        onUseOffline={async () => {
          await updateSettings({ hasChosenOffline: true });
          setScreen('home');
        }}
      />
    );
  }

  const navTo = (nextScreen: ActiveScreen, filter: SpecialFilter = 'all') => {
    setScreen(nextScreen);
    setSpecialFilter(filter);
    setSidebarOpen(false);
  };

  return (
    <div className="app-shell">
      {sidebarOpen && <div className="sidebar-backdrop" onClick={() => setSidebarOpen(false)} />}

      {/* Sidebar */}
      <aside className={`sidebar no-print ${sidebarOpen ? 'open' : ''}`} aria-label="Sidebar">
        <div style={{ padding: '14px 16px', display: 'flex', alignItems: 'center', gap: '10px' }}>
          <img src={appLogo} alt="VM Smart Notes" style={{ width: '28px', height: '28px', borderRadius: '7px' }} />
          <strong style={{ fontSize: '16px', lineHeight: 1.3 }}>{t(lang, 'appName')}</strong>
        </div>

        <nav style={{ padding: '4px 10px 16px', display: 'flex', flexDirection: 'column', gap: '2px', flex: 1 }}>
          {/* 1. Quick Access */}
          {[
            { id: 'home', icon: <Home size={17} />, label: t(lang, 'home'), filter: 'all' as SpecialFilter, active: screen === 'home' },
            { id: 'notes', icon: <FileText size={17} />, label: t(lang, 'allNotes'), filter: 'all' as SpecialFilter, active: screen === 'notes' && specialFilter === 'all' },
            { id: 'pinned', icon: <Pin size={17} />, label: t(lang, 'pinned'), filter: 'pinned' as SpecialFilter, active: screen === 'notes' && specialFilter === 'pinned' },
            { id: 'fav', icon: <Star size={17} />, label: t(lang, 'favourites'), filter: 'favourites' as SpecialFilter, active: screen === 'notes' && specialFilter === 'favourites' },
            { id: 'tasks', icon: <CheckSquare size={17} />, label: t(lang, 'tasks'), filter: 'all' as SpecialFilter, active: screen === 'tasks' },
          ].map((item) => (
            <button
              key={item.id}
              type="button"
              className={`sidebar-item ${item.active ? 'active' : ''}`}
              onClick={() => {
                if (item.id === 'pinned' || item.id === 'fav') {
                  navTo('notes', item.filter);
                } else {
                  navTo(item.id as ActiveScreen, item.filter);
                }
              }}
            >
              {item.icon} <span>{item.label}</span>
            </button>
          ))}

          {/* 2. Organize (Notebooks & Tags) */}
          <div className="sidebar-section-label">{t(lang, 'secOrganize')}</div>
          {notebooks.filter((n) => !n.deleted).map((nb) => (
            <button
              key={nb.id}
              type="button"
              className={`sidebar-item ${screen === 'notes' && specialFilter === 'notebook' && selectedNotebookId === nb.id ? 'active' : ''}`}
              onClick={() => {
                setSelectedNotebookId(nb.id);
                setSelectedCategoryId(null);
                navTo('notes', 'notebook');
              }}
            >
              <Book size={16} style={{ color: nb.colour, flexShrink: 0 }} /> <span>{nb.name}</span>
            </button>
          ))}
          <button
            type="button"
            className={`sidebar-item ${screen === 'notebooks' ? 'active' : ''}`}
            onClick={() => navTo('notebooks')}
          >
            <FolderOpen size={16} /> <span>{t(lang, 'manageNotebooksLabel')}</span>
          </button>
          <button
            type="button"
            className={`sidebar-item ${screen === 'tags' ? 'active' : ''}`}
            onClick={() => navTo('tags')}
          >
            <TagIcon size={16} /> <span>{t(lang, 'tags')}</span>
          </button>

          {/* 3. Library */}
          <div className="sidebar-section-label">{t(lang, 'secLibrary')}</div>
          <button
            type="button"
            className={`sidebar-item ${screen === 'locked' ? 'active' : ''}`}
            onClick={() => navTo('locked')}
          >
            <Lock size={16} /> <span>{t(lang, 'lockedNotes')}</span>
          </button>
          <button
            type="button"
            className={`sidebar-item ${screen === 'archive' ? 'active' : ''}`}
            onClick={() => navTo('archive')}
          >
            <Archive size={16} /> <span>{t(lang, 'archive')}</span>
          </button>
          <button
            type="button"
            className={`sidebar-item ${screen === 'trash' ? 'active' : ''}`}
            onClick={() => navTo('trash')}
          >
            <Trash2 size={16} /> <span>{t(lang, 'trash')}</span>
          </button>

          {/* 4. System */}
          <div className="sidebar-section-label">{t(lang, 'secSystem')}</div>
          <button
            type="button"
            className={`sidebar-item ${screen === 'sync' ? 'active' : ''}`}
            onClick={() => navTo('sync')}
          >
            <HardDrive size={16} /> <span>{t(lang, 'syncStatusTitle')}</span>
          </button>
          <button
            type="button"
            className={`sidebar-item ${screen === 'backup' ? 'active' : ''}`}
            onClick={() => navTo('backup')}
          >
            <Download size={16} /> <span>{t(lang, 'backupExport')}</span>
          </button>
          <button
            type="button"
            className={`sidebar-item ${screen === 'help' ? 'active' : ''}`}
            onClick={() => navTo('help')}
          >
            <HelpCircle size={16} /> <span>{t(lang, 'helpShortcuts')}</span>
          </button>
          <button
            type="button"
            className="sidebar-item"
            onClick={() => {
              navTo('settings');
              setUpdateCheckTrigger((n) => n + 1);
            }}
          >
            <RefreshCw size={16} /> <span>{t(lang, 'checkForUpdatesBtn')}</span>
          </button>
          <button
            type="button"
            className={`sidebar-item ${screen === 'settings' ? 'active' : ''}`}
            onClick={() => navTo('settings')}
          >
            <SettingsIcon size={16} /> <span>{t(lang, 'settings')}</span>
          </button>

          <div
            style={{
              marginTop: 'auto',
              padding: '14px 12px 6px',
              fontSize: '12px',
              color: 'var(--text-muted)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
            }}
          >
            <span>{t(lang, 'appName')}</span>
            <span className="chip" style={{ fontWeight: 700, padding: '2px 8px' }}>
              {appVerLabel}
            </span>
          </div>
        </nav>
      </aside>

      {/* Main Content */}
      <div className="main-area">
        {/* Top Bar */}
        <header className="top-bar no-print">
          {topSearchOpen || screen === 'search' ? (
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', width: '100%' }}>
              <button
                type="button"
                className="icon-btn"
                onClick={() => {
                  setTopSearchOpen(false);
                  setGlobalSearchQuery('');
                  if (screen === 'search') {
                    setScreen(prevScreenRef.current === 'search' ? 'home' : prevScreenRef.current);
                  }
                }}
                aria-label={t(lang, 'back')}
              >
                <ChevronLeft size={20} />
              </button>
              <div className="v2-input-wrap" style={{ flex: 1 }}>
                <input
                  type="text"
                  autoFocus
                  className="v2-input"
                  style={{ minHeight: '40px', borderRadius: '999px', paddingLeft: '16px', paddingRight: '38px' }}
                  value={globalSearchQuery}
                  onChange={(e) => {
                    setGlobalSearchQuery(e.target.value);
                    if (screen !== 'search') {
                      prevScreenRef.current = screen;
                      setScreen('search');
                    }
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Escape') {
                      setTopSearchOpen(false);
                      setGlobalSearchQuery('');
                      if (screen === 'search') {
                        setScreen(prevScreenRef.current === 'search' ? 'home' : prevScreenRef.current);
                      }
                    }
                  }}
                  placeholder={t(lang, 'searchPlaceholder')}
                  aria-label={t(lang, 'search')}
                />
                {globalSearchQuery && (
                  <div className="v2-input-actions">
                    <button
                      type="button"
                      className="v2-input-icon-btn"
                      aria-label="Clear"
                      onClick={() => setGlobalSearchQuery('')}
                    >
                      <X size={16} />
                    </button>
                  </div>
                )}
              </div>
            </div>
          ) : (
            <>
              <div style={{ display: 'flex', alignItems: 'center', gap: '6px', minWidth: 0 }}>
                <button type="button" className="icon-btn" onClick={() => setSidebarOpen((v) => !v)} aria-label={t(lang, 'menu')}>
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true">
                    <line x1="4" y1="8.5" x2="20" y2="8.5" />
                    <line x1="4" y1="15.5" x2="15" y2="15.5" />
                  </svg>
                </button>
                {screen === 'editor' && (
                  <button type="button" className="icon-btn" onClick={() => setScreen('notes')} aria-label={t(lang, 'back')}>
                    <ChevronLeft size={20} />
                  </button>
                )}
                <strong className="top-bar-title">
                  {screen === 'editor' && activeNote ? getDisplayTitle(activeNote, t(lang, 'untitledNote')) : t(lang, 'appName')}
                </strong>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                <SyncBadge syncState={syncState} isSignedIn={Boolean(user)} isOnline={isOnline} lang={lang} onClick={() => setScreen('sync')} />

                <button
                  type="button"
                  className="icon-btn"
                  onClick={() => {
                    prevScreenRef.current = screen;
                    setTopSearchOpen(true);
                    setScreen('search');
                  }}
                  aria-label={t(lang, 'search')}
                >
                  <Search size={18} />
                </button>
                {screen === 'editor' && activeNote && (
              <>
                <button
                  type="button"
                  className={`icon-btn ${activeNote.pinned ? 'active' : ''}`}
                  onClick={() => handleUpdateNote(activeNote.id, { pinned: !activeNote.pinned })}
                  aria-label={activeNote.pinned ? t(lang, 'unpin') : t(lang, 'pin')}
                >
                  <Pin size={18} />
                </button>
                <button
                  type="button"
                  className="icon-btn"
                  onClick={() => setNoteActionsOpen((v) => !v)}
                  aria-label="Note actions"
                >
                  <MoreVertical size={18} />
                </button>
              </>
            )}
          </div>
          </>
          )}
        </header>

        {/* Due Reminders Banner */}
        {dueReminders.length > 0 && (
          <div className="no-print" style={{ padding: '8px 14px', background: 'var(--warning-bg)', color: 'var(--warning)', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px', flexWrap: 'wrap' }}>
            <span style={{ fontSize: '13px', fontWeight: 600 }}>
              <Bell size={14} style={{ verticalAlign: 'middle' }} /> {dueReminders[0].title} ({formatDateTimeIN(dueReminders[0].dueAt)})
            </span>
            <div style={{ display: 'flex', gap: '6px' }}>
              <button
                type="button"
                className="btn"
                style={{ minHeight: '32px', fontSize: '12px' }}
                onClick={async () => {
                  const rem = dueReminders[0];
                  const db = await getDB();
                  const nextRem = { ...rem, snoozedUntil: new Date(Date.now() + 10 * 60000).toISOString() };
                  await db.put('reminders', nextRem);
                  setReminders((prev) => prev.map((r) => (r.id === rem.id ? nextRem : r)));
                }}
              >
                {t(lang, 'snooze10m')}
              </button>
              <button
                type="button"
                className="btn btn-primary"
                style={{ minHeight: '32px', fontSize: '12px' }}
                onClick={async () => {
                  const rem = dueReminders[0];
                  const db = await getDB();
                  const nextRem = { ...rem, done: true };
                  await db.put('reminders', nextRem);
                  setReminders((prev) => prev.map((r) => (r.id === rem.id ? nextRem : r)));
                }}
              >
                {t(lang, 'completed')}
              </button>
            </div>
          </div>
        )}

        {/* Note Actions Dropdown */}
        {noteActionsOpen && screen === 'editor' && activeNote && (
          <div
            className="card no-print"
            style={{
              position: 'fixed',
              top: '60px',
              right: '14px',
              zIndex: 50,
              width: '240px',
              display: 'flex',
              flexDirection: 'column',
              gap: '4px',
              padding: '8px',
            }}
          >
            <button type="button" className="btn" style={{ justifyContent: 'flex-start', border: 'none' }} onClick={() => { handleUpdateNote(activeNote.id, { favourite: !activeNote.favourite }); setNoteActionsOpen(false); }}>
              <Star size={16} /> {activeNote.favourite ? t(lang, 'unfavourite') : t(lang, 'favourite')}
            </button>
            <button type="button" className="btn" style={{ justifyContent: 'flex-start', border: 'none' }} onClick={() => { handleToggleLockNote(activeNote); setNoteActionsOpen(false); }}>
              {activeNote.locked ? <Unlock size={16} /> : <Lock size={16} />} {activeNote.locked ? t(lang, 'unlock') : t(lang, 'lock')}
            </button>
            <button type="button" className="btn" style={{ justifyContent: 'flex-start', border: 'none' }} onClick={() => { setReminderModalOpen(true); setNoteActionsOpen(false); }}>
              <Clock size={16} /> {t(lang, 'setReminder')}
            </button>
            <button
              type="button"
              className="btn"
              style={{ justifyContent: 'flex-start', border: 'none' }}
              onClick={async () => {
                const db = await getDB();
                const snaps = (await db.getAllFromIndex('snapshots', 'by-note', activeNote.id)).sort(
                  (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
                );
                setActiveSnapshots(snaps);
                setNoteActionsOpen(false);
                setScreen('history');
              }}
            >
              <History size={16} /> {t(lang, 'versionHistory')}
            </button>
            <button
              type="button"
              className="btn"
              style={{ justifyContent: 'flex-start', border: 'none' }}
              onClick={() => {
                const md = noteToMarkdown(activeNote, { includeCollapsed: true });
                downloadBlob(new Blob([md], { type: 'text/markdown' }), `${getDisplayTitle(activeNote)}.md`);
                setNoteActionsOpen(false);
              }}
            >
              <Download size={16} /> {t(lang, 'exportMarkdown')}
            </button>
            <button
              type="button"
              className="btn"
              style={{ justifyContent: 'flex-start', border: 'none' }}
              onClick={() => {
                const html = noteToHtml(activeNote, true);
                downloadBlob(new Blob([html], { type: 'text/html' }), `${getDisplayTitle(activeNote)}.html`);
                setNoteActionsOpen(false);
              }}
            >
              <Download size={16} /> {t(lang, 'exportHtml')}
            </button>
            <button
              type="button"
              className="btn"
              style={{ justifyContent: 'flex-start', border: 'none' }}
              onClick={() => {
                setNoteActionsOpen(false);
                window.print();
              }}
            >
              <FileText size={16} /> {t(lang, 'exportPrintPdf')}
            </button>
            {typeof navigator !== 'undefined' && 'share' in navigator && (
              <button
                type="button"
                className="btn"
                style={{ justifyContent: 'flex-start', border: 'none' }}
                onClick={() => {
                  navigator.share({ title: getDisplayTitle(activeNote), text: activeNote.plainText }).catch(() => {});
                  setNoteActionsOpen(false);
                }}
              >
                <Share2 size={16} /> {t(lang, 'shareBtn')}
              </button>
            )}
            <button type="button" className="btn" style={{ justifyContent: 'flex-start', border: 'none' }} onClick={() => { handleUpdateNote(activeNote.id, { archived: !activeNote.archived }); setNoteActionsOpen(false); setScreen('notes'); }}>
              <Archive size={16} /> {activeNote.archived ? t(lang, 'unarchiveAction') : t(lang, 'archiveAction')}
            </button>
            <button type="button" className="btn btn-danger" style={{ justifyContent: 'flex-start' }} onClick={() => { setNoteActionsOpen(false); handleMoveToTrash(activeNote.id); }}>
              <Trash2 size={16} /> {t(lang, 'delete')}
            </button>
          </div>
        )}

        {/* Screen Body */}
        {screen === 'editor' && activeNote ? (
          <div className="editor-pane">
            <NoteEditor
              note={activeNote}
              settings={settings}
              notebooks={notebooks}
              categories={categories}
              tags={tags}
              saveStatus={saveStatus}
              initialSearchQuery={editorInitialQuery}
              onUpdateNote={(patch) => handleUpdateNote(activeNote.id, patch)}
              onSaveStatusChange={(s) => setSaveStatus(s)}
              onToast={showToast}
            />
          </div>
        ) : (
          <main className="content-scroll">
            {screen === 'home' && (
              <div style={{ maxWidth: '880px', margin: '0 auto', display: 'flex', flexDirection: 'column', gap: '16px' }}>
                {notes.filter((n) => !n.deleted && !n.archived && n.pinned).length > 0 && (
                  <section style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                    <h2 style={{ margin: 0, fontSize: '16px' }}>{t(lang, 'pinnedNotes')}</h2>
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))', gap: '10px' }}>
                      {notes
                        .filter((n) => !n.deleted && !n.archived && n.pinned)
                        .map((n) => (
                          <NoteCard
                            key={n.id}
                            note={n}
                            notebook={notebooks.find((nb) => nb.id === n.notebookId)}
                            category={categories.find((c) => c.id === n.categoryId)}
                            tags={tags}
                            lang={lang}
                            onSelect={() => handleOpenNote(n.id)}
                          />
                        ))}
                    </div>
                  </section>
                )}

                <section style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                  <h2 style={{ margin: 0, fontSize: '16px' }}>{t(lang, 'recentNotes')}</h2>
                  {filteredNotes.length === 0 ? (
                    <div className="card" style={{ textAlign: 'center', padding: '32px' }}>
                      <div style={{ fontWeight: 700, marginBottom: '6px' }}>{t(lang, 'noNotesTitle')}</div>
                      <div style={{ fontSize: '13px', color: 'var(--text-muted)' }}>{t(lang, 'noNotesDesc')}</div>
                    </div>
                  ) : (
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))', gap: '10px' }}>
                      {filteredNotes.slice(0, 12).map((n) => (
                        <NoteCard
                          key={n.id}
                          note={n}
                          notebook={notebooks.find((nb) => nb.id === n.notebookId)}
                          category={categories.find((c) => c.id === n.categoryId)}
                          tags={tags}
                          lang={lang}
                          onSelect={() => handleOpenNote(n.id)}
                        />
                      ))}
                    </div>
                  )}
                </section>
              </div>
            )}

            {(screen === 'notes' || screen === 'archive' || screen === 'locked') && (
              <div style={{ maxWidth: '880px', margin: '0 auto', display: 'flex', flexDirection: 'column', gap: '12px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
                  <h2 style={{ margin: 0 }}>
                    {screen === 'archive' ? t(lang, 'archive') : screen === 'locked' ? t(lang, 'lockedNotes') : t(lang, 'allNotes')}
                  </h2>
                  <div style={{ display: 'flex', gap: '8px' }}>
                    <select
                      className="input"
                      style={{ width: 'auto', minHeight: '36px' }}
                      value={settings.sortBy}
                      onChange={(e) => updateSettings({ sortBy: e.target.value as any })}
                      aria-label={t(lang, 'sortBy')}
                    >
                      <option value="updated">{t(lang, 'sortUpdated')}</option>
                      <option value="created">{t(lang, 'sortCreated')}</option>
                      <option value="title">{t(lang, 'sortTitle')}</option>
                    </select>
                    <button
                      type="button"
                      className="btn"
                      style={{ minHeight: '36px' }}
                      onClick={() => updateSettings({ listView: settings.listView === 'list' ? 'grid' : 'list' })}
                    >
                      {settings.listView === 'list' ? t(lang, 'gridView') : t(lang, 'listView')}
                    </button>
                  </div>
                </div>

                {filteredNotes.length === 0 ? (
                  <div className="card" style={{ textAlign: 'center', padding: '32px' }}>
                    <div style={{ fontWeight: 700, marginBottom: '6px' }}>{t(lang, 'noNotesTitle')}</div>
                    <div style={{ fontSize: '13px', color: 'var(--text-muted)' }}>{t(lang, 'noNotesDesc')}</div>
                  </div>
                ) : (
                  <div
                    style={{
                      display: 'grid',
                      gridTemplateColumns: settings.listView === 'grid' ? 'repeat(auto-fill, minmax(250px, 1fr))' : '1fr',
                      gap: '10px',
                    }}
                  >
                    {filteredNotes.map((n) => (
                      <NoteCard
                        key={n.id}
                        note={n}
                        notebook={notebooks.find((nb) => nb.id === n.notebookId)}
                        category={categories.find((c) => c.id === n.categoryId)}
                        tags={tags}
                        lang={lang}
                        onSelect={() => handleOpenNote(n.id)}
                      />
                    ))}
                  </div>
                )}
              </div>
            )}

            {screen === 'search' && (
              <SearchScreen
                lang={lang}
                notes={notes}
                notebooks={notebooks}
                categories={categories}
                tags={tags}
                searchIndex={searchIndexRef.current}
                unlockedIds={unlockedNoteIds}
                externalQuery={globalSearchQuery}
                onExternalQueryChange={setGlobalSearchQuery}
                onOpenNote={(id, q) => {
                  setTopSearchOpen(false);
                  handleOpenNote(id, q);
                }}
              />
            )}

            {screen === 'tasks' && (
              <TasksScreen
                lang={lang}
                notes={notes}
                onOpenNote={(id) => handleOpenNote(id)}
                onToggleTaskInNote={async (noteId, blockId) => {
                  const target = notes.find((n) => n.id === noteId);
                  if (!target) return;
                  const toggleWalk = (node: any): any => {
                    if (node.type === 'taskItem' && node.attrs?.blockId === blockId) {
                      return { ...node, attrs: { ...node.attrs, checked: !node.attrs.checked } };
                    }
                    if (Array.isArray(node.content)) {
                      return { ...node, content: node.content.map(toggleWalk) };
                    }
                    return node;
                  };
                  await handleUpdateNote(noteId, { content: toggleWalk(target.content) });
                }}
              />
            )}

            {screen === 'notebooks' && (
              <NotebooksManagerScreen
                lang={lang}
                notebooks={notebooks}
                categories={categories}
                notes={notes}
                onCreateNotebook={async (name, colour) => {
                  const nb: Notebook = {
                    id: generateId(),
                    name,
                    colour,
                    icon: 'book',
                    sortOrder: notebooks.length,
                    archived: false,
                    createdAt: nowIso(),
                    updatedAt: nowIso(),
                  };
                  const db = await getDB();
                  await db.put('notebooks', nb);
                  setNotebooks((p) => [...p, nb]);
                }}
                onRenameNotebook={async (id, name) => {
                  const nb = notebooks.find((x) => x.id === id);
                  if (!nb) return;
                  const next = { ...nb, name, updatedAt: nowIso() };
                  const db = await getDB();
                  await db.put('notebooks', next);
                  setNotebooks((p) => p.map((x) => (x.id === id ? next : x)));
                }}
                onDeleteNotebook={async (id, target) => {
                  const db = await getDB();
                  const nb = notebooks.find((x) => x.id === id);
                  if (nb) await db.put('notebooks', { ...nb, deleted: true, deletedAt: nowIso() });
                  for (const n of notes.filter((x) => x.notebookId === id && !x.deleted)) {
                    if (target === 'trash') {
                      await db.put('notes', { ...n, deleted: true, deletedAt: nowIso() });
                    } else {
                      await db.put('notes', { ...n, notebookId: target, categoryId: null, updatedAt: nowIso() });
                    }
                  }
                  await loadAllFromDb();
                }}
                onCreateCategory={async (notebookId, name) => {
                  const cat: Category = {
                    id: generateId(),
                    notebookId,
                    name,
                    sortOrder: categories.length,
                    createdAt: nowIso(),
                    updatedAt: nowIso(),
                  };
                  const db = await getDB();
                  await db.put('categories', cat);
                  setCategories((p) => [...p, cat]);
                }}
                onDeleteCategory={async (id) => {
                  const db = await getDB();
                  const cat = categories.find((c) => c.id === id);
                  if (cat) await db.put('categories', { ...cat, deleted: true });
                  setCategories((p) => p.filter((c) => c.id !== id));
                }}
                onExportNotebookZip={(nb) => exportNotebookAsZip(nb, notes.filter((n) => n.notebookId === nb.id && !n.deleted))}
              />
            )}

            {screen === 'tags' && (
              <TagsManagerScreen
                lang={lang}
                tags={tags}
                notes={notes}
                onCreateTag={async (name) => {
                  const tg: Tag = { id: generateId(), name, colour: settings.accentColour, createdAt: nowIso(), updatedAt: nowIso() };
                  const db = await getDB();
                  await db.put('tags', tg);
                  setTags((p) => [...p, tg]);
                }}
                onRenameTag={async (id, name) => {
                  const tg = tags.find((x) => x.id === id);
                  if (!tg) return;
                  const next = { ...tg, name, updatedAt: nowIso() };
                  const db = await getDB();
                  await db.put('tags', next);
                  setTags((p) => p.map((x) => (x.id === id ? next : x)));
                }}
                onMergeTags={async (sourceId, targetId) => {
                  const db = await getDB();
                  for (const n of notes.filter((x) => x.tagIds.includes(sourceId))) {
                    const nextTags = Array.from(new Set(n.tagIds.map((id) => (id === sourceId ? targetId : id))));
                    await db.put('notes', { ...n, tagIds: nextTags, updatedAt: nowIso() });
                  }
                  await db.delete('tags', sourceId);
                  await loadAllFromDb();
                }}
                onDeleteTag={async (id) => {
                  const db = await getDB();
                  await db.delete('tags', id);
                  setTags((p) => p.filter((x) => x.id !== id));
                }}
                onFilterByTag={(tagId) => {
                  setSelectedTagId(tagId);
                  navTo('notes', 'tag');
                }}
              />
            )}

            {screen === 'trash' && (
              <TrashScreen
                lang={lang}
                notes={notes}
                onRestore={async (id) => {
                  const n = notes.find((x) => x.id === id);
                  if (!n) return;
                  const next = { ...n, deleted: false, deletedAt: undefined, updatedAt: nowIso() };
                  const db = await getDB();
                  await db.put('notes', next);
                  setNotes((p) => p.map((x) => (x.id === id ? next : x)));
                }}
                onDeleteForever={async (id) => {
                  const db = await getDB();
                  await db.delete('notes', id);
                  setNotes((p) => p.filter((x) => x.id !== id));
                }}
                onEmptyTrash={async () => {
                  const db = await getDB();
                  for (const n of notes.filter((x) => x.deleted)) {
                    await db.delete('notes', n.id);
                  }
                  setNotes((p) => p.filter((x) => !x.deleted));
                }}
              />
            )}

            {screen === 'history' && (
              <VersionHistoryScreen
                lang={lang}
                note={activeNote}
                snapshots={activeSnapshots}
                onRestoreSnapshot={async (snap) => {
                  if (!activeNote) return;
                  await saveSnapshotIfNeeded(activeNote, 'before_restore');
                  await handleUpdateNote(activeNote.id, { title: snap.title, content: snap.contentJson });
                  showToast(t(lang, 'saved'));
                  setScreen('editor');
                }}
                onDeleteSnapshot={async (id) => {
                  const db = await getDB();
                  await db.delete('snapshots', id);
                  setActiveSnapshots((p) => p.filter((s) => s.id !== id));
                }}
                onBack={() => setScreen('editor')}
              />
            )}

            {screen === 'backup' && (
              <BackupExportScreen
                lang={lang}
                notebooks={notebooks}
                notes={notes}
                onImportFiles={async (files) => {
                  const nbId = notebooks[0]?.id || 'nb-general';
                  if (!window.confirm(`${t(lang, 'importFiles')}: ${files.length}?`)) return;
                  const db = await getDB();
                  for (const f of Array.from(files)) {
                    const text = await f.text();
                    const imported = parseImportedTextToNote(f.name, text, nbId, deviceId);
                    await db.put('notes', imported);
                  }
                  await loadAllFromDb();
                  showToast(t(lang, 'saved'));
                }}
                onAfterRestore={loadAllFromDb}
                onToast={showToast}
              />
            )}

            {screen === 'sync' && (
              <SyncConflictsScreen
                lang={lang}
                syncState={syncState}
                conflicts={conflicts}
                isSignedIn={Boolean(user)}
                onSyncNow={triggerSync}
                onOpenNote={(id) => handleOpenNote(id)}
                onResolveConflict={async (id) => {
                  const db = await getDB();
                  const c = conflicts.find((x) => x.id === id);
                  if (c) await db.put('conflicts', { ...c, resolved: true });
                  setConflicts((p) => p.map((x) => (x.id === id ? { ...x, resolved: true } : x)));
                }}
              />
            )}

            {screen === 'help' && <HelpScreen lang={lang} />}

            {screen === 'settings' && (
              <SettingsScreen
                settings={settings}
                user={user}
                syncState={syncState}
                canInstallPwa={Boolean(deferredInstallPrompt)}
                onUpdateSettings={updateSettings}
                onSignIn={handleGoogleSignIn}
                onSyncNow={triggerSync}
                onSignOut={async (eraseLocal) => {
                  if (eraseLocal) {
                    await eraseAllLocalData();
                    await loadAllFromDb();
                  } else {
                    await saveUserProfile(null);
                    setUser(null);
                  }
                }}
                onDeleteCloudBackup={async () => {
                  await deleteCloudBackup(settings.googleClientId);
                  setUser(null);
                  setSyncState(await getSyncState());
                  showToast(t(lang, 'saved'));
                }}
                onBackupJson={exportFullBackupJson}
                onOpenRestore={() => setScreen('backup')}
                onInstallPwa={async () => {
                  if (!deferredInstallPrompt) return;
                  deferredInstallPrompt.prompt();
                  await deferredInstallPrompt.userChoice;
                  setDeferredInstallPrompt(null);
                }}
                autoCheckUpdateTrigger={updateCheckTrigger}
                onEraseAllData={async () => {
                  await eraseAllLocalData();
                  await loadAllFromDb();
                  showToast(t(lang, 'saved'));
                }}
                onToast={showToast}
              />
            )}
          </main>
        )}
      </div>

      {/* Floating New Note Button */}
      {!['editor', 'settings', 'backup', 'sync', 'help', 'search', 'notebooks', 'tags'].includes(screen) && (
        <div className="no-print">
          {newMenuOpen && (
            <div
              className="card"
              style={{
                position: 'fixed',
                right: '18px',
                bottom: '76px',
                zIndex: 30,
                display: 'flex',
                flexDirection: 'column',
                gap: '6px',
                minWidth: '190px',
              }}
            >
              <button type="button" className="btn" style={{ justifyContent: 'flex-start' }} onClick={() => handleCreateNote('text')}>
                <FileText size={16} /> {t(lang, 'newTextNote')}
              </button>
              <button type="button" className="btn" style={{ justifyContent: 'flex-start' }} onClick={() => handleCreateNote('checklist')}>
                <CheckSquare size={16} /> {t(lang, 'newChecklist')}
              </button>
              <button type="button" className="btn" style={{ justifyContent: 'flex-start' }} onClick={() => handleCreateNote('code')}>
                <Code2 size={16} /> {t(lang, 'newCodeNote')}
              </button>
              <button type="button" className="btn" style={{ justifyContent: 'flex-start' }} onClick={() => handleCreateNote('question')}>
                <HelpCircle size={16} /> {t(lang, 'newQuestionNote')}
              </button>
            </div>
          )}
          <button
            type="button"
            className="btn btn-primary fab"
            onClick={() => setNewMenuOpen((v) => !v)}
            aria-label={t(lang, 'newNote')}
          >
            <Plus size={20} /> {t(lang, 'newNote')}
          </button>
        </div>
      )}

      {/* Unlock Note Modal */}
      {unlockModalNoteId && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.5)', zIndex: 70, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '16px' }}>
          <div className="card" style={{ maxWidth: '340px', width: '100%', display: 'flex', flexDirection: 'column', gap: '12px' }}>
            <h3 style={{ margin: 0 }}>{t(lang, 'unlock')}</h3>
            <input
              type="password"
              inputMode="numeric"
              className="input"
              value={unlockNotePin}
              onChange={(e) => setUnlockNotePin(e.target.value)}
              placeholder={t(lang, 'enterPin')}
            />
            <div style={{ display: 'flex', gap: '8px', justifyContent: 'flex-end' }}>
              <button type="button" className="btn" onClick={() => setUnlockModalNoteId(null)}>{t(lang, 'cancel')}</button>
              <button type="button" className="btn btn-primary" onClick={handleUnlockNoteSubmit}>{t(lang, 'unlock')}</button>
            </div>
          </div>
        </div>
      )}

      {/* Reminder Modal */}
      {reminderModalOpen && activeNote && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.5)', zIndex: 70, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '16px' }}>
          <div className="card" style={{ maxWidth: '360px', width: '100%', display: 'flex', flexDirection: 'column', gap: '12px' }}>
            <h3 style={{ margin: 0 }}>{t(lang, 'setReminder')}</h3>
            <input type="date" className="input" value={remDate} onChange={(e) => setRemDate(e.target.value)} />
            <input type="time" className="input" value={remTime} onChange={(e) => setRemTime(e.target.value)} />
            <select className="input" value={remRepeat} onChange={(e) => setRemRepeat(e.target.value as any)}>
              <option value="none">{t(lang, 'repeatNone')}</option>
              <option value="daily">{t(lang, 'repeatDaily')}</option>
              <option value="weekly">{t(lang, 'repeatWeekly')}</option>
              <option value="monthly">{t(lang, 'repeatMonthly')}</option>
            </select>
            <div style={{ display: 'flex', gap: '8px', justifyContent: 'flex-end' }}>
              <button type="button" className="btn" onClick={() => setReminderModalOpen(false)}>{t(lang, 'cancel')}</button>
              <button
                type="button"
                className="btn btn-primary"
                onClick={async () => {
                  if (!remDate) return;
                  if (typeof Notification !== 'undefined' && Notification.permission === 'default') {
                    await Notification.requestPermission().catch(() => {});
                  }
                  const dueAt = new Date(`${remDate}T${remTime || '09:00'}:00+05:30`).toISOString();
                  const rem: Reminder = {
                    id: generateId(),
                    noteId: activeNote.id,
                    title: getDisplayTitle(activeNote, t(lang, 'untitledNote')),
                    dueAt,
                    repeat: remRepeat,
                    done: false,
                    createdAt: nowIso(),
                    updatedAt: nowIso(),
                  };
                  const db = await getDB();
                  await db.put('reminders', rem);
                  setReminders((p) => [...p, rem]);
                  setReminderModalOpen(false);
                  showToast(t(lang, 'saved'));
                }}
              >
                {t(lang, 'save')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Toast */}
      {toastMsg && (
        <div
          role="status"
          style={{
            position: 'fixed',
            bottom: '80px',
            left: '50%',
            transform: 'translateX(-50%)',
            background: 'var(--text-primary)',
            color: 'var(--bg-surface)',
            padding: '8px 16px',
            borderRadius: '999px',
            fontSize: '13px',
            fontWeight: 500,
            zIndex: 80,
            boxShadow: 'var(--shadow-md)',
          }}
        >
          {toastMsg}
        </div>
      )}
    </div>
  );
}
