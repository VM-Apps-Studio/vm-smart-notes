import React from 'react';
import { CheckCircle2, Circle, ExternalLink } from 'lucide-react';
import { ExtractedTaskItem, LanguageCode, Note } from '../types/models';
import { extractChecklistsFromContent, getDisplayTitle, getTaskDateGroup } from '../lib/noteUtils';
import { t } from '../lib/i18n';

interface TasksScreenProps {
  lang: LanguageCode;
  notes: Note[];
  onOpenNote: (noteId: string) => void;
  onToggleTaskInNote: (noteId: string, blockId: string) => void;
}

export const TasksScreen: React.FC<TasksScreenProps> = ({
  lang,
  notes,
  onOpenNote,
  onToggleTaskInNote,
}) => {
  const allItems: ExtractedTaskItem[] = [];
  for (const n of notes) {
    if (n.deleted || n.archived || n.locked) continue;
    const { items } = extractChecklistsFromContent(n.id, getDisplayTitle(n, t(lang, 'untitledNote')), n.notebookId, n.content);
    allItems.push(...items);
  }

  const groups: Record<'overdue' | 'today' | 'upcoming' | 'nodate' | 'completed', ExtractedTaskItem[]> = {
    overdue: [],
    today: [],
    upcoming: [],
    nodate: [],
    completed: [],
  };

  for (const item of allItems) {
    const grp = getTaskDateGroup(item.dueDate, item.checked);
    groups[grp].push(item);
  }

  const sections: Array<{ key: keyof typeof groups; label: string }> = [
    { key: 'overdue', label: t(lang, 'overdue') },
    { key: 'today', label: t(lang, 'today') },
    { key: 'upcoming', label: t(lang, 'upcoming') },
    { key: 'nodate', label: t(lang, 'noDate') },
    { key: 'completed', label: t(lang, 'completed') },
  ];

  return (
    <div style={{ maxWidth: '760px', margin: '0 auto', display: 'flex', flexDirection: 'column', gap: '14px' }}>
      <h2 style={{ margin: 0 }}>{t(lang, 'tasks')}</h2>

      {allItems.length === 0 ? (
        <div className="card" style={{ textAlign: 'center', padding: '32px' }}>
          <div style={{ fontWeight: 700, marginBottom: '6px' }}>{t(lang, 'noTasksTitle')}</div>
          <div style={{ fontSize: '13px', color: 'var(--text-muted)' }}>{t(lang, 'noTasksDesc')}</div>
        </div>
      ) : (
        sections.map((sec) => {
          const list = groups[sec.key];
          if (list.length === 0) return null;
          return (
            <section key={sec.key} className="card" style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
              <h3 style={{ margin: 0, fontSize: '15px', color: sec.key === 'overdue' ? 'var(--danger)' : 'var(--text-primary)' }}>
                {sec.label} ({list.length})
              </h3>
              {list.map((item, idx) => (
                <div
                  key={`${item.noteId}-${item.blockId || idx}`}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '10px',
                    padding: '6px 0',
                    borderTop: idx > 0 ? '1px solid var(--border)' : 'none',
                  }}
                >
                  <button
                    type="button"
                    className="icon-btn"
                    onClick={() => onToggleTaskInNote(item.noteId, item.blockId)}
                    aria-label={item.text || 'Toggle task'}
                  >
                    {item.checked ? <CheckCircle2 size={20} style={{ color: 'var(--success)' }} /> : <Circle size={20} />}
                  </button>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ textDecoration: item.checked ? 'line-through' : 'none', opacity: item.checked ? 0.6 : 1 }}>
                      {item.text || t(lang, 'untitledNote')}
                    </div>
                    <div style={{ fontSize: '12px', color: 'var(--text-muted)' }}>
                      {item.noteTitle} {item.dueDate ? `• ${item.dueDate}` : ''}
                    </div>
                  </div>
                  <button
                    type="button"
                    className="icon-btn"
                    onClick={() => onOpenNote(item.noteId)}
                    aria-label={item.noteTitle}
                  >
                    <ExternalLink size={16} />
                  </button>
                </div>
              ))}
            </section>
          );
        })
      )}
    </div>
  );
};
