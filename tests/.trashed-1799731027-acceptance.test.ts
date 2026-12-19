import { describe, it, expect, beforeEach } from 'vitest';
import { getDB, resetDBInstanceForTest, seedInitialData } from '../src/lib/db';
import {
  countWordsAndChars,
  extractChecklistsFromContent,
  extractPlainText,
  generateId,
  looksLikeCode,
  nowIso,
} from '../src/lib/noteUtils';
import { mergeNoteVersions } from '../src/lib/merge';
import { decryptNoteContent, encryptNoteContent, hashPin, verifyPin } from '../src/lib/crypto';
import { NoteSearchIndex } from '../src/lib/search';
import { noteToMarkdown, parseImportedTextToNote } from '../src/lib/exportImport';
import { DICTIONARY } from '../src/lib/i18n';
import { Note } from '../src/types/models';

describe('My Notes Core Acceptance Tests', () => {
  beforeEach(() => {
    resetDBInstanceForTest();
  });

  it('AT-1: Seeds default notebooks and persists created notebook, category, and note in IndexedDB', async () => {
    await seedInitialData();
    const db = await getDB();
    const notebooks = await db.getAll('notebooks');
    expect(notebooks.map((n) => n.name)).toEqual(
      expect.arrayContaining(['General', 'Programming', 'Study', 'Personal'])
    );

    const noteId = generateId();
    await db.put('notes', {
      id: noteId,
      title: 'Test Persistence',
      content: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Saved locally' }] }] },
      plainText: 'Saved locally',
      notebookId: 'nb-study',
      categoryId: null,
      tagIds: [],
      pinned: false,
      favourite: false,
      archived: false,
      locked: false,
      collapsedBlockIds: {},
      createdAt: nowIso(),
      updatedAt: nowIso(),
      revision: 1,
      deviceId: 'dev-1',
      deleted: false,
      wordCount: 2,
      charCount: 13,
      checklistDone: 0,
      checklistTotal: 0,
      manualOrder: 1,
    });

    const loaded = await db.get('notes', noteId);
    expect(loaded?.title).toBe('Test Persistence');
    expect(loaded?.notebookId).toBe('nb-study');
  });

  it('AT-5 & AT-7: Detects pasted code and extracts nested checklist progress', () => {
    const snippet = `import React from 'react';\nconst x = () => {\n  return <div>Hello</div>;\n};`;
    expect(looksLikeCode(snippet)).toBe(true);
    expect(looksLikeCode('Just two lines\nof normal prose.')).toBe(false);

    const doc = {
      type: 'doc',
      content: [
        {
          type: 'taskList',
          content: [
            {
              type: 'taskItem',
              attrs: { checked: true, blockId: 't1' },
              content: [
                { type: 'paragraph', content: [{ type: 'text', text: 'Parent task' }] },
                {
                  type: 'taskList',
                  content: [
                    {
                      type: 'taskItem',
                      attrs: { checked: false, blockId: 't2' },
                      content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Subtask' }] }],
                    },
                  ],
                },
              ],
            },
          ],
        },
      ],
    };
    const { items, done, total } = extractChecklistsFromContent('n1', 'Tasks', 'nb-1', doc);
    expect(total).toBe(2);
    expect(done).toBe(1);
    expect(items[0].text).toBe('Parent task');
    expect(items[1].text).toBe('Subtask');
  });

  it('AT-10 & AT-23: Search index matches partial English, Hindi Devanagari, collapsed content, and 100k+ char notes smoothly', () => {
    const bigText = 'programming '.repeat(9000) + ' हिन्दी मात्रा परीक्षण ';
    expect(bigText.length).toBeGreaterThan(100000);

    const note: Note = {
      id: 'n-big',
      title: 'Big Note',
      content: {
        type: 'doc',
        content: [
          {
            type: 'toggleBlock',
            attrs: { blockId: 'tog-1', title: 'Hidden Section' },
            content: [
              {
                type: 'codeBlock',
                attrs: { language: 'python', blockId: 'c1' },
                content: [{ type: 'text', text: 'def hidden_secret_fn(): pass' }],
              },
            ],
          },
        ],
      },
      plainText: bigText + '\ndef hidden_secret_fn(): pass',
      notebookId: 'nb-programming',
      categoryId: null,
      tagIds: [],
      pinned: false,
      favourite: false,
      archived: false,
      locked: false,
      collapsedBlockIds: { 'tog-1': true },
      createdAt: nowIso(),
      updatedAt: nowIso(),
      revision: 1,
      deviceId: 'dev-1',
      deleted: false,
      wordCount: 9005,
      charCount: bigText.length,
      checklistDone: 0,
      checklistTotal: 0,
      manualOrder: 1,
    };

    const idx = new NoteSearchIndex();
    const t0 = performance.now();
    idx.rebuild([note], [], [], [], []);
    const resProg = idx.search([note], { query: 'prog' });
    const resHindi = idx.search([note], { query: 'मात्रा' });
    const resCollapsed = idx.search([note], { query: 'hidden_secret_fn' });
    const elapsed = performance.now() - t0;

    expect(resProg.length).toBe(1);
    expect(resHindi.length).toBe(1);
    expect(resCollapsed.length).toBe(1);
    expect(resCollapsed[0].matchedInCollapsed).toBe(true);
    expect(elapsed).toBeLessThan(500);
  });

  it('AT-13: Conflict-safe merge preserves both versions when two devices edit concurrently', () => {
    const baseTime = '2026-12-12T10:00:00.000Z';
    const local: Note = {
      id: 'n-conflict',
      title: 'Study Plan',
      content: { type: 'doc', content: [] },
      plainText: 'Local edit on Phone A',
      notebookId: 'nb-study',
      categoryId: null,
      tagIds: [],
      pinned: false,
      favourite: false,
      archived: false,
      locked: false,
      collapsedBlockIds: {},
      createdAt: baseTime,
      updatedAt: '2026-12-12T10:05:00.000Z',
      revision: 2,
      deviceId: 'phone-A',
      deleted: false,
      wordCount: 4,
      charCount: 21,
      checklistDone: 0,
      checklistTotal: 0,
      manualOrder: 1,
    };
    const remote: Note = {
      ...local,
      plainText: 'Remote edit on Phone B',
      updatedAt: '2026-12-12T10:06:00.000Z',
      revision: 2,
      deviceId: 'phone-B',
    };

    const merged = mergeNoteVersions(local, remote, true);
    expect(merged.primary.plainText).toBe('Remote edit on Phone B');
    expect(merged.conflictCopy).toBeDefined();
    expect(merged.conflictCopy?.plainText).toBe('Local edit on Phone A');
    expect(merged.conflictCopy?.title).toContain('conflict copy');
    expect(merged.notice).toBeDefined();
  });

  it('AT-16: PIN hashing and AES-GCM note encryption/decryption work and reject wrong PIN', async () => {
    const { hash, salt } = await hashPin('1234');
    expect(await verifyPin('1234', hash, salt)).toBe(true);
    expect(await verifyPin('9999', hash, salt)).toBe(false);

    const doc = { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Top secret' }] }] };
    const enc = await encryptNoteContent(doc, 'Top secret', 'Secret Title', '1234');
    const dec = await decryptNoteContent(enc, '1234');
    expect(dec.title).toBe('Secret Title');
    expect(dec.plainText).toBe('Top secret');

    await expect(decryptNoteContent(enc, '0000')).rejects.toThrow();
  });

  it('AT-20: Markdown export includes collapsed sections by default and imports cleanly', () => {
    const note: Note = {
      id: 'n-exp',
      title: 'Export Test',
      content: {
        type: 'doc',
        content: [
          {
            type: 'toggleBlock',
            attrs: { blockId: 'tog-x', title: 'Collapsible' },
            content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Inner secret' }] }],
          },
        ],
      },
      plainText: 'Collapsible\nInner secret',
      notebookId: 'nb-general',
      categoryId: null,
      tagIds: [],
      pinned: false,
      favourite: false,
      archived: false,
      locked: false,
      collapsedBlockIds: { 'tog-x': true },
      createdAt: nowIso(),
      updatedAt: nowIso(),
      revision: 1,
      deviceId: 'dev-1',
      deleted: false,
      wordCount: 2,
      charCount: 24,
      checklistDone: 0,
      checklistTotal: 0,
      manualOrder: 1,
    };

    const mdFull = noteToMarkdown(note, { includeCollapsed: true });
    expect(mdFull).toContain('Inner secret');

    const mdShown = noteToMarkdown(note, { includeCollapsed: false });
    expect(mdShown).not.toContain('Inner secret');

    const imported = parseImportedTextToNote('sample.md', '# Imported Title\nHello world', 'nb-general', 'dev-1');
    expect(imported.title).toBe('Imported Title');
    expect(imported.plainText).toContain('Hello world');
  });

  it('AT-22: i18n dictionary has matching non-empty Hindi and English keys', () => {
    const enKeys = Object.keys(DICTIONARY.en) as Array<keyof typeof DICTIONARY.en>;
    for (const k of enKeys) {
      expect(DICTIONARY.hi[k]).toBeTruthy();
      expect(DICTIONARY.en[k]).toBeTruthy();
    }
    expect(extractPlainText({ type: 'doc', content: [] })).toBe('');
    expect(countWordsAndChars('one two').wordCount).toBe(2);
  });
});
