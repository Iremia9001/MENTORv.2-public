import { Extension } from "@tiptap/core"

declare module "@tiptap/core" {
  interface Commands<ReturnType> {
    blockSpacing: {
      setBlockIndent: (indent: number) => ReturnType
      setBlockIndentRight: (indent: number) => ReturnType
      setBlockSpacing: (spacing: number) => ReturnType
      setBlockFirstLineIndent: (indent: number) => ReturnType
      setBlockLineSpacing: (spacing: number) => ReturnType
    }
  }
}

const BLOCK_TYPES = ["paragraph", "heading", "listItem"]
const FIRST_LINE_TYPES = ["paragraph", "heading"]

const ATTRIBUTE_TYPES: Record<string, string[]> = {
  indent: BLOCK_TYPES,
  indentRight: BLOCK_TYPES,
  spacing: BLOCK_TYPES,
  lineSpacing: BLOCK_TYPES,
  firstLineIndent: FIRST_LINE_TYPES,
}

const toNumber = (value: unknown) => {
  if (typeof value === "number") return value
  if (typeof value === "string" && value.trim() !== "") {
    const parsed = Number(value)
    if (Number.isFinite(parsed)) return parsed
  }
  return 0
}

const setBlockAttribute = (
  attribute: "indent" | "indentRight" | "spacing" | "firstLineIndent" | "lineSpacing",
  value: number,
) => ({ tr, state, dispatch }: { tr: any; state: any; dispatch?: (tr: any) => void }) => {
  const { from, to } = state.selection
  let applied = false

  state.doc.nodesBetween(from, to, (node: any, pos: number) => {
    const allowedTypes = ATTRIBUTE_TYPES[attribute] ?? BLOCK_TYPES
    if (!allowedTypes.includes(node.type.name)) {
      return
    }

    const nextAttrs = {
      ...node.attrs,
      [attribute]: value,
    }

    tr.setNodeMarkup(pos, undefined, nextAttrs, node.marks)
    applied = true
  })

  if (!applied) {
    const { $from } = state.selection
    const parent = $from.parent
    const allowedTypes = ATTRIBUTE_TYPES[attribute] ?? BLOCK_TYPES
    if (allowedTypes.includes(parent.type.name)) {
      const parentPos = $from.before($from.depth)
      tr.setNodeMarkup(parentPos, undefined, { ...parent.attrs, [attribute]: value }, parent.marks)
      applied = true
    }
  }

  if (applied && dispatch) {
    dispatch(tr)
  }

  return applied
}

export const BlockSpacingExtension = Extension.create({
  name: "blockSpacing",

  addGlobalAttributes() {
    return [
      {
        types: BLOCK_TYPES,
        attributes: {
          indent: {
            default: 0,
            parseHTML: (element) => toNumber(element.getAttribute("data-indent")),
            renderHTML: (attributes) => {
              const indent = toNumber(attributes.indent)
              if (indent <= 0) return {}
              return {
                "data-indent": indent,
                style: `margin-left: ${indent}px`,
              }
            },
          },
          indentRight: {
            default: 0,
            parseHTML: (element) => toNumber(element.getAttribute("data-indent-right")),
            renderHTML: (attributes) => {
              const indentRight = toNumber(attributes.indentRight)
              if (indentRight <= 0) return {}
              return {
                "data-indent-right": indentRight,
                style: `margin-right: ${indentRight}px`,
              }
            },
          },
          spacing: {
            default: 0,
            parseHTML: (element) => toNumber(element.getAttribute("data-spacing")),
            renderHTML: (attributes) => {
              const spacing = toNumber(attributes.spacing)
              if (spacing <= 0) return {}
              return {
                "data-spacing": spacing,
                style: `margin-bottom: ${spacing}px`,
              }
            },
          },
          lineSpacing: {
            default: 0,
            parseHTML: (element) => toNumber(element.getAttribute("data-line-spacing")),
            renderHTML: (attributes) => {
              const lineSpacing = toNumber(attributes.lineSpacing)
              if (lineSpacing <= 0) return {}
              return {
                "data-line-spacing": lineSpacing,
                style: `line-height: ${lineSpacing}`,
              }
            },
          },
        },
      },
      {
        types: FIRST_LINE_TYPES,
        attributes: {
          firstLineIndent: {
            default: 0,
            parseHTML: (element) => toNumber(element.getAttribute("data-first-indent")),
            renderHTML: (attributes) => {
              const firstLineIndent = toNumber(attributes.firstLineIndent)
              if (firstLineIndent <= 0) return {}
              return {
                "data-first-indent": firstLineIndent,
                style: `text-indent: ${firstLineIndent}px`,
              }
            },
          },
        },
      },
    ]
  },

  addCommands() {
    return {
      setBlockIndent:
        (indent: number) =>
        ({ tr, state, dispatch }) =>
          setBlockAttribute("indent", indent)({ tr, state, dispatch }),
      setBlockIndentRight:
        (indent: number) =>
        ({ tr, state, dispatch }) =>
          setBlockAttribute("indentRight", indent)({ tr, state, dispatch }),
      setBlockSpacing:
        (spacing: number) =>
        ({ tr, state, dispatch }) =>
          setBlockAttribute("spacing", spacing)({ tr, state, dispatch }),
      setBlockFirstLineIndent:
        (indent: number) =>
        ({ tr, state, dispatch }) =>
          setBlockAttribute("firstLineIndent", indent)({ tr, state, dispatch }),
      setBlockLineSpacing:
        (spacing: number) =>
        ({ tr, state, dispatch }) =>
          setBlockAttribute("lineSpacing", spacing)({ tr, state, dispatch }),
    }
  },

})
