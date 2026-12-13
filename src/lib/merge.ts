import { ConflictNotice, Note } from '../types/models';
import { formatDateTimeIN, generateId, getDisplayTitle, nowIso } from './noteUtils';

export interface MergeNoteResult {
  primary: Note;
  conflictCopy?: Note;
  notice?: ConflictNotice;
  changed: boolean;
}

/**
 * Pure conflict-safe merge rule for a single Note between local and remote versions.
 * Never overwrites silently when both devices modified the note independently.
 */
export function mergeNoteVersions(
  local: Note | undefined,
  remote: Note,
  hasUnsyncedLocalEdit: boolean
): MergeNoteResult {
  if (!local) {
    return { primary: remote, changed: true };
  }

  // Exact same revision and timestamp -> already in sync
  if (local.revision === remote.revision && local.updatedAt === remote.updatedAt && local.deleted === remote.deleted) {
    return { primary: local, changed: false };
  }

  const localTime = new Date(local.updatedAt).getTime();
  const remoteTime = new Date(remote.updatedAt).getTime();

  // Case 1: Delete vs newer edit tombstone protection
  if (local.deleted !== remote.deleted) {
    const deletedNote = local.deleted ? local : remote;
    const editedNote = local.deleted ? remote : local;
    const deletedAtMs = new Date(deletedNote.deletedAt || deletedNote.updatedAt).getTime();
    const editedAtMs = new Date(editedNote.updatedAt).getTime();

    if (editedAtMs > deletedAtMs) {
      // Newer edit beats older delete; keep edited version alive
      return {
        primary: {
          ...editedNote,
          deleted: false,
          deletedAt: undefined,
          revision: Math.max(local.revision, remote.revision) + 1,
        },
        changed: true,
      };
    }
    // Delete is newer; if local had unsynced edits, keep a conflict copy before deleting
    if (hasUnsyncedLocalEdit && !local.deleted) {
      const conflictId = generateId();
      const stamp = formatDateTimeIN(local.updatedAt);
      const conflictTitle = `${getDisplayTitle(local)} (conflict copy, ${stamp})`;
      const conflictCopy: Note = {
        ...local,
        id: conflictId,
        title: conflictTitle,
        deleted: false,
        deletedAt: undefined,
        revision: 1,
        updatedAt: nowIso(),
      };
      return {
        primary: remote,
        conflictCopy,
        notice: {
          id: generateId(),
          noteId: remote.id,
          originalTitle: getDisplayTitle(remote),
          conflictNoteId: conflictId,
          conflictTitle,
          createdAt: nowIso(),
          resolved: false,
        },
        changed: true,
      };
    }
    return { primary: deletedNote, changed: true };
  }

  // Case 2: Both active, modified on different devices with local unsynced changes
  const differentDevices = local.deviceId !== remote.deviceId;
  const bothModified = hasUnsyncedLocalEdit || (differentDevices && local.revision >= remote.revision && local.updatedAt !== remote.updatedAt);

  if (bothModified && local.plainText !== remote.plainText) {
    const newer = remoteTime >= localTime ? remote : local;
    const older = remoteTime >= localTime ? local : remote;
    const stamp = formatDateTimeIN(older.updatedAt);
    const conflictTitle = `${getDisplayTitle(older)} (conflict copy, ${stamp})`;
    const conflictId = generateId();

    const conflictCopy: Note = {
      ...older,
      id: conflictId,
      title: conflictTitle,
      revision: 1,
      updatedAt: nowIso(),
    };

    return {
      primary: {
        ...newer,
        revision: Math.max(local.revision, remote.revision) + 1,
      },
      conflictCopy,
      notice: {
        id: generateId(),
        noteId: newer.id,
        originalTitle: getDisplayTitle(newer),
        conflictNoteId: conflictId,
        conflictTitle,
        createdAt: nowIso(),
        resolved: false,
      },
      changed: true,
    };
  }

  // Case 3: Clean fast-forward
  if (remoteTime > localTime || remote.revision > local.revision) {
    return { primary: remote, changed: true };
  }

  return { primary: local, changed: false };
}
