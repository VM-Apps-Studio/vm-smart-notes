import HorizontalRule from '@tiptap/extension-horizontal-rule';

export type DividerStyle = 'solid' | 'dashed' | 'dotted' | 'thick';

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    dividerStyle: {
      setDividerWithStyle: (style: DividerStyle) => ReturnType;
    };
  }
}

export const DividerWithStyle = HorizontalRule.extend({
  addAttributes() {
    return {
      dividerStyle: {
        default: 'solid',
        parseHTML: (el) => el.getAttribute('data-divider-style') || 'solid',
        renderHTML: (attrs) => ({ 'data-divider-style': attrs.dividerStyle || 'solid' }),
      },
    };
  },
  addCommands() {
    return {
      setDividerWithStyle:
        (dividerStyle: DividerStyle) =>
        ({ chain }) => {
          return chain()
            .insertContent({ type: this.name, attrs: { dividerStyle } })
            .run();
        },
    };
  },
});
