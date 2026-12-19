export type LanguageCode = 'hi' | 'en';
export type ThemeMode = 'light' | 'dark' | 'system';
export type ListViewMode = 'list' | 'grid';
export type SortField = 'updated' | 'created' | 'title' | 'manual';
export type RepeatRule = 'none' | 'daily' | 'weekly' | 'monthly';

export interface UserProfile {
  googleSubject: string;
  displayName: string;
  email: string;
  photoUrl?: string;
  signedInAt: string;
}

export interface Notebook {
  id: string;
  name: string;
  colour: string;
  icon: string;
  sortOrder: number;
  archived: boolean;
  createdAt: string;
  updatedAt: string;
  deleted?: boolean;
  deletedAt?: string;
}

export interface Category {
  id: string;
  notebookId: string;
  name: string;
  sortOrder: number;
  createdAt: string;
  updatedAt: string;
  deleted?: boolean;
}

export interface Tag {
  id: string;
  name: string;
  colour: string;
  createdAt: string;
  updatedAt: string;
  deleted?: boolean;
}

export interface JSONContent {
  type?: string;
  attrs?: Record<string, any>;
  content?: JSONContent[];
  marks?: Array<{ type: string; attrs?: Record<string, any> }>;
  text?: string;
}

export interface EncryptedPayload {
  iv: string; // base64
  salt: string; // base64
  ciphertext: string; // base64
}

export interface Note {
  id: string;
  title: string;
  content: JSONContent;
  encryptedPayload?: EncryptedPayload;
  plainText: string;
  notebookId: string;
  categoryId?: string | null;
  tagIds: string[];
  pinned: boolean;
  favourite: boolean;
  archived: boolean;
  locked: boolean;
  colourLabel?: string;
  collapsedBlockIds: Record<string, boolean>;
  createdAt: string;
  updatedAt: string;
  revision: number;
  deviceId: string;
  deleted: boolean;
  deletedAt?: string;
  wordCount: number;
  charCount: number;
  checklistDone: number;
  checklistTotal: number;
  manualOrder: number;
  isSample?: boolean;
}

export interface Attachment {
  id: string;
  noteId: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  dataBase64: string;
  driveFileId?: string;
  createdAt: string;
  deleted?: boolean;
}

export interface Reminder {
  id: string;
  noteId: string;
  blockId?: string;
  title: string;
  dueAt: string; // ISO 8601 UTC
  repeat: RepeatRule;
  snoozedUntil?: string;
  done: boolean;
  createdAt: string;
  updatedAt: string;
  deleted?: boolean;
}

export interface Snapshot {
  id: string;
  noteId: string;
  createdAt: string;
  title: string;
  contentJson: JSONContent;
  plainText: string;
  reason: 'auto' | 'close' | 'manual' | 'before_restore';
}

export interface SyncOperation {
  id: string;
  entityType: 'note' | 'notebook' | 'category' | 'tag' | 'attachment' | 'reminder';
  entityId: string;
  action: 'upsert' | 'delete';
  timestamp: string;
  retryCount: number;
}

export interface ConflictNotice {
  id: string;
  noteId: string;
  originalTitle: string;
  conflictNoteId: string;
  conflictTitle: string;
  createdAt: string;
  resolved: boolean;
}

export interface SyncState {
  lastSyncAt?: string;
  driveManifestVersion: number;
  pendingQueue: SyncOperation[];
  lastError?: string;
  status: 'idle' | 'syncing' | 'synced' | 'offline' | 'error';
  syncedNotesCount: number;
}

export interface AppSettings {
  id: 'main';
  language: LanguageCode;
  theme: ThemeMode;
  amoledDark?: boolean;
  accentColour: string;
  defaultFontFamily: string;
  defaultFontSize: number;
  lineSpacing: number;
  listView: ListViewMode;
  sortBy: SortField;
  spellCheck: boolean;
  autoSave: boolean;
  markdownShortcuts: boolean;
  codeLineNumbers: boolean;
  codeWordWrap: boolean;
  codeTheme: 'dark' | 'light';
  lockEnabled: boolean;
  lockPinHash?: string;
  lockPinSalt?: string;
  lockRecoveryPhraseHash?: string;
  lockDelaySeconds: number; // 0, 30, 60, 300
  retentionDays: number;
  snapshotLimit: number;
  syncSnapshots: boolean;
  attachmentLimitMB: number;
  googleClientId: string;
  onboardingDone: boolean;
  hasChosenOffline: boolean;
}

export interface ExtractedTaskItem {
  noteId: string;
  noteTitle: string;
  notebookId: string;
  blockId: string;
  text: string;
  checked: boolean;
  dueDate?: string; // YYYY-MM-DD
  dueTime?: string; // HH:mm
}

export type ActiveScreen =
  | 'welcome'
  | 'home'
  | 'notebooks'
  | 'notes'
  | 'editor'
  | 'search'
  | 'tasks'
  | 'tags'
  | 'archive'
  | 'locked'
  | 'trash'
  | 'history'
  | 'settings'
  | 'sync'
  | 'backup'
  | 'help';

export type SpecialFilter =
  | 'all'
  | 'pinned'
  | 'favourites'
  | 'recent'
  | 'notebook'
  | 'category'
  | 'tag';
