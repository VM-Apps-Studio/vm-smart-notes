import React, { useState } from 'react';
import { Download, FolderPlus, GitMerge, Pencil, RotateCcw, Trash2, Upload } from 'lucide-react';
import {
  Category,
  ConflictNotice,
  LanguageCode,
  Notebook,
  Note,
  Snapshot,
  SyncState,
  Tag,
} from '../types/models';
import { t } from '../lib/i18n';
import { formatDateTimeIN, getDisplayTitle } from '../lib/noteUtils';
import {
  applyBackupRestore,
  BackupPreview,
  exportFullBackupJson,
  exportNotebookAsZip,
  parseAndPreviewBackup,
} from '../lib/exportImport';

/* 1. Notebooks & Categories Manager */
export const NotebooksManagerScreen: React.FC<{
  lang: LanguageCode;
  notebooks: Notebook[];
  categories: Category[];
  notes: Note[];
  onCreateNotebook: (name: string, colour: string) => void;
  onRenameNotebook: (id: string, name: string) => void;
  onDeleteNotebook: (id: string, targetNotebookId: string | 'trash') => void;
  onCreateCategory: (notebookId: string, name: string) => void;
  onDeleteCategory: (id: string) => void;
  onExportNotebookZip: (nb: Notebook) => void;
}> = ({
  lang,
  notebooks,
  categories,
  notes,
  onCreateNotebook,
  onRenameNotebook,
  onDeleteNotebook,
  onCreateCategory,
  onDeleteCategory,
  onExportNotebookZip,
}) => {
  const [newNbName, setNewNbName] = useState('');
  const [newNbColor, setNewNbColor] = useState('#4f46e5');
  const [catInputs, setCatInputs] = useState<Record<string, string>>({});
  const [deleteTarget, setDeleteTarget] = useState<Notebook | null>(null);
  const [moveToId, setMoveToId] = useState<string>('trash');

  const activeNotebooks = notebooks.filter((n) => !n.deleted);

  return (
    <div style={{ maxWidth: '760px', margin: '0 auto', display: 'flex', flexDirection: 'column', gap: '14px' }}>
      <h2 style={{ margin: 0 }}>{t(lang, 'notebooks')}</h2>

      <div className="card" style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
        <label
          title="Color"
          style={{
            width: '32px',
            height: '32px',
            borderRadius: '999px',
            background: newNbColor,
            flexShrink: 0,
            cursor: 'pointer',
            overflow: 'hidden',
            display: 'inline-flex',
          }}
        >
          <input
            type="color"
            value={newNbColor}
            onChange={(e) => setNewNbColor(e.target.value)}
            style={{ opacity: 0, width: '100%', height: '100%', cursor: 'pointer' }}
          />
        </label>
        <input
          type="text"
          className="input"
          style={{ flex: 1, minWidth: 0 }}
          value={newNbName}
          onChange={(e) => setNewNbName(e.target.value)}
          placeholder={t(lang, 'newNotebook')}
        />
        <button
          type="button"
          className="btn btn-primary"
          style={{ flexShrink: 0, padding: '0 14px', minHeight: '40px' }}
          onClick={() => {
            if (!newNbName.trim()) return;
            onCreateNotebook(newNbName.trim(), newNbColor);
            setNewNbName('');
          }}
        >
          <FolderPlus size={15} /> {t(lang, 'create')}
        </button>
      </div>

      {activeNotebooks.map((nb) => {
        const nbCats = categories.filter((c) => c.notebookId === nb.id && !c.deleted);
        const count = notes.filter((n) => n.notebookId === nb.id && !n.deleted).length;
        return (
          <div key={nb.id} className="card" style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', minWidth: 0, flex: 1 }}>
                <span style={{ width: '12px', height: '12px', borderRadius: '999px', background: nb.colour, flexShrink: 0 }} />
                <strong style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontSize: '15px' }}>{nb.name}</strong>
                <span className="chip" style={{ flexShrink: 0 }}>{count}</span>
              </div>
              <div style={{ display: 'flex', gap: '6px', flexShrink: 0 }}>
                <button
                  type="button"
                  className="v2-icon-pill"
                  title={t(lang, 'rename')}
                  aria-label={t(lang, 'rename')}
                  onClick={() => {
                    const next = window.prompt(t(lang, 'rename'), nb.name);
                    if (next?.trim()) onRenameNotebook(nb.id, next.trim());
                  }}
                >
                  <Pencil size={14} />
                </button>
                <button
                  type="button"
                  className="v2-icon-pill"
                  title="ZIP"
                  aria-label="ZIP"
                  onClick={() => onExportNotebookZip(nb)}
                >
                  <Download size={14} />
                </button>
                {activeNotebooks.length > 1 && (
                  <button
                    type="button"
                    className="v2-icon-pill danger"
                    title={t(lang, 'delete')}
                    aria-label={t(lang, 'delete')}
                    onClick={() => {
                      setDeleteTarget(nb);
                      setMoveToId('trash');
                    }}
                  >
                    <Trash2 size={14} />
                  </button>
                )}
              </div>
            </div>

            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', alignItems: 'center' }}>
              {nbCats.map((cat) => (
                <span key={cat.id} className="chip">
                  {cat.name}
                  <button
                    type="button"
                    onClick={() => onDeleteCategory(cat.id)}
                    style={{ border: 'none', background: 'transparent', cursor: 'pointer', padding: '0 2px' }}
                    aria-label={t(lang, 'delete')}
                  >
                    ×
                  </button>
                </span>
              ))}
              <input
                type="text"
                className="input"
                style={{ width: '160px', minHeight: '34px', fontSize: '13px' }}
                value={catInputs[nb.id] || ''}
                onChange={(e) => setCatInputs((p) => ({ ...p, [nb.id]: e.target.value }))}
                placeholder={t(lang, 'newCategory')}
              />
              <button
                type="button"
                className="btn"
                style={{ minHeight: '34px', fontSize: '12px' }}
                onClick={() => {
                  const val = (catInputs[nb.id] || '').trim();
                  if (!val) return;
                  onCreateCategory(nb.id, val);
                  setCatInputs((p) => ({ ...p, [nb.id]: '' }));
                }}
              >
                {t(lang, 'add')}
              </button>
            </div>
          </div>
        );
      })}

      {deleteTarget && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.5)', zIndex: 70, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '16px' }}>
          <div className="card" style={{ maxWidth: '400px', width: '100%', display: 'flex', flexDirection: 'column', gap: '12px' }}>
            <h3 style={{ margin: 0 }}>{t(lang, 'deleteNotebookTitle')}: {deleteTarget.name}</h3>
            <select className="input" value={moveToId} onChange={(e) => setMoveToId(e.target.value)}>
              <option value="trash">{t(lang, 'deleteNotebookTrash')}</option>
              {activeNotebooks.filter((n) => n.id !== deleteTarget.id).map((n) => (
                <option key={n.id} value={n.id}>{t(lang, 'deleteNotebookMove')}: {n.name}</option>
              ))}
            </select>
            <div style={{ display: 'flex', gap: '8px', justifyContent: 'flex-end' }}>
              <button type="button" className="btn" onClick={() => setDeleteTarget(null)}>{t(lang, 'cancel')}</button>
              <button
                type="button"
                className="btn btn-danger"
                onClick={() => {
                  onDeleteNotebook(deleteTarget.id, moveToId);
                  setDeleteTarget(null);
                }}
              >
                {t(lang, 'confirm')}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

/* 2. Tags Manager */
export const TagsManagerScreen: React.FC<{
  lang: LanguageCode;
  tags: Tag[];
  notes: Note[];
  onCreateTag: (name: string) => void;
  onRenameTag: (id: string, name: string) => void;
  onMergeTags: (sourceId: string, targetId: string) => void;
  onDeleteTag: (id: string) => void;
  onFilterByTag: (tagId: string) => void;
}> = ({ lang, tags, notes, onCreateTag, onRenameTag, onMergeTags, onDeleteTag, onFilterByTag }) => {
  const [name, setName] = useState('');
  const activeTags = tags.filter((tg) => !tg.deleted);

  return (
    <div style={{ maxWidth: '760px', margin: '0 auto', display: 'flex', flexDirection: 'column', gap: '14px' }}>
      <h2 style={{ margin: 0 }}>{t(lang, 'tags')}</h2>
      <div className="card" style={{ display: 'flex', gap: '8px' }}>
        <input
          type="text"
          className="input"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder={t(lang, 'newTag')}
        />
        <button
          type="button"
          className="btn btn-primary"
          onClick={() => {
            if (!name.trim()) return;
            onCreateTag(name.trim());
            setName('');
          }}
        >
          {t(lang, 'create')}
        </button>
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
        {activeTags.map((tg) => {
          const count = notes.filter((n) => !n.deleted && n.tagIds.includes(tg.id)).length;
          return (
            <div key={tg.id} className="card" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '8px' }}>
              <button type="button" className="chip" style={{ cursor: 'pointer', fontSize: '14px' }} onClick={() => onFilterByTag(tg.id)}>
                #{tg.name} ({count})
              </button>
              <div style={{ display: 'flex', gap: '6px' }}>
                <button
                  type="button"
                  className="btn"
                  style={{ minHeight: '34px', fontSize: '12px' }}
                  onClick={() => {
                    const next = window.prompt(t(lang, 'rename'), tg.name);
                    if (next?.trim()) onRenameTag(tg.id, next.trim());
                  }}
                >
                  {t(lang, 'rename')}
                </button>
                {activeTags.length > 1 && (
                  <button
                    type="button"
                    className="btn"
                    style={{ minHeight: '34px', fontSize: '12px' }}
                    onClick={() => {
                      const target = activeTags.find((x) => x.id !== tg.id);
                      if (target && window.confirm(`${t(lang, 'merge')} #${tg.name} -> #${target.name}?`)) {
                        onMergeTags(tg.id, target.id);
                      }
                    }}
                  >
                    <GitMerge size={14} /> {t(lang, 'merge')}
                  </button>
                )}
                <button type="button" className="btn btn-danger" style={{ minHeight: '34px', fontSize: '12px' }} onClick={() => onDeleteTag(tg.id)}>
                  <Trash2 size={14} />
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};

/* 3. Trash Screen */
export const TrashScreen: React.FC<{
  lang: LanguageCode;
  notes: Note[];
  onRestore: (id: string) => void;
  onDeleteForever: (id: string) => void;
  onEmptyTrash: () => void;
}> = ({ lang, notes, onRestore, onDeleteForever, onEmptyTrash }) => {
  const trashed = notes.filter((n) => n.deleted);
  return (
    <div style={{ maxWidth: '760px', margin: '0 auto', display: 'flex', flexDirection: 'column', gap: '14px' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <h2 style={{ margin: 0 }}>{t(lang, 'trash')}</h2>
        {trashed.length > 0 && (
          <button
            type="button"
            className="btn btn-danger"
            onClick={() => {
              if (window.confirm(t(lang, 'emptyTrash') + '?')) onEmptyTrash();
            }}
          >
            {t(lang, 'emptyTrash')}
          </button>
        )}
      </div>

      {trashed.length === 0 ? (
        <div className="card" style={{ textAlign: 'center', padding: '32px' }}>
          <div style={{ fontWeight: 700, marginBottom: '6px' }}>{t(lang, 'noTrashTitle')}</div>
          <div style={{ fontSize: '13px', color: 'var(--text-muted)' }}>{t(lang, 'noTrashDesc')}</div>
        </div>
      ) : (
        trashed.map((n) => (
          <div key={n.id} className="card" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
            <div>
              <div style={{ fontWeight: 600 }}>{getDisplayTitle(n, t(lang, 'untitledNote'))}</div>
              <div style={{ fontSize: '12px', color: 'var(--text-muted)' }}>{formatDateTimeIN(n.deletedAt || n.updatedAt)}</div>
            </div>
            <div style={{ display: 'flex', gap: '8px' }}>
              <button type="button" className="btn" onClick={() => onRestore(n.id)}>
                <RotateCcw size={14} /> {t(lang, 'restore')}
              </button>
              <button
                type="button"
                className="btn btn-danger"
                onClick={() => {
                  if (window.confirm(t(lang, 'deleteForever') + '?')) onDeleteForever(n.id);
                }}
              >
                {t(lang, 'deleteForever')}
              </button>
            </div>
          </div>
        ))
      )}
    </div>
  );
};

/* 4. Version History Screen */
export const VersionHistoryScreen: React.FC<{
  lang: LanguageCode;
  note: Note | null;
  snapshots: Snapshot[];
  onRestoreSnapshot: (snap: Snapshot) => void;
  onDeleteSnapshot: (id: string) => void;
  onBack: () => void;
}> = ({ lang, note, snapshots, onRestoreSnapshot, onDeleteSnapshot, onBack }) => {
  const [selected, setSelected] = useState<Snapshot | null>(snapshots[0] || null);
  return (
    <div style={{ maxWidth: '820px', margin: '0 auto', display: 'flex', flexDirection: 'column', gap: '14px' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
        <button type="button" className="btn" onClick={onBack}>{t(lang, 'back')}</button>
        <h2 style={{ margin: 0 }}>{t(lang, 'versionHistory')}: {note ? getDisplayTitle(note, t(lang, 'untitledNote')) : ''}</h2>
      </div>

      {snapshots.length === 0 ? (
        <div className="card" style={{ padding: '24px', textAlign: 'center', color: 'var(--text-muted)' }}>
          {t(lang, 'noNotesTitle')}
        </div>
      ) : (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: '12px' }}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
            {snapshots.map((s) => (
              <div
                key={s.id}
                className="card"
                onClick={() => setSelected(s)}
                style={{ cursor: 'pointer', borderColor: selected?.id === s.id ? 'var(--accent)' : 'var(--border)' }}
              >
                <div style={{ fontWeight: 600, fontSize: '14px' }}>{formatDateTimeIN(s.createdAt)}</div>
                <div style={{ fontSize: '12px', color: 'var(--text-muted)' }}>{s.reason}</div>
              </div>
            ))}
          </div>
          {selected && (
            <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
              <div style={{ fontWeight: 700 }}>{selected.title || t(lang, 'untitledNote')}</div>
              <pre style={{ whiteSpace: 'pre-wrap', fontFamily: 'inherit', fontSize: '13px', maxHeight: '300px', overflowY: 'auto', margin: 0 }}>
                {selected.plainText}
              </pre>
              <div style={{ display: 'flex', gap: '8px' }}>
                <button type="button" className="btn btn-primary" onClick={() => onRestoreSnapshot(selected)}>
                  <RotateCcw size={14} /> {t(lang, 'restore')}
                </button>
                <button type="button" className="btn btn-danger" onClick={() => onDeleteSnapshot(selected.id)}>
                  {t(lang, 'delete')}
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};

/* 5. Backup, Restore & Import Screen */
export const BackupExportScreen: React.FC<{
  lang: LanguageCode;
  notebooks: Notebook[];
  notes: Note[];
  onImportFiles: (files: FileList) => void;
  onAfterRestore: () => Promise<void>;
  onToast: (msg: string) => void;
}> = ({ lang, notebooks, notes, onImportFiles, onAfterRestore, onToast }) => {
  const [preview, setPreview] = useState<BackupPreview | null>(null);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      const p = await parseAndPreviewBackup(text);
      setPreview(p);
    } catch {
      onToast('Invalid backup JSON');
    }
  };

  return (
    <div style={{ maxWidth: '760px', margin: '0 auto', display: 'flex', flexDirection: 'column', gap: '14px' }}>
      <h2 style={{ margin: 0 }}>{t(lang, 'backupExport')}</h2>

      <div className="card" style={{ display: 'flex', flexWrap: 'wrap', gap: '10px' }}>
        <button type="button" className="btn btn-primary" onClick={() => exportFullBackupJson()}>
          {t(lang, 'backupMyDataBtn')}
        </button>

        <label className="btn" style={{ cursor: 'pointer' }}>
          <Upload size={16} /> {t(lang, 'restoreBackupBtn')}
          <input type="file" accept=".json" hidden onChange={handleFileChange} />
        </label>

        <label className="btn" style={{ cursor: 'pointer' }}>
          <Upload size={16} /> {t(lang, 'importFiles')}
          <input
            type="file"
            accept=".md,.markdown,.txt"
            multiple
            hidden
            onChange={(e) => {
              if (e.target.files && e.target.files.length > 0) {
                onImportFiles(e.target.files);
              }
              e.target.value = '';
            }}
          />
        </label>
      </div>

      {preview && (
        <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: '10px', borderColor: 'var(--accent)' }}>
          <strong>{t(lang, 'restoreBackupBtn')}</strong>
          <div style={{ fontSize: '14px' }}>
            Notes: {preview.notesCount} • Notebooks: {preview.notebooksCount} • Tags: {preview.tagsCount} • Attachments: {preview.attachmentsCount} • Conflicts: {preview.conflictsCount}
          </div>
          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
            <button
              type="button"
              className="btn btn-primary"
              onClick={async () => {
                await applyBackupRestore(preview, 'merge');
                setPreview(null);
                await onAfterRestore();
                onToast(t(lang, 'saved'));
              }}
            >
              {t(lang, 'merge')}
            </button>
            <button
              type="button"
              className="btn btn-danger"
              onClick={async () => {
                if (window.confirm('Replace all local data with this backup?')) {
                  await applyBackupRestore(preview, 'replace');
                  setPreview(null);
                  await onAfterRestore();
                  onToast(t(lang, 'saved'));
                }
              }}
            >
              Replace all
            </button>
            <button type="button" className="btn" onClick={() => setPreview(null)}>{t(lang, 'cancel')}</button>
          </div>
        </div>
      )}

      <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
        <h3 style={{ margin: 0, fontSize: '15px' }}>{t(lang, 'exportNotebookZip')}</h3>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
          {notebooks.filter((n) => !n.deleted).map((nb) => (
            <button
              key={nb.id}
              type="button"
              className="btn"
              onClick={() => exportNotebookAsZip(nb, notes.filter((n) => n.notebookId === nb.id && !n.deleted))}
            >
              {nb.name} (.zip)
            </button>
          ))}
        </div>
      </div>
    </div>
  );
};

/* 6. Sync & Conflicts Screen */
export const SyncConflictsScreen: React.FC<{
  lang: LanguageCode;
  syncState: SyncState;
  conflicts: ConflictNotice[];
  isSignedIn: boolean;
  onSyncNow: () => void;
  onOpenNote: (id: string) => void;
  onResolveConflict: (id: string) => void;
}> = ({ lang, syncState, conflicts, isSignedIn, onSyncNow, onOpenNote, onResolveConflict }) => (
  <div style={{ maxWidth: '760px', margin: '0 auto', display: 'flex', flexDirection: 'column', gap: '14px' }}>
    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
      <h2 style={{ margin: 0 }}>{t(lang, 'syncStatusTitle')}</h2>
      {isSignedIn && (
        <button type="button" className="btn btn-primary" onClick={onSyncNow}>{t(lang, 'syncNow')}</button>
      )}
    </div>

    <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
      <div><strong>{t(lang, 'lastSynced')}:</strong> {syncState.lastSyncAt ? formatDateTimeIN(syncState.lastSyncAt) : t(lang, 'neverSynced')}</div>
      <div><strong>{t(lang, 'notesSyncedCount')}:</strong> {syncState.syncedNotesCount}</div>
      <div><strong>Pending queue:</strong> {syncState.pendingQueue.length}</div>
      {syncState.lastError && <div style={{ color: 'var(--danger)' }}>{syncState.lastError}</div>}
    </div>

    {conflicts.filter((c) => !c.resolved).map((c) => (
      <div key={c.id} className="card" style={{ borderColor: 'var(--warning)', display: 'flex', flexDirection: 'column', gap: '8px' }}>
        <div style={{ fontWeight: 700, color: 'var(--warning)' }}>{t(lang, 'conflictDetected')}</div>
        <div style={{ fontSize: '14px' }}>{c.originalTitle} ↔ {c.conflictTitle}</div>
        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
          <button type="button" className="btn" onClick={() => onOpenNote(c.noteId)}>{c.originalTitle}</button>
          <button type="button" className="btn" onClick={() => onOpenNote(c.conflictNoteId)}>{c.conflictTitle}</button>
          <button type="button" className="btn btn-primary" onClick={() => onResolveConflict(c.id)}>{t(lang, 'resolveConflict')}</button>
        </div>
      </div>
    ))}
  </div>
);

/* 7. Help & Shortcuts Screen */
export const HelpScreen: React.FC<{ lang: LanguageCode }> = ({ lang }) => {
  const isHi = lang === 'hi';
  const sections = isHi
    ? [
        {
          title: '1. शुरुआत करें (Home और नोट्स)',
          items: [
            'नीचे दाईं ओर "+ नया नोट" बटन दबाकर टेक्स्ट, चेकलिस्ट, कोड या प्रश्न नोट बनाएँ।',
            'साइडबार (ऊपर बाईं ओर 2-लाइन आइकॉन) से All Notes, Pinned, Favourites और Tasks पर सीधे जाएँ।',
          ],
        },
        {
          title: '2. तेज़ खोज (Top-Bar Search Overlay)',
          items: [
            'टॉप बार के 🔍 आइकॉन पर टैप करते ही वहीं एक साफ़ सर्च बार खुल जाता है।',
            'नतीजों को छाँटने के लिए "फ़िल्टर" पिल पर टैप करें—वहाँ Notebook, Tag, Type, Date, Pinned और Archived विकल्प मिलेंगे।',
          ],
        },
        {
          title: '3. संगठन (Notebooks और Tags)',
          items: [
            'साइडबार → "नोटबुक प्रबंधन" से नई नोटबुक बनाएँ, रंग चुनें और अनुभाग (Section) जोड़ें।',
            'हर कार्ड के दाईं ओर आइकॉन बटन हैं: ✏️ नाम बदलें, ↓ ZIP एक्सपोर्ट और 🗑 डिलीट।',
            '"Tags" स्क्रीन से एक या कई नोट्स को एक विषय के नीचे जोड़ें।',
          ],
        },
        {
          title: '4. स्मार्ट एडिटर फ़ीचर',
          items: [
            'Code ब्लॉक में वन-टैप Copy बटन है। Checklist में पूरे हुए टास्क सीधे Tasks स्क्रीन में दिखते हैं।',
            'Question ब्लॉक, Toggle ब्लॉक, Heading collapse, Table और Image भी एक ही नोट में जोड़ सकते हैं।',
          ],
        },
        {
          title: '5. सुरक्षा, सिंक और बैकअप',
          items: [
            'Settings → Security से 4–8 अंकों का App Lock PIN लगाएँ और रिकवरी फ़्रेज़ सुरक्षित रखें।',
            'आपका डेटा पहले फ़ोन (IndexedDB) में सुरक्षित रहता है। Settings → Backup से कभी भी JSON/ZIP बैकअप लें।',
          ],
        },
        {
          title: '6. ऐप अपडेट करना (1-टैप Auto-Update)',
          items: [
            'साइडबार या Settings → About में "अपडेट जाँचें" बटन दबाएँ।',
            'नया वर्ज़न मिलने पर वही बटन "डाउनलोड और इंस्टॉल करें" में बदल जाता है—पुराने नोट्स सुरक्षित रहते हैं।',
          ],
        },
      ]
    : [
        {
          title: '1. Getting Started (Home & Notes)',
          items: [
            'Tap "+ New note" at the bottom-right to create a text, checklist, code, or question note.',
            'Use the 2-line menu icon (top-left) to jump to All Notes, Pinned, Favourites, and Tasks.',
          ],
        },
        {
          title: '2. Fast Search (Top-Bar Overlay)',
          items: [
            'Tap the 🔍 icon in the top bar to expand the live search bar right in place.',
            'Tap the "Filters" pill to filter by Notebook, Tag, Type, Date, Pinned, or Archived notes.',
          ],
        },
        {
          title: '3. Organize (Notebooks & Tags)',
          items: [
            'Open Sidebar → "Manage Notebooks" to create notebooks, pick a colour dot, and add sections.',
            'Use the compact right-side icons on every card: ✏️ Rename, ↓ ZIP export, and 🗑 Delete.',
            'Group related notes across notebooks using Tags.',
          ],
        },
        {
          title: '4. Rich Editor Blocks',
          items: [
            'Code blocks include a one-tap Copy button. Checklist items appear automatically in Tasks.',
            'Insert Question blocks, collapsible headings, Toggle blocks, Tables, and Images inside any note.',
          ],
        },
        {
          title: '5. Security, Sync & Backup',
          items: [
            'Set a 4–8 digit App Lock PIN in Settings → Security and save your recovery phrase.',
            'All notes live locally in IndexedDB first. Use Settings → Backup to save JSON/ZIP backups anytime.',
          ],
        },
        {
          title: '6. Updating the App (1-Tap Auto-Update)',
          items: [
            'Tap "Check for Updates" from the Sidebar or Settings → About.',
            'When a newer version is available, the same button switches to "Download & Install" — your notes stay intact.',
          ],
        },
      ];

  return (
    <div className="v2-settings">
      <h2 style={{ margin: '0 4px', fontSize: '22px', fontWeight: 700, lineHeight: 1.3 }}>
        {isHi ? 'उपयोगकर्ता गाइड और सहायता' : 'User Guide & Help'}
      </h2>

      {sections.map((sec) => (
        <section key={sec.title} className="v2-group">
          <div className="v2-group-header">{sec.title}</div>
          <div className="v2-group-card" style={{ gap: '8px' }}>
            {sec.items.map((line, i) => (
              <div
                key={i}
                style={{
                  fontSize: '14px',
                  lineHeight: 1.55,
                  color: 'var(--text-secondary)',
                }}
              >
                • {line}
              </div>
            ))}
          </div>
        </section>
      ))}
    </div>
  );
};
