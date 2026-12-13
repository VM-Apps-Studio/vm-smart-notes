import { openDB, DBSchema, IDBPDatabase } from 'idb';
import {
  AppSettings,
  Attachment,
  Category,
  ConflictNotice,
  Notebook,
  Note,
  Reminder,
  Snapshot,
  SyncOperation,
  SyncState,
  Tag,
  UserProfile,
} from '../types/models';
import { generateId, nowIso } from './noteUtils';

export interface MyNotesDB extends DBSchema {
  notebooks: { key: string; value: Notebook };
  categories: { key: string; value: Category };
  tags: { key: string; value: Tag };
  notes: { key: string; value: Note };
  attachments: { key: string; value: Attachment; indexes: { 'by-note': string } };
  reminders: { key: string; value: Reminder; indexes: { 'by-note': string } };
  snapshots: { key: string; value: Snapshot; indexes: { 'by-note': string } };
  syncQueue: { key: string; value: SyncOperation };
  conflicts: { key: string; value: ConflictNotice };
  meta: { key: string; value: { key: string; value: any } };
}

const DB_NAME = 'my-notes-db';
const DB_VERSION = 1;

let dbPromise: Promise<IDBPDatabase<MyNotesDB>> | null = null;

export function getDB(): Promise<IDBPDatabase<MyNotesDB>> {
  if (!dbPromise) {
    dbPromise = openDB<MyNotesDB>(DB_NAME, DB_VERSION, {
      upgrade(db) {
        if (!db.objectStoreNames.contains('notebooks')) db.createObjectStore('notebooks', { keyPath: 'id' });
        if (!db.objectStoreNames.contains('categories')) db.createObjectStore('categories', { keyPath: 'id' });
        if (!db.objectStoreNames.contains('tags')) db.createObjectStore('tags', { keyPath: 'id' });
        if (!db.objectStoreNames.contains('notes')) db.createObjectStore('notes', { keyPath: 'id' });
        if (!db.objectStoreNames.contains('attachments')) {
          const att = db.createObjectStore('attachments', { keyPath: 'id' });
          att.createIndex('by-note', 'noteId');
        }
        if (!db.objectStoreNames.contains('reminders')) {
          const rem = db.createObjectStore('reminders', { keyPath: 'id' });
          rem.createIndex('by-note', 'noteId');
        }
        if (!db.objectStoreNames.contains('snapshots')) {
          const snap = db.createObjectStore('snapshots', { keyPath: 'id' });
          snap.createIndex('by-note', 'noteId');
        }
        if (!db.objectStoreNames.contains('syncQueue')) db.createObjectStore('syncQueue', { keyPath: 'id' });
        if (!db.objectStoreNames.contains('conflicts')) db.createObjectStore('conflicts', { keyPath: 'id' });
        if (!db.objectStoreNames.contains('meta')) db.createObjectStore('meta', { keyPath: 'key' });
      },
    });
  }
  return dbPromise;
}

export function resetDBInstanceForTest() {
  dbPromise = null;
}

export const DEFAULT_SETTINGS: AppSettings = {
  id: 'main',
  language: 'hi',
  theme: 'system',
  accentColour: '#4f46e5',
  defaultFontFamily: 'system',
  defaultFontSize: 16,
  lineSpacing: 1.6,
  listView: 'list',
  sortBy: 'updated',
  spellCheck: true,
  autoSave: true,
  markdownShortcuts: true,
  codeLineNumbers: true,
  codeWordWrap: false,
  codeTheme: 'dark',
  lockEnabled: false,
  lockDelaySeconds: 60,
  retentionDays: 30,
  snapshotLimit: 30,
  syncSnapshots: false,
  attachmentLimitMB: 10,
  googleClientId: '',
  onboardingDone: false,
  hasChosenOffline: false,
};

export async function getMeta<T>(key: string, fallback: T): Promise<T> {
  const db = await getDB();
  const row = await db.get('meta', key);
  return row ? (row.value as T) : fallback;
}

export async function setMeta<T>(key: string, value: T): Promise<void> {
  const db = await getDB();
  await db.put('meta', { key, value });
}

export async function getDeviceId(): Promise<string> {
  let id = await getMeta<string>('deviceId', '');
  if (!id) {
    id = generateId();
    await setMeta('deviceId', id);
  }
  return id;
}

export async function getSettings(): Promise<AppSettings> {
  const saved = await getMeta<Partial<AppSettings>>('settings', {});
  return { ...DEFAULT_SETTINGS, ...saved, id: 'main' };
}

export async function saveSettings(settings: AppSettings): Promise<void> {
  await setMeta('settings', settings);
}

export async function getUserProfile(): Promise<UserProfile | null> {
  return getMeta<UserProfile | null>('user', null);
}

export async function saveUserProfile(user: UserProfile | null): Promise<void> {
  await setMeta('user', user);
}

export async function getSyncState(): Promise<SyncState> {
  return getMeta<SyncState>('syncState', {
    driveManifestVersion: 0,
    pendingQueue: [],
    status: 'idle',
    syncedNotesCount: 0,
  });
}

export async function saveSyncState(state: SyncState): Promise<void> {
  await setMeta('syncState', state);
}

export async function getSearchHistory(): Promise<string[]> {
  return getMeta<string[]>('searchHistory', []);
}

export async function addSearchHistory(query: string): Promise<string[]> {
  const q = query.trim();
  if (!q) return getSearchHistory();
  const list = await getSearchHistory();
  const next = [q, ...list.filter((item) => item !== q)].slice(0, 10);
  await setMeta('searchHistory', next);
  return next;
}

export async function clearSearchHistory(): Promise<void> {
  await setMeta('searchHistory', []);
}

export async function seedInitialData(): Promise<void> {
  const db = await getDB();
  const existingNotebooks = await db.getAll('notebooks');
  if (existingNotebooks.length > 0) return;

  const ts = nowIso();
  const deviceId = await getDeviceId();

  const defaults: Notebook[] = [
    { id: 'nb-general', name: 'General', colour: '#4f46e5', icon: 'book', sortOrder: 0, archived: false, createdAt: ts, updatedAt: ts },
    { id: 'nb-programming', name: 'Programming', colour: '#0284c7', icon: 'code', sortOrder: 1, archived: false, createdAt: ts, updatedAt: ts },
    { id: 'nb-study', name: 'Study', colour: '#059669', icon: 'graduation', sortOrder: 2, archived: false, createdAt: ts, updatedAt: ts },
    { id: 'nb-personal', name: 'Personal', colour: '#d97706', icon: 'user', sortOrder: 3, archived: false, createdAt: ts, updatedAt: ts },
  ];

  const tx = db.transaction(['notebooks', 'notes'], 'readwrite');
  for (const nb of defaults) {
    await tx.objectStore('notebooks').put(nb);
  }

  // One clearly-labeled sample note that can be deleted anytime
  const sampleNote: Note = {
    id: 'sample-welcome-note',
    title: 'Sample: VM Smart Notes में आपका स्वागत है (Welcome)',
    content: {
      type: 'doc',
      content: [
        {
          type: 'paragraph',
          attrs: { blockId: generateId() },
          content: [
            {
              type: 'text',
              text: 'यह एक सैंपल नोट है (आप इसे कभी भी डिलीट कर सकते हैं)। नीचे कोड ब्लॉक, चेकलिस्ट, प्रश्न और कोलैप्सिबल सेक्शन आज़माएँ:',
            },
          ],
        },
        {
          type: 'heading',
          attrs: { level: 2, blockId: generateId() },
          content: [{ type: 'text', text: '1. कोड ब्लॉक उदाहरण (Code Block)' }],
        },
        {
          type: 'codeBlock',
          attrs: { language: 'python', blockId: generateId() },
          content: [{ type: 'text', text: 'def greet(name: str) -> str:\n    return f"नमस्ते, {name}!"\n\nprint(greet("VM Smart Notes"))' }],
        },
        {
          type: 'toggleBlock',
          attrs: { blockId: generateId(), title: '2. कोलैप्सिबल सेक्शन (यहाँ क्लिक करके खोलें/बंद करें)' },
          content: [
            {
              type: 'paragraph',
              attrs: { blockId: generateId() },
              content: [{ type: 'text', text: 'इसके अंदर का टेक्स्ट, कोड और टू-डू एक साथ बंद और खुलते हैं।' }],
            },
            {
              type: 'taskList',
              content: [
                {
                  type: 'taskItem',
                  attrs: { checked: false, blockId: generateId() },
                  content: [{ type: 'paragraph', content: [{ type: 'text', text: 'पहला कार्य पूरा करें' }] }],
                },
              ],
            },
          ],
        },
        {
          type: 'questionBlock',
          attrs: {
            blockId: generateId(),
            question: 'क्विज़ उदाहरण: स्थानीय स्टोरेज के लिए यह ऐप क्या उपयोग करता है?',
            mode: 'self-check',
            selectionType: 'single',
            options: [
              { id: 'opt-1', text: 'IndexedDB (ऑफ़लाइन-फर्स्ट)' },
              { id: 'opt-2', text: 'केवल अस्थायी RAM' },
            ],
            correctOptionIds: ['opt-1'],
            selectedOptionIds: [],
            allowOther: false,
            otherText: '',
            explanation: 'सभी नोट्स पहले आपके डिवाइस के IndexedDB में सुरक्षित होते हैं।',
          },
        },
      ],
    },
    plainText:
      'यह एक सैंपल नोट है (आप इसे कभी भी डिलीट कर सकते हैं)। नीचे कोड ब्लॉक, चेकलिस्ट, प्रश्न और कोलैप्सिबल सेक्शन आज़माएँ:\n1. कोड ब्लॉक उदाहरण (Code Block)\ndef greet(name: str) -> str:\n    return f"नमस्ते, {name}!"\n2. कोलैप्सिबल सेक्शन (यहाँ क्लिक करके खोलें/बंद करें)\nइसके अंदर का टेक्स्ट, कोड और टू-डू एक साथ बंद और खुलते हैं।\nपहला कार्य पूरा करें\nक्विज़ उदाहरण: स्थानीय स्टोरेज के लिए यह ऐप क्या उपयोग करता है?',
    notebookId: 'nb-general',
    categoryId: null,
    tagIds: [],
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
    wordCount: 55,
    charCount: 360,
    checklistDone: 0,
    checklistTotal: 1,
    manualOrder: 0,
    isSample: true,
  };

  await tx.objectStore('notes').put(sampleNote);
  await tx.done;
}

export async function eraseAllLocalData(): Promise<void> {
  const db = await getDB();
  const stores: Array<
    'notebooks' | 'categories' | 'tags' | 'notes' | 'attachments' | 'reminders' | 'snapshots' | 'syncQueue' | 'conflicts' | 'meta'
  > = ['notebooks', 'categories', 'tags', 'notes', 'attachments', 'reminders', 'snapshots', 'syncQueue', 'conflicts', 'meta'];
  const tx = db.transaction(stores, 'readwrite');
  for (const s of stores) {
    await tx.objectStore(s).clear();
  }
  await tx.done;
}
