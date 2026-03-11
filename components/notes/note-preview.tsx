"use client"

import * as React from "react"
import { useEditor, EditorContent } from "@tiptap/react"
import StarterKit from "@tiptap/starter-kit"
import Underline from "@tiptap/extension-underline"
import Link from "@tiptap/extension-link"
import TextAlign from "@tiptap/extension-text-align"
import TaskList from "@tiptap/extension-task-list"
import TaskItem from "@tiptap/extension-task-item"
import type { JSONContent } from "@tiptap/core"
import { cn } from "@/lib/utils"
import { isSafeUrl } from "@/lib/text-security"

interface NotePreviewProps {
  content?: string // JSON string or plain text
  className?: string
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
 * Extracts plain text from Tiptap JSON for fallback display
 */
function extractPlainText(json: JSONContent): string {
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

/**
 * NotePreview - Displays a zoomed-out, thumbnail-style preview of note content
 * Similar to Google Docs preview cards
 */
export function NotePreview({ content, className }: NotePreviewProps) {
  const [initialContent, setInitialContent] = React.useState<JSONContent | null>(null)
  const isInitializedRef = React.useRef(false)

  // Detect and convert content format on mount
  React.useEffect(() => {
    if (isInitializedRef.current) return

    const format = detectContentFormat(content)

    if (format === "json") {
      try {
        const parsed = JSON.parse(content!) as JSONContent
        setInitialContent(parsed)
      } catch {
        setInitialContent({ type: "doc", content: [] })
      }
    } else if (format === "plain") {
      // Convert plain text to JSON format for display
      const lines = content!.split("\n").slice(0, 15) // Limit to first 15 lines for preview
      const jsonContent: JSONContent = {
        type: "doc",
        content: lines.map((line) => ({
          type: "paragraph",
          content: line ? [{ type: "text", text: line }] : [],
        })),
      }
      setInitialContent(jsonContent)
    } else {
      setInitialContent({ type: "doc", content: [] })
    }

    isInitializedRef.current = true
  }, [content])

  const editor = useEditor({
    extensions: [
      StarterKit.configure({
        underline: false,
        codeBlock: {
          HTMLAttributes: {
            class: "bg-muted p-1 rounded font-mono text-[8px]",
          },
        },
      }),
      Underline,
      TextAlign.configure({
        types: ["heading", "paragraph", "bulletList", "orderedList"],
      }),
      Link.configure({
        openOnClick: false,
        HTMLAttributes: {
          class: "text-primary underline cursor-pointer",
        },
        validate: (href) => isSafeUrl(href, { allowMailto: true }),
      }),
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
    ],
    content: initialContent,
    editable: false, // Read-only preview
    editorProps: {
      attributes: {
        class: cn(
          "prose prose-sm max-w-none dark:prose-invert",
          // Scaled-down text sizes for preview
          "[&_p]:my-0 [&_p]:leading-[1.2] [&_p]:text-[10px]",
          "[&_ul]:my-1 [&_ul]:list-disc [&_ul]:pl-4 [&_ul]:space-y-0 [&_ul]:list-outside [&_ul]:text-[10px]",
          "[&_ol]:my-1 [&_ol]:list-decimal [&_ol]:pl-4 [&_ol]:space-y-0 [&_ol]:list-outside [&_ol]:text-[10px]",
          "[&_li]:my-0 [&_li]:pl-0.5 [&_li]:marker:text-foreground [&_li]:leading-[1.2]",
          "[&_h1]:text-lg [&_h1]:font-bold [&_h1]:my-1 [&_h1]:leading-tight",
          "[&_h2]:text-base [&_h2]:font-bold [&_h2]:my-1 [&_h2]:leading-tight",
          "[&_h3]:text-sm [&_h3]:font-bold [&_h3]:my-0.5 [&_h3]:leading-tight",
          "[&_h4]:text-xs [&_h4]:font-bold [&_h4]:my-0.5 [&_h4]:leading-tight",
          "[&_h5]:text-[11px] [&_h5]:font-bold [&_h5]:my-0.5 [&_h5]:leading-tight",
          "[&_h6]:text-[10px] [&_h6]:font-bold [&_h6]:my-0.5 [&_h6]:leading-tight",
          "[&_code]:bg-muted [&_code]:px-0.5 [&_code]:py-0 [&_code]:rounded [&_code]:text-[9px] [&_code]:font-mono",
          "[&_pre]:bg-muted [&_pre]:p-1 [&_pre]:rounded [&_pre]:overflow-x-auto [&_pre]:text-[8px]",
          "[&_a]:text-primary [&_a]:underline [&_a]:pointer-events-none [&_a]:cursor-default",
          "[&_blockquote]:border-l-2 [&_blockquote]:border-muted-foreground [&_blockquote]:pl-2 [&_blockquote]:italic [&_blockquote]:text-[10px]",
          "[&_.task-list]:list-none [&_.task-list]:pl-0 [&_.task-list]:my-1",
          "[&_.task-item]:flex [&_.task-item]:items-start [&_.task-item]:gap-1.5 [&_.task-item]:rounded-sm [&_.task-item]:px-0.5 [&_.task-item]:py-0.5",
          "[&_.task-item>label]:mt-0.5 [&_.task-item>label]:flex [&_.task-item>label]:items-start",
          "[&_.task-item>label>input]:mt-0.5 [&_.task-item>label>input]:size-3 [&_.task-item>label>input]:rounded-sm [&_.task-item>label>input]:border [&_.task-item>label>input]:border-muted-foreground/40 [&_.task-item>label>input]:accent-primary",
          "[&_.task-item>div]:flex-1 [&_.task-item>div]:min-w-0",
          "[&_.task-item[data-checked='true']>div]:line-through [&_.task-item[data-checked='true']>div]:text-muted-foreground",
          "[&_p[style*='text-align:left']]:text-left",
          "[&_p[style*='text-align:center']]:text-center",
          "[&_p[style*='text-align:right']]:text-right",
          "[&_p[style*='text-align:justify']]:text-justify",
          "[&_h1[style*='text-align']]:text-center [&_h2[style*='text-align']]:text-center [&_h3[style*='text-align']]:text-center",
        ),
      },
    },
  })

  // Update editor content when external content changes
  React.useEffect(() => {
    if (!editor || !content) return

    const format = detectContentFormat(content)
    let newContent: JSONContent

    if (format === "json") {
      try {
        const parsed = JSON.parse(content) as JSONContent
        // Limit content to first page for preview (first ~20 nodes or paragraphs)
        if (parsed.content && parsed.content.length > 20) {
          newContent = {
            ...parsed,
            content: parsed.content.slice(0, 20),
          }
        } else {
          newContent = parsed
        }
      } catch {
        return // Invalid JSON, don't update
      }
    } else if (format === "plain") {
      const lines = content.split("\n").slice(0, 15)
      newContent = {
        type: "doc",
        content: lines.map((line) => ({
          type: "paragraph",
          content: line ? [{ type: "text", text: line }] : [],
        })),
      }
    } else {
      newContent = { type: "doc", content: [] }
    }

    // Only update if content is actually different
    const currentJSON = editor.getJSON()
    if (JSON.stringify(currentJSON) !== JSON.stringify(newContent)) {
      editor.commands.setContent(newContent, false)
    }
  }, [content, editor])

  if (!editor || !initialContent) {
    // Fallback: show plain text preview if content exists
    if (content && detectContentFormat(content) === "plain") {
      return (
        <div className={cn("text-[10px] leading-snug text-muted-foreground line-clamp-7", className)}>
          {content.split("\n").slice(0, 7).join("\n")}
        </div>
      )
    }
    return (
      <div className={cn("text-[10px] text-muted-foreground italic", className)}>
        Start typing your notes to see a preview here.
      </div>
    )
  }

  return (
    <div
      className={cn(
        "h-full w-full overflow-hidden relative",
        "[&_.ProseMirror]:h-full [&_.ProseMirror]:overflow-hidden [&_.ProseMirror]:max-h-full",
        "[&_.ProseMirror_ul]:list-disc [&_.ProseMirror_ul]:pl-3 [&_.ProseMirror_ul]:my-0.5",
        "[&_.ProseMirror_ol]:list-decimal [&_.ProseMirror_ol]:pl-3 [&_.ProseMirror_ol]:my-0.5",
        "[&_.ProseMirror_li]:my-0 [&_.ProseMirror_li]:leading-[1.2]",
        className,
      )}
      style={{
        transform: "scale(0.5)",
        transformOrigin: "top left",
        width: "200%", // 100 / 0.5
        height: "200%",
      }}
    >
      <EditorContent editor={editor} />
    </div>
  )
}
