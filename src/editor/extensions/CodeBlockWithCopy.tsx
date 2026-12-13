import React, { useState } from 'react';
import CodeBlockLowlight from '@tiptap/extension-code-block-lowlight';
import { NodeViewContent, NodeViewProps, NodeViewWrapper, ReactNodeViewRenderer } from '@tiptap/react';
import { common, createLowlight } from 'lowlight';
import { Check, Copy, Hash, WrapText } from 'lucide-react';
import { t } from '../../lib/i18n';
import { LanguageCode } from '../../types/models';
import { generateId } from '../../lib/noteUtils';

export const lowlight = createLowlight(common);

export const CODE_LANGUAGES = [
  { value: 'auto', label: 'Auto-detect' },
  { value: 'plaintext', label: 'Plain text' },
  { value: 'html', label: 'HTML' },
  { value: 'css', label: 'CSS' },
  { value: 'javascript', label: 'JavaScript' },
  { value: 'typescript', label: 'TypeScript' },
  { value: 'python', label: 'Python' },
  { value: 'c', label: 'C' },
  { value: 'cpp', label: 'C++' },
  { value: 'java', label: 'Java' },
  { value: 'sql', label: 'SQL / MySQL' },
  { value: 'json', label: 'JSON' },
  { value: 'bash', label: 'Bash' },
  { value: 'markdown', label: 'Markdown' },
  { value: 'php', label: 'PHP' },
  { value: 'kotlin', label: 'Kotlin' },
  { value: 'other', label: 'Other' },
];

async function copyTextSafe(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // fallback below
  }
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.focus();
    ta.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(ta);
    return ok;
  } catch {
    return false;
  }
}

const CodeBlockComponent: React.FC<NodeViewProps> = ({ node, updateAttributes, extension }) => {
  const [copied, setCopied] = useState(false);
  const [copyFailed, setCopyFailed] = useState(false);
  const langCode: LanguageCode = extension.storage.uiLanguage || 'hi';
  const showLines = node.attrs.lineNumbers ?? extension.storage.defaultLineNumbers ?? true;
  const wordWrap = node.attrs.wordWrap ?? extension.storage.defaultWordWrap ?? false;
  const currentLang = node.attrs.language || 'auto';

  const lines = (node.textContent || '').split('\n');

  const handleCopy = async () => {
    // Copies exact code text without line numbers
    const ok = await copyTextSafe(node.textContent || '');
    if (ok) {
      setCopied(true);
      setCopyFailed(false);
      setTimeout(() => setCopied(false), 2000);
    } else {
      setCopyFailed(true);
      setTimeout(() => setCopyFailed(false), 2500);
    }
  };

  return (
    <NodeViewWrapper className="code-block-wrapper" data-block-id={node.attrs.blockId}>
      <div className="code-block-header" contentEditable={false}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
          <select
            aria-label="Code language"
            value={currentLang}
            onChange={(e) => updateAttributes({ language: e.target.value })}
            style={{
              background: 'transparent',
              color: 'var(--code-fg)',
              border: '1px solid var(--code-border)',
              borderRadius: '6px',
              padding: '3px 8px',
              fontSize: '12px',
              minHeight: '30px',
            }}
          >
            {CODE_LANGUAGES.map((l) => (
              <option key={l.value} value={l.value} style={{ color: '#0f172a', background: '#fff' }}>
                {l.value === 'auto' ? t(langCode, 'autoDetect') : l.label}
              </option>
            ))}
          </select>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
          <button
            type="button"
            title={t(langCode, 'lineNumbers')}
            aria-label={t(langCode, 'lineNumbers')}
            onClick={() => updateAttributes({ lineNumbers: !showLines })}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '4px',
              background: showLines ? 'rgba(255,255,255,0.14)' : 'transparent',
              color: 'var(--code-fg)',
              border: 'none',
              borderRadius: '6px',
              padding: '4px 8px',
              cursor: 'pointer',
              minHeight: '32px',
              fontSize: '12px',
            }}
          >
            <Hash size={14} />
          </button>

          <button
            type="button"
            title={t(langCode, 'wordWrap')}
            aria-label={t(langCode, 'wordWrap')}
            onClick={() => updateAttributes({ wordWrap: !wordWrap })}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '4px',
              background: wordWrap ? 'rgba(255,255,255,0.14)' : 'transparent',
              color: 'var(--code-fg)',
              border: 'none',
              borderRadius: '6px',
              padding: '4px 8px',
              cursor: 'pointer',
              minHeight: '32px',
              fontSize: '12px',
            }}
          >
            <WrapText size={14} />
          </button>

          <button
            type="button"
            onClick={handleCopy}
            aria-label={copied ? t(langCode, 'copied') : t(langCode, 'copy')}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '5px',
              background: copied ? '#15803d' : 'rgba(255,255,255,0.12)',
              color: '#ffffff',
              border: 'none',
              borderRadius: '6px',
              padding: '4px 10px',
              cursor: 'pointer',
              minHeight: '32px',
              fontSize: '12px',
              fontWeight: 500,
            }}
          >
            {copied ? <Check size={14} /> : <Copy size={14} />}
            <span>{copyFailed ? '!' : copied ? t(langCode, 'copied') : t(langCode, 'copy')}</span>
          </button>
        </div>
      </div>

      <div style={{ display: 'flex', overflowX: 'auto' }}>
        {showLines && (
          <div
            contentEditable={false}
            aria-hidden="true"
            style={{
              userSelect: 'none',
              padding: '12px 8px 12px 12px',
              textAlign: 'right',
              color: '#64748b',
              fontFamily: 'var(--font-mono)',
              fontSize: '13.5px',
              lineHeight: 1.55,
              borderRight: '1px solid var(--code-border)',
              minWidth: '36px',
            }}
          >
            {lines.map((_, i) => (
              <div key={i}>{i + 1}</div>
            ))}
          </div>
        )}
        <pre className={`code-block-pre ${wordWrap ? 'wrap' : ''}`} style={{ flex: 1 }}>
          <NodeViewContent as="code" />
        </pre>
      </div>
    </NodeViewWrapper>
  );
};

export const CodeBlockWithCopy = CodeBlockLowlight.extend({
  addStorage() {
    return {
      uiLanguage: 'hi' as LanguageCode,
      defaultLineNumbers: true,
      defaultWordWrap: false,
    };
  },

  addAttributes() {
    return {
      ...this.parent?.(),
      blockId: {
        default: null,
        parseHTML: (el) => el.getAttribute('data-block-id') || generateId(),
        renderHTML: (attrs) => ({ 'data-block-id': attrs.blockId || generateId() }),
      },
      lineNumbers: { default: null },
      wordWrap: { default: null },
    };
  },

  addKeyboardShortcuts() {
    return {
      Tab: ({ editor }) => {
        if (editor.isActive('codeBlock')) {
          return editor.commands.insertContent('  ');
        }
        return false;
      },
    };
  },

  addNodeView() {
    return ReactNodeViewRenderer(CodeBlockComponent);
  },
}).configure({
  lowlight,
  defaultLanguage: 'javascript',
});
