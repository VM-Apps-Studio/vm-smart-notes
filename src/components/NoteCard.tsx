import React from 'react';
import { CheckSquare, Lock, Pin, Star } from 'lucide-react';
import { Category, LanguageCode, Notebook, Note, Tag } from '../types/models';
import { formatDateTimeIN, getDisplayTitle } from '../lib/noteUtils';
import { t } from '../lib/i18n';

interface NoteCardProps {
  note: Note;
  notebook?: Notebook;
  category?: Category;
  tags: Tag[];
  lang: LanguageCode;
  selected?: boolean;
  onSelect: () => void;
}

export const NoteCard: React.FC<NoteCardProps> = ({
  note,
  notebook,
  category,
  tags,
  lang,
  selected,
  onSelect,
}) => {
  const title = getDisplayTitle(note, t(lang, 'untitledNote'));
  const preview = note.locked
    ? '🔒 • • • • • •'
    : (note.plainText || '').replace(/\n+/g, ' ').slice(0, 120);
  const noteTags = tags.filter((tg) => note.tagIds.includes(tg.id));

  return (
    <button
      type="button"
      onClick={onSelect}
      className="card"
      style={{
        width: '100%',
        textAlign: 'left',
        cursor: 'pointer',
        border: 'none',
        borderRadius: 'var(--radius-lg)',
        background: note.colourLabel
          ? `color-mix(in srgb, ${note.colourLabel} 10%, var(--surface-default))`
          : 'var(--surface-default)',
        boxShadow: selected
          ? '0 0 0 2px var(--accent)'
          : 'var(--shadow-sm)',
        display: 'flex',
        flexDirection: 'column',
        gap: '6px',
      }}
    >
      <div
        style={{
          display: 'flex',
          alignItems: 'flex-start',
          justifyContent: 'space-between',
          gap: '8px',
        }}
      >
        <div
          style={{
            fontWeight: 700,
            fontSize: '15px',
            color: 'var(--text-primary)',
            lineHeight: 1.4,
          }}
        >
          {title}
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: '4px', flexShrink: 0 }}>
          {note.pinned && <Pin size={14} style={{ color: 'var(--accent)' }} />}
          {note.favourite && <Star size={14} style={{ color: '#eab308', fill: '#eab308' }} />}
          {note.locked && <Lock size={14} style={{ color: 'var(--warning)' }} />}
        </div>
      </div>

      {preview && (
        <div
          style={{
            fontSize: '13px',
            color: 'var(--text-secondary)',
            lineHeight: 1.5,
            display: '-webkit-box',
            WebkitLineClamp: 2,
            WebkitBoxOrient: 'vertical',
            overflow: 'hidden',
          }}
        >
          {preview}
        </div>
      )}

      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          gap: '6px',
          marginTop: '4px',
        }}
      >
        {notebook && (
          <span
            className="chip"
            style={{
              border: 'none',
              background: `color-mix(in srgb, ${notebook.colour} 16%, transparent)`,
              color: notebook.colour,
              fontWeight: 600,
            }}
          >
            {notebook.name}
            {category ? ` / ${category.name}` : ''}
          </span>
        )}
        {note.checklistTotal > 0 && (
          <span className="chip" style={{ border: 'none', background: 'var(--surface-high)' }}>
            <CheckSquare size={12} /> {note.checklistDone}/{note.checklistTotal}
          </span>
        )}
        {noteTags.slice(0, 3).map((tg) => (
          <span
            key={tg.id}
            className="chip"
            style={{ border: 'none', background: 'var(--surface-high)' }}
          >
            #{tg.name}
          </span>
        ))}
        <span style={{ marginLeft: 'auto', fontSize: '11px', color: 'var(--text-muted)' }}>
          {formatDateTimeIN(note.updatedAt)}
        </span>
      </div>
    </button>
  );
};
