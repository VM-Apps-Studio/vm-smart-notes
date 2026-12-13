import Heading from '@tiptap/extension-heading';
import { Plugin, PluginKey } from '@tiptap/pm/state';
import { Decoration, DecorationSet } from '@tiptap/pm/view';
import { generateId } from '../../lib/noteUtils';

export interface HeadingCollapseStorage {
  collapsedIds: Record<string, boolean>;
  onToggleCollapse: (blockId: string) => void;
}

export const headingCollapsePluginKey = new PluginKey('headingCollapse');

export const CollapsibleHeading = Heading.extend({
  addStorage() {
    return {
      collapsedIds: {} as Record<string, boolean>,
      onToggleCollapse: (_blockId: string) => {},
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
    };
  },

  addProseMirrorPlugins() {
    const ext = this;
    return [
      new Plugin({
        key: headingCollapsePluginKey,
        props: {
          decorations(state) {
            const decorations: Decoration[] = [];
            const collapsedMap: Record<string, boolean> = ext.storage.collapsedIds || {};
            const doc = state.doc;
            let activeCollapseLevel: number | null = null;

            doc.forEach((node, offset) => {
              const isHeading = node.type.name === 'heading';
              const level = isHeading ? Number(node.attrs.level || 1) : 99;
              const blockId = node.attrs?.blockId;

              if (isHeading) {
                if (activeCollapseLevel !== null && level <= activeCollapseLevel) {
                  activeCollapseLevel = null;
                }
                if (activeCollapseLevel === null && blockId) {
                  const isCollapsed = Boolean(collapsedMap[blockId]);
                  // Add collapse arrow widget at start of heading
                  decorations.push(
                    Decoration.widget(
                      offset + 1,
                      () => {
                        const btn = document.createElement('button');
                        btn.type = 'button';
                        btn.className = 'heading-collapse-btn';
                        btn.setAttribute('aria-label', isCollapsed ? 'Expand section' : 'Collapse section');
                        btn.setAttribute('aria-expanded', String(!isCollapsed));
                        btn.textContent = isCollapsed ? '▸' : '▾';
                        btn.style.cssText =
                          'border:none;background:transparent;cursor:pointer;padding:2px 6px 2px 0;font-size:0.85em;color:var(--text-muted);vertical-align:middle;';
                        btn.onmousedown = (e) => {
                          e.preventDefault();
                          e.stopPropagation();
                        };
                        btn.onclick = (e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          ext.storage.onToggleCollapse(blockId);
                        };
                        return btn;
                      },
                      { side: -1, key: `hbtn-${blockId}-${isCollapsed}` }
                    )
                  );
                  if (isCollapsed) {
                    activeCollapseLevel = level;
                  }
                } else if (activeCollapseLevel !== null) {
                  decorations.push(
                    Decoration.node(offset, offset + node.nodeSize, {
                      class: 'heading-collapsed-hidden',
                    })
                  );
                }
              } else if (activeCollapseLevel !== null) {
                decorations.push(
                  Decoration.node(offset, offset + node.nodeSize, {
                    class: 'heading-collapsed-hidden',
                  })
                );
              }
            });

            return DecorationSet.create(doc, decorations);
          },
        },
      }),
    ];
  },
});
