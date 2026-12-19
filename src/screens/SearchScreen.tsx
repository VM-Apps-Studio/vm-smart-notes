import React, { useEffect, useState } from 'react';
import { Archive, Pin, SlidersHorizontal, X } from 'lucide-react';
import { Category, LanguageCode, Notebook, Note, Tag } from '../types/models';
import {
  ContentTypeFilter,
  DateRangeFilter,
  NoteSearchIndex,
  SearchFilters,
  SearchResultItem,
} from '../lib/search';
import { t } from '../lib/i18n';
import { formatDateTimeIN, getDisplayTitle } from '../lib/noteUtils';
import { addSearchHistory, clearSearchHistory, getSearchHistory } from '../lib/db';

interface SearchScreenProps {
  lang: LanguageCode;
  notes: Note[];
  notebooks: Notebook[];
  categories: Category[];
  tags: Tag[];
  searchIndex: NoteSearchIndex;
  unlockedIds: Set<string>;
  externalQuery?: string;
  onExternalQueryChange?: (q: string) => void;
  onOpenNote: (noteId: string, query: string) => void;
}

export const SearchScreen: React.FC<SearchScreenProps> = ({
  lang,
  notes,
  notebooks,
  categories,
  tags,
  searchIndex,
  unlockedIds,
  externalQuery = '',
  onExternalQueryChange,
  onOpenNote,
}) => {
  const [filters, setFilters] = useState<SearchFilters>({
    query: externalQuery,
    contentType: 'all',
    dateRange: 'all',
  });
  const [showFilters, setShowFilters] = useState(false);
  const [debouncedQuery, setDebouncedQuery] = useState(externalQuery);
  const [history, setHistory] = useState<string[]>([]);

  useEffect(() => {
    setFilters((f) => ({ ...f, query: externalQuery }));
  }, [externalQuery]);

  useEffect(() => {
    getSearchHistory().then(setHistory);
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedQuery(filters.query);
      if (filters.query.trim().length >= 2) {
        addSearchHistory(filters.query.trim()).then(setHistory);
      }
    }, 180);
    return () => window.clearTimeout(timer);
  }, [filters.query]);

  const setQuery = (q: string) => {
    setFilters((f) => ({ ...f, query: q }));
    onExternalQueryChange?.(q);
  };

  const activeFilterCount =
    (filters.notebookId ? 1 : 0) +
    (filters.categoryId ? 1 : 0) +
    (filters.tagId ? 1 : 0) +
    (filters.contentType && filters.contentType !== 'all' ? 1 : 0) +
    (filters.dateRange && filters.dateRange !== 'all' ? 1 : 0) +
    (filters.pinnedOnly ? 1 : 0) +
    (filters.includeArchived ? 1 : 0);

  const hasAnyFilter = Boolean(filters.query) || activeFilterCount > 0;

  const results: SearchResultItem[] = searchIndex.search(
    notes,
    { ...filters, query: debouncedQuery },
    unlockedIds,
  );

  const highlightSnippet = (snippet: string, q: string) => {
    if (!q.trim()) return snippet;
    const idx = snippet.toLowerCase().indexOf(q.trim().toLowerCase());
    if (idx === -1) return snippet;
    return (
      <>
        {snippet.slice(0, idx)}
        <mark className="search-hl">{snippet.slice(idx, idx + q.trim().length)}</mark>
        {snippet.slice(idx + q.trim().length)}
      </>
    );
  };

  return (
    <div
      style={{
        maxWidth: '820px',
        margin: '0 auto',
        display: 'flex',
        flexDirection: 'column',
        gap: '12px',
      }}
    >
      {/* Compact Results + Filters Toggle Row */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '8px',
        }}
      >
        <div style={{ fontSize: '13px', color: 'var(--text-muted)', fontWeight: 600 }}>
          {results.length} {t(lang, 'matchesFound')}
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
          {hasAnyFilter && (
            <button
              type="button"
              className="v2-btn"
              style={{ minHeight: '34px', padding: '0 12px', fontSize: '12px' }}
              onClick={() => {
                setFilters({ query: '', contentType: 'all', dateRange: 'all' });
                onExternalQueryChange?.('');
              }}
            >
              <X size={14} /> {t(lang, 'clearFilters')}
            </button>
          )}
          <button
            type="button"
            className={`v2-btn ${showFilters || activeFilterCount > 0 ? 'v2-btn-primary' : ''}`}
            style={{ minHeight: '34px', padding: '0 12px', fontSize: '12px' }}
            onClick={() => setShowFilters((v) => !v)}
          >
            <SlidersHorizontal size={14} />
            {lang === 'hi' ? 'फ़िल्टर' : 'Filters'}
            {activeFilterCount > 0 ? ` (${activeFilterCount})` : ''}
          </button>
        </div>
      </div>

      {/* Collapsible Border-Free Filter Panel */}
      {showFilters && (
        <div className="v2-group-card" style={{ gap: '10px' }}>
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
              gap: '8px',
            }}
          >
            <select
              className="v2-select"
              value={filters.notebookId || ''}
              onChange={(e) =>
                setFilters((f) => ({
                  ...f,
                  notebookId: e.target.value || undefined,
                  categoryId: undefined,
                }))
              }
              aria-label={t(lang, 'filterNotebook')}
            >
              <option value="">{t(lang, 'filterNotebook')}</option>
              {notebooks
                .filter((n) => !n.deleted)
                .map((nb) => (
                  <option key={nb.id} value={nb.id}>
                    {nb.name}
                  </option>
                ))}
            </select>

            <select
              className="v2-select"
              value={filters.tagId || ''}
              onChange={(e) =>
                setFilters((f) => ({ ...f, tagId: e.target.value || undefined }))
              }
              aria-label={t(lang, 'filterTag')}
            >
              <option value="">{t(lang, 'filterTag')}</option>
              {tags
                .filter((tg) => !tg.deleted)
                .map((tg) => (
                  <option key={tg.id} value={tg.id}>
                    #{tg.name}
                  </option>
                ))}
            </select>

            <select
              className="v2-select"
              value={filters.contentType || 'all'}
              onChange={(e) =>
                setFilters((f) => ({
                  ...f,
                  contentType: e.target.value as ContentTypeFilter,
                }))
              }
              aria-label={t(lang, 'filterType')}
            >
              <option value="all">{t(lang, 'filterType')}</option>
              <option value="text">{t(lang, 'paragraph')}</option>
              <option value="code">{t(lang, 'codeBlock')}</option>
              <option value="checklist">{t(lang, 'checklist')}</option>
              <option value="question">{t(lang, 'questionBlock')}</option>
              <option value="table">{t(lang, 'tableBlock')}</option>
              <option value="image">{t(lang, 'imageBlock')}</option>
            </select>

            <select
              className="v2-select"
              value={filters.dateRange || 'all'}
              onChange={(e) =>
                setFilters((f) => ({
                  ...f,
                  dateRange: e.target.value as DateRangeFilter,
                }))
              }
              aria-label={t(lang, 'filterDate')}
            >
              <option value="all">{t(lang, 'filterDate')}</option>
              <option value="today">{t(lang, 'today')}</option>
              <option value="yesterday">{lang === 'hi' ? 'कल' : 'Yesterday'}</option>
              <option value="week">{lang === 'hi' ? 'इस सप्ताह' : 'This week'}</option>
              <option value="month">{lang === 'hi' ? 'इस महीने' : 'This month'}</option>
              <option value="last_month">{lang === 'hi' ? 'पिछले महीने' : 'Last month'}</option>
              <option value="year">{lang === 'hi' ? 'इस वर्ष' : 'This year'}</option>
            </select>

            {filters.notebookId && (
              <select
                className="v2-select"
                style={{ gridColumn: '1 / -1' }}
                value={filters.categoryId || ''}
                onChange={(e) =>
                  setFilters((f) => ({ ...f, categoryId: e.target.value || undefined }))
                }
                aria-label={t(lang, 'filterCategory')}
              >
                <option value="">{t(lang, 'filterCategory')}</option>
                {categories
                  .filter((c) => c.notebookId === filters.notebookId && !c.deleted)
                  .map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
              </select>
            )}
          </div>

          {/* Tonal Pill Toggle Chips (replaces raw square checkboxes) */}
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
            <button
              type="button"
              className={`v2-btn ${filters.pinnedOnly ? 'v2-btn-primary' : ''}`}
              style={{ minHeight: '34px', padding: '0 12px', fontSize: '12px' }}
              onClick={() => setFilters((f) => ({ ...f, pinnedOnly: !f.pinnedOnly }))}
            >
              <Pin size={13} /> {t(lang, 'filterPinnedOnly')}
            </button>

            <button
              type="button"
              className={`v2-btn ${filters.includeArchived ? 'v2-btn-primary' : ''}`}
              style={{ minHeight: '34px', padding: '0 12px', fontSize: '12px' }}
              onClick={() =>
                setFilters((f) => ({ ...f, includeArchived: !f.includeArchived }))
              }
            >
              <Archive size={13} /> {t(lang, 'filterIncludeArchived')}
            </button>
          </div>
        </div>
      )}

      {/* Recent Search History */}
      {history.length > 0 && !filters.query && (
        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '6px' }}>
          <span style={{ fontSize: '12px', color: 'var(--text-muted)' }}>
            {t(lang, 'recentSearches')}:
          </span>
          {history.map((h) => (
            <button
              key={h}
              type="button"
              className="chip"
              style={{ cursor: 'pointer' }}
              onClick={() => setQuery(h)}
            >
              {h}
            </button>
          ))}
          <button
            type="button"
            className="v2-btn"
            style={{ minHeight: '28px', padding: '0 10px', fontSize: '11px' }}
            onClick={() => clearSearchHistory().then(() => setHistory([]))}
          >
            {t(lang, 'clearHistory')}
          </button>
        </div>
      )}

      {/* Results */}
      {results.length === 0 ? (
        <div className="card" style={{ textAlign: 'center', padding: '32px' }}>
          <div style={{ fontWeight: 700, marginBottom: '6px' }}>{t(lang, 'noSearchTitle')}</div>
          <div style={{ fontSize: '13px', color: 'var(--text-muted)' }}>
            {t(lang, 'noSearchDesc')}
          </div>
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
          {results.map((r) => {
            const nb = notebooks.find((n) => n.id === r.note.notebookId);
            return (
              <button
                key={r.note.id}
                type="button"
                className="card"
                onClick={() => onOpenNote(r.note.id, debouncedQuery)}
                style={{
                  textAlign: 'left',
                  cursor: 'pointer',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '6px',
                }}
              >
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'flex-start',
                    gap: '8px',
                  }}
                >
                  <span style={{ fontWeight: 700, fontSize: '15px', lineHeight: 1.4 }}>
                    {getDisplayTitle(r.note, t(lang, 'untitledNote'))}
                  </span>
                  <div style={{ display: 'flex', gap: '6px', alignItems: 'center', flexShrink: 0 }}>
                    {r.matchCount > 0 && <span className="chip">{r.matchCount}</span>}
                    {nb && (
                      <span
                        className="chip"
                        style={{
                          background: `color-mix(in srgb, ${nb.colour} 16%, transparent)`,
                          color: nb.colour,
                          fontWeight: 600,
                        }}
                      >
                        {nb.name}
                      </span>
                    )}
                  </div>
                </div>
                <div style={{ fontSize: '13px', color: 'var(--text-secondary)', lineHeight: 1.5 }}>
                  {highlightSnippet(r.snippet, debouncedQuery)}
                </div>
                <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
                  {formatDateTimeIN(r.note.updatedAt)}
                </div>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
};
