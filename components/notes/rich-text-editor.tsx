"use client"

import * as React from "react"
import { useEditor, EditorContent } from "@tiptap/react"
import StarterKit from "@tiptap/starter-kit"
import Underline from "@tiptap/extension-underline"
import Link from "@tiptap/extension-link"
import TextAlign from "@tiptap/extension-text-align"
import TextStyle from "@tiptap/extension-text-style"
import TaskList from "@tiptap/extension-task-list"
import TaskItem from "@tiptap/extension-task-item"
import { TextSelection } from "@tiptap/pm/state"
import { Pencil } from "lucide-react"
import { FloatingToolbar } from "./floating-toolbar"
import { cn } from "@/lib/utils"
import { getMarkRange, type JSONContent } from "@tiptap/core"
import { isSafeUrl } from "@/lib/text-security"
import { BlockSpacingExtension } from "./block-spacing-extension"
import { FontSizeExtension } from "./font-size-extension"
import { SelectionHighlightExtension } from "./selection-highlight-extension"

type LinkPreview = {
  url: string
  title?: string
  description?: string
  favicon?: string
}

const LinkWithPreview = Link.extend({})

interface RichTextEditorProps {
  content?: string // JSON string or plain text
  onChange?: (content: string) => void // Returns JSON string
  placeholder?: string
  editable?: boolean
  className?: string
  minHeight?: string
}

/**
 * Detects if a string is valid JSON (Tiptap format) or plain text
 */
function detectContentFormat(content?: string): "json" | "plain" | "empty" {
  if (!content || content.trim() === "") {
    return "empty"
  }

  try {
    const parsed = JSON.parse(content)
    // Basic check: Tiptap JSON should have a "type" field at root, usually "doc"
    if (parsed && typeof parsed === "object" && parsed.type) {
      return "json"
    }
  } catch {
    // Not valid JSON, treat as plain text
  }

  return "plain"
}

/**
 * Converts plain text to Tiptap JSON format
 */
function plainTextToJSON(text: string): JSONContent {
  const lines = text.split("\n")
  const content = lines.map((line) => ({
    type: "paragraph",
    content: line ? [{ type: "text", text: line }] : [],
  }))

  return {
    type: "doc",
    content,
  }
}

/**
 * Converts Tiptap JSON to plain text (for fallback display)
 */
function jsonToPlainText(json: JSONContent): string {
  if (!json.content) return ""

  const extractText = (node: JSONContent): string => {
    if (node.type === "text") {
      return node.text || ""
    }

    if (node.content && Array.isArray(node.content)) {
      const text = node.content.map(extractText).join("")
      if (node.type === "paragraph" || node.type === "heading") {
        return text + "\n"
      }
      return text
    }

    return ""
  }

  return json.content.map(extractText).join("").trim()
}

export function RichTextEditor({
  content,
  onChange,
  placeholder = "Start typing your notes here...",
  editable = true,
  className,
  minHeight = "700px",
}: RichTextEditorProps) {
  const [initialContent, setInitialContent] = React.useState<JSONContent | null>(null)
  const isSyncingExternalContentRef = React.useRef(false)
  const isInitializedRef = React.useRef(false)
  const [contextToolbarPosition, setContextToolbarPosition] = React.useState<{
    top: number
    left: number
  } | null>(null)
  const [isLinkModalOpen, setIsLinkModalOpen] = React.useState(false)
  const [linkPreviewUrl, setLinkPreviewUrl] = React.useState<string | null>(null)
  const [linkPreviewData, setLinkPreviewData] = React.useState<LinkPreview | null>(null)
  const [linkPreviewPosition, setLinkPreviewPosition] = React.useState<{
    top: number
    left: number
  } | null>(null)
  const [isLinkPreviewLoading, setIsLinkPreviewLoading] = React.useState(false)
  const linkPreviewCacheRef = React.useRef(new Map<string, LinkPreview>())
  const linkPreviewRequestRef = React.useRef(0)
  const linkPreviewRef = React.useRef<HTMLDivElement | null>(null)
  const linkPreviewHideTimeoutRef = React.useRef<NodeJS.Timeout | null>(null)
  const linkPreviewRangeRef = React.useRef<{ from: number; to: number } | null>(null)
  const linkPreviewLabelRef = React.useRef<string>("")
  const lastNonEmptySelectionRef = React.useRef<{ from: number; to: number } | null>(null)
  const lastEnterRef = React.useRef<{ time: number; pendingReset: boolean } | null>(null)
  const pastePlainTextNextRef = React.useRef(false)

  const handleBackgroundMouseDown = (event: React.MouseEvent<HTMLDivElement>) => {
    if (!editor || !editable || isLinkModalOpen) return
    if (event.target !== event.currentTarget) return

    if (event.button === 0) {
      setContextToolbarPosition(null)
    }

    editor.commands.focus("end")
  }

  const handleContextMenu = (event: React.MouseEvent<HTMLDivElement>) => {
    if (!editor || !editable || isLinkModalOpen) return
    const target = event.target as HTMLElement
    if (!event.currentTarget.contains(target)) {
      return
    }

    event.preventDefault()
    const domSelection = window.getSelection()
    if (domSelection && !domSelection.isCollapsed && domSelection.rangeCount > 0) {
      const range = domSelection.getRangeAt(0)
      const startNode = range.startContainer
      const endNode = range.endContainer
      if (editor.view.dom.contains(startNode) && editor.view.dom.contains(endNode)) {
        try {
          const from = editor.view.posAtDOM(startNode, range.startOffset)
          const to = editor.view.posAtDOM(endNode, range.endOffset)
          const selection = TextSelection.create(editor.state.doc, Math.min(from, to), Math.max(from, to))
          editor.view.dispatch(editor.state.tr.setSelection(selection))
          editor.storage.selectionSnapshot = { from: selection.from, to: selection.to }
        } catch {
          // Ignore selection mapping errors
        }
      }
    } else if (editor.state.selection.empty && lastNonEmptySelectionRef.current) {
      const { from, to } = lastNonEmptySelectionRef.current
      try {
        const selection = TextSelection.create(editor.state.doc, from, to)
        editor.view.dispatch(editor.state.tr.setSelection(selection))
        editor.storage.selectionSnapshot = { from, to }
      } catch {
        // Ignore invalid range
      }
    }

    editor.commands.focus()
    editor.storage.useSelectionSnapshot = true
    setContextToolbarPosition({
      top: event.clientY,
      left: event.clientX,
    })
  }

  // Detect and convert content format on mount or when content changes
  React.useEffect(() => {
    if (isInitializedRef.current) return

    const format = detectContentFormat(content)

    if (format === "json") {
      try {
        const parsed = JSON.parse(content!) as JSONContent
        setInitialContent(parsed)
      } catch {
        // If parsing fails, use empty document
        setInitialContent({ type: "doc", content: [] })
      }
    } else if (format === "plain") {
      // Convert plain text to JSON format
      const jsonContent = plainTextToJSON(content!)
      setInitialContent(jsonContent)
    } else {
      // Empty content
      setInitialContent({ type: "doc", content: [] })
    }

    isInitializedRef.current = true
  }, [content])

  React.useEffect(() => {
    const handleLinkModalVisibility = (event: Event) => {
      const detail = (event as CustomEvent).detail as { open?: boolean } | undefined
      if (!detail) return
      setIsLinkModalOpen(Boolean(detail.open))
    }

    window.addEventListener("link-modal-visibility", handleLinkModalVisibility as EventListener)
    return () => {
      window.removeEventListener("link-modal-visibility", handleLinkModalVisibility as EventListener)
    }
  }, [])

  const editor = useEditor({
    extensions: [
      StarterKit.configure({
        // Disable default underline to use our custom extension
        underline: false,
        // Configure code block styling
        codeBlock: {
          HTMLAttributes: {
            class: "bg-muted p-4 rounded-md font-mono text-sm",
          },
        },
      }),
      Underline,
      TextAlign.configure({
        types: ["heading", "paragraph", "bulletList", "orderedList"],
      }),
      LinkWithPreview.configure({
        openOnClick: false,
        HTMLAttributes: {
          class: "text-primary underline cursor-pointer",
          rel: "noopener noreferrer",
          target: "_blank",
        },
        validate: (href) => isSafeUrl(href, { allowMailto: true }),
      }),
      TextStyle,
      FontSizeExtension,
      SelectionHighlightExtension,
      TaskList.configure({
        HTMLAttributes: {
          class: "task-list",
        },
      }),
      TaskItem.configure({
        nested: true,
        HTMLAttributes: {
          class: "task-item",
        },
      }),
      BlockSpacingExtension,
    ],
    content: initialContent,
    editable,
    placeholder,
    onUpdate: ({ editor }) => {
      if (!editable || !onChange) return
      // Guard: skip saving while external content is being synced to prevent race conditions
      if (isSyncingExternalContentRef.current) return

      const json = editor.getJSON()
      const jsonString = JSON.stringify(json)
      onChange(jsonString)
    },
    editorProps: {
      attributes: {
        class: cn(
          "prose prose-sm max-w-none dark:prose-invert focus:outline-none",
          "[&_p]:my-0 [&_p]:leading-relaxed",
          "[&_ul]:my-2 [&_ul]:list-disc [&_ul]:pl-6 [&_ul]:space-y-1 [&_ul]:list-outside",
          "[&_ol]:my-2 [&_ol]:list-decimal [&_ol]:pl-6 [&_ol]:space-y-1 [&_ol]:list-outside",
          "[&_li]:my-1 [&_li]:pl-1 [&_li]:marker:text-foreground",
          "[&_h1]:text-4xl [&_h1]:font-bold [&_h1]:mt-4 [&_h1]:mb-2",
          "[&_h2]:text-3xl [&_h2]:font-bold [&_h2]:mt-3 [&_h2]:mb-2",
          "[&_h3]:text-2xl [&_h3]:font-bold [&_h3]:mt-2 [&_h3]:mb-2",
          "[&_h4]:text-xl [&_h4]:font-bold [&_h4]:mt-2 [&_h4]:mb-1",
          "[&_h5]:text-lg [&_h5]:font-bold [&_h5]:mt-1 [&_h5]:mb-1",
          "[&_h6]:text-base [&_h6]:font-bold [&_h6]:mt-1 [&_h6]:mb-1",
          "[&_code]:bg-muted [&_code]:px-1 [&_code]:py-0.5 [&_code]:rounded [&_code]:text-sm [&_code]:font-mono",
          "[&_pre]:bg-muted [&_pre]:p-4 [&_pre]:rounded-md [&_pre]:overflow-x-auto",
          "[&_a]:text-primary [&_a]:underline [&_a]:cursor-pointer",
          "[&_blockquote]:border-l-4 [&_blockquote]:border-muted-foreground [&_blockquote]:pl-4 [&_blockquote]:italic",
          "[&_.task-list]:list-none [&_.task-list]:pl-0 [&_.task-list]:my-2",
          "[&_.task-item]:flex [&_.task-item]:items-center [&_.task-item]:gap-2 [&_.task-item]:rounded-md [&_.task-item]:px-1 [&_.task-item]:py-0.5 [&_.task-item]:transition-colors [&_.task-item:hover]:bg-muted/40",
          "[&_.task-item>label]:mt-0 [&_.task-item>label]:flex [&_.task-item>label]:items-center",
          "[&_.task-item>label>input]:mt-0 [&_.task-item>label>input]:size-4 [&_.task-item>label>input]:rounded-sm [&_.task-item>label>input]:border [&_.task-item>label>input]:border-muted-foreground/40 [&_.task-item>label>input]:accent-primary",
          "[&_.task-item>div]:flex-1 [&_.task-item>div]:min-w-0",
          "[&_.task-item[data-checked='true']>div]:line-through [&_.task-item[data-checked='true']>div]:text-muted-foreground",
          "[&_p[style*='text-align:left']]:text-left",
          "[&_p[style*='text-align:center']]:text-center",
          "[&_p[style*='text-align:right']]:text-right",
          "[&_p[style*='text-align:justify']]:text-justify",
          "[&_h1[style*='text-align']]:text-center [&_h2[style*='text-align']]:text-center [&_h3[style*='text-align']]:text-center",
        ),
      },
      handleKeyDown: (view, event) => {
        if ((event.ctrlKey || event.metaKey) && event.shiftKey && event.key.toLowerCase() === "v") {
          pastePlainTextNextRef.current = true
          return false
        }
        if (event.key === "Enter" && !event.shiftKey) {
          const { selection } = editor.state

          if (selection.empty) {
            const { $from } = selection
            const parent = $from.parent

            if (parent.type.name === "paragraph") {
              const isEmpty = parent.textContent.trim() === ""
              const firstIndent = Number(parent.attrs?.firstLineIndent) || 0
              const now = Date.now()

              if (
                isEmpty &&
                lastEnterRef.current?.pendingReset &&
                now - lastEnterRef.current.time < 700
              ) {
                event.preventDefault()
                editor.chain().focus().setBlockFirstLineIndent(0).run()
                lastEnterRef.current = null
                return true
              }

              if (!isEmpty && firstIndent > 0) {
                lastEnterRef.current = { time: now, pendingReset: true }
              } else if (!isEmpty) {
                lastEnterRef.current = null
              }
            }

            if (parent.type.name === "paragraph") {
              const text = parent.textContent.trim()
              if (/^```[\w-]*$/.test(text)) {
                event.preventDefault()
                editor
                  .chain()
                  .focus()
                  .deleteRange({ from: $from.start(), to: $from.end() })
                  .setCodeBlock()
                  .run()
                editor.commands.command(({ state, tr }) => {
                  const { $from: codeFrom } = state.selection
                  if (codeFrom.parent.type.name !== "codeBlock") {
                    return false
                  }

                  const posAfter = codeFrom.after()
                  tr.insert(posAfter, state.schema.nodes.paragraph.create())
                  tr.setSelection(TextSelection.create(tr.doc, codeFrom.pos))
                  return true
                })
                return true
              }
            }

            if (parent.type.name === "codeBlock") {
              event.preventDefault()
              editor.commands.command(({ state, tr }) => {
                const { $from: codeFrom } = state.selection
                if (codeFrom.parent.type.name !== "codeBlock") {
                  return false
                }

                const posAfter = codeFrom.after()
                tr.insert(posAfter, state.schema.nodes.paragraph.create())
                tr.setSelection(TextSelection.create(tr.doc, posAfter + 1))
                return true
              })
              return true
            }
          }
        }

        if (event.key === "Enter" && event.shiftKey) {
          const { selection } = editor.state
          if (selection.empty && selection.$from.parent.type.name === "codeBlock") {
            event.preventDefault()
            editor.commands.insertContent("\n")
            return true
          }
        }

        // Swap keyboard shortcuts for lists
        // Ctrl+Shift+7 should toggle bullet list (default is Ctrl+Shift+8)
        // Ctrl+Shift+8 should toggle ordered list (default is Ctrl+Shift+7)
        if ((event.ctrlKey || event.metaKey) && event.shiftKey) {
          if (event.key === "7" || event.keyCode === 55) {
            event.preventDefault()
            event.stopPropagation()
            editor.chain().focus().toggleOrderedList().run()
            return true
          }
          if (event.key === "8" || event.keyCode === 56) {
            event.preventDefault()
            event.stopPropagation()
            editor.chain().focus().toggleBulletList().run()
            return true
          }
        }
        if (event.key !== "Enter") {
          lastEnterRef.current = null
        }

        return false
      },
      handlePaste: (view, event) => {
        const clipboardEvent = event as ClipboardEvent
        const shouldPastePlain = pastePlainTextNextRef.current || clipboardEvent.shiftKey
        pastePlainTextNextRef.current = false

        if (!shouldPastePlain) {
          return false
        }

        const plainText = clipboardEvent.clipboardData?.getData("text/plain") ?? ""
        if (!plainText) {
          return true
        }

        const tr = view.state.tr.setStoredMarks([]).insertText(plainText)
        view.dispatch(tr)
        return true
      },
      handleClick: (_view, _pos, event) => {
        const target = event.target as HTMLElement | null
        const linkEl = target?.closest("a") as HTMLAnchorElement | null

        if (!linkEl?.href) {
          return false
        }

        if (!isSafeUrl(linkEl.href, { allowMailto: true })) {
          return false
        }

        if (event.ctrlKey || event.metaKey) {
          const win = window.open(linkEl.href, "_blank", "noopener,noreferrer")
          win?.focus()
          return true
        }

        return false
      },
      handleDOMEvents: {
        auxclick: (_view, event) => {
          const mouseEvent = event as MouseEvent
          if (mouseEvent.button !== 1) return false

          const target = event.target as HTMLElement | null
          const linkEl = target?.closest("a") as HTMLAnchorElement | null
          if (!linkEl?.href) return false

          if (!isSafeUrl(linkEl.href, { allowMailto: true })) return false

          window.open(linkEl.href, "_blank", "noopener,noreferrer")
          return true
        },
        mouseover: (_view, event) => {
          if (!_view.state.selection.empty) {
            return false
          }
          const target = event.target as HTMLElement | null
          const linkEl = target?.closest("a") as HTMLAnchorElement | null
          if (!linkEl?.href) return false

          if (!isSafeUrl(linkEl.href, { allowMailto: true })) return false

          if (linkPreviewHideTimeoutRef.current) {
            clearTimeout(linkPreviewHideTimeoutRef.current)
            linkPreviewHideTimeoutRef.current = null
          }

          const rect = linkEl.getBoundingClientRect()
          const top = Math.min(window.innerHeight - 12, rect.bottom + 10)
          const left = Math.min(window.innerWidth - 360, Math.max(12, rect.left))
          setLinkPreviewPosition({ top, left })
          setLinkPreviewUrl(linkEl.href)
          linkPreviewLabelRef.current = linkEl.textContent?.trim() ?? ""

          const pos = _view.posAtDOM(linkEl, 0)
          const range = getMarkRange(_view.state.doc.resolve(pos), _view.state.schema.marks.link)
          linkPreviewRangeRef.current = range ?? null

          const cached = linkPreviewCacheRef.current.get(linkEl.href)
          if (cached) {
            setLinkPreviewData(cached)
            setIsLinkPreviewLoading(false)
            return false
          }

          const requestId = ++linkPreviewRequestRef.current
          setIsLinkPreviewLoading(true)
          setLinkPreviewData(null)

          fetch(`/api/link-preview?url=${encodeURIComponent(linkEl.href)}`)
            .then(async (response) => {
              if (!response.ok) return null
              return (await response.json()) as LinkPreview
            })
            .then((data) => {
              if (!data || linkPreviewRequestRef.current !== requestId) return
              linkPreviewCacheRef.current.set(linkEl.href, data)
              setLinkPreviewData(data)
            })
            .catch(() => null)
            .finally(() => {
              if (linkPreviewRequestRef.current === requestId) {
                setIsLinkPreviewLoading(false)
              }
            })

          return false
        },
        mouseout: (_view, event) => {
          const target = event.target as HTMLElement | null
          const linkEl = target?.closest("a") as HTMLAnchorElement | null
          if (!linkEl) return false

          const related = event.relatedTarget as HTMLElement | null
          if (related && (linkEl.contains(related) || linkPreviewRef.current?.contains(related))) {
            return false
          }

          linkPreviewHideTimeoutRef.current = setTimeout(() => {
            setLinkPreviewPosition(null)
            setLinkPreviewUrl(null)
            setLinkPreviewData(null)
            setIsLinkPreviewLoading(false)
            linkPreviewRangeRef.current = null
            linkPreviewLabelRef.current = ""
          }, 120)

          return false
        },
      },
    },
  })

  React.useEffect(() => {
    const handleExternalContextMenu = (event: Event) => {
      if (!editor || !editable || isLinkModalOpen) return
      const detail = (event as CustomEvent).detail as { top: number; left: number } | undefined
      if (!detail) return

      if (editor.state.selection.empty && lastNonEmptySelectionRef.current) {
        const { from, to } = lastNonEmptySelectionRef.current
        try {
          const selection = TextSelection.create(editor.state.doc, from, to)
          editor.view.dispatch(editor.state.tr.setSelection(selection))
        } catch {
          // Ignore invalid range
        }
      }

      editor.commands.focus()
      editor.storage.useSelectionSnapshot = true
      setContextToolbarPosition({ top: detail.top, left: detail.left })
    }

    window.addEventListener("open-formatting-toolbar", handleExternalContextMenu as EventListener)
    const handleCloseFormattingToolbar = () => {
      setContextToolbarPosition(null)
    }
    window.addEventListener("close-formatting-toolbar", handleCloseFormattingToolbar as EventListener)
    return () => {
      window.removeEventListener("open-formatting-toolbar", handleExternalContextMenu as EventListener)
      window.removeEventListener("close-formatting-toolbar", handleCloseFormattingToolbar as EventListener)
    }
  }, [editor, editable, isLinkModalOpen])

  React.useEffect(() => {
    if (!editor) return

    const handleSelectionUpdate = () => {
      const { selection } = editor.state
      if (!selection.empty) {
        lastNonEmptySelectionRef.current = { from: selection.from, to: selection.to }
        editor.storage.selectionSnapshot = { from: selection.from, to: selection.to }
      }
    }

    editor.on("selectionUpdate", handleSelectionUpdate)
    return () => {
      editor.off("selectionUpdate", handleSelectionUpdate)
    }
  }, [editor])

  React.useEffect(() => {
    if (!editor) return
    if (!contextToolbarPosition) {
      editor.storage.useSelectionSnapshot = false
    }
  }, [contextToolbarPosition, editor])

  // Update editor content when external content changes (but only if different)
  React.useEffect(() => {
    if (!editor || !content) return

    const format = detectContentFormat(content)
    let newContent: JSONContent

    if (format === "json") {
      try {
        newContent = JSON.parse(content) as JSONContent
      } catch {
        return // Invalid JSON, don't update
      }
    } else if (format === "plain") {
      newContent = plainTextToJSON(content)
    } else {
      newContent = { type: "doc", content: [] }
    }

    // Only update if content is actually different
    const currentJSON = editor.getJSON()
    if (JSON.stringify(currentJSON) !== JSON.stringify(newContent)) {
      isSyncingExternalContentRef.current = true
      editor.commands.setContent(newContent, false)
      isSyncingExternalContentRef.current = false
    }
  }, [content, editor])

  if (!editor || !initialContent) {
    return (
      <div
        className={cn("min-h-[700px] rounded-md border border-dashed animate-pulse bg-muted/50", className)}
        style={{ minHeight }}
      />
    )
  }

  return (
    <div className={cn("relative", className)}>
      {editor && editable && (
        <FloatingToolbar
          editor={editor}
          forceVisible={!!contextToolbarPosition}
          forcedPosition={contextToolbarPosition}
          onRequestClose={() => setContextToolbarPosition(null)}
          suppress={!!linkPreviewPosition || isLinkModalOpen}
        />
      )}
      <EditorContent
        editor={editor}
        onMouseDown={handleBackgroundMouseDown}
        onContextMenu={handleContextMenu}
        className={cn(
          "min-h-[700px] text-lg leading-relaxed",
          editable && "focus-within:outline-none cursor-text",
          "[&_.ProseMirror]:outline-none [&_.ProseMirror]:min-h-full",
          "[&_.ProseMirror_ul]:list-disc [&_.ProseMirror_ul]:pl-6 [&_.ProseMirror_ul]:my-2 [&_.ProseMirror_ul]:space-y-1 [&_.ProseMirror_ul]:list-outside",
          "[&_.ProseMirror_ol]:list-decimal [&_.ProseMirror_ol]:pl-6 [&_.ProseMirror_ol]:my-2 [&_.ProseMirror_ol]:space-y-1 [&_.ProseMirror_ol]:list-outside",
          "[&_.ProseMirror_li]:my-1 [&_.ProseMirror_li]:pl-1 [&_.ProseMirror_li]:marker:text-foreground",
          "[&_.ProseMirror_p.is-editor-empty:first-child::before]:content-[attr(data-placeholder)]",
          "[&_.ProseMirror_p.is-editor-empty:first-child::before]:float-left",
          "[&_.ProseMirror_p.is-editor-empty:first-child::before]:text-muted-foreground",
          "[&_.ProseMirror_p.is-editor-empty:first-child::before]:pointer-events-none",
          "[&_.ProseMirror_p.is-editor-empty:first-child::before]:h-0",
        )}
        style={{ minHeight }}
      />
      {linkPreviewPosition && linkPreviewUrl && (
        <div
          ref={linkPreviewRef}
          className="fixed z-50 w-[340px] rounded-xl border bg-popover shadow-xl"
          style={{ top: linkPreviewPosition.top, left: linkPreviewPosition.left }}
          onMouseDown={(event) => {
            event.preventDefault()
            event.stopPropagation()
          }}
          onMouseEnter={() => {
            if (linkPreviewHideTimeoutRef.current) {
              clearTimeout(linkPreviewHideTimeoutRef.current)
              linkPreviewHideTimeoutRef.current = null
            }
          }}
          onMouseLeave={() => {
            linkPreviewHideTimeoutRef.current = setTimeout(() => {
              setLinkPreviewPosition(null)
              setLinkPreviewUrl(null)
              setLinkPreviewData(null)
              setIsLinkPreviewLoading(false)
            }, 120)
          }}
        >
          <div className="flex items-center gap-2 border-b px-3 py-2">
            {linkPreviewData?.favicon ? (
              <img
                src={linkPreviewData.favicon}
                alt=""
                className="h-4 w-4 rounded-sm"
                loading="lazy"
              />
            ) : (
              <div className="h-4 w-4 rounded-sm bg-muted" />
            )}
            <div className="min-w-0 flex-1 text-xs font-medium text-foreground">
              {(() => {
                try {
                  return new URL(linkPreviewUrl).hostname.replace(/^www\./, "")
                } catch {
                  return linkPreviewUrl
                }
              })()}
            </div>
            <div className="text-[10px] text-muted-foreground">Ctrl/Cmd+click</div>
            <button
              type="button"
              className="ml-1 inline-flex h-6 w-6 items-center justify-center rounded-md border text-muted-foreground transition hover:bg-muted hover:text-foreground"
              aria-label="Edit link"
              onMouseDown={(event) => {
                event.preventDefault()
                event.stopPropagation()
              }}
              onClick={() => {
                console.log("[link-preview] edit click", linkPreviewUrl)
                setContextToolbarPosition(null)
                setLinkPreviewPosition(null)
                setLinkPreviewUrl(null)
                setLinkPreviewData(null)
                setIsLinkPreviewLoading(false)
                linkPreviewRangeRef.current = null
                linkPreviewLabelRef.current = ""
                let range = linkPreviewRangeRef.current
                if (!range && editor) {
                  try {
                    const dom = editor.view.dom
                    const linkEl = dom.querySelector(`a[href="${CSS.escape(linkPreviewUrl)}"]`)
                    if (linkEl) {
                      const pos = editor.view.posAtDOM(linkEl, 0)
                      range = getMarkRange(
                        editor.state.doc.resolve(pos),
                        editor.state.schema.marks.link,
                      )
                    }
                  } catch {
                    // Ignore lookup failures
                  }
                }

                editor.chain().focus().run()
                window.dispatchEvent(
                  new CustomEvent("open-link-modal", {
                    detail: range
                      ? {
                        from: range.from,
                        to: range.to,
                        url: linkPreviewUrl,
                        label: linkPreviewLabelRef.current,
                      }
                      : { url: linkPreviewUrl, label: linkPreviewLabelRef.current },
                  }),
                )
              }}
            >
              <Pencil className="h-3.5 w-3.5" />
            </button>
          </div>
          <div className="px-3 py-2">
            {isLinkPreviewLoading && (
              <div className="space-y-2">
                <div className="h-4 w-3/4 animate-pulse rounded bg-muted" />
                <div className="h-3 w-full animate-pulse rounded bg-muted" />
                <div className="h-3 w-2/3 animate-pulse rounded bg-muted" />
              </div>
            )}
            {!isLinkPreviewLoading && (
              <div className="space-y-1">
                <div className="line-clamp-2 text-sm font-semibold text-foreground">
                  {linkPreviewData?.title || linkPreviewUrl}
                </div>
                {linkPreviewData?.description && (
                  <div className="line-clamp-3 text-xs text-muted-foreground">
                    {linkPreviewData.description}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
