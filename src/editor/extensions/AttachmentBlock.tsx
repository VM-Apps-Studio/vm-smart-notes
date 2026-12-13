import React from 'react';
import { Node, mergeAttributes } from '@tiptap/core';
import { NodeViewProps, NodeViewWrapper, ReactNodeViewRenderer } from '@tiptap/react';
import { Download, FileText, Trash2 } from 'lucide-react';
import { getDB } from '../../lib/db';

const AttachmentBlockComponent: React.FC<NodeViewProps> = ({ node, deleteNode }) => {
  const { attachmentId, fileName, mimeType, sizeBytes } = node.attrs;
  const sizeKb = Math.max(1, Math.round((Number(sizeBytes) || 0) / 1024));

  const handleOpen = async () => {
    const db = await getDB();
    const att = await db.get('attachments', attachmentId);
    if (!att) return;
    const byteChars = atob(att.dataBase64);
    const bytes = new Uint8Array(byteChars.length);
    for (let i = 0; i < byteChars.length; i++) bytes[i] = byteChars.charCodeAt(i);
    const blob = new Blob([bytes], { type: att.mimeType || 'application/octet-stream' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.target = '_blank';
    a.download = att.fileName;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => {
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    }, 1000);
  };

  return (
    <NodeViewWrapper
      contentEditable={false}
      style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: '10px',
        padding: '10px 12px',
        margin: '8px 0',
        borderRadius: '10px',
        border: '1px solid var(--border-strong)',
        background: 'var(--bg-subtle)',
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: '10px', minWidth: 0 }}>
        <FileText size={20} style={{ color: 'var(--accent)', flexShrink: 0 }} />
        <div style={{ minWidth: 0 }}>
          <div style={{ fontWeight: 600, fontSize: '14px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            {fileName || 'Attachment'}
          </div>
          <div style={{ fontSize: '12px', color: 'var(--text-muted)' }}>
            {mimeType || 'file'} • {sizeKb} KB
          </div>
        </div>
      </div>

      <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
        <button type="button" onClick={handleOpen} className="icon-btn" aria-label="Open attachment">
          <Download size={16} />
        </button>
        <button type="button" onClick={deleteNode} className="icon-btn" aria-label="Remove attachment" style={{ color: 'var(--danger)' }}>
          <Trash2 size={16} />
        </button>
      </div>
    </NodeViewWrapper>
  );
};

export const AttachmentBlock = Node.create({
  name: 'attachmentBlock',
  group: 'block',
  atom: true,

  addAttributes() {
    return {
      blockId: { default: null },
      attachmentId: { default: '' },
      fileName: { default: '' },
      mimeType: { default: '' },
      sizeBytes: { default: 0 },
    };
  },

  parseHTML() {
    return [{ tag: 'div[data-type="attachment-block"]' }];
  },

  renderHTML({ HTMLAttributes }) {
    return ['div', mergeAttributes(HTMLAttributes, { 'data-type': 'attachment-block' })];
  },

  addNodeView() {
    return ReactNodeViewRenderer(AttachmentBlockComponent);
  },
});
