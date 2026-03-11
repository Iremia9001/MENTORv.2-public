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

interface NoteContentRendererProps {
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

export function NoteContentRenderer({ content, className }: NoteContentRendererProps) {
  const [initialContent, setInitialContent] = React.useState<JSONContent | null>(null)
  const isInitializedRef = React.useRef(false)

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
      // Convert plain text to JSON format for display
      const lines = content!.split("\n")
      const jsonContent: JSONContent = {
        type: "doc",
        content: lines.map((line) => ({
          type: "paragraph",
          content: line ? [{ type: "text", text: line }] : [],
        })),
      }
      setInitialContent(jsonContent)
    } else {
      // Empty content
      setInitialContent({ type: "doc", content: [] })
    }

    isInitializedRef.current = true
  }, [content])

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
      Link.configure({
        openOnClick: true,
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
    editable: false, // Read-only renderer
    editorProps: {
      attributes: {
        class: cn(
          "prose prose-sm max-w-none dark:prose-invert",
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
          "[&_.task-item]:flex [&_.task-item]:items-start [&_.task-item]:gap-2 [&_.task-item]:rounded-md [&_.task-item]:px-1 [&_.task-item]:py-0.5 [&_.task-item]:transition-colors [&_.task-item:hover]:bg-muted/40",
          "[&_.task-item>label]:mt-0.5 [&_.task-item>label]:flex [&_.task-item>label]:items-start",
          "[&_.task-item>label>input]:mt-0.5 [&_.task-item>label>input]:size-4 [&_.task-item>label>input]:rounded-sm [&_.task-item>label>input]:border [&_.task-item>label>input]:border-muted-foreground/40 [&_.task-item>label>input]:accent-primary",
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
        newContent = JSON.parse(content) as JSONContent
      } catch {
        return // Invalid JSON, don't update
      }
    } else if (format === "plain") {
      const lines = content.split("\n")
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
    return (
      <div className={cn("prose prose-sm max-w-none dark:prose-invert", className)}>
        {content && detectContentFormat(content) === "plain" ? (
          <div className="whitespace-pre-wrap text-sm leading-relaxed text-foreground">{content}</div>
        ) : (
          <div className="text-muted-foreground">Loading content...</div>
        )}
      </div>
    )
  }

  return (
    <div className={cn("prose prose-sm max-w-none dark:prose-invert", className)}>
      <div className="[&_.ProseMirror_ul]:list-disc [&_.ProseMirror_ul]:pl-6 [&_.ProseMirror_ul]:my-2 [&_.ProseMirror_ul]:space-y-1 [&_.ProseMirror_ul]:list-outside [&_.ProseMirror_ol]:list-decimal [&_.ProseMirror_ol]:pl-6 [&_.ProseMirror_ol]:my-2 [&_.ProseMirror_ol]:space-y-1 [&_.ProseMirror_ol]:list-outside [&_.ProseMirror_li]:my-1 [&_.ProseMirror_li]:pl-1 [&_.ProseMirror_li]:marker:text-foreground">
        <EditorContent editor={editor} />
      </div>
    </div>
  )
}
