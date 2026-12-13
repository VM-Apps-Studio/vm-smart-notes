import JSZip from 'jszip';
import {
  AppSettings,
  Attachment,
  Category,
  JSONContent,
  Notebook,
  Note,
  Tag,
} from '../types/models';
import { getDB, getSettings } from './db';
import { extractPlainText, formatDateIN, generateId, getDisplayTitle, nowIso } from './noteUtils';

export interface FullBackupPayload {
  schemaVersion: 1;
  exportedAt: string;
  notebooks: Notebook[];
  categories: Category[];
  tags: Tag[];
  notes: Note[];
  attachments: Attachment[];
  settings?: Partial<AppSettings>;
}

export function noteToMarkdown(
  note: Note,
  options: { includeCollapsed?: boolean; collapsedBlockIds?: Record<string, boolean> } = {}
): string {
  const includeCollapsed = options.includeCollapsed !== false;
  const collapsedMap = options.collapsedBlockIds ?? note.collapsedBlockIds ?? {};
  const lines: string[] = [];
  const title = getDisplayTitle(note);
  if (title) {
    lines.push(`# ${title}`, '');
  }

  function inlineToMd(content?: JSONContent[]): string {
    if (!content) return '';
    return content
      .map((node) => {
        if (node.type === 'hardBreak') return '\n';
        let txt = node.text || '';
        if (!txt) return '';
        if (node.marks) {
          for (const m of node.marks) {
            if (m.type === 'code') txt = `\`${txt}\``;
            if (m.type === 'bold') txt = `**${txt}**`;
            if (m.type === 'italic') txt = `*${txt}*`;
            if (m.type === 'strike') txt = `~~${txt}~~`;
            if (m.type === 'link' && m.attrs?.href) txt = `[${txt}](${m.attrs.href})`;
          }
        }
        return txt;
      })
      .join('');
  }

  function walkBlock(node: JSONContent, indent = '') {
    const blockId = node.attrs?.blockId;
    const isCollapsed = Boolean(blockId && collapsedMap[blockId]);

    switch (node.type) {
      case 'paragraph':
        lines.push(indent + inlineToMd(node.content), '');
        break;
      case 'heading': {
        const lvl = Number(node.attrs?.level || 1);
        lines.push(`${'#'.repeat(Math.min(6, lvl))} ${inlineToMd(node.content)}`, '');
        break;
      }
      case 'bulletList':
        for (const item of node.content || []) {
          const firstPara = item.content?.[0];
          lines.push(`${indent}- ${inlineToMd(firstPara?.content)}`);
          for (const sub of (item.content || []).slice(1)) {
            walkBlock(sub, indent + '  ');
          }
        }
        lines.push('');
        break;
      case 'orderedList':
        (node.content || []).forEach((item, idx) => {
          const firstPara = item.content?.[0];
          lines.push(`${indent}${idx + 1}. ${inlineToMd(firstPara?.content)}`);
          for (const sub of (item.content || []).slice(1)) {
            walkBlock(sub, indent + '   ');
          }
        });
        lines.push('');
        break;
      case 'taskList':
        for (const item of node.content || []) {
          const mark = item.attrs?.checked ? '[x]' : '[ ]';
          const firstPara = item.content?.[0];
          const due = item.attrs?.dueDate ? ` (due: ${item.attrs.dueDate})` : '';
          lines.push(`${indent}- ${mark} ${inlineToMd(firstPara?.content)}${due}`);
          for (const sub of (item.content || []).slice(1)) {
            walkBlock(sub, indent + '  ');
          }
        }
        lines.push('');
        break;
      case 'blockquote':
        for (const c of node.content || []) {
          lines.push(`> ${inlineToMd(c.content)}`);
        }
        lines.push('');
        break;
      case 'horizontalRule':
        lines.push('---', '');
        break;
      case 'codeBlock': {
        const lang = node.attrs?.language || '';
        const code = (node.content || []).map((c) => c.text || '').join('');
        lines.push(`\`\`\`${lang}`, code, '```', '');
        break;
      }
      case 'toggleBlock': {
        lines.push(`${indent}### ${node.attrs?.title || 'Section'}`);
        if (includeCollapsed || !isCollapsed) {
          for (const c of node.content || []) walkBlock(c, indent);
        } else {
          lines.push(`${indent}*(collapsed)*`, '');
        }
        break;
      }
      case 'questionBlock': {
        lines.push(`${indent}**Q: ${node.attrs?.question || ''}**`);
        const opts = node.attrs?.options || [];
        const selected = new Set(node.attrs?.selectedOptionIds || []);
        for (const o of opts) {
          lines.push(`${indent}- [${selected.has(o.id) ? 'x' : ' '}] ${o.text}`);
        }
        if (node.attrs?.explanation) {
          lines.push(`${indent}_Explanation: ${node.attrs.explanation}_`);
        }
        lines.push('');
        break;
      }
      case 'table': {
        const rows = node.content || [];
        rows.forEach((row, rIdx) => {
          const cells = (row.content || []).map((cell) =>
            (cell.content || []).map((p) => inlineToMd(p.content)).join(' ').replace(/\|/g, '\\|')
          );
          lines.push(`| ${cells.join(' | ')} |`);
          if (rIdx === 0) {
            lines.push(`| ${cells.map(() => '---').join(' | ')} |`);
          }
        });
        lines.push('');
        break;
      }
      case 'image':
        lines.push(`![${node.attrs?.alt || 'image'}](${node.attrs?.src || ''})`, '');
        break;
      case 'attachmentBlock':
        lines.push(`[Attachment: ${node.attrs?.fileName || 'file'}]`, '');
        break;
      default:
        if (Array.isArray(node.content)) {
          for (const c of node.content) walkBlock(c, indent);
        }
    }
  }

  if (note.content?.content) {
    for (const block of note.content.content) {
      walkBlock(block);
    }
  }
  return lines.join('\n').replace(/\n{3,}/g, '\n\n').trim() + '\n';
}

export function noteToHtml(note: Note, includeCollapsed = true): string {
  const md = noteToMarkdown(note, { includeCollapsed });
  const escaped = md
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/\n/g, '<br/>\n');
  return `<!doctype html>
<html lang="hi">
<head>
<meta charset="utf-8" />
<title>${getDisplayTitle(note)}</title>
<style>
  body { font-family: 'Noto Sans Devanagari', 'Inter', sans-serif; max-width: 780px; margin: 40px auto; padding: 0 20px; line-height: 1.6; color: #1e293b; }
  pre, code { font-family: 'JetBrains Mono', monospace; background: #f1f5f9; padding: 2px 5px; border-radius: 4px; }
</style>
</head>
<body>
<div>${escaped}</div>
</body>
</html>`;
}

export function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => {
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }, 500);
}

export async function exportFullBackupJson(): Promise<void> {
  const db = await getDB();
  const payload: FullBackupPayload = {
    schemaVersion: 1,
    exportedAt: nowIso(),
    notebooks: await db.getAll('notebooks'),
    categories: await db.getAll('categories'),
    tags: await db.getAll('tags'),
    notes: await db.getAll('notes'),
    attachments: await db.getAll('attachments'),
    settings: await getSettings(),
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  downloadBlob(blob, `vm-smart-notes-backup-${formatDateIN(nowIso()).replace(/\//g, '-')}.json`);
}

export async function exportNotebookAsZip(notebook: Notebook, notes: Note[]): Promise<void> {
  const zip = new JSZip();
  const folder = zip.folder(notebook.name.replace(/[/\\?%*:|"<>]/g, '_')) || zip;
  notes.forEach((n, idx) => {
    const safeTitle = getDisplayTitle(n).replace(/[/\\?%*:|"<>]/g, '_').slice(0, 60);
    folder.file(`${idx + 1}-${safeTitle}.md`, noteToMarkdown(n, { includeCollapsed: true }));
  });
  const content = await zip.generateAsync({ type: 'blob' });
  downloadBlob(content, `${notebook.name.replace(/\s+/g, '_')}-notes.zip`);
}

export interface BackupPreview {
  payload: FullBackupPayload;
  notesCount: number;
  notebooksCount: number;
  tagsCount: number;
  attachmentsCount: number;
  conflictsCount: number;
}

export async function parseAndPreviewBackup(fileText: string): Promise<BackupPreview> {
  const parsed = JSON.parse(fileText) as FullBackupPayload;
  if (!parsed || !Array.isArray(parsed.notes) || !Array.isArray(parsed.notebooks)) {
    throw new Error('INVALID_BACKUP_FILE');
  }
  const db = await getDB();
  const existingIds = new Set((await db.getAll('notes')).map((n) => n.id));
  const conflictsCount = parsed.notes.filter((n) => existingIds.has(n.id)).length;
  return {
    payload: parsed,
    notesCount: parsed.notes.length,
    notebooksCount: parsed.notebooks.length,
    tagsCount: (parsed.tags || []).length,
    attachmentsCount: (parsed.attachments || []).length,
    conflictsCount,
  };
}

export async function applyBackupRestore(
  preview: BackupPreview,
  mode: 'merge' | 'replace'
): Promise<void> {
  const db = await getDB();
  const { payload } = preview;
  const tx = db.transaction(['notebooks', 'categories', 'tags', 'notes', 'attachments'], 'readwrite');
  if (mode === 'replace') {
    await tx.objectStore('notebooks').clear();
    await tx.objectStore('categories').clear();
    await tx.objectStore('tags').clear();
    await tx.objectStore('notes').clear();
    await tx.objectStore('attachments').clear();
  }
  for (const nb of payload.notebooks) await tx.objectStore('notebooks').put(nb);
  for (const c of payload.categories || []) await tx.objectStore('categories').put(c);
  for (const tg of payload.tags || []) await tx.objectStore('tags').put(tg);
  for (const n of payload.notes) {
    if (mode === 'merge') {
      const existing = await tx.objectStore('notes').get(n.id);
      if (existing && existing.plainText !== n.plainText) {
        await tx.objectStore('notes').put({
          ...n,
          id: generateId(),
          title: `${getDisplayTitle(n)} (restored copy)`,
          updatedAt: nowIso(),
        });
        continue;
      }
    }
    await tx.objectStore('notes').put(n);
  }
  for (const att of payload.attachments || []) {
    await tx.objectStore('attachments').put(att);
  }
  await tx.done;
}

export function parseImportedTextToNote(
  fileName: string,
  text: string,
  notebookId: string,
  deviceId: string
): Note {
  const lines = text.replace(/\r\n/g, '\n').split('\n');
  let title = fileName.replace(/\.(md|markdown|txt)$/i, '');
  let bodyLines = lines;
  if (lines[0]?.startsWith('# ')) {
    title = lines[0].slice(2).trim() || title;
    bodyLines = lines.slice(1);
  }
  const paragraphs: JSONContent[] = bodyLines.map((line) => ({
    type: 'paragraph',
    attrs: { blockId: generateId() },
    content: line ? [{ type: 'text', text: line }] : [],
  }));
  const content: JSONContent = {
    type: 'doc',
    content: paragraphs.length > 0 ? paragraphs : [{ type: 'paragraph', attrs: { blockId: generateId() } }],
  };
  const plainText = extractPlainText(content);
  const ts = nowIso();
  return {
    id: generateId(),
    title,
    content,
    plainText,
    notebookId,
    categoryId: null,
    tagIds: [],
    pinned: false,
    favourite: false,
    archived: false,
    locked: false,
    collapsedBlockIds: {},
    createdAt: ts,
    updatedAt: ts,
    revision: 1,
    deviceId,
    deleted: false,
    wordCount: plainText ? plainText.split(/\s+/).length : 0,
    charCount: plainText.length,
    checklistDone: 0,
    checklistTotal: 0,
    manualOrder: Date.now(),
  };
}
