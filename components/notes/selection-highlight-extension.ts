import { Extension } from "@tiptap/core"
import { Plugin, PluginKey } from "@tiptap/pm/state"
import { Decoration, DecorationSet } from "@tiptap/pm/view"

const selectionHighlightKey = new PluginKey("selectionHighlight")

export const SelectionHighlightExtension = Extension.create({
  name: "selectionHighlight",
  addStorage() {
    return {
      plugin: null as Plugin | null,
    }
  },
  addProseMirrorPlugins() {
    if (this.storage.plugin) {
      return [this.storage.plugin]
    }

    const plugin = new Plugin({
      key: selectionHighlightKey,
      props: {
        decorations: (state) => {
          if (typeof document === "undefined") return null
          if (document.body.getAttribute("data-formatting-input-active") !== "true") {
            return null
          }

          const storage = this.editor?.storage as
            | { useSelectionSnapshot?: boolean; selectionSnapshot?: { from: number; to: number } }
            | undefined
          const snapshot = storage?.useSelectionSnapshot ? storage.selectionSnapshot : undefined
          const from = snapshot?.from ?? state.selection.from
          const to = snapshot?.to ?? state.selection.to

          if (from === to) return null

          return DecorationSet.create(state.doc, [
            Decoration.inline(from, to, { class: "pm-formatting-selection" }),
          ])
        },
      },
    })

    this.storage.plugin = plugin

    return [
      plugin,
    ]
  },
})
