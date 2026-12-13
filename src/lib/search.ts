import { Attachment, Category, JSONContent, Notebook, Note, Tag } from '../types/models';
import { getTodayDateStrIN, INDIA_TZ } from './noteUtils';

export type ContentTypeFilter = 'all' | 'text' | 'code' | 'checklist' | 'question' | 'table' | 'image';
export type DateRangeFilter = 'all' | 'today' | 'yesterday' | 'week' | 'month' | 'last_month' | 'year' | 'custom';

export interface SearchFilters {
  query: string;
  notebookId?: string;
  categoryId?: string;
  tagId?: string;
  contentType?: ContentTypeFilter;
  dateRange?: DateRangeFilter;
  customStart?: string;
  customEnd?: string;
  pinnedOnly?: boolean;
  includeLocked?: boolean;
  includeArchived?: boolean;
}

export interface SearchResultItem {
  note: Note;
  matchCount: number;
  snippet: string;
  matchedInCollapsed: boolean;
}

interface IndexedNoteEntry {
  noteId: string;
  normalizedFullText: string;
  rawFullText: string;
  blockTypes: Set<string>;
  collapsedTexts: string[];
  updatedDateIN: string;
}

function normalizeForSearch(input: string): string {
  // Preserve Devanagari matras intact in NFC form; lowercase Latin safely
  return input.normalize('NFC').toLocaleLowerCase('en-IN');
}

function getDateStrIN(iso: string): string {
  try {
    const d = new Date(iso);
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: INDIA_TZ,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(d);
    const y = parts.find((p) => p.type === 'year')?.value ?? '2026';
    const m = parts.find((p) => p.type === 'month')?.value ?? '01';
    const day = parts.find((p) => p.type === 'day')?.value ?? '01';
    return `${y}-${m}-${day}`;
  } catch {
    return '';
  }
}

function collectBlockMetadata(
  doc: JSONContent | undefined,
  collapsedIds: Record<string, boolean>
): { types: Set<string>; collapsedTexts: string[] } {
  const types = new Set<string>();
  const collapsedTexts: string[] = [];

  function extractNodeText(n: JSONContent): string {
    const out: string[] = [];
    if (n.text) out.push(n.text);
    if (n.attrs?.title) out.push(String(n.attrs.title));
    if (n.attrs?.question) out.push(String(n.attrs.question));
    if (Array.isArray(n.attrs?.options)) {
      for (const o of n.attrs.options) if (o?.text) out.push(String(o.text));
    }
    if (Array.isArray(n.content)) {
      for (const c of n.content) out.push(extractNodeText(c));
    }
    return out.join(' ');
  }

  function walk(n: JSONContent, insideCollapsed: boolean) {
    if (n.type) types.add(n.type);
    const blockId = n.attrs?.blockId;
    const isCollapsedHere = Boolean(blockId && collapsedIds?.[blockId]);
    const nowCollapsed = insideCollapsed || isCollapsedHere;
    if (isCollapsedHere) {
      collapsedTexts.push(normalizeForSearch(extractNodeText(n)));
    }
    if (Array.isArray(n.content)) {
      for (const c of n.content) {
        walk(c, nowCollapsed);
      }
    }
  }

  if (doc) walk(doc, false);
  return { types, collapsedTexts };
}

export class NoteSearchIndex {
  private entries = new Map<string, IndexedNoteEntry>();

  rebuild(
    notes: Note[],
    notebooks: Notebook[],
    categories: Category[],
    tags: Tag[],
    attachments: Attachment[]
  ) {
    this.entries.clear();
    const nbMap = new Map(notebooks.map((n) => [n.id, n.name]));
    const catMap = new Map(categories.map((c) => [c.id, c.name]));
    const tagMap = new Map(tags.map((t) => [t.id, t.name]));
    const attByNote = new Map<string, string[]>();
    for (const a of attachments) {
      if (a.deleted) continue;
      const list = attByNote.get(a.noteId) || [];
      list.push(a.fileName);
      attByNote.set(a.noteId, list);
    }

    for (const note of notes) {
      this.indexSingle(note, nbMap, catMap, tagMap, attByNote.get(note.id) || []);
    }
  }

  indexSingle(
    note: Note,
    nbMap: Map<string, string>,
    catMap: Map<string, string>,
    tagMap: Map<string, string>,
    attachmentNames: string[]
  ) {
    const nbName = nbMap.get(note.notebookId) || '';
    const catName = note.categoryId ? catMap.get(note.categoryId) || '' : '';
    const tagNames = note.tagIds.map((id) => tagMap.get(id) || '').filter(Boolean).join(' ');
    const rawParts = [
      note.title,
      note.locked ? '' : note.plainText,
      nbName,
      catName,
      tagNames,
      attachmentNames.join(' '),
    ];
    const rawFullText = rawParts.filter(Boolean).join('\n');
    const normalizedFullText = normalizeForSearch(rawFullText);
    const { types, collapsedTexts } = note.locked
      ? { types: new Set<string>(), collapsedTexts: [] }
      : collectBlockMetadata(note.content, note.collapsedBlockIds || {});

    this.entries.set(note.id, {
      noteId: note.id,
      normalizedFullText,
      rawFullText,
      blockTypes: types,
      collapsedTexts,
      updatedDateIN: getDateStrIN(note.updatedAt),
    });
  }

  search(notes: Note[], filters: SearchFilters, unlockedIds?: Set<string>): SearchResultItem[] {
    const q = normalizeForSearch(filters.query.trim());
    const today = getTodayDateStrIN();
    const todayDate = new Date(today + 'T00:00:00Z');

    const results: SearchResultItem[] = [];

    for (const note of notes) {
      if (note.deleted) continue;
      if (!filters.includeArchived && note.archived) continue;
      if (note.locked && !filters.includeLocked && !unlockedIds?.has(note.id)) continue;
      if (filters.pinnedOnly && !note.pinned) continue;
      if (filters.notebookId && note.notebookId !== filters.notebookId) continue;
      if (filters.categoryId && note.categoryId !== filters.categoryId) continue;
      if (filters.tagId && !note.tagIds.includes(filters.tagId)) continue;

      const entry = this.entries.get(note.id);
      if (!entry) continue;

      // Content type filter
      if (filters.contentType && filters.contentType !== 'all') {
        const t = filters.contentType;
        if (t === 'code' && !entry.blockTypes.has('codeBlock')) continue;
        if (t === 'checklist' && !entry.blockTypes.has('taskList')) continue;
        if (t === 'question' && !entry.blockTypes.has('questionBlock')) continue;
        if (t === 'table' && !entry.blockTypes.has('table')) continue;
        if (t === 'image' && !entry.blockTypes.has('image')) continue;
        if (t === 'text' && !entry.blockTypes.has('paragraph') && !entry.blockTypes.has('heading')) continue;
      }

      // Date range filter (in Asia/Kolkata)
      if (filters.dateRange && filters.dateRange !== 'all') {
        const dStr = entry.updatedDateIN;
        if (!dStr) continue;
        const dObj = new Date(dStr + 'T00:00:00Z');
        const diffDays = Math.round((todayDate.getTime() - dObj.getTime()) / 86400000);
        if (filters.dateRange === 'today' && diffDays !== 0) continue;
        if (filters.dateRange === 'yesterday' && diffDays !== 1) continue;
        if (filters.dateRange === 'week' && (diffDays < 0 || diffDays > 7)) continue;
        if (filters.dateRange === 'month' && dStr.slice(0, 7) !== today.slice(0, 7)) continue;
        if (filters.dateRange === 'last_month') {
          const prevMonth = new Date(Date.UTC(todayDate.getUTCFullYear(), todayDate.getUTCMonth() - 1, 1));
          const ym = prevMonth.toISOString().slice(0, 7);
          if (dStr.slice(0, 7) !== ym) continue;
        }
        if (filters.dateRange === 'year' && dStr.slice(0, 4) !== today.slice(0, 4)) continue;
        if (filters.dateRange === 'custom') {
          if (filters.customStart && dStr < filters.customStart) continue;
          if (filters.customEnd && dStr > filters.customEnd) continue;
        }
      }

      // Query matching
      if (!q) {
        results.push({
          note,
          matchCount: 0,
          snippet: note.locked ? '🔒' : (note.plainText || '').slice(0, 140),
          matchedInCollapsed: false,
        });
        continue;
      }

      const textToSearch = note.locked && unlockedIds?.has(note.id)
        ? normalizeForSearch([note.title, note.plainText].join('\n'))
        : entry.normalizedFullText;
      const rawText = note.locked && unlockedIds?.has(note.id)
        ? [note.title, note.plainText].join('\n')
        : entry.rawFullText;

      let idx = textToSearch.indexOf(q);
      if (idx === -1) continue;

      let count = 0;
      let firstIdx = idx;
      while (idx !== -1) {
        count++;
        idx = textToSearch.indexOf(q, idx + Math.max(1, q.length));
      }

      const start = Math.max(0, firstIdx - 40);
      const end = Math.min(rawText.length, firstIdx + q.length + 80);
      const snippet = (start > 0 ? '...' : '') + rawText.slice(start, end).replace(/\n+/g, ' ') + (end < rawText.length ? '...' : '');
      const matchedInCollapsed = entry.collapsedTexts.some((ct) => ct.includes(q));

      results.push({
        note,
        matchCount: count,
        snippet,
        matchedInCollapsed,
      });
    }

    return results;
  }
}
