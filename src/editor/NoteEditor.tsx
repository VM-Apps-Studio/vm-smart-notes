import React, { useEffect, useMemo, useRef, useState } from 'react';
import { EditorContent, useEditor } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import Underline from '@tiptap/extension-underline';
import TextStyle from '@tiptap/extension-text-style';
import Color from '@tiptap/extension-color';
import Highlight from '@tiptap/extension-highlight';
import FontFamily from '@tiptap/extension-font-family';
import TextAlign from '@tiptap/extension-text-align';
import Link from '@tiptap/extension-link';
import TaskList from '@tiptap/extension-task-list';
import Table from '@tiptap/extension-table';
import TableRow from '@tiptap/extension-table-row';
import TableCell from '@tiptap/extension-table-cell';
import TableHeader from '@tiptap/extension-table-header';
import Image from '@tiptap/extension-image';
import Placeholder from '@tiptap/extension-placeholder';
import CharacterCount from '@tiptap/extension-character-count';
import {
  AlignCenter,
  AlignJustify,
  AlignLeft,
  AlignRight,
  Bold,
  CheckSquare,
  ChevronDown,
  ChevronRight,
  ChevronsDown,
  ChevronsUp,
  Code,
  Code2,
  Eraser,
  FoldVertical,
  Heading1,
  Heading2,
  Heading3,
  HelpCircle,
  Highlighter,
  Image as ImageIcon,
  Italic,
  Link as LinkIcon,
  List,
  ListOrdered,
  Mic,
  MicOff,
  Minus,
  Paperclip,
  Quote,
  Redo,
  Search,
  Strikethrough,
  Table as TableIcon,
  Underline as UnderlineIcon,
  Undo,
  X,
} from 'lucide-react';
import { AppSettings, Category, JSONContent, Notebook, Note, Tag } from '../types/models';
import { t } from '../lib/i18n';
import { generateId, looksLikeCode } from '../lib/noteUtils';
import { getDB } from '../lib/db';
import { FontSize } from './extensions/FontSize';
import { DividerWithStyle } from './extensions/DividerWithStyle';
import { CollapsibleHeading, headingCollapsePluginKey } from './extensions/CollapsibleHeading';
import { CodeBlockWithCopy } from './extensions/CodeBlockWithCopy';
import { ToggleBlock } from './extensions/ToggleBlock';
import { QuestionBlock } from './extensions/QuestionBlock';
import { AttachmentBlock } from './extensions/AttachmentBlock';
import { TaskItemWithDue } from './extensions/TaskItemWithDue';

const TEXT_COLORS = [
  '#0f172a', '#475569', '#dc2626', '#ea580c', '#ca8a04',
  '#16a34a', '#0284c7', '#4f46e5', '#9333ea', '#db2777',
];

const HIGHLIGHT_COLORS = [
  '#fef08a', '#fed7aa', '#fecaca', '#bbf7d0', '#bae6fd',
  '#ddd6fe', '#fbcfe8', '#e2e8f0', '#fde68a', '#a7f3d0',
];

interface NoteEditorProps {
  note: Note;
  settings: AppSettings;
  notebooks: Notebook[];
  categories: Category[];
  tags: Tag[];
  saveStatus: 'saved' | 'saving' | 'idle';
  initialSearchQuery?: string;
  onUpdateNote: (patch: Partial<Note>, immediateSnapshotReason?: 'close') => void;
  onSaveStatusChange: (status: 'saved' | 'saving') => void;
  onToast: (msg: string) => void;
}

export const NoteEditor: React.FC<NoteEditorProps> = ({
  note,
  settings,
  notebooks,
  categories,
  tags,
  saveStatus,
  initialSearchQuery,
  onUpdateNote,
  onSaveStatusChange,
  onToast,
}) => {
  const lang = settings.language;
  const [title, setTitle] = useState(note.title);
  const [viewFontSize, setViewFontSize] = useState(settings.defaultFontSize);
  const [collapsedMap, setCollapsedMap] = useState<Record<string, boolean>>(note.collapsedBlockIds || {});
  const [pasteCodeCandidate, setPasteCodeCandidate] = useState<string | null>(null);
  const [slashOpen, setSlashOpen] = useState(false);
  const [showFindBar, setShowFindBar] = useState(Boolean(initialSearchQuery));
  const [findQuery, setFindQuery] = useState(initialSearchQuery || '');
  const [findIdx, setFindIdx] = useState(0);
  const [listening, setListening] = useState(false);
  const [voiceLang, setVoiceLang] = useState<'hi-IN' | 'en-IN'>(lang === 'hi' ? 'hi-IN' : 'en-IN');
  const [customTextColor, setCustomTextColor] = useState('#4f46e5');
  const [customHighlight, setCustomHighlight] = useState('#fef08a');
  const [zoomImageSrc, setZoomImageSrc] = useState<string | null>(null);

  const saveTimerRef = useRef<number | null>(null);
  const imageInputRef = useRef<HTMLInputElement | null>(null);
  const attachInputRef = useRef<HTMLInputElement | null>(null);
  const recognitionRef = useRef<any>(null);
  const noteIdRef = useRef(note.id);

  useEffect(() => {
    setViewFontSize(settings.defaultFontSize);
  }, [settings.defaultFontSize]);

  useEffect(() => {
    noteIdRef.current = note.id;
    setTitle(note.title);
    setCollapsedMap(note.collapsedBlockIds || {});
  }, [note.id]);

  const scheduleAutoSave = (contentJson: JSONContent, currentTitle: string, nextCollapsed?: Record<string, boolean>) => {
    onSaveStatusChange('saving');
    if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
    const delay = settings.autoSave ? 1000 : 1800;
    saveTimerRef.current = window.setTimeout(() => {
      onUpdateNote({
        title: currentTitle,
        content: contentJson,
        collapsedBlockIds: nextCollapsed ?? collapsedMap,
      });
    }, delay);
  };

  const editor = useEditor(
    {
      extensions: [
        StarterKit.configure({
          heading: false,
          codeBlock: false,
          horizontalRule: false,
          history: { depth: 120 },
        }),
        CollapsibleHeading.configure({ levels: [1, 2, 3] }),
        CodeBlockWithCopy,
        DividerWithStyle,
        ToggleBlock,
        QuestionBlock,
        AttachmentBlock,
        Underline,
        TextStyle,
        Color,
        Highlight.configure({ multicolor: true }),
        FontFamily,
        FontSize,
        TextAlign.configure({ types: ['heading', 'paragraph'] }),
        Link.configure({ openOnClick: true, autolink: true }),
        TaskList,
        TaskItemWithDue,
        Table.configure({ resizable: true }),
        TableRow,
        TableCell,
        TableHeader,
        Image.configure({ inline: false, allowBase64: true }),
        Placeholder.configure({
          placeholder: lang === 'hi' ? 'यहाँ लिखना शुरू करें, या ब्लॉक जोड़ने के लिए "/" टाइप करें...' : 'Start writing, or type "/" for blocks...',
        }),
        CharacterCount,
      ],
      content: note.content,
      editorProps: {
        attributes: {
          spellcheck: String(settings.spellCheck),
        },
        handlePaste: (_view, event) => {
          const text = event.clipboardData?.getData('text/plain') || '';
          if (text && !editor?.isActive('codeBlock') && looksLikeCode(text)) {
            setPasteCodeCandidate(text);
          }
          return false;
        },
        handleKeyDown: (_view, event) => {
          if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'f') {
            event.preventDefault();
            setShowFindBar(true);
            return true;
          }
          if (event.key === '/' && !editor?.isActive('codeBlock')) {
            setTimeout(() => setSlashOpen(true), 20);
          } else if (event.key === 'Escape') {
            setSlashOpen(false);
          }
          return false;
        },
      },
      onUpdate: ({ editor: ed }) => {
        scheduleAutoSave(ed.getJSON(), title);
      },
    },
    [note.id]
  );

  // Sync storage values into TipTap extensions
  useEffect(() => {
    if (!editor) return;
    const handleToggleCollapse = (blockId: string) => {
      setCollapsedMap((prev) => {
        const next = { ...prev, [blockId]: !prev[blockId] };
        onUpdateNote({ collapsedBlockIds: next });
        return next;
      });
    };
    const handleExpandIds = (ids: string[]) => {
      setCollapsedMap((prev) => {
        const next = { ...prev };
        for (const id of ids) next[id] = false;
        onUpdateNote({ collapsedBlockIds: next });
        return next;
      });
    };

    editor.storage.collapsibleHeading.collapsedIds = collapsedMap;
    editor.storage.collapsibleHeading.onToggleCollapse = handleToggleCollapse;
    editor.storage.toggleBlock.collapsedIds = collapsedMap;
    editor.storage.toggleBlock.uiLanguage = lang;
    editor.storage.toggleBlock.onToggleCollapse = handleToggleCollapse;
    editor.storage.toggleBlock.onExpandIds = handleExpandIds;
    editor.storage.codeBlock.uiLanguage = lang;
    editor.storage.codeBlock.defaultLineNumbers = settings.codeLineNumbers;
    editor.storage.codeBlock.defaultWordWrap = settings.codeWordWrap;
    editor.storage.questionBlock.uiLanguage = lang;

    // Force ProseMirror decoration refresh
    editor.view.dispatch(editor.state.tr.setMeta(headingCollapsePluginKey, true));
  }, [editor, collapsedMap, lang, settings.codeLineNumbers, settings.codeWordWrap]);

  // Auto-expand collapsed sections if opened from global search
  useEffect(() => {
    if (!editor || !initialSearchQuery) return;
    setFindQuery(initialSearchQuery);
    setShowFindBar(true);
    const q = initialSearchQuery.toLowerCase();
    const idsToExpand: string[] = [];
    editor.state.doc.descendants((node) => {
      if ((node.type.name === 'toggleBlock' || node.type.name === 'heading') && node.attrs?.blockId) {
        if (node.textContent.toLowerCase().includes(q) || String(node.attrs.title || '').toLowerCase().includes(q)) {
          idsToExpand.push(node.attrs.blockId);
        }
      }
    });
    if (idsToExpand.length > 0) {
      setCollapsedMap((prev) => {
        const next = { ...prev };
        for (const id of idsToExpand) next[id] = false;
        return next;
      });
    }
  }, [editor, initialSearchQuery]);

  // Find matches in note
  const matchCount = useMemo(() => {
    if (!findQuery.trim()) return 0;
    const text = (editor?.getText() || note.plainText || '').toLowerCase();
    const q = findQuery.toLowerCase();
    let count = 0;
    let idx = text.indexOf(q);
    while (idx !== -1) {
      count++;
      idx = text.indexOf(q, idx + q.length);
    }
    return count;
  }, [findQuery, editor?.state.doc, note.plainText]);

  const collapseAll = (collapse: boolean) => {
    if (!editor) return;
    const next: Record<string, boolean> = {};
    editor.state.doc.descendants((node) => {
      if ((node.type.name === 'toggleBlock' || node.type.name === 'heading') && node.attrs?.blockId) {
        next[node.attrs.blockId] = collapse;
      }
    });
    setCollapsedMap(next);
    onUpdateNote({ collapsedBlockIds: next });
  };

  const handleMakeCollapsible = () => {
    if (!editor) return;
    const { from, to } = editor.state.selection;
    const selectedText = editor.state.doc.textBetween(from, to, '\n').trim();
    const lines = selectedText ? selectedText.split('\n') : [''];
    const sectionTitle = lines[0] || t(lang, 'toggleBlock');
    const bodyParagraphs = (lines.slice(1).length > 0 ? lines.slice(1) : ['']).map((line) => ({
      type: 'paragraph',
      attrs: { blockId: generateId() },
      content: line ? [{ type: 'text', text: line }] : [],
    }));
    editor
      .chain()
      .focus()
      .insertContent({
        type: 'toggleBlock',
        attrs: { blockId: generateId(), title: sectionTitle },
        content: bodyParagraphs,
      })
      .run();
  };

  const handleInsertQuestion = () => {
    if (!editor) return;
    editor
      .chain()
      .focus()
      .insertContent({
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
      })
      .run();
  };

  const handleInsertToggle = () => {
    if (!editor) return;
    editor
      .chain()
      .focus()
      .insertContent({
        type: 'toggleBlock',
        attrs: { blockId: generateId(), title: '' },
        content: [{ type: 'paragraph', attrs: { blockId: generateId() } }],
      })
      .run();
  };

  const handleConvertPastedCode = () => {
    if (!editor || !pasteCodeCandidate) return;
    editor
      .chain()
      .focus()
      .insertContent({
        type: 'codeBlock',
        attrs: { language: 'auto', blockId: generateId() },
        content: [{ type: 'text', text: pasteCodeCandidate }],
      })
      .run();
    setPasteCodeCandidate(null);
  };

  const handleImageFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !editor) return;
    const reader = new FileReader();
    reader.onload = () => {
      const img = new window.Image();
      img.onload = () => {
        const maxEdge = 1600;
        let { width, height } = img;
        if (width > maxEdge || height > maxEdge) {
          const ratio = Math.min(maxEdge / width, maxEdge / height);
          width = Math.round(width * ratio);
          height = Math.round(height * ratio);
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        ctx?.drawImage(img, 0, 0, width, height);
        const compressed = canvas.toDataURL('image/jpeg', 0.84);
        editor.chain().focus().setImage({ src: compressed, alt: file.name }).run();
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  };

  const handleAttachmentFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !editor) return;
    const limitBytes = settings.attachmentLimitMB * 1024 * 1024;
    if (file.size > limitBytes) {
      onToast(`${file.name} > ${settings.attachmentLimitMB} MB`);
      return;
    }
    const reader = new FileReader();
    reader.onload = async () => {
      const dataUrl = String(reader.result || '');
      const base64 = dataUrl.split(',')[1] || '';
      const attId = generateId();
      const db = await getDB();
      await db.put('attachments', {
        id: attId,
        noteId: note.id,
        fileName: file.name,
        mimeType: file.type || 'application/octet-stream',
        sizeBytes: file.size,
        dataBase64: base64,
        createdAt: new Date().toISOString(),
      });
      editor
        .chain()
        .focus()
        .insertContent({
          type: 'attachmentBlock',
          attrs: {
            blockId: generateId(),
            attachmentId: attId,
            fileName: file.name,
            mimeType: file.type || 'application/octet-stream',
            sizeBytes: file.size,
          },
        })
        .run();
    };
    reader.readAsDataURL(file);
  };

  const toggleVoiceTyping = () => {
    if (listening) {
      recognitionRef.current?.stop();
      setListening(false);
      return;
    }
    const SpeechRec = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRec) {
      onToast(t(lang, 'voiceUnavailable'));
      return;
    }
    try {
      const rec = new SpeechRec();
      rec.lang = voiceLang;
      rec.interimResults = false;
      rec.continuous = true;
      rec.onresult = (event: any) => {
        const last = event.results[event.results.length - 1];
        const transcript = last?.[0]?.transcript || '';
        if (transcript && editor) {
          editor.chain().focus().insertContent(transcript + ' ').run();
        }
      };
      rec.onerror = () => {
        setListening(false);
        onToast(t(lang, 'voiceUnavailable'));
      };
      rec.onend = () => setListening(false);
      recognitionRef.current = rec;
      rec.start();
      setListening(true);
    } catch {
      onToast(t(lang, 'voiceUnavailable'));
    }
  };

  const fontStyleMap: Record<string, string> = {
    system: 'var(--font-sans)',
    serif: 'var(--font-serif)',
    mono: 'var(--font-mono)',
    handwriting: 'var(--font-hand)',
  };

  const words = editor?.storage.characterCount?.words() ?? note.wordCount;
  const chars = editor?.storage.characterCount?.characters() ?? note.charCount;
  const noteCategories = categories.filter((c) => c.notebookId === note.notebookId && !c.deleted);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', overflow: 'hidden' }}>
      {/* Note metadata & quick controls */}
      <div
        className="no-print"
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          gap: '8px',
          padding: '8px 14px',
          borderBottom: '1px solid var(--border)',
          background: 'var(--bg-surface)',
        }}
      >
        <select
          aria-label={t(lang, 'selectNotebook')}
          value={note.notebookId}
          onChange={(e) => onUpdateNote({ notebookId: e.target.value, categoryId: null })}
          style={{ padding: '4px 8px', borderRadius: '8px', border: '1px solid var(--border)', background: 'var(--bg-subtle)', fontSize: '13px', minHeight: '36px' }}
        >
          {notebooks.filter((n) => !n.deleted).map((nb) => (
            <option key={nb.id} value={nb.id}>{nb.name}</option>
          ))}
        </select>

        <select
          aria-label={t(lang, 'selectCategory')}
          value={note.categoryId || ''}
          onChange={(e) => onUpdateNote({ categoryId: e.target.value || null })}
          style={{ padding: '4px 8px', borderRadius: '8px', border: '1px solid var(--border)', background: 'var(--bg-subtle)', fontSize: '13px', minHeight: '36px' }}
        >
          <option value="">{t(lang, 'noCategory')}</option>
          {noteCategories.map((cat) => (
            <option key={cat.id} value={cat.id}>{cat.name}</option>
          ))}
        </select>

        {/* Quick A- / A+ view size */}
        <div style={{ display: 'inline-flex', alignItems: 'center', gap: '2px', border: '1px solid var(--border)', borderRadius: '8px', padding: '0 4px' }}>
          <button
            type="button"
            className="icon-btn"
            style={{ minWidth: '32px', minHeight: '32px', fontSize: '13px', fontWeight: 700 }}
            onClick={() => setViewFontSize((s) => Math.max(12, s - 2))}
            aria-label="Decrease font size"
          >
            A-
          </button>
          <span style={{ fontSize: '12px', color: 'var(--text-muted)', minWidth: '34px', textAlign: 'center' }}>{viewFontSize}px</span>
          <button
            type="button"
            className="icon-btn"
            style={{ minWidth: '32px', minHeight: '32px', fontSize: '14px', fontWeight: 700 }}
            onClick={() => setViewFontSize((s) => Math.min(32, s + 2))}
            aria-label="Increase font size"
          >
            A+
          </button>
        </div>

        <button type="button" className="btn" style={{ minHeight: '36px', fontSize: '12px' }} onClick={() => collapseAll(true)}>
          <ChevronsUp size={14} /> {t(lang, 'collapseAll')}
        </button>
        <button type="button" className="btn" style={{ minHeight: '36px', fontSize: '12px' }} onClick={() => collapseAll(false)}>
          <ChevronsDown size={14} /> {t(lang, 'expandAll')}
        </button>
        <button
          type="button"
          className="btn"
          style={{ minHeight: '36px', fontSize: '12px' }}
          onClick={() => setShowFindBar((v) => !v)}
          aria-label={t(lang, 'findInNotePlaceholder')}
        >
          <Search size={14} />
        </button>

        <span style={{ marginLeft: 'auto', fontSize: '12px', color: 'var(--text-muted)' }}>
          {saveStatus === 'saving' ? t(lang, 'saving') : t(lang, 'saved')} • {words} {t(lang, 'words')} • {chars} {t(lang, 'characters')}
        </span>
      </div>

      {/* Find in note bar */}
      {showFindBar && (
        <div className="no-print" style={{ display: 'flex', alignItems: 'center', gap: '8px', padding: '6px 14px', background: 'var(--bg-subtle)', borderBottom: '1px solid var(--border)' }}>
          <Search size={16} />
          <input
            type="text"
            value={findQuery}
            onChange={(e) => {
              setFindQuery(e.target.value);
              setFindIdx(0);
            }}
            placeholder={t(lang, 'findInNotePlaceholder')}
            className="input"
            style={{ minHeight: '36px', maxWidth: '280px' }}
          />
          <span style={{ fontSize: '12px', color: 'var(--text-muted)' }}>
            {matchCount > 0 ? `${(findIdx % matchCount) + 1}/${matchCount}` : '0/0'}
          </span>
          <button
            type="button"
            className="btn"
            style={{ minHeight: '34px' }}
            disabled={matchCount === 0}
            onClick={() => setFindIdx((i) => (i - 1 + matchCount) % matchCount)}
          >
            ↑
          </button>
          <button
            type="button"
            className="btn"
            style={{ minHeight: '34px' }}
            disabled={matchCount === 0}
            onClick={() => setFindIdx((i) => (i + 1) % matchCount)}
          >
            ↓
          </button>
          <button type="button" className="icon-btn" onClick={() => setShowFindBar(false)} aria-label={t(lang, 'close')}>
            <X size={16} />
          </button>
        </div>
      )}

      {/* Paste code prompt */}
      {pasteCodeCandidate && (
        <div
          className="no-print"
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '8px',
            padding: '8px 14px',
            background: 'var(--accent-soft)',
            borderBottom: '1px solid var(--border)',
          }}
        >
          <span style={{ fontSize: '13px', fontWeight: 500 }}>{t(lang, 'convertToCodePrompt')}</span>
          <div style={{ display: 'flex', gap: '6px' }}>
            <button type="button" className="btn btn-primary" style={{ minHeight: '34px' }} onClick={handleConvertPastedCode}>
              {t(lang, 'convertToCodeBtn')}
            </button>
            <button type="button" className="btn" style={{ minHeight: '34px' }} onClick={() => setPasteCodeCandidate(null)}>
              {t(lang, 'dismiss')}
            </button>
          </div>
        </div>
      )}

      {/* Editor scroll area */}
      <div
        className="editor-scroll"
        style={{
          fontSize: `${viewFontSize}px`,
          lineHeight: settings.lineSpacing,
          fontFamily: fontStyleMap[settings.defaultFontFamily] || 'var(--font-sans)',
        }}
        onClick={(e) => {
          const target = e.target as HTMLElement;
          if (target.tagName === 'IMG') {
            setZoomImageSrc((target as HTMLImageElement).src);
          }
        }}
      >
        <input
          type="text"
          value={title}
          onChange={(e) => {
            const nextTitle = e.target.value;
            setTitle(nextTitle);
            if (editor) scheduleAutoSave(editor.getJSON(), nextTitle);
          }}
          placeholder={t(lang, 'noteTitlePlaceholder')}
          aria-label={t(lang, 'noteTitlePlaceholder')}
          style={{
            width: '100%',
            border: 'none',
            outline: 'none',
            background: 'transparent',
            fontSize: '1.65em',
            fontWeight: 700,
            marginBottom: '10px',
            color: 'var(--text-primary)',
          }}
        />

        {/* Tags pills on note */}
        {note.tagIds.length > 0 && (
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', marginBottom: '10px' }}>
            {note.tagIds.map((tid) => {
              const tg = tags.find((x) => x.id === tid);
              if (!tg) return null;
              return (
                <span key={tid} className="chip" style={{ borderColor: tg.colour }}>
                  #{tg.name}
                </span>
              );
            })}
          </div>
        )}

        <EditorContent editor={editor} />
      </div>

      {/* Slash Menu Popover */}
      {slashOpen && editor && (
        <div
          className="card no-print"
          style={{
            position: 'fixed',
            bottom: '74px',
            left: '50%',
            transform: 'translateX(-50%)',
            zIndex: 40,
            width: 'min(360px, 92vw)',
            maxHeight: '300px',
            overflowY: 'auto',
            display: 'grid',
            gridTemplateColumns: '1fr 1fr',
            gap: '6px',
          }}
        >
          {[
            { label: t(lang, 'heading1'), action: () => editor.chain().focus().toggleHeading({ level: 1 }).run() },
            { label: t(lang, 'heading2'), action: () => editor.chain().focus().toggleHeading({ level: 2 }).run() },
            { label: t(lang, 'bulletList'), action: () => editor.chain().focus().toggleBulletList().run() },
            { label: t(lang, 'numberedList'), action: () => editor.chain().focus().toggleOrderedList().run() },
            { label: t(lang, 'checklist'), action: () => editor.chain().focus().toggleTaskList().run() },
            { label: t(lang, 'codeBlock'), action: () => editor.chain().focus().toggleCodeBlock().run() },
            { label: t(lang, 'toggleBlock'), action: handleInsertToggle },
            { label: t(lang, 'questionBlock'), action: handleInsertQuestion },
            { label: t(lang, 'tableBlock'), action: () => editor.chain().focus().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run() },
            { label: t(lang, 'divider'), action: () => editor.chain().focus().setDividerWithStyle('solid').run() },
            { label: t(lang, 'imageBlock'), action: () => imageInputRef.current?.click() },
            { label: t(lang, 'attachmentBlock'), action: () => attachInputRef.current?.click() },
          ].map((item) => (
            <button
              key={item.label}
              type="button"
              className="btn"
              style={{ justifyContent: 'flex-start', minHeight: '38px', fontSize: '13px' }}
              onClick={() => {
                // Remove trailing '/' if typed
                const { from } = editor.state.selection;
                if (from > 1 && editor.state.doc.textBetween(from - 1, from) === '/') {
                  editor.chain().deleteRange({ from: from - 1, to: from }).run();
                }
                item.action();
                setSlashOpen(false);
              }}
            >
              {item.label}
            </button>
          ))}
        </div>
      )}

      {/* Sticky Horizontally-Scrollable Formatting Toolbar */}
      {editor && (
        <div className="editor-toolbar no-print" role="toolbar" aria-label="Formatting toolbar">
          <button type="button" className="icon-btn" onClick={() => editor.chain().focus().undo().run()} title={t(lang, 'undo')} aria-label={t(lang, 'undo')}>
            <Undo size={17} />
          </button>
          <button type="button" className="icon-btn" onClick={() => editor.chain().focus().redo().run()} title={t(lang, 'redo')} aria-label={t(lang, 'redo')}>
            <Redo size={17} />
          </button>

          <button type="button" className={`icon-btn ${editor.isActive('bold') ? 'active' : ''}`} onClick={() => editor.chain().focus().toggleBold().run()} title={t(lang, 'bold')} aria-label={t(lang, 'bold')}>
            <Bold size={17} />
          </button>
          <button type="button" className={`icon-btn ${editor.isActive('italic') ? 'active' : ''}`} onClick={() => editor.chain().focus().toggleItalic().run()} title={t(lang, 'italic')} aria-label={t(lang, 'italic')}>
            <Italic size={17} />
          </button>
          <button type="button" className={`icon-btn ${editor.isActive('underline') ? 'active' : ''}`} onClick={() => editor.chain().focus().toggleUnderline().run()} title={t(lang, 'underline')} aria-label={t(lang, 'underline')}>
            <UnderlineIcon size={17} />
          </button>
          <button type="button" className={`icon-btn ${editor.isActive('strike') ? 'active' : ''}`} onClick={() => editor.chain().focus().toggleStrike().run()} title={t(lang, 'strike')} aria-label={t(lang, 'strike')}>
            <Strikethrough size={17} />
          </button>
          <button type="button" className={`icon-btn ${editor.isActive('code') ? 'active' : ''}`} onClick={() => editor.chain().focus().toggleCode().run()} title={t(lang, 'inlineCode')} aria-label={t(lang, 'inlineCode')}>
            <Code size={17} />
          </button>

          {/* Text Color Picker */}
          <label style={{ display: 'inline-flex', alignItems: 'center', gap: '2px', padding: '0 4px' }} title={t(lang, 'textColor')}>
            <input
              type="color"
              value={customTextColor}
              onChange={(e) => {
                setCustomTextColor(e.target.value);
                editor.chain().focus().setColor(e.target.value).run();
              }}
              aria-label={t(lang, 'textColor')}
              style={{ width: '28px', height: '28px', border: 'none', background: 'transparent', cursor: 'pointer' }}
            />
          </label>

          {/* Highlight Color Picker */}
          <label style={{ display: 'inline-flex', alignItems: 'center', gap: '2px', padding: '0 4px' }} title={t(lang, 'highlightColor')}>
            <Highlighter size={15} />
            <input
              type="color"
              value={customHighlight}
              onChange={(e) => {
                setCustomHighlight(e.target.value);
                editor.chain().focus().toggleHighlight({ color: e.target.value }).run();
              }}
              aria-label={t(lang, 'highlightColor')}
              style={{ width: '28px', height: '28px', border: 'none', background: 'transparent', cursor: 'pointer' }}
            />
          </label>

          {/* Font family for selection */}
          <select
            aria-label={t(lang, 'fontFamily')}
            onChange={(e) => {
              const val = e.target.value;
              if (!val) editor.chain().focus().unsetFontFamily().run();
              else editor.chain().focus().setFontFamily(val).run();
            }}
            style={{ minHeight: '34px', borderRadius: '6px', border: '1px solid var(--border)', background: 'var(--bg-subtle)', fontSize: '12px', padding: '0 6px' }}
          >
            <option value="">{t(lang, 'fontFamily')}</option>
            <option value="Noto Sans Devanagari, Inter, sans-serif">Sans / हिन्दी</option>
            <option value="Noto Serif, Georgia, serif">Serif</option>
            <option value="JetBrains Mono, monospace">Monospace</option>
            <option value="Caveat, cursive">Handwriting</option>
          </select>

          {/* Selection font size */}
          <select
            aria-label={t(lang, 'fontSize')}
            onChange={(e) => {
              const val = e.target.value;
              if (!val) editor.chain().focus().unsetFontSize().run();
              else editor.chain().focus().setFontSize(val).run();
            }}
            style={{ minHeight: '34px', borderRadius: '6px', border: '1px solid var(--border)', background: 'var(--bg-subtle)', fontSize: '12px', padding: '0 6px' }}
          >
            <option value="">{t(lang, 'fontSize')}</option>
            {['12px', '14px', '16px', '18px', '20px', '24px', '28px', '32px'].map((sz) => (
              <option key={sz} value={sz}>{sz}</option>
            ))}
          </select>

          <button type="button" className="icon-btn" onClick={() => editor.chain().focus().unsetAllMarks().clearNodes().run()} title={t(lang, 'clearFormatting')} aria-label={t(lang, 'clearFormatting')}>
            <Eraser size={17} />
          </button>

          <button type="button" className={`icon-btn ${editor.isActive('heading', { level: 1 }) ? 'active' : ''}`} onClick={() => editor.chain().focus().toggleHeading({ level: 1 }).run()} title={t(lang, 'heading1')} aria-label={t(lang, 'heading1')}>
            <Heading1 size={17} />
          </button>
          <button type="button" className={`icon-btn ${editor.isActive('heading', { level: 2 }) ? 'active' : ''}`} onClick={() => editor.chain().focus().toggleHeading({ level: 2 }).run()} title={t(lang, 'heading2')} aria-label={t(lang, 'heading2')}>
            <Heading2 size={17} />
          </button>
          <button type="button" className={`icon-btn ${editor.isActive('heading', { level: 3 }) ? 'active' : ''}`} onClick={() => editor.chain().focus().toggleHeading({ level: 3 }).run()} title={t(lang, 'heading3')} aria-label={t(lang, 'heading3')}>
            <Heading3 size={17} />
          </button>

          <button type="button" className={`icon-btn ${editor.isActive('bulletList') ? 'active' : ''}`} onClick={() => editor.chain().focus().toggleBulletList().run()} title={t(lang, 'bulletList')} aria-label={t(lang, 'bulletList')}>
            <List size={17} />
          </button>
          <button type="button" className={`icon-btn ${editor.isActive('orderedList') ? 'active' : ''}`} onClick={() => editor.chain().focus().toggleOrderedList().run()} title={t(lang, 'numberedList')} aria-label={t(lang, 'numberedList')}>
            <ListOrdered size={17} />
          </button>
          <button type="button" className={`icon-btn ${editor.isActive('taskList') ? 'active' : ''}`} onClick={() => editor.chain().focus().toggleTaskList().run()} title={t(lang, 'checklist')} aria-label={t(lang, 'checklist')}>
            <CheckSquare size={17} />
          </button>
          <button type="button" className={`icon-btn ${editor.isActive('blockquote') ? 'active' : ''}`} onClick={() => editor.chain().focus().toggleBlockquote().run()} title={t(lang, 'quote')} aria-label={t(lang, 'quote')}>
            <Quote size={17} />
          </button>
          <button type="button" className="icon-btn" onClick={() => editor.chain().focus().setDividerWithStyle('solid').run()} title={t(lang, 'divider')} aria-label={t(lang, 'divider')}>
            <Minus size={17} />
          </button>

          <button type="button" className={`icon-btn ${editor.isActive('codeBlock') ? 'active' : ''}`} onClick={() => editor.chain().focus().toggleCodeBlock().run()} title={t(lang, 'codeBlock')} aria-label={t(lang, 'codeBlock')}>
            <Code2 size={17} />
          </button>
          <button type="button" className="icon-btn" onClick={handleInsertToggle} title={t(lang, 'toggleBlock')} aria-label={t(lang, 'toggleBlock')}>
            <ChevronRight size={17} />
          </button>
          <button type="button" className="icon-btn" onClick={handleMakeCollapsible} title={t(lang, 'makeCollapsible')} aria-label={t(lang, 'makeCollapsible')}>
            <FoldVertical size={17} />
          </button>
          <button type="button" className="icon-btn" onClick={handleInsertQuestion} title={t(lang, 'questionBlock')} aria-label={t(lang, 'questionBlock')}>
            <HelpCircle size={17} />
          </button>
          <button type="button" className="icon-btn" onClick={() => editor.chain().focus().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run()} title={t(lang, 'tableBlock')} aria-label={t(lang, 'tableBlock')}>
            <TableIcon size={17} />
          </button>

          <button type="button" className="icon-btn" onClick={() => imageInputRef.current?.click()} title={t(lang, 'imageBlock')} aria-label={t(lang, 'imageBlock')}>
            <ImageIcon size={17} />
          </button>
          <button type="button" className="icon-btn" onClick={() => attachInputRef.current?.click()} title={t(lang, 'attachmentBlock')} aria-label={t(lang, 'attachmentBlock')}>
            <Paperclip size={17} />
          </button>

          <button
            type="button"
            className="icon-btn"
            onClick={() => {
              const url = window.prompt('URL:');
              if (url) editor.chain().focus().setLink({ href: url }).run();
            }}
            title={t(lang, 'link')}
            aria-label={t(lang, 'link')}
          >
            <LinkIcon size={17} />
          </button>

          <button type="button" className="icon-btn" onClick={() => editor.chain().focus().setTextAlign('left').run()} title={t(lang, 'alignLeft')} aria-label={t(lang, 'alignLeft')}>
            <AlignLeft size={17} />
          </button>
          <button type="button" className="icon-btn" onClick={() => editor.chain().focus().setTextAlign('center').run()} title={t(lang, 'alignCenter')} aria-label={t(lang, 'alignCenter')}>
            <AlignCenter size={17} />
          </button>
          <button type="button" className="icon-btn" onClick={() => editor.chain().focus().setTextAlign('right').run()} title={t(lang, 'alignRight')} aria-label={t(lang, 'alignRight')}>
            <AlignRight size={17} />
          </button>
          <button type="button" className="icon-btn" onClick={() => editor.chain().focus().setTextAlign('justify').run()} title={t(lang, 'alignJustify')} aria-label={t(lang, 'alignJustify')}>
            <AlignJustify size={17} />
          </button>

          <select
            aria-label="Voice typing language"
            value={voiceLang}
            onChange={(e) => setVoiceLang(e.target.value as 'hi-IN' | 'en-IN')}
            style={{ minHeight: '34px', borderRadius: '6px', border: '1px solid var(--border)', background: 'var(--bg-subtle)', fontSize: '12px' }}
          >
            <option value="hi-IN">हिन्दी</option>
            <option value="en-IN">English</option>
          </select>
          <button
            type="button"
            className={`icon-btn ${listening ? 'active' : ''}`}
            onClick={toggleVoiceTyping}
            title={t(lang, 'voiceTyping')}
            aria-label={t(lang, 'voiceTyping')}
          >
            {listening ? <MicOff size={17} /> : <Mic size={17} />}
          </button>
        </div>
      )}

      <input ref={imageInputRef} type="file" accept="image/*" hidden onChange={handleImageFile} />
      <input ref={attachInputRef} type="file" hidden onChange={handleAttachmentFile} />

      {/* Fullscreen Image Viewer */}
      {zoomImageSrc && (
        <div
          onClick={() => setZoomImageSrc(null)}
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(0,0,0,0.88)',
            zIndex: 60,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '20px',
          }}
        >
          <img src={zoomImageSrc} alt="Full view" style={{ maxWidth: '100%', maxHeight: '100%', objectFit: 'contain' }} />
        </div>
      )}
    </div>
  );
};
