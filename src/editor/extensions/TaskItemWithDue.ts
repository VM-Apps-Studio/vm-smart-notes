import TaskItem from '@tiptap/extension-task-item';
import { generateId } from '../../lib/noteUtils';

export const TaskItemWithDue = TaskItem.extend({
  addAttributes() {
    return {
      ...this.parent?.(),
      blockId: {
        default: null,
        parseHTML: (el) => el.getAttribute('data-block-id') || generateId(),
        renderHTML: (attrs) => ({ 'data-block-id': attrs.blockId || generateId() }),
      },
      dueDate: {
        default: null,
        parseHTML: (el) => el.getAttribute('data-due-date') || null,
        renderHTML: (attrs) => (attrs.dueDate ? { 'data-due-date': attrs.dueDate } : {}),
      },
      dueTime: {
        default: null,
        parseHTML: (el) => el.getAttribute('data-due-time') || null,
        renderHTML: (attrs) => (attrs.dueTime ? { 'data-due-time': attrs.dueTime } : {}),
      },
    };
  },
}).configure({
  nested: true,
});
