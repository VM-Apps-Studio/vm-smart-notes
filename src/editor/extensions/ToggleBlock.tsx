import React from 'react';
import { Node, mergeAttributes } from '@tiptap/core';
import { NodeViewContent, NodeViewProps, NodeViewWrapper, ReactNodeViewRenderer } from '@tiptap/react';
import { ChevronRight, ChevronsDown, Unlink } from 'lucide-react';
import { generateId } from '../../lib/noteUtils';
import { t } from '../../lib/i18n';
import { LanguageCode } from '../../types/models';

const ToggleBlockComponent: React.FC<NodeViewProps> = ({ node, updateAttributes, editor, getPos, extension }) => {
  const blockId: string = node.attrs.blockId || '';
  const collapsedMap: Record<string, boolean> = extension.storage.collapsedIds || {};
  const isCollapsed = Boolean(blockId && collapsedMap[blockId]);
  const lang: LanguageCode = extension.storage.uiLanguage || 'hi';
  const childCount = node.childCount;

  const toggleOpen = () => {
    if (!blockId) return;
    extension.storage.onToggleCollapse?.(blockId);
  };

  const handleExpandInside = (e: React.MouseEvent) => {
    e.stopPropagation();
    const idsToExpand: string[] = [blockId];
    node.descendants((child) => {
      if (child.attrs?.blockId) idsToExpand.push(child.attrs.blockId);
    });
    extension.storage.onExpandIds?.(idsToExpand);
  };

  const handleUnwrap = (e: React.MouseEvent) => {
    e.stopPropagation();
    const pos = typeof getPos === 'function' ? getPos() : null;
    if (typeof pos !== 'number') return;
    const innerContent = node.toJSON().content || [{ type: 'paragraph' }];
    const titleText = node.attrs.title ? String(node.attrs.title) : '';
    const blocks = titleText
      ? [{ type: 'paragraph', attrs: { blockId: generateId() }, content: [{ type: 'text', text: titleText }] }, ...innerContent]
      : innerContent;
    editor
      .chain()
      .focus()
      .deleteRange({ from: pos, to: pos + node.nodeSize })
      .insertContentAt(pos, blocks)
      .run();
  };

  return (
    <NodeViewWrapper className="toggle-block" data-block-id={blockId}>
      <div className="toggle-header" contentEditable={false}>
        <button
          type="button"
          onClick={toggleOpen}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              toggleOpen();
            }
          }}
          aria-expanded={!isCollapsed}
          aria-label={t(lang, 'toggleBlock')}
          className="icon-btn"
          style={{ minWidth: '32px', minHeight: '32px', padding: '4px' }}
        >
          <ChevronRight size={18} className={`toggle-arrow ${isCollapsed ? '' : 'open'}`} />
        </button>

        <input
          type="text"
          value={node.attrs.title || ''}
          onChange={(e) => updateAttributes({ title: e.target.value })}
          placeholder={t(lang, 'toggleBlock')}
          style={{
            flex: 1,
            border: 'none',
            background: 'transparent',
            fontWeight: 600,
            fontSize: '1em',
            outline: 'none',
            minWidth: 0,
          }}
        />

        {isCollapsed && (
          <span className="chip" title={t(lang, 'hiddenBlocks')}>
            {childCount} {t(lang, 'hiddenBlocks')}
          </span>
        )}

        <button
          type="button"
          onClick={handleExpandInside}
          title={t(lang, 'expandAll')}
          aria-label={t(lang, 'expandAll')}
          className="icon-btn"
          style={{ minWidth: '32px', minHeight: '32px' }}
        >
          <ChevronsDown size={15} />
        </button>

        <button
          type="button"
          onClick={handleUnwrap}
          title={t(lang, 'unwrapToggle')}
          aria-label={t(lang, 'unwrapToggle')}
          className="icon-btn"
          style={{ minWidth: '32px', minHeight: '32px' }}
        >
          <Unlink size={15} />
        </button>
      </div>

      <div className={`toggle-body ${isCollapsed ? 'collapsed' : ''}`}>
        <NodeViewContent />
      </div>
    </NodeViewWrapper>
  );
};

export const ToggleBlock = Node.create({
  name: 'toggleBlock',
  group: 'block',
  content: 'block+',
  defining: true,

  addStorage() {
    return {
      uiLanguage: 'hi' as LanguageCode,
      collapsedIds: {} as Record<string, boolean>,
      onToggleCollapse: (_blockId: string) => {},
      onExpandIds: (_ids: string[]) => {},
    };
  },

  addAttributes() {
    return {
      blockId: {
        default: null,
        parseHTML: (el) => el.getAttribute('data-block-id') || generateId(),
        renderHTML: (attrs) => ({ 'data-block-id': attrs.blockId || generateId() }),
      },
      title: {
        default: '',
      },
    };
  },

  parseHTML() {
    return [{ tag: 'div[data-type="toggle-block"]' }];
  },

  renderHTML({ HTMLAttributes }) {
    return ['div', mergeAttributes(HTMLAttributes, { 'data-type': 'toggle-block' }), 0];
  },

  addNodeView() {
    return ReactNodeViewRenderer(ToggleBlockComponent);
  },
});
