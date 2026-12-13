import React, { useEffect, useState } from 'react';
import { Search as SearchIcon, X } from 'lucide-react';
import { Category, LanguageCode, Notebook, Note, Tag } from '../types/models';
import { ContentTypeFilter, DateRangeFilter, NoteSearchIndex, SearchFilters, SearchResultItem } from '../lib/search';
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
  onOpenNote,
}) => {
  const [filters, setFilters] = useState<SearchFilters>({
    query: '',
    contentType: 'all',
    dateRange: 'all',
  });
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [history, setHistory] = useState<string[]>([]);

  useEffect(() => {
    getSearchHistory().then(setHistory);
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedQuery(filters.query);
      if (filters.query.trim().length >= 2) {
        addSearchHistory(filters.query.trim()).then(setHistory);
      }
    }, 200);
    return () => window.clearTimeout(timer);
  }, [filters.query]);

  const results: SearchResultItem[] = searchIndex.search(
    notes,
    { ...filters, query: debouncedQuery },
    unlockedIds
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
    <div style={{ maxWidth: '820px', margin: '0 auto', display: 'flex', flexDirection: 'column', gap: '14px' }}>
      <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
        <div style={{ position: 'relative', flex: 1 }}>
          <SearchIcon size={18} style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }} />
          <input
            type="text"
            className="input"
            style={{ paddingLeft: '38px' }}
            value={filters.query}
            onChange={(e) => setFilters((f) => ({ ...f, query: e.target.value }))}
            placeholder={t(lang, 'searchPlaceholder')}
            aria-label={t(lang, 'search')}
          />
        </div>
        {(filters.query || filters.notebookId || filters.tagId || filters.contentType !== 'all' || filters.dateRange !== 'all' || filters.pinnedOnly) && (
          <button
            type="button"
            className="btn"
            onClick={() => setFilters({ query: '', contentType: 'all', dateRange: 'all' })}
          >
            <X size={16} /> {t(lang, 'clearFilters')}
          </button>
        )}
      </div>

      {/* Filters Row */}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', alignItems: 'center' }}>
        <select
          className="input"
          style={{ width: 'auto', minWidth: '130px' }}
          value={filters.notebookId || ''}
          onChange={(e) => setFilters((f) => ({ ...f, notebookId: e.target.value || undefined, categoryId: undefined }))}
          aria-label={t(lang, 'filterNotebook')}
        >
          <option value="">{t(lang, 'filterNotebook')}</option>
          {notebooks.filter((n) => !n.deleted).map((nb) => (
            <option key={nb.id} value={nb.id}>{nb.name}</option>
          ))}
        </select>

        {filters.notebookId && (
          <select
            className="input"
            style={{ width: 'auto', minWidth: '130px' }}
            value={filters.categoryId || ''}
            onChange={(e) => setFilters((f) => ({ ...f, categoryId: e.target.value || undefined }))}
            aria-label={t(lang, 'filterCategory')}
          >
            <option value="">{t(lang, 'filterCategory')}</option>
            {categories.filter((c) => c.notebookId === filters.notebookId && !c.deleted).map((c) => (
              <option key={c.id} value={c.id}>{c.name}</option>
            ))}
          </select>
        )}

        <select
          className="input"
          style={{ width: 'auto', minWidth: '130px' }}
          value={filters.tagId || ''}
          onChange={(e) => setFilters((f) => ({ ...f, tagId: e.target.value || undefined }))}
          aria-label={t(lang, 'filterTag')}
        >
          <option value="">{t(lang, 'filterTag')}</option>
          {tags.filter((tg) => !tg.deleted).map((tg) => (
            <option key={tg.id} value={tg.id}>#{tg.name}</option>
          ))}
        </select>

        <select
          className="input"
          style={{ width: 'auto', minWidth: '130px' }}
          value={filters.contentType || 'all'}
          onChange={(e) => setFilters((f) => ({ ...f, contentType: e.target.value as ContentTypeFilter }))}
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
          className="input"
          style={{ width: 'auto', minWidth: '130px' }}
          value={filters.dateRange || 'all'}
          onChange={(e) => setFilters((f) => ({ ...f, dateRange: e.target.value as DateRangeFilter }))}
          aria-label={t(lang, 'filterDate')}
        >
          <option value="all">{t(lang, 'filterDate')}</option>
          <option value="today">{t(lang, 'today')}</option>
          <option value="yesterday">Yesterday</option>
          <option value="week">This week</option>
          <option value="month">This month</option>
          <option value="last_month">Last month</option>
          <option value="year">This year</option>
        </select>

        <label style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', fontSize: '13px' }}>
          <input
            type="checkbox"
            checked={Boolean(filters.pinnedOnly)}
            onChange={(e) => setFilters((f) => ({ ...f, pinnedOnly: e.target.checked }))}
          />
          {t(lang, 'filterPinnedOnly')}
        </label>

        <label style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', fontSize: '13px' }}>
          <input
            type="checkbox"
            checked={Boolean(filters.includeArchived)}
            onChange={(e) => setFilters((f) => ({ ...f, includeArchived: e.target.checked }))}
          />
          {t(lang, 'filterIncludeArchived')}
        </label>
      </div>

      {/* Recent Search History */}
      {history.length > 0 && !filters.query && (
        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '6px' }}>
          <span style={{ fontSize: '12px', color: 'var(--text-muted)' }}>{t(lang, 'recentSearches')}:</span>
          {history.map((h) => (
            <button key={h} type="button" className="chip" style={{ cursor: 'pointer' }} onClick={() => setFilters((f) => ({ ...f, query: h }))}>
              {h}
            </button>
          ))}
          <button
            type="button"
            className="btn"
            style={{ minHeight: '28px', padding: '2px 8px', fontSize: '11px' }}
            onClick={() => clearSearchHistory().then(() => setHistory([]))}
          >
            {t(lang, 'clearHistory')}
          </button>
        </div>
      )}

      {/* Results count */}
      <div style={{ fontSize: '13px', color: 'var(--text-muted)', fontWeight: 600 }}>
        {results.length} {t(lang, 'matchesFound')}
      </div>

      {results.length === 0 ? (
        <div className="card" style={{ textAlign: 'center', padding: '32px' }}>
          <div style={{ fontWeight: 700, marginBottom: '6px' }}>{t(lang, 'noSearchTitle')}</div>
          <div style={{ fontSize: '13px', color: 'var(--text-muted)' }}>{t(lang, 'noSearchDesc')}</div>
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
                style={{ textAlign: 'left', cursor: 'pointer', display: 'flex', flexDirection: 'column', gap: '6px' }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px' }}>
                  <span style={{ fontWeight: 700, fontSize: '15px' }}>{getDisplayTitle(r.note, t(lang, 'untitledNote'))}</span>
                  <div style={{ display: 'flex', gap: '6px', alignItems: 'center' }}>
                    {r.matchCount > 0 && <span className="chip">{r.matchCount}</span>}
                    {nb && <span className="chip">{nb.name}</span>}
                  </div>
                </div>
                <div style={{ fontSize: '13px', color: 'var(--text-secondary)' }}>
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
