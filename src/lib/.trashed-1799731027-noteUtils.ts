import { ExtractedTaskItem, JSONContent, Note } from '../types/models';

export const INDIA_TZ = 'Asia/Kolkata';

export function generateId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return 'id-' + Math.random().toString(36).slice(2, 10) + '-' + Date.now().toString(36);
}

export function nowIso(): string {
  return new Date().toISOString();
}

export function formatDateIN(isoString?: string): string {
  if (!isoString) return '';
  try {
    const date = new Date(isoString);
    if (Number.isNaN(date.getTime())) return '';
    return new Intl.DateTimeFormat('en-GB', {
      timeZone: INDIA_TZ,
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
    }).format(date);
  } catch {
    return '';
  }
}

export function formatTimeIN(isoString?: string): string {
  if (!isoString) return '';
  try {
    const date = new Date(isoString);
    if (Number.isNaN(date.getTime())) return '';
    return new Intl.DateTimeFormat('en-IN', {
      timeZone: INDIA_TZ,
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    }).format(date);
  } catch {
    return '';
  }
}

export function formatDateTimeIN(isoString?: string): string {
  const d = formatDateIN(isoString);
  const t = formatTimeIN(isoString);
  return d && t ? `${d} ${t}` : d || t;
}

export function getTodayDateStrIN(): string {
  const now = new Date();
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: INDIA_TZ,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(now);
  const y = parts.find((p) => p.type === 'year')?.value ?? '2026';
  const m = parts.find((p) => p.type === 'month')?.value ?? '01';
  const d = parts.find((p) => p.type === 'day')?.value ?? '01';
  return `${y}-${m}-${d}`;
}

export function getTaskDateGroup(dueDate?: string, checked?: boolean): 'completed' | 'today' | 'overdue' | 'upcoming' | 'nodate' {
  if (checked) return 'completed';
  if (!dueDate) return 'nodate';
  const today = getTodayDateStrIN();
  if (dueDate === today) return 'today';
  if (dueDate < today) return 'overdue';
  return 'upcoming';
}

export function extractPlainText(node: JSONContent | undefined): string {
  if (!node) return '';
  const chunks: string[] = [];

  function walk(n: JSONContent) {
    if (n.text) {
      chunks.push(n.text);
    }
    if (n.type === 'toggleBlock' && n.attrs?.title) {
      chunks.push(String(n.attrs.title));
    }
    if (n.type === 'questionBlock') {
      if (n.attrs?.question) chunks.push(String(n.attrs.question));
      if (Array.isArray(n.attrs?.options)) {
        for (const opt of n.attrs.options) {
          if (opt?.text) chunks.push(String(opt.text));
        }
      }
      if (n.attrs?.otherText) chunks.push(String(n.attrs.otherText));
      if (n.attrs?.explanation) chunks.push(String(n.attrs.explanation));
    }
    if (n.type === 'image' && n.attrs?.alt) {
      chunks.push(String(n.attrs.alt));
    }
    if (n.type === 'image' && n.attrs?.title) {
      chunks.push(String(n.attrs.title));
    }
    if (n.type === 'attachmentBlock' && n.attrs?.fileName) {
      chunks.push(String(n.attrs.fileName));
    }
    if (Array.isArray(n.content)) {
      for (const child of n.content) {
        walk(child);
      }
    }
    if (
      n.type === 'paragraph' ||
      n.type === 'heading' ||
      n.type === 'codeBlock' ||
      n.type === 'taskItem' ||
      n.type === 'listItem' ||
      n.type === 'tableRow'
    ) {
      chunks.push('\n');
    } else if (n.type === 'tableCell' || n.type === 'tableHeader') {
      chunks.push(' ');
    }
  }

  walk(node);
  return chunks.join('').replace(/\n{3,}/g, '\n\n').trim();
}

export function getDisplayTitle(note: Pick<Note, 'title' | 'plainText' | 'locked'>, untitledLabel = 'Untitled'): string {
  if (note.title && note.title.trim()) return note.title.trim();
  if (note.locked) return untitledLabel;
  const firstLine = (note.plainText || '').split('\n').map((l) => l.trim()).find(Boolean);
  return firstLine ? firstLine.slice(0, 80) : untitledLabel;
}

export function countWordsAndChars(plainText: string): { wordCount: number; charCount: number } {
  const trimmed = plainText.trim();
  if (!trimmed) return { wordCount: 0, charCount: 0 };
  const words = trimmed.split(/\s+/).filter(Boolean).length;
  return { wordCount: words, charCount: plainText.length };
}

export function extractChecklistsFromContent(
  noteId: string,
  noteTitle: string,
  notebookId: string,
  doc: JSONContent | undefined
): { items: ExtractedTaskItem[]; done: number; total: number } {
  const items: ExtractedTaskItem[] = [];
  let done = 0;
  let total = 0;

  function textOf(n: JSONContent): string {
    const parts: string[] = [];
    if (n.text) parts.push(n.text);
    if (Array.isArray(n.content)) {
      for (const c of n.content) {
        if (c.type !== 'taskList') {
          parts.push(textOf(c));
        }
      }
    }
    return parts.join('').trim();
  }

  function walk(n: JSONContent) {
    if (n.type === 'taskItem') {
      total += 1;
      const checked = Boolean(n.attrs?.checked);
      if (checked) done += 1;
      items.push({
        noteId,
        noteTitle,
        notebookId,
        blockId: String(n.attrs?.blockId || ''),
        text: textOf(n),
        checked,
        dueDate: n.attrs?.dueDate || undefined,
        dueTime: n.attrs?.dueTime || undefined,
      });
    }
    if (Array.isArray(n.content)) {
      for (const c of n.content) {
        walk(c);
      }
    }
  }

  if (doc) walk(doc);
  return { items, done, total };
}

export function createEmptyDoc(initialBlock?: 'text' | 'checklist' | 'code' | 'question'): JSONContent {
  if (initialBlock === 'checklist') {
    return {
      type: 'doc',
      content: [
        {
          type: 'taskList',
          content: [
            {
              type: 'taskItem',
              attrs: { checked: false, blockId: generateId() },
              content: [{ type: 'paragraph', content: [] }],
            },
          ],
        },
      ],
    };
  }
  if (initialBlock === 'code') {
    return {
      type: 'doc',
      content: [
        {
          type: 'codeBlock',
          attrs: { language: 'javascript', blockId: generateId() },
          content: [],
        },
      ],
    };
  }
  if (initialBlock === 'question') {
    return {
      type: 'doc',
      content: [
        {
          type: 'questionBlock',
          attrs: {
            blockId: generateId(),
            question: '',
            mode: 'self-check',
            selectionType: 'single',
            options: [
              { id: generateId(), text: '' },
              { id: generateId(), text: '' },
            ],
            correctOptionIds: [],
            selectedOptionIds: [],
            allowOther: false,
            otherText: '',
            explanation: '',
          },
        },
      ],
    };
  }
  return {
    type: 'doc',
    content: [{ type: 'paragraph', attrs: { blockId: generateId() }, content: [] }],
  };
}

export function looksLikeCode(text: string): boolean {
  const lines = text.split('\n');
  if (lines.length < 3) return false;
  const codeSignals = [
    /^\s*(import|export|const|let|var|function|class|def|public|private|SELECT|CREATE|#!)/i,
    /[{};]\s*$/m,
    /=>/,
    /<\/?[a-z][\s\S]*>/i,
    /^\s{2,}(if|for|while|return)\b/m,
  ];
  let matches = 0;
  for (const re of codeSignals) {
    if (re.test(text)) matches++;
  }
  return matches >= 2;
}
