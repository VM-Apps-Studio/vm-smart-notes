import React, { useState } from 'react';
import { Node, mergeAttributes } from '@tiptap/core';
import { NodeViewProps, NodeViewWrapper, ReactNodeViewRenderer } from '@tiptap/react';
import { ArrowDown, ArrowUp, CheckCircle2, Plus, RotateCcw, Trash2, XCircle } from 'lucide-react';
import { generateId } from '../../lib/noteUtils';
import { t } from '../../lib/i18n';
import { LanguageCode } from '../../types/models';

export interface QuestionOption {
  id: string;
  text: string;
}

const QuestionBlockComponent: React.FC<NodeViewProps> = ({ node, updateAttributes, deleteNode, extension }) => {
  const lang: LanguageCode = extension.storage.uiLanguage || 'hi';
  const [checkedResult, setCheckedResult] = useState<'none' | 'correct' | 'incorrect'>('none');

  const mode: 'self-check' | 'poll' = node.attrs.mode || 'self-check';
  const selectionType: 'single' | 'multiple' = node.attrs.selectionType || 'single';
  const options: QuestionOption[] = Array.isArray(node.attrs.options) ? node.attrs.options : [];
  const correctIds: string[] = Array.isArray(node.attrs.correctOptionIds) ? node.attrs.correctOptionIds : [];
  const selectedIds: string[] = Array.isArray(node.attrs.selectedOptionIds) ? node.attrs.selectedOptionIds : [];
  const allowOther: boolean = Boolean(node.attrs.allowOther);
  const otherText: string = node.attrs.otherText || '';
  const explanation: string = node.attrs.explanation || '';

  const toggleSelect = (optId: string) => {
    setCheckedResult('none');
    if (selectionType === 'single') {
      updateAttributes({ selectedOptionIds: [optId] });
    } else {
      const next = selectedIds.includes(optId)
        ? selectedIds.filter((id) => id !== optId)
        : [...selectedIds, optId];
      updateAttributes({ selectedOptionIds: next });
    }
  };

  const toggleCorrect = (optId: string) => {
    setCheckedResult('none');
    if (selectionType === 'single') {
      updateAttributes({ correctOptionIds: [optId] });
    } else {
      const next = correctIds.includes(optId)
        ? correctIds.filter((id) => id !== optId)
        : [...correctIds, optId];
      updateAttributes({ correctOptionIds: next });
    }
  };

  const addOption = () => {
    if (options.length >= 10) return;
    updateAttributes({ options: [...options, { id: generateId(), text: '' }] });
  };

  const removeOption = (optId: string) => {
    if (options.length <= 2) return;
    updateAttributes({
      options: options.filter((o) => o.id !== optId),
      selectedOptionIds: selectedIds.filter((id) => id !== optId),
      correctOptionIds: correctIds.filter((id) => id !== optId),
    });
  };

  const moveOption = (idx: number, dir: -1 | 1) => {
    const target = idx + dir;
    if (target < 0 || target >= options.length) return;
    const copy = [...options];
    const [moved] = copy.splice(idx, 1);
    copy.splice(target, 0, moved);
    updateAttributes({ options: copy });
  };

  const handleCheckAnswer = () => {
    if (correctIds.length === 0) {
      setCheckedResult('incorrect');
      return;
    }
    const selSet = new Set(selectedIds);
    const corSet = new Set(correctIds);
    const isExact = selSet.size === corSet.size && [...selSet].every((id) => corSet.has(id));
    setCheckedResult(isExact ? 'correct' : 'incorrect');
  };

  const handleReset = () => {
    setCheckedResult('none');
    updateAttributes({ selectedOptionIds: [], otherText: '' });
  };

  return (
    <NodeViewWrapper className="question-block" contentEditable={false} data-block-id={node.attrs.blockId}>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', justifyContent: 'space-between', marginBottom: '10px' }}>
        <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
          <select
            aria-label="Selection type"
            value={selectionType}
            onChange={(e) => {
              const nextType = e.target.value as 'single' | 'multiple';
              updateAttributes({
                selectionType: nextType,
                selectedOptionIds: nextType === 'single' ? selectedIds.slice(0, 1) : selectedIds,
                correctOptionIds: nextType === 'single' ? correctIds.slice(0, 1) : correctIds,
              });
              setCheckedResult('none');
            }}
            style={{ padding: '4px 8px', borderRadius: '6px', border: '1px solid var(--border-strong)', background: 'var(--bg-surface)', fontSize: '12px', minHeight: '34px' }}
          >
            <option value="single">{t(lang, 'singleChoice')}</option>
            <option value="multiple">{t(lang, 'multipleChoice')}</option>
          </select>

          <select
            aria-label="Question mode"
            value={mode}
            onChange={(e) => {
              updateAttributes({ mode: e.target.value });
              setCheckedResult('none');
            }}
            style={{ padding: '4px 8px', borderRadius: '6px', border: '1px solid var(--border-strong)', background: 'var(--bg-surface)', fontSize: '12px', minHeight: '34px' }}
          >
            <option value="self-check">{t(lang, 'selfCheckMode')}</option>
            <option value="poll">{t(lang, 'pollMode')}</option>
          </select>
        </div>

        <button
          type="button"
          onClick={deleteNode}
          className="icon-btn"
          aria-label={t(lang, 'delete')}
          style={{ minWidth: '34px', minHeight: '34px', color: 'var(--danger)' }}
        >
          <Trash2 size={16} />
        </button>
      </div>

      <input
        type="text"
        value={node.attrs.question || ''}
        onChange={(e) => updateAttributes({ question: e.target.value })}
        placeholder={t(lang, 'questionPlaceholder')}
        className="input"
        style={{ fontWeight: 600, marginBottom: '10px' }}
      />

      {mode === 'self-check' && (
        <div style={{ fontSize: '12px', color: 'var(--text-muted)', marginBottom: '6px' }}>
          {t(lang, 'markCorrectHint')}
        </div>
      )}

      <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
        {options.map((opt, idx) => {
          const isSelected = selectedIds.includes(opt.id);
          const isCorrect = correctIds.includes(opt.id);
          return (
            <div key={opt.id} style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
              <input
                type={selectionType === 'single' ? 'radio' : 'checkbox'}
                name={`q-${node.attrs.blockId}`}
                checked={isSelected}
                onChange={() => toggleSelect(opt.id)}
                aria-label={`Select option ${idx + 1}`}
                style={{ width: '20px', height: '20px', accentColor: 'var(--accent)', cursor: 'pointer', flexShrink: 0 }}
              />
              <input
                type="text"
                value={opt.text}
                onChange={(e) => {
                  const next = options.map((o) => (o.id === opt.id ? { ...o, text: e.target.value } : o));
                  updateAttributes({ options: next });
                }}
                placeholder={`${idx + 1}`}
                className="input"
                style={{ flex: 1, minHeight: '38px', padding: '6px 10px' }}
              />
              {mode === 'self-check' && (
                <button
                  type="button"
                  onClick={() => toggleCorrect(opt.id)}
                  title={t(lang, 'markCorrectHint')}
                  aria-label={t(lang, 'markCorrectHint')}
                  className="icon-btn"
                  style={{
                    minWidth: '34px',
                    minHeight: '34px',
                    color: isCorrect ? 'var(--success)' : 'var(--text-muted)',
                    background: isCorrect ? 'var(--success-bg)' : 'transparent',
                  }}
                >
                  <CheckCircle2 size={16} />
                </button>
              )}
              <button
                type="button"
                onClick={() => moveOption(idx, -1)}
                disabled={idx === 0}
                className="icon-btn"
                aria-label="Move up"
                style={{ minWidth: '30px', minHeight: '30px' }}
              >
                <ArrowUp size={14} />
              </button>
              <button
                type="button"
                onClick={() => moveOption(idx, 1)}
                disabled={idx === options.length - 1}
                className="icon-btn"
                aria-label="Move down"
                style={{ minWidth: '30px', minHeight: '30px' }}
              >
                <ArrowDown size={14} />
              </button>
              {options.length > 2 && (
                <button
                  type="button"
                  onClick={() => removeOption(opt.id)}
                  className="icon-btn"
                  aria-label={t(lang, 'delete')}
                  style={{ minWidth: '30px', minHeight: '30px', color: 'var(--danger)' }}
                >
                  <Trash2 size={14} />
                </button>
              )}
            </div>
          );
        })}

        {allowOther && (
          <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
            <input
              type={selectionType === 'single' ? 'radio' : 'checkbox'}
              name={`q-${node.attrs.blockId}`}
              checked={selectedIds.includes('__other__')}
              onChange={() => toggleSelect('__other__')}
              style={{ width: '20px', height: '20px', accentColor: 'var(--accent)', cursor: 'pointer', flexShrink: 0 }}
            />
            <input
              type="text"
              value={otherText}
              onChange={(e) => updateAttributes({ otherText: e.target.value })}
              placeholder="Other..."
              className="input"
              style={{ flex: 1, minHeight: '38px', padding: '6px 10px' }}
            />
          </div>
        )}
      </div>

      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '8px', marginTop: '10px' }}>
        {options.length < 10 && (
          <button type="button" className="btn" onClick={addOption} style={{ minHeight: '36px', fontSize: '13px' }}>
            <Plus size={14} /> {t(lang, 'addOption')}
          </button>
        )}

        <label style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', fontSize: '13px', cursor: 'pointer' }}>
          <input
            type="checkbox"
            checked={allowOther}
            onChange={(e) => updateAttributes({ allowOther: e.target.checked })}
          />
          {t(lang, 'allowOtherOption')}
        </label>
      </div>

      {mode === 'self-check' && (
        <div style={{ marginTop: '10px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
          <input
            type="text"
            value={explanation}
            onChange={(e) => updateAttributes({ explanation: e.target.value })}
            placeholder={t(lang, 'explanationLabel')}
            className="input"
            style={{ minHeight: '36px', fontSize: '13px' }}
          />

          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
            <button type="button" className="btn btn-primary" onClick={handleCheckAnswer} style={{ minHeight: '38px' }}>
              {t(lang, 'checkAnswer')}
            </button>
            <button type="button" className="btn" onClick={handleReset} style={{ minHeight: '38px' }}>
              <RotateCcw size={14} /> {t(lang, 'resetQuestion')}
            </button>

            {checkedResult === 'correct' && (
              <span
                role="status"
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '6px',
                  padding: '6px 10px',
                  borderRadius: '8px',
                  background: 'var(--success-bg)',
                  color: 'var(--success)',
                  fontWeight: 600,
                  fontSize: '13px',
                }}
              >
                <CheckCircle2 size={16} /> {t(lang, 'correctFeedback')}
              </span>
            )}
            {checkedResult === 'incorrect' && (
              <span
                role="status"
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '6px',
                  padding: '6px 10px',
                  borderRadius: '8px',
                  background: 'var(--danger-bg)',
                  color: 'var(--danger)',
                  fontWeight: 600,
                  fontSize: '13px',
                }}
              >
                <XCircle size={16} /> {t(lang, 'incorrectFeedback')}
              </span>
            )}
          </div>

          {checkedResult !== 'none' && explanation && (
            <div style={{ fontSize: '13px', color: 'var(--text-secondary)', padding: '6px 10px', background: 'var(--bg-surface)', borderRadius: '6px' }}>
              {explanation}
            </div>
          )}
        </div>
      )}
    </NodeViewWrapper>
  );
};

export const QuestionBlock = Node.create({
  name: 'questionBlock',
  group: 'block',
  atom: true,

  addStorage() {
    return {
      uiLanguage: 'hi' as LanguageCode,
    };
  },

  addAttributes() {
    return {
      blockId: { default: null },
      question: { default: '' },
      mode: { default: 'self-check' },
      selectionType: { default: 'single' },
      options: { default: [] },
      correctOptionIds: { default: [] },
      selectedOptionIds: { default: [] },
      allowOther: { default: false },
      otherText: { default: '' },
      explanation: { default: '' },
    };
  },

  parseHTML() {
    return [{ tag: 'div[data-type="question-block"]' }];
  },

  renderHTML({ HTMLAttributes }) {
    return ['div', mergeAttributes(HTMLAttributes, { 'data-type': 'question-block' })];
  },

  addNodeView() {
    return ReactNodeViewRenderer(QuestionBlockComponent);
  },
});
