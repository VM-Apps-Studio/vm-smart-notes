import {
  Attachment,
  Category,
  ConflictNotice,
  Notebook,
  Note,
  SyncOperation,
  Tag,
  UserProfile,
} from '../types/models';
import { getDB, getSyncState, saveSyncState, saveUserProfile } from './db';
import { mergeNoteVersions } from './merge';
import { nowIso } from './noteUtils';

const DRIVE_API = 'https://www.googleapis.com/drive/v3/files';
const DRIVE_UPLOAD_API = 'https://www.googleapis.com/upload/drive/v3/files';
const SCOPES = 'https://www.googleapis.com/auth/drive.appdata openid email profile';

interface DriveFileMeta {
  id: string;
  name: string;
  modifiedTime?: string;
}

interface DriveManifest {
  version: number;
  updatedAt: string;
  notebooks: Notebook[];
  categories: Category[];
  tags: Tag[];
  noteIds: Record<string, string>; // noteId -> driveFileId
  attachmentIds: Record<string, string>; // attId -> driveFileId
}

let accessToken: string | null = null;
let tokenExpiresAt = 0;

export function setDriveAccessToken(token: string | null, expiresInSec = 3500) {
  accessToken = token;
  tokenExpiresAt = token ? Date.now() + expiresInSec * 1000 : 0;
}

export function getDriveAccessToken(): string | null {
  if (!accessToken || Date.now() > tokenExpiresAt - 30000) return null;
  return accessToken;
}

export async function signInWithGoogle(clientId: string, interactive = true): Promise<{ user: UserProfile; token: string }> {
  if (!clientId.trim()) {
    throw new Error('MISSING_CLIENT_ID');
  }
  const google = (window as any).google;
  if (!google?.accounts?.oauth2) {
    throw new Error('GIS_NOT_LOADED');
  }

  const token: string = await new Promise((resolve, reject) => {
    const tokenClient = google.accounts.oauth2.initTokenClient({
      client_id: clientId.trim(),
      scope: SCOPES,
      callback: (resp: any) => {
        if (resp?.error) {
          reject(new Error(resp.error_description || resp.error));
          return;
        }
        if (resp?.access_token) {
          setDriveAccessToken(resp.access_token, Number(resp.expires_in || 3500));
          resolve(resp.access_token);
        } else {
          reject(new Error('NO_ACCESS_TOKEN'));
        }
      },
    });
    tokenClient.requestAccessToken({ prompt: interactive ? 'consent' : '' });
  });

  const userRes = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!userRes.ok) {
    throw new Error('USERINFO_FAILED');
  }
  const info = await userRes.json();
  const user: UserProfile = {
    googleSubject: String(info.sub || ''),
    displayName: String(info.name || info.email || 'Google User'),
    email: String(info.email || ''),
    photoUrl: info.picture || undefined,
    signedInAt: nowIso(),
  };
  await saveUserProfile(user);
  return { user, token };
}

async function driveFetch(url: string, init: RequestInit = {}, clientId?: string): Promise<Response> {
  let token = getDriveAccessToken();
  if (!token && clientId) {
    try {
      const res = await signInWithGoogle(clientId, false);
      token = res.token;
    } catch {
      throw new Error('AUTH_EXPIRED');
    }
  }
  if (!token) throw new Error('AUTH_EXPIRED');

  const res = await fetch(url, {
    ...init,
    headers: {
      ...(init.headers || {}),
      Authorization: `Bearer ${token}`,
    },
  });

  if (res.status === 401) {
    setDriveAccessToken(null);
    throw new Error('AUTH_REVOKED');
  }
  if (res.status === 403) {
    const text = await res.clone().text().catch(() => '');
    if (text.includes('storageQuotaExceeded')) {
      throw new Error('DRIVE_QUOTA_FULL');
    }
  }
  return res;
}

async function listAppDataFiles(clientId: string): Promise<DriveFileMeta[]> {
  const params = new URLSearchParams({
    spaces: 'appDataFolder',
    fields: 'files(id,name,modifiedTime)',
    pageSize: '1000',
  });
  const res = await driveFetch(`${DRIVE_API}?${params.toString()}`, {}, clientId);
  if (!res.ok) throw new Error(`DRIVE_LIST_FAILED_${res.status}`);
  const data = await res.json();
  return data.files || [];
}

async function readAppDataJson<T>(fileId: string, clientId: string): Promise<T> {
  const res = await driveFetch(`${DRIVE_API}/${fileId}?alt=media`, {}, clientId);
  if (!res.ok) throw new Error(`DRIVE_READ_FAILED_${res.status}`);
  return res.json();
}

async function upsertAppDataJson(
  name: string,
  payload: unknown,
  existingFileId: string | undefined,
  clientId: string
): Promise<string> {
  const boundary = '-------mynotesboundary' + Date.now();
  const metadata = existingFileId
    ? { name, mimeType: 'application/json' }
    : { name, mimeType: 'application/json', parents: ['appDataFolder'] };

  const body =
    `--${boundary}\r\n` +
    `Content-Type: application/json; charset=UTF-8\r\n\r\n` +
    `${JSON.stringify(metadata)}\r\n` +
    `--${boundary}\r\n` +
    `Content-Type: application/json\r\n\r\n` +
    `${JSON.stringify(payload)}\r\n` +
    `--${boundary}--`;

  const method = existingFileId ? 'PATCH' : 'POST';
  const url = existingFileId
    ? `${DRIVE_UPLOAD_API}/${existingFileId}?uploadType=multipart`
    : `${DRIVE_UPLOAD_API}?uploadType=multipart`;

  const res = await driveFetch(
    url,
    {
      method,
      headers: { 'Content-Type': `multipart/related; boundary=${boundary}` },
      body,
    },
    clientId
  );

  if (!res.ok) throw new Error(`DRIVE_UPLOAD_FAILED_${res.status}`);
  const data = await res.json();
  return data.id;
}

async function deleteAppDataFile(fileId: string, clientId: string): Promise<void> {
  const res = await driveFetch(`${DRIVE_API}/${fileId}`, { method: 'DELETE' }, clientId);
  if (!res.ok && res.status !== 404) {
    throw new Error(`DRIVE_DELETE_FAILED_${res.status}`);
  }
}

export async function queueSyncOp(op: Omit<SyncOperation, 'id' | 'timestamp' | 'retryCount'>): Promise<void> {
  const db = await getDB();
  const state = await getSyncState();
  // Deduplicate same entityId + entityType in queue
  const filtered = state.pendingQueue.filter(
    (item) => !(item.entityType === op.entityType && item.entityId === op.entityId)
  );
  const nextOp: SyncOperation = {
    ...op,
    id: `${op.entityType}:${op.entityId}`,
    timestamp: nowIso(),
    retryCount: 0,
  };
  const nextQueue = [...filtered, nextOp];
  await db.put('syncQueue', nextOp);
  await saveSyncState({
    ...state,
    pendingQueue: nextQueue,
    status: navigator.onLine ? state.status : 'offline',
  });
}

export interface SyncRunResult {
  syncedNotes: number;
  conflicts: ConflictNotice[];
  quotaFullAttachmentsSkipped: boolean;
}

export async function runDriveSync(clientId: string): Promise<SyncRunResult> {
  if (!navigator.onLine) {
    const st = await getSyncState();
    await saveSyncState({ ...st, status: 'offline' });
    throw new Error('OFFLINE');
  }

  const st = await getSyncState();
  await saveSyncState({ ...st, status: 'syncing', lastError: undefined });

  try {
    const db = await getDB();
    const files = await listAppDataFiles(clientId);
    const fileByName = new Map(files.map((f) => [f.name, f]));

    const manifestFile = fileByName.get('manifest.json');
    let remoteManifest: DriveManifest = manifestFile
      ? await readAppDataJson<DriveManifest>(manifestFile.id, clientId)
      : {
          version: 0,
          updatedAt: nowIso(),
          notebooks: [],
          categories: [],
          tags: [],
          noteIds: {},
          attachmentIds: {},
        };

    const localNotebooks = await db.getAll('notebooks');
    const localCategories = await db.getAll('categories');
    const localTags = await db.getAll('tags');
    const localNotes = await db.getAll('notes');
    const localAttachments = await db.getAll('attachments');
    const pendingSet = new Set(st.pendingQueue.filter((q) => q.entityType === 'note').map((q) => q.entityId));

    // Merge notebooks, categories, tags by updatedAt
    const mergedNotebooks = mergeByUpdatedAt(localNotebooks, remoteManifest.notebooks);
    const mergedCategories = mergeByUpdatedAt(localCategories, remoteManifest.categories);
    const mergedTags = mergeByUpdatedAt(localTags, remoteManifest.tags);

    // Pull & merge remote notes
    const localNoteMap = new Map(localNotes.map((n) => [n.id, n]));
    const newConflicts: ConflictNotice[] = [];

    for (const [noteId, driveId] of Object.entries(remoteManifest.noteIds)) {
      try {
        const remoteNote = await readAppDataJson<Note>(driveId, clientId);
        const localNote = localNoteMap.get(noteId);
        const res = mergeNoteVersions(localNote, remoteNote, pendingSet.has(noteId));
        if (res.changed) {
          await db.put('notes', res.primary);
          localNoteMap.set(res.primary.id, res.primary);
        }
        if (res.conflictCopy) {
          await db.put('notes', res.conflictCopy);
          localNoteMap.set(res.conflictCopy.id, res.conflictCopy);
        }
        if (res.notice) {
          await db.put('conflicts', res.notice);
          newConflicts.push(res.notice);
        }
      } catch {
        // Skip unreadable remote file without crashing whole sync
      }
    }

    // Push all local notes (locked notes must only sync with encryptedPayload, never plain content)
    const nextNoteIds: Record<string, string> = { ...remoteManifest.noteIds };
    for (const note of localNoteMap.values()) {
      const payloadToUpload: Note = note.locked
        ? {
            ...note,
            title: note.title || 'Locked note',
            content: { type: 'doc', content: [] },
            plainText: '',
          }
        : note;
      const fileName = `note_${note.id}.json`;
      const existingId = nextNoteIds[note.id] || fileByName.get(fileName)?.id;
      const uploadedId = await upsertAppDataJson(fileName, payloadToUpload, existingId, clientId);
      nextNoteIds[note.id] = uploadedId;
    }

    // Sync attachments (skip gracefully on quota full)
    let quotaFullAttachmentsSkipped = false;
    const nextAttIds: Record<string, string> = { ...remoteManifest.attachmentIds };
    for (const att of localAttachments) {
      if (att.deleted) continue;
      if (att.driveFileId && nextAttIds[att.id]) continue;
      try {
        const fileName = `att_${att.id}.json`;
        const existingId = nextAttIds[att.id] || fileByName.get(fileName)?.id;
        const uploadedId = await upsertAppDataJson(fileName, att, existingId, clientId);
        nextAttIds[att.id] = uploadedId;
        await db.put('attachments', { ...att, driveFileId: uploadedId });
      } catch (err: any) {
        if (err?.message === 'DRIVE_QUOTA_FULL') {
          quotaFullAttachmentsSkipped = true;
          break;
        }
      }
    }

    // Pull missing attachments from remote
    for (const [attId, driveId] of Object.entries(nextAttIds)) {
      const exists = localAttachments.some((a) => a.id === attId);
      if (!exists) {
        try {
          const remoteAtt = await readAppDataJson<Attachment>(driveId, clientId);
          await db.put('attachments', { ...remoteAtt, driveFileId: driveId });
        } catch {
          // ignore
        }
      }
    }

    // Save merged metadata locally
    const tx = db.transaction(['notebooks', 'categories', 'tags', 'syncQueue'], 'readwrite');
    for (const nb of mergedNotebooks) await tx.objectStore('notebooks').put(nb);
    for (const c of mergedCategories) await tx.objectStore('categories').put(c);
    for (const tg of mergedTags) await tx.objectStore('tags').put(tg);
    await tx.objectStore('syncQueue').clear();
    await tx.done;

    // Upload updated manifest
    const nextManifest: DriveManifest = {
      version: remoteManifest.version + 1,
      updatedAt: nowIso(),
      notebooks: mergedNotebooks,
      categories: mergedCategories,
      tags: mergedTags,
      noteIds: nextNoteIds,
      attachmentIds: nextAttIds,
    };
    await upsertAppDataJson('manifest.json', nextManifest, manifestFile?.id, clientId);

    const activeNotesCount = Array.from(localNoteMap.values()).filter((n) => !n.deleted).length;
    await saveSyncState({
      lastSyncAt: nowIso(),
      driveManifestVersion: nextManifest.version,
      pendingQueue: [],
      lastError: quotaFullAttachmentsSkipped ? 'DRIVE_QUOTA_FULL' : undefined,
      status: quotaFullAttachmentsSkipped ? 'error' : 'synced',
      syncedNotesCount: activeNotesCount,
    });

    return {
      syncedNotes: activeNotesCount,
      conflicts: newConflicts,
      quotaFullAttachmentsSkipped,
    };
  } catch (err: any) {
    const msg = err?.message || 'SYNC_FAILED';
    await saveSyncState({
      ...st,
      status: 'error',
      lastError: msg,
    });
    throw err;
  }
}

export async function deleteCloudBackup(clientId: string): Promise<void> {
  const files = await listAppDataFiles(clientId);
  for (const f of files) {
    await deleteAppDataFile(f.id, clientId);
  }
  setDriveAccessToken(null);
  await saveUserProfile(null);
  await saveSyncState({
    driveManifestVersion: 0,
    pendingQueue: [],
    status: 'idle',
    syncedNotesCount: 0,
  });
}

function mergeByUpdatedAt<T extends { id: string; updatedAt: string }>(local: T[], remote: T[]): T[] {
  const map = new Map<string, T>();
  for (const item of local) map.set(item.id, item);
  for (const r of remote) {
    const l = map.get(r.id);
    if (!l || new Date(r.updatedAt).getTime() > new Date(l.updatedAt).getTime()) {
      map.set(r.id, r);
    }
  }
  return Array.from(map.values());
}
