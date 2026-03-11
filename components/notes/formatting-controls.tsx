"use client"

import * as React from "react"
import { useEditor } from "@tiptap/react"
import { getMarkRange, type Editor } from "@tiptap/core"
import { Bold, Italic, Underline, Strikethrough, Code, List, ListOrdered, ListChecks, Heading1, Heading2, Heading3, Link, Code2, AlignLeft, AlignCenter, AlignRight, AlignJustify, MoreHorizontal, SlidersHorizontal, Type } from "lucide-react"
import { Toggle } from "@/components/ui/toggle"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import { cn } from "@/lib/utils"

interface FormattingButtonProps {
  editor: Editor
  variant?: "default" | "outline"
  size?: "default" | "sm" | "lg"
}

const ACTIVE_TOGGLE_CLASS = "[aria-pressed='true']:bg-foreground [aria-pressed='true']:text-background [aria-pressed='true']:shadow-md [aria-pressed='true']:ring-2 [aria-pressed='true']:ring-foreground/70 [aria-pressed='true']:ring-offset-2 [aria-pressed='true']:ring-offset-background [aria-pressed='true']:border [aria-pressed='true']:border-foreground/70"

const setFormattingInputActive = (active: boolean, editor?: Editor) => {
  if (typeof document === "undefined") return
  if (active) {
    document.body.setAttribute("data-formatting-input-active", "true")
    if (editor && !editor.isDestroyed) {
      editor.view.dispatch(editor.state.tr.setMeta("formatting-highlight", true))
    }
    return
  }
  document.body.removeAttribute("data-formatting-input-active")
  if (editor && !editor.isDestroyed) {
    editor.view.dispatch(editor.state.tr.setMeta("formatting-highlight", false))
  }
}

const hasAncestorNode = (resolvedPos: any, nodeName: string) => {
  for (let depth = resolvedPos.depth; depth > 0; depth -= 1) {
    if (resolvedPos.node(depth).type.name === nodeName) {
      return true
    }
  }
  return false
}

const getEffectiveSelection = (editor: Editor) => {
  const selection = editor.state.selection
  const storage = editor.storage as { useSelectionSnapshot?: boolean; selectionSnapshot?: { from: number; to: number } }
  if (storage?.useSelectionSnapshot && storage.selectionSnapshot) {
    const { from, to } = storage.selectionSnapshot
    if (from !== to) {
      return { from, to, empty: false }
    }
  }
  return { from: selection.from, to: selection.to, empty: selection.empty }
}

const getUniformFontSize = (editor: Editor) => {
  const { state } = editor
  const { from, to, empty } = getEffectiveSelection(editor)
  const defaultSize = 12

  if (empty) {
    const attrs = editor.getAttributes("textStyle")
    const value = Number(attrs.fontSize)
    return Number.isFinite(value) && value > 0 ? value : defaultSize
  }

  let foundSize: number | null = null
  let hasText = false

  state.doc.nodesBetween(from, to, (node) => {
    if (node.isText && node.text && node.text.trim().length > 0) {
      hasText = true
      const textStyle = node.marks.find((mark) => mark.type.name === "textStyle")
      const value = textStyle?.attrs?.fontSize
      const size = Number(value)
      if (!Number.isFinite(size) || size <= 0) {
        if (foundSize === null) {
          foundSize = defaultSize
        } else if (foundSize !== defaultSize) {
          foundSize = null
          return false
        }
        return true
      }
      if (foundSize === null) {
        foundSize = size
      } else if (foundSize !== size) {
        foundSize = null
        return false
      }
    }
    return true
  })

  return hasText ? foundSize : defaultSize
}

const isMarkFullyActive = (editor: Editor, markName: string) => {
  const { state } = editor
  const { from, to, empty } = getEffectiveSelection(editor)
  if (empty) return editor.isActive(markName)

  let hasText = false
  let allActive = true

  state.doc.nodesBetween(from, to, (node) => {
    if (!allActive) return false
    if (node.isText && node.text && node.text.trim().length > 0) {
      hasText = true
      const hasMark = node.marks.some((mark) => mark.type.name === markName)
      if (!hasMark) {
        allActive = false
        return false
      }
    }
    return true
  })

  return hasText ? allActive : editor.isActive(markName)
}

const isNodeFullyActive = (editor: Editor, nodeName: string) => {
  const { state } = editor
  const { from, to, empty } = getEffectiveSelection(editor)
  if (empty) return editor.isActive(nodeName)

  let hasBlock = false
  let allActive = true

  state.doc.nodesBetween(from, to, (node, pos) => {
    if (!allActive) return false
    if (node.isTextblock) {
      const hasVisibleText = node.textContent.trim().length > 0
      if (hasVisibleText) {
        hasBlock = true
        const resolvedPos = state.doc.resolve(pos)
        if (!hasAncestorNode(resolvedPos, nodeName)) {
          allActive = false
          return false
        }
      }
    }
    return true
  })

  return hasBlock ? allActive : editor.isActive(nodeName)
}

export function BoldButton({ editor, variant = "default", size = "sm" }: FormattingButtonProps) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Toggle
          variant={variant}
          size={size}
          pressed={isMarkFullyActive(editor, "bold")}
          className={ACTIVE_TOGGLE_CLASS}
          onPressedChange={() => editor.chain().focus().toggleBold().run()}
          aria-label="Bold (Ctrl+B)"
          onMouseDown={(e) => {
            e.stopPropagation()
          }}
        >
          <Bold className="h-4 w-4" />
        </Toggle>
      </TooltipTrigger>
      <TooltipContent>
        <p>Bold (Ctrl+B)</p>
      </TooltipContent>
    </Tooltip>
  )
}

export function ItalicButton({ editor, variant = "default", size = "sm" }: FormattingButtonProps) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Toggle
          variant={variant}
          size={size}
          pressed={isMarkFullyActive(editor, "italic")}
          className={ACTIVE_TOGGLE_CLASS}
          onPressedChange={() => editor.chain().focus().toggleItalic().run()}
          aria-label="Italic (Ctrl+I)"
          onMouseDown={(e) => {
            e.stopPropagation()
          }}
        >
          <Italic className="h-4 w-4" />
        </Toggle>
      </TooltipTrigger>
      <TooltipContent>
        <p>Italic (Ctrl+I)</p>
      </TooltipContent>
    </Tooltip>
  )
}

export function UnderlineButton({ editor, variant = "default", size = "sm" }: FormattingButtonProps) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Toggle
          variant={variant}
          size={size}
          pressed={isMarkFullyActive(editor, "underline")}
          className={ACTIVE_TOGGLE_CLASS}
          onPressedChange={() => editor.chain().focus().toggleUnderline().run()}
          aria-label="Underline (Ctrl+U)"
          onMouseDown={(e) => {
            e.stopPropagation()
          }}
        >
          <Underline className="h-4 w-4" />
        </Toggle>
      </TooltipTrigger>
      <TooltipContent>
        <p>Underline (Ctrl+U)</p>
      </TooltipContent>
    </Tooltip>
  )
}

export function StrikethroughButton({ editor, variant = "default", size = "sm" }: FormattingButtonProps) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Toggle
          variant={variant}
          size={size}
          pressed={isMarkFullyActive(editor, "strike")}
          className={ACTIVE_TOGGLE_CLASS}
          onPressedChange={() => editor.chain().focus().toggleStrike().run()}
          aria-label="Strikethrough (Ctrl+Shift+X)"
          onMouseDown={(e) => {
            e.stopPropagation()
          }}
        >
          <Strikethrough className="h-4 w-4" />
        </Toggle>
      </TooltipTrigger>
      <TooltipContent>
        <p>Strikethrough (Ctrl+Shift+X)</p>
      </TooltipContent>
    </Tooltip>
  )
}

export function CodeButton({ editor, variant = "default", size = "sm" }: FormattingButtonProps) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Toggle
          variant={variant}
          size={size}
          pressed={isMarkFullyActive(editor, "code")}
          className={ACTIVE_TOGGLE_CLASS}
          onPressedChange={() => editor.chain().focus().toggleCode().run()}
          aria-label="Inline code"
          onMouseDown={(e) => {
            e.stopPropagation()
          }}
        >
          <Code className="h-4 w-4" />
        </Toggle>
      </TooltipTrigger>
      <TooltipContent>
        <p>Inline code</p>
      </TooltipContent>
    </Tooltip>
  )
}

export function HeadingMenu({ editor, variant = "default", size = "sm" }: FormattingButtonProps) {
  const currentLevel = editor.isActive("heading", { level: 1 })
    ? 1
    : editor.isActive("heading", { level: 2 })
      ? 2
      : editor.isActive("heading", { level: 3 })
        ? 3
        : editor.isActive("heading", { level: 4 })
          ? 4
          : editor.isActive("heading", { level: 5 })
            ? 5
            : editor.isActive("heading", { level: 6 })
              ? 6
              : 0

  const getHeadingIcon = () => {
    if (currentLevel === 1) return <Heading1 className="h-4 w-4" />
    if (currentLevel === 2) return <Heading2 className="h-4 w-4" />
    if (currentLevel === 3) return <Heading3 className="h-4 w-4" />
    return <Heading1 className="h-4 w-4" />
  }

  return (
    <DropdownMenu>
      <Tooltip>
        <TooltipTrigger asChild>
          <DropdownMenuTrigger asChild>
            <Toggle
              variant={variant}
              size={size}
              pressed={currentLevel > 0}
              aria-label="Heading"
              onMouseDown={(e) => {
                e.preventDefault()
                e.stopPropagation()
              }}
            >
              {getHeadingIcon()}
            </Toggle>
          </DropdownMenuTrigger>
        </TooltipTrigger>
        <TooltipContent>
          <p>Heading</p>
        </TooltipContent>
      </Tooltip>
      <DropdownMenuContent align="start" onCloseAutoFocus={(e) => e.preventDefault()}>
        <DropdownMenuItem
          onClick={(e) => {
            e.preventDefault()
            editor.chain().focus().toggleHeading({ level: 1 }).run()
          }}
          className={cn(currentLevel === 1 && "bg-accent")}
        >
          <Heading1 className="mr-2 h-4 w-4" />
          Heading 1
        </DropdownMenuItem>
        <DropdownMenuItem
          onClick={(e) => {
            e.preventDefault()
            editor.chain().focus().toggleHeading({ level: 2 }).run()
          }}
          className={cn(currentLevel === 2 && "bg-accent")}
        >
          <Heading2 className="mr-2 h-4 w-4" />
          Heading 2
        </DropdownMenuItem>
        <DropdownMenuItem
          onClick={(e) => {
            e.preventDefault()
            editor.chain().focus().toggleHeading({ level: 3 }).run()
          }}
          className={cn(currentLevel === 3 && "bg-accent")}
        >
          <Heading3 className="mr-2 h-4 w-4" />
          Heading 3
        </DropdownMenuItem>
        <DropdownMenuItem
          onClick={(e) => {
            e.preventDefault()
            editor.chain().focus().toggleHeading({ level: 4 }).run()
          }}
          className={cn(currentLevel === 4 && "bg-accent")}
        >
          Heading 4
        </DropdownMenuItem>
        <DropdownMenuItem
          onClick={(e) => {
            e.preventDefault()
            editor.chain().focus().toggleHeading({ level: 5 }).run()
          }}
          className={cn(currentLevel === 5 && "bg-accent")}
        >
          Heading 5
        </DropdownMenuItem>
        <DropdownMenuItem
          onClick={(e) => {
            e.preventDefault()
            editor.chain().focus().toggleHeading({ level: 6 }).run()
          }}
          className={cn(currentLevel === 6 && "bg-accent")}
        >
          Heading 6
        </DropdownMenuItem>
        <DropdownMenuItem
          onClick={(e) => {
            e.preventDefault()
            editor.chain().focus().setParagraph().run()
          }}
          className={cn(currentLevel === 0 && "bg-accent")}
        >
          Paragraph
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

export function BulletListButton({ editor, variant = "default", size = "sm" }: FormattingButtonProps) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Toggle
          variant={variant}
          size={size}
          pressed={isNodeFullyActive(editor, "bulletList")}
          className={ACTIVE_TOGGLE_CLASS}
          onPressedChange={() => {
            editor.chain().focus().toggleBulletList().run()
          }}
          aria-label="Bullet list (Ctrl+Shift+8)"
          onMouseDown={(e) => {
            // Only stop propagation to prevent toolbar repositioning
            e.stopPropagation()
          }}
        >
          <List className="h-4 w-4" />
        </Toggle>
      </TooltipTrigger>
      <TooltipContent>
        <p>Bullet list (Ctrl+Shift+8)</p>
      </TooltipContent>
    </Tooltip>
  )
}

export function OrderedListButton({ editor, variant = "default", size = "sm" }: FormattingButtonProps) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Toggle
          variant={variant}
          size={size}
          pressed={isNodeFullyActive(editor, "orderedList")}
          className={ACTIVE_TOGGLE_CLASS}
          onPressedChange={() => {
            editor.chain().focus().toggleOrderedList().run()
          }}
          aria-label="Numbered list (Ctrl+Shift+7)"
          onMouseDown={(e) => {
            // Only stop propagation to prevent toolbar repositioning
            e.stopPropagation()
          }}
        >
          <ListOrdered className="h-4 w-4" />
        </Toggle>
      </TooltipTrigger>
      <TooltipContent>
        <p>Numbered list (Ctrl+Shift+7)</p>
      </TooltipContent>
    </Tooltip>
  )
}

export function TaskListButton({ editor, variant = "default", size = "sm" }: FormattingButtonProps) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Toggle
          variant={variant}
          size={size}
          pressed={isNodeFullyActive(editor, "taskList")}
          className={ACTIVE_TOGGLE_CLASS}
          onPressedChange={() => {
            editor.chain().focus().toggleTaskList().run()
          }}
          aria-label="Checklist"
          onMouseDown={(e) => {
            e.stopPropagation()
          }}
        >
          <ListChecks className="h-4 w-4" />
        </Toggle>
      </TooltipTrigger>
      <TooltipContent>
        <p>Checklist</p>
      </TooltipContent>
    </Tooltip>
  )
}

export function CodeBlockButton({ editor, variant = "default", size = "sm" }: FormattingButtonProps) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Toggle
          variant={variant}
          size={size}
          pressed={editor.isActive("codeBlock")}
          onPressedChange={() => editor.chain().focus().toggleCodeBlock().run()}
          aria-label="Code block"
          onMouseDown={(e) => {
            e.stopPropagation()
          }}
        >
          <Code2 className="h-4 w-4" />
        </Toggle>
      </TooltipTrigger>
      <TooltipContent>
        <p>Code block</p>
      </TooltipContent>
    </Tooltip>
  )
}

interface LinkButtonProps extends FormattingButtonProps {
  onLinkSet?: () => void
}

export function LinkButton({ editor, variant = "default", size = "sm", onLinkSet }: LinkButtonProps) {
  const [isOpen, setIsOpen] = React.useState(false)
  const [url, setUrl] = React.useState("")
  const [label, setLabel] = React.useState("")
  const selectionRef = React.useRef<{ from: number; to: number } | null>(null)
  const openSourceRef = React.useRef<"preview" | "toolbar" | null>(null)
  const urlInputRef = React.useRef<HTMLInputElement | null>(null)

  const normalizeUrl = (value: string) => {
    const trimmed = value.trim()
    if (!trimmed) return ""
    if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmed)) {
      return trimmed
    }
    return `https://${trimmed}`
  }

  const normalizeForCompare = (value: string) =>
    value.trim().replace(/^https?:\/\//, "").replace(/\/$/, "").toLowerCase()

  const shouldPrefillLabel = (text: string, href: string) => {
    if (!text.trim()) return false
    if (!href.trim()) return true
    return normalizeForCompare(text) !== normalizeForCompare(href)
  }

  const handleSetLink = () => {
    const normalizedUrl = normalizeUrl(url)
    if (!normalizedUrl) return

    const selection =
      selectionRef.current ?? { from: editor.state.selection.from, to: editor.state.selection.to }
    const hasSelection = selection.from !== selection.to
    const trimmedLabel = label.trim()

    const chain = editor.chain().focus().setTextSelection(selection)

    if (trimmedLabel) {
      chain
        .insertContent({
          type: "text",
          text: trimmedLabel,
          marks: [{ type: "link", attrs: { href: normalizedUrl } }],
        })
        .run()
    } else if (hasSelection) {
      chain.setLink({ href: normalizedUrl }).run()
    } else {
      chain
        .insertContent({
          type: "text",
          text: normalizedUrl,
          marks: [{ type: "link", attrs: { href: normalizedUrl } }],
        })
        .run()
    }

    handleOpenChange(false)
    onLinkSet?.()
  }

  const handleRemoveLink = () => {
    const selection =
      selectionRef.current ?? { from: editor.state.selection.from, to: editor.state.selection.to }
    editor.chain().focus().setTextSelection(selection).unsetLink().run()
    handleOpenChange(false)
  }

  const handleOpenChange = (nextOpen: boolean) => {
    setIsOpen(nextOpen)
    window.dispatchEvent(
      new CustomEvent("link-modal-visibility", { detail: { open: nextOpen } }),
    )
    window.dispatchEvent(new CustomEvent("close-formatting-toolbar"))

    if (nextOpen) {
      setUrl("")
      setLabel("")
      if (openSourceRef.current === "preview") {
        openSourceRef.current = null
        return
      }

      if (editor.isActive("link")) {
        const range = getMarkRange(
          editor.state.doc.resolve(editor.state.selection.from),
          editor.state.schema.marks.link,
        )
        if (range) {
          editor.chain().focus().setTextSelection(range).run()
          selectionRef.current = range
        } else {
          editor.chain().focus().extendMarkRange("link").run()
        }
      }

      const selection = selectionRef.current ?? {
        from: editor.state.selection.from,
        to: editor.state.selection.to,
      }
      selectionRef.current = selection
      const selectionText =
        selection.from !== selection.to
          ? editor.state.doc.textBetween(selection.from, selection.to, " ")
          : ""

      if (editor.isActive("link")) {
        const attrs = editor.getAttributes("link")
        const href = attrs.href || ""
        setUrl(href)
        setLabel(shouldPrefillLabel(selectionText, href) ? selectionText : "")
      } else {
        setUrl("")
        setLabel(selectionText)
      }
    } else {
      selectionRef.current = null
      setUrl("")
      setLabel("")
      const collapseAt = editor.state.selection.to
      editor.chain().focus().setTextSelection(collapseAt).run()
    }
  }

  React.useEffect(() => {
    const handleOpenFromPreview = (event: Event) => {
      const detail = (event as CustomEvent).detail as
        | { from?: number; to?: number; url?: string; label?: string }
        | undefined
      if (!detail) return

      console.log("[link-modal] open from preview", detail)

      const selection =
        typeof detail.from === "number" && typeof detail.to === "number"
          ? { from: detail.from, to: detail.to }
          : null

      if (selection) {
        selectionRef.current = selection
        editor.chain().focus().setTextSelection(selection).run()
      } else {
        selectionRef.current = null
        editor.chain().focus().run()
      }

      const selectionText = detail.label
        ? detail.label
        : selection && selection.from !== selection.to
          ? editor.state.doc.textBetween(selection.from, selection.to, " ")
          : ""
      const href = detail.url ?? editor.getAttributes("link").href ?? ""

      setUrl(href)
      setLabel(shouldPrefillLabel(selectionText, href) ? selectionText : "")
      setIsOpen(true)
      openSourceRef.current = "preview"
      window.dispatchEvent(
        new CustomEvent("link-modal-visibility", { detail: { open: true } }),
      )
    }

    window.addEventListener("open-link-modal", handleOpenFromPreview as EventListener)
    return () => {
      window.removeEventListener("open-link-modal", handleOpenFromPreview as EventListener)
    }
  }, [editor])

  return (
    <Dialog open={isOpen} onOpenChange={handleOpenChange}>
      <Tooltip>
        <TooltipTrigger asChild>
          <Toggle
            variant={variant}
            size={size}
            pressed={editor.isActive("link")}
            aria-label="Link (Ctrl+K)"
            onMouseDown={(e) => {
              openSourceRef.current = "toolbar"
              if (editor.isActive("link")) {
                const range = getMarkRange(
                  editor.state.doc.resolve(editor.state.selection.from),
                  editor.state.schema.marks.link,
                )
                if (range) {
                  editor.chain().focus().setTextSelection(range).run()
                  selectionRef.current = range
                } else {
                  editor.chain().focus().extendMarkRange("link").run()
                }
              }
              const { from, to } = editor.state.selection
              selectionRef.current = { from, to }
              e.preventDefault()
              e.stopPropagation()
            }}
            onClick={() => {
              openSourceRef.current = "toolbar"
              handleOpenChange(true)
            }}
          >
            <Link className="h-4 w-4" />
          </Toggle>
        </TooltipTrigger>
        <TooltipContent>
          <p>Link (Ctrl+K)</p>
        </TooltipContent>
      </Tooltip>
      <DialogContent
        className="sm:max-w-[400px]"
        onOpenAutoFocus={(event) => {
          event.preventDefault()
          urlInputRef.current?.focus()
        }}
        onMouseDownCapture={(event) => {
          event.stopPropagation()
        }}
        onPointerDownCapture={(event) => {
          event.stopPropagation()
        }}
      >
        <DialogHeader>
          <DialogTitle>Edit link</DialogTitle>
        </DialogHeader>
        <div className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="link-url">URL</Label>
            <Input
              id="link-url"
              placeholder="https://example.com"
              value={url}
              ref={urlInputRef}
              onChange={(e) => setUrl(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault()
                  handleSetLink()
                }
              }}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="link-label">Label (optional)</Label>
            <Input
              id="link-label"
              placeholder="Link text"
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault()
                  handleSetLink()
                }
              }}
            />
          </div>
          <div className="flex gap-2">
            <Button size="sm" onClick={handleSetLink} className="flex-1">
              Set Link
            </Button>
            {editor.isActive("link") && (
              <Button size="sm" variant="outline" onClick={handleRemoveLink}>
                Remove
              </Button>
            )}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  )
}

export function AlignmentMenu({ editor, variant = "default", size = "sm" }: FormattingButtonProps) {
  // Check alignment by getting the textAlign attribute from the current selection
  const getCurrentAlignment = (): "left" | "center" | "right" | "justify" => {
    const attrs = editor.getAttributes("textAlign")
    if (attrs && attrs.textAlign) {
      return attrs.textAlign as "left" | "center" | "right" | "justify"
    }
    return "left" // Default
  }
  
  const currentAlign = getCurrentAlignment()

  const getAlignmentIcon = () => {
    switch (currentAlign) {
      case "center":
        return <AlignCenter className="h-4 w-4" />
      case "right":
        return <AlignRight className="h-4 w-4" />
      case "justify":
        return <AlignJustify className="h-4 w-4" />
      default:
        return <AlignLeft className="h-4 w-4" />
    }
  }

  return (
    <DropdownMenu>
      <Tooltip>
        <TooltipTrigger asChild>
          <DropdownMenuTrigger asChild>
            <Toggle
              variant={variant}
              size={size}
              pressed={currentAlign !== "left"}
              aria-label="Text Alignment"
              onMouseDown={(e) => {
                e.preventDefault()
                e.stopPropagation()
              }}
            >
              {getAlignmentIcon()}
            </Toggle>
          </DropdownMenuTrigger>
        </TooltipTrigger>
        <TooltipContent>
          <p>Text Alignment</p>
        </TooltipContent>
      </Tooltip>
      <DropdownMenuContent align="start" onCloseAutoFocus={(e) => e.preventDefault()}>
        <DropdownMenuItem
          onClick={(e) => {
            e.preventDefault()
            editor.chain().focus().setTextAlign("left").run()
          }}
          className={cn(currentAlign === "left" && "bg-accent")}
        >
          <AlignLeft className="mr-2 h-4 w-4" />
          Left
        </DropdownMenuItem>
        <DropdownMenuItem
          onClick={(e) => {
            e.preventDefault()
            editor.chain().focus().setTextAlign("center").run()
          }}
          className={cn(currentAlign === "center" && "bg-accent")}
        >
          <AlignCenter className="mr-2 h-4 w-4" />
          Center
        </DropdownMenuItem>
        <DropdownMenuItem
          onClick={(e) => {
            e.preventDefault()
            editor.chain().focus().setTextAlign("right").run()
          }}
          className={cn(currentAlign === "right" && "bg-accent")}
        >
          <AlignRight className="mr-2 h-4 w-4" />
          Right
        </DropdownMenuItem>
        <DropdownMenuItem
          onClick={(e) => {
            e.preventDefault()
            editor.chain().focus().setTextAlign("justify").run()
          }}
          className={cn(currentAlign === "justify" && "bg-accent")}
        >
          <AlignJustify className="mr-2 h-4 w-4" />
          Justify
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

export function IndentSpacingMenu({ editor, variant = "default", size = "sm" }: FormattingButtonProps) {
  const spacingRange = { min: 0, max: 128, step: 4 }
  const lineSpacingRange = { min: 1.0, max: 5.0, step: 0.05 }
  const indentRange = { min: 0, max: 128, step: 4 }
  const fontSizeRange = { min: 8, max: 72, step: 1 }
  const spacingOptions = [
    { label: "None", value: 0 },
  ]

  const lineSpacingOptions = [
    { label: "Default", value: 0 },
  ]

  const indentOptions = [
    { label: "None", value: 0 },
  ]

  const firstLineIndentOptions = [
    { label: "None", value: 0 },
  ]

  const getActiveBlockAttrs = () => {
    if (editor.isActive("heading")) return editor.getAttributes("heading")
    if (editor.isActive("listItem")) return editor.getAttributes("listItem")
    return editor.getAttributes("paragraph")
  }

  const activeAttrs = getActiveBlockAttrs()
  const activeSpacing = typeof activeAttrs.spacing === "number" ? activeAttrs.spacing : 0
  const activeIndent = typeof activeAttrs.indent === "number" ? activeAttrs.indent : 0
  const activeIndentRight = typeof activeAttrs.indentRight === "number" ? activeAttrs.indentRight : 0
  const activeFirstLineIndent = typeof activeAttrs.firstLineIndent === "number" ? activeAttrs.firstLineIndent : 0
  const activeLineSpacing = typeof activeAttrs.lineSpacing === "number" ? activeAttrs.lineSpacing : 0

  const [customSpacing, setCustomSpacing] = React.useState("")
  const [customLineSpacing, setCustomLineSpacing] = React.useState("")
  const [customIndent, setCustomIndent] = React.useState("")
  const [customIndentRight, setCustomIndentRight] = React.useState("")
  const [customFirstLineIndent, setCustomFirstLineIndent] = React.useState("")
  const [customSpacingActive, setCustomSpacingActive] = React.useState(false)
  const [customLineSpacingActive, setCustomLineSpacingActive] = React.useState(false)
  const [customFontSize, setCustomFontSize] = React.useState("")
  const [spacingLimitHint, setSpacingLimitHint] = React.useState("")
  const [lineSpacingLimitHint, setLineSpacingLimitHint] = React.useState("")
  const [indentLimitHint, setIndentLimitHint] = React.useState("")
  const [indentRightLimitHint, setIndentRightLimitHint] = React.useState("")
  const [firstLineLimitHint, setFirstLineLimitHint] = React.useState("")
  const [fontSizeLimitHint, setFontSizeLimitHint] = React.useState("")

  React.useEffect(() => {
    setCustomSpacing(activeSpacing > 0 ? String(activeSpacing) : "")
    if (activeSpacing === 0) {
      setCustomSpacingActive(false)
    }
  }, [activeSpacing])

  React.useEffect(() => {
    setCustomLineSpacing(activeLineSpacing > 0 ? String(activeLineSpacing) : "")
    if (activeLineSpacing === 0) {
      setCustomLineSpacingActive(false)
    }
  }, [activeLineSpacing])

  React.useEffect(() => {
    setCustomIndent(activeIndent > 0 ? String(activeIndent) : "")
  }, [activeIndent])

  React.useEffect(() => {
    setCustomIndentRight(activeIndentRight > 0 ? String(activeIndentRight) : "")
  }, [activeIndentRight])

  React.useEffect(() => {
    setCustomFirstLineIndent(activeFirstLineIndent > 0 ? String(activeFirstLineIndent) : "")
  }, [activeFirstLineIndent])

  React.useEffect(() => {
    const resetCustomFlags = () => {
      setCustomSpacingActive(false)
      setCustomLineSpacingActive(false)
    }

    editor.on("selectionUpdate", resetCustomFlags)
    return () => {
      editor.off("selectionUpdate", resetCustomFlags)
    }
  }, [editor])

  React.useEffect(() => {
    const size = getUniformFontSize(editor)
    if (size) {
      setCustomFontSize(String(size))
    }
  }, [editor])

  const clampNumber = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value))

  const sanitizeNumericInput = (rawValue: string, allowDecimal = false) => {
    if (!rawValue) return ""
    let cleaned = allowDecimal
      ? rawValue.replace(/[^0-9.]/g, "")
      : rawValue.replace(/[^0-9]/g, "")

    if (allowDecimal) {
      const [head, ...tail] = cleaned.split(".")
      cleaned = head + (tail.length ? `.${tail.join("")}` : "")
    }

    let digitsCount = cleaned.replace(/\D/g, "").length
    if (digitsCount <= 4) return cleaned

    const chars = cleaned.split("")
    for (let i = chars.length - 1; i >= 0 && digitsCount > 4; i -= 1) {
      if (/\d/.test(chars[i])) {
        chars.splice(i, 1)
        digitsCount -= 1
      }
    }
    return chars.join("")
  }

  const setLimitHint = (
    rawValue: string,
    min: number,
    max: number,
    setHint: (value: string) => void,
    allowDecimal = false,
    unitLabel = "",
  ) => {
    if (!rawValue.trim()) {
      setHint("")
      return
    }
    const parsed = allowDecimal ? Number.parseFloat(rawValue) : Number.parseInt(rawValue, 10)
    if (!Number.isFinite(parsed)) {
      setHint("")
      return
    }
    if (parsed < min) {
      setHint(`Min ${min}${unitLabel}`)
    } else if (parsed > max) {
      setHint(`Max ${max}${unitLabel}`)
    } else {
      setHint("")
    }
  }

  const roundToStep = (value: number, step: number) => {
    if (step <= 0) return value
    const rounded = Math.round(value / step) * step
    return Number(rounded.toFixed(2))
  }

  const applyCustomSpacing = (rawValue: string) => {
    if (!rawValue.trim()) return
    const parsed = Number(rawValue)
    if (!Number.isFinite(parsed)) return
    const clamped = clampNumber(parsed, spacingRange.min, spacingRange.max)
    const stepped = roundToStep(clamped, spacingRange.step)
    setCustomSpacingActive(true)
    setCustomSpacing(String(stepped))
    setSpacingLimitHint("")
    editor.chain().focus().setBlockSpacing(stepped).run()
  }

  const applyCustomLineSpacing = (rawValue: string) => {
    if (!rawValue.trim()) return
    const parsed = Number(rawValue)
    if (!Number.isFinite(parsed)) return
    const clamped = clampNumber(parsed, lineSpacingRange.min, lineSpacingRange.max)
    const stepped = roundToStep(clamped, lineSpacingRange.step)
    setCustomLineSpacingActive(true)
    setCustomLineSpacing(String(stepped))
    setLineSpacingLimitHint("")
    editor.chain().focus().setBlockLineSpacing(stepped).run()
  }

  const applyCustomIndent = (rawValue: string) => {
    if (!rawValue.trim()) return
    const parsed = Number(rawValue)
    if (!Number.isFinite(parsed)) return
    const clamped = clampNumber(parsed, indentRange.min, indentRange.max)
    const stepped = roundToStep(clamped, indentRange.step)
    setCustomIndent(String(stepped))
    setIndentLimitHint("")
    editor.chain().focus().setBlockIndent(stepped).run()
  }

  const applyCustomIndentRight = (rawValue: string) => {
    if (!rawValue.trim()) return
    const parsed = Number(rawValue)
    if (!Number.isFinite(parsed)) return
    const clamped = clampNumber(parsed, indentRange.min, indentRange.max)
    const stepped = roundToStep(clamped, indentRange.step)
    setCustomIndentRight(String(stepped))
    setIndentRightLimitHint("")
    editor.chain().focus().setBlockIndentRight(stepped).run()
  }

  const applyCustomFirstLineIndent = (rawValue: string) => {
    if (!rawValue.trim()) return
    const parsed = Number(rawValue)
    if (!Number.isFinite(parsed)) return
    const clamped = clampNumber(parsed, indentRange.min, indentRange.max)
    const stepped = roundToStep(clamped, indentRange.step)
    setCustomFirstLineIndent(String(stepped))
    setFirstLineLimitHint("")
    editor.chain().focus().setBlockFirstLineIndent(stepped).run()
  }

  const handleMenuMouseDown = (event: React.MouseEvent<HTMLElement>) => {
    event.preventDefault()
    event.stopPropagation()
  }

  const handleInputFocus = () => {
    const { from, to } = editor.state.selection
    if (from !== to) {
      editor.storage.selectionSnapshot = { from, to }
      editor.storage.useSelectionSnapshot = true
    }
    setFormattingInputActive(true, editor)
  }

  const handleInputBlur = () => {
    editor.storage.useSelectionSnapshot = false
    setTimeout(() => {
      const activeElement = document.activeElement as HTMLElement | null
      if (!activeElement?.closest?.("[data-formatting-input='true']")) {
        setFormattingInputActive(false, editor)
      }
    }, 0)
  }

  const applyCustomFontSize = (rawValue: string) => {
    if (!rawValue.trim()) return
    const parsed = Number(rawValue)
    if (!Number.isFinite(parsed)) return
    const clamped = clampNumber(parsed, fontSizeRange.min, fontSizeRange.max)
    const stepped = roundToStep(clamped, fontSizeRange.step)
    const storage = editor.storage as { selectionSnapshot?: { from: number; to: number } }
    const snapshot = storage?.selectionSnapshot
    const chain = editor.chain().focus()
    if (snapshot && snapshot.from !== snapshot.to) {
      chain.setTextSelection(snapshot)
    }
    chain.setFontSize(stepped).run()
  }

  return (
    <DropdownMenu>
      <Tooltip>
        <TooltipTrigger asChild>
          <DropdownMenuTrigger asChild>
            <Toggle
              variant={variant}
              size={size}
              pressed={activeIndent > 0 || activeIndentRight > 0 || activeSpacing > 0 || activeFirstLineIndent > 0 || activeLineSpacing > 0}
              aria-label="Indent and spacing"
              onMouseDown={(e) => {
                e.preventDefault()
                e.stopPropagation()
              }}
            >
              <SlidersHorizontal className="h-4 w-4" />
            </Toggle>
          </DropdownMenuTrigger>
        </TooltipTrigger>
        <TooltipContent>
          <p>Indent & spacing</p>
        </TooltipContent>
      </Tooltip>
      <DropdownMenuContent align="start" onCloseAutoFocus={(e) => e.preventDefault()}>
        <DropdownMenuSub>
          <DropdownMenuSubTrigger onMouseDown={handleMenuMouseDown}>Paragraph spacing</DropdownMenuSubTrigger>
          <DropdownMenuSubContent>
            {spacingOptions.map((option) => (
              <DropdownMenuItem
                key={option.value}
                onMouseDown={handleMenuMouseDown}
                onSelect={(e) => {
                  e.preventDefault()
                  setCustomSpacingActive(false)
                  editor.chain().focus().setBlockSpacing(option.value).run()
                }}
                className={cn(activeSpacing === option.value && !customSpacingActive && "bg-accent")}
              >
                {option.label}
              </DropdownMenuItem>
            ))}
            <DropdownMenuSeparator />
            <div className="px-2 py-2">
              <Label className="text-xs text-muted-foreground">Exact (px)</Label>
              <Input
                type="number"
                min={spacingRange.min}
                max={spacingRange.max}
                step={spacingRange.step}
                value={customSpacing}
                data-formatting-input="true"
                onFocus={handleInputFocus}
                onChange={(e) => {
                  const nextValue = sanitizeNumericInput(e.target.value)
                  setCustomSpacing(nextValue)
                  setLimitHint(nextValue, spacingRange.min, spacingRange.max, setSpacingLimitHint, false, "px")
                }}
                onBlur={(e) => {
                  applyCustomSpacing(e.target.value)
                  handleInputBlur()
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault()
                    e.stopPropagation()
                    applyCustomSpacing((e.target as HTMLInputElement).value)
                  }
                }}
                className="mt-1"
                inputMode="numeric"
              />
              {spacingLimitHint && (
                <p className="mt-1 text-[10px] text-muted-foreground">{spacingLimitHint}</p>
              )}
            </div>
          </DropdownMenuSubContent>
        </DropdownMenuSub>
        <DropdownMenuSub>
          <DropdownMenuSubTrigger onMouseDown={handleMenuMouseDown}>Line spacing</DropdownMenuSubTrigger>
          <DropdownMenuSubContent>
            {lineSpacingOptions.map((option) => (
              <DropdownMenuItem
                key={option.label}
                onMouseDown={handleMenuMouseDown}
                onSelect={(e) => {
                  e.preventDefault()
                  setCustomLineSpacingActive(false)
                  editor.chain().focus().setBlockLineSpacing(option.value).run()
                }}
                className={cn(activeLineSpacing === option.value && !customLineSpacingActive && "bg-accent")}
              >
                {option.label}
              </DropdownMenuItem>
            ))}
            <DropdownMenuSeparator />
            <div className="px-2 py-2">
              <Label className="text-xs text-muted-foreground">Exact (x)</Label>
              <Input
                type="number"
                min={lineSpacingRange.min}
                max={lineSpacingRange.max}
                step={lineSpacingRange.step}
                value={customLineSpacing}
                data-formatting-input="true"
                onFocus={handleInputFocus}
                onChange={(e) => {
                  const nextValue = sanitizeNumericInput(e.target.value, true)
                  setCustomLineSpacing(nextValue)
                  setLimitHint(nextValue, lineSpacingRange.min, lineSpacingRange.max, setLineSpacingLimitHint, true)
                }}
                onBlur={(e) => {
                  applyCustomLineSpacing(e.target.value)
                  handleInputBlur()
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault()
                    e.stopPropagation()
                    applyCustomLineSpacing((e.target as HTMLInputElement).value)
                  }
                }}
                className="mt-1"
                inputMode="decimal"
              />
              {lineSpacingLimitHint && (
                <p className="mt-1 text-[10px] text-muted-foreground">{lineSpacingLimitHint}</p>
              )}
            </div>
          </DropdownMenuSubContent>
        </DropdownMenuSub>
        <DropdownMenuSub>
          <DropdownMenuSubTrigger onMouseDown={handleMenuMouseDown}>Block indent</DropdownMenuSubTrigger>
          <DropdownMenuSubContent>
            <div className="px-2 py-1 text-xs font-medium text-muted-foreground">Left indent</div>
            {indentOptions.map((option) => (
              <DropdownMenuItem
                key={option.value}
                onMouseDown={handleMenuMouseDown}
                onSelect={(e) => {
                  e.preventDefault()
                  editor.chain().focus().setBlockIndent(option.value).run()
                }}
                className={cn(activeIndent === option.value && "bg-accent")}
              >
                {option.label}
              </DropdownMenuItem>
            ))}
            <DropdownMenuSeparator />
            <div className="px-2 py-2">
              <Label className="text-xs text-muted-foreground">Exact (px)</Label>
              <Input
                type="number"
                min={indentRange.min}
                max={indentRange.max}
                step={indentRange.step}
                value={customIndent}
                data-formatting-input="true"
                onFocus={handleInputFocus}
                onChange={(e) => {
                  const nextValue = sanitizeNumericInput(e.target.value)
                  setCustomIndent(nextValue)
                  setLimitHint(nextValue, indentRange.min, indentRange.max, setIndentLimitHint, false, "px")
                }}
                onBlur={(e) => {
                  applyCustomIndent(e.target.value)
                  handleInputBlur()
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault()
                    e.stopPropagation()
                    applyCustomIndent((e.target as HTMLInputElement).value)
                  }
                }}
                className="mt-1"
                inputMode="numeric"
              />
              {indentLimitHint && (
                <p className="mt-1 text-[10px] text-muted-foreground">{indentLimitHint}</p>
              )}
            </div>
            <DropdownMenuSeparator />
            <div className="px-2 py-1 text-xs font-medium text-muted-foreground">Right indent</div>
            {indentOptions.map((option) => (
              <DropdownMenuItem
                key={`right-${option.value}`}
                onMouseDown={handleMenuMouseDown}
                onSelect={(e) => {
                  e.preventDefault()
                  editor.chain().focus().setBlockIndentRight(option.value).run()
                }}
                className={cn(activeIndentRight === option.value && "bg-accent")}
              >
                {option.label}
              </DropdownMenuItem>
            ))}
            <DropdownMenuSeparator />
            <div className="px-2 py-2">
              <Label className="text-xs text-muted-foreground">Exact (px)</Label>
              <Input
                type="number"
                min={indentRange.min}
                max={indentRange.max}
                step={indentRange.step}
                value={customIndentRight}
                data-formatting-input="true"
                onFocus={handleInputFocus}
                onChange={(e) => {
                  const nextValue = sanitizeNumericInput(e.target.value)
                  setCustomIndentRight(nextValue)
                  setLimitHint(nextValue, indentRange.min, indentRange.max, setIndentRightLimitHint, false, "px")
                }}
                onBlur={(e) => {
                  applyCustomIndentRight(e.target.value)
                  handleInputBlur()
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault()
                    e.stopPropagation()
                    applyCustomIndentRight((e.target as HTMLInputElement).value)
                  }
                }}
                className="mt-1"
                inputMode="numeric"
              />
              {indentRightLimitHint && (
                <p className="mt-1 text-[10px] text-muted-foreground">{indentRightLimitHint}</p>
              )}
            </div>
          </DropdownMenuSubContent>
        </DropdownMenuSub>
        <DropdownMenuSub>
          <DropdownMenuSubTrigger onMouseDown={handleMenuMouseDown}>First line indent</DropdownMenuSubTrigger>
          <DropdownMenuSubContent>
            {firstLineIndentOptions.map((option) => (
              <DropdownMenuItem
                key={option.value}
                onMouseDown={handleMenuMouseDown}
                onSelect={(e) => {
                  e.preventDefault()
                  editor.chain().focus().setBlockFirstLineIndent(option.value).run()
                }}
                className={cn(activeFirstLineIndent === option.value && "bg-accent")}
              >
                {option.label}
              </DropdownMenuItem>
            ))}
            <DropdownMenuSeparator />
            <div className="px-2 py-2">
              <Label className="text-xs text-muted-foreground">Exact (px)</Label>
              <Input
                type="number"
                min={indentRange.min}
                max={indentRange.max}
                step={indentRange.step}
                value={customFirstLineIndent}
                data-formatting-input="true"
                onFocus={handleInputFocus}
                onChange={(e) => {
                  const nextValue = sanitizeNumericInput(e.target.value)
                  setCustomFirstLineIndent(nextValue)
                  setLimitHint(nextValue, indentRange.min, indentRange.max, setFirstLineLimitHint, false, "px")
                }}
                onBlur={(e) => {
                  applyCustomFirstLineIndent(e.target.value)
                  handleInputBlur()
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault()
                    e.stopPropagation()
                    applyCustomFirstLineIndent((e.target as HTMLInputElement).value)
                  }
                }}
                className="mt-1"
                inputMode="numeric"
              />
              {firstLineLimitHint && (
                <p className="mt-1 text-[10px] text-muted-foreground">{firstLineLimitHint}</p>
              )}
            </div>
          </DropdownMenuSubContent>
        </DropdownMenuSub>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

export function FontSizeMenu({ editor, variant = "default", size = "sm" }: FormattingButtonProps) {
  const fontSizeRange = { min: 8, max: 72, step: 1 }
  const activeSize = getUniformFontSize(editor)
  const [customFontSize, setCustomFontSize] = React.useState(activeSize ? String(activeSize) : "")
  const [fontSizeLimitHint, setFontSizeLimitHint] = React.useState("")

  React.useEffect(() => {
    if (activeSize) {
      setCustomFontSize(String(activeSize))
    }
  }, [activeSize])

  const clampNumber = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value))
  const clampInputValue = (rawValue: string) => {
    if (!rawValue.trim()) return ""
    const parsed = Number.parseInt(rawValue, 10)
    if (!Number.isFinite(parsed)) return ""
    const clamped = clampNumber(parsed, fontSizeRange.min, fontSizeRange.max)
    return String(Math.round(clamped))
  }

  const applyCustomFontSize = (rawValue: string, options?: { focus?: boolean }) => {
    if (!rawValue.trim()) return
    const parsed = Number(rawValue)
    if (!Number.isFinite(parsed)) return
    const clamped = clampNumber(parsed, fontSizeRange.min, fontSizeRange.max)
    setCustomFontSize(String(Math.round(clamped)))
    setFontSizeLimitHint("")
    const storage = editor.storage as { selectionSnapshot?: { from: number; to: number } }
    const snapshot = storage?.selectionSnapshot
    const chain = options?.focus === false ? editor.chain() : editor.chain().focus()
    if (snapshot && snapshot.from !== snapshot.to) {
      chain.setTextSelection(snapshot)
    }
    chain.setFontSize(clamped).run()
  }

  const applyFontSizeIfValid = (rawValue: string) => {
    if (!rawValue.trim()) return
    const parsed = Number(rawValue)
    if (!Number.isFinite(parsed)) return
    if (parsed < fontSizeRange.min || parsed > fontSizeRange.max) return
    applyCustomFontSize(rawValue, { focus: false })
  }

  const handleInputFocus = () => {
    const { from, to } = editor.state.selection
    if (from !== to) {
      editor.storage.selectionSnapshot = { from, to }
      editor.storage.useSelectionSnapshot = true
    }
    setFormattingInputActive(true, editor)
  }

  const handleInputBlur = () => {
    editor.storage.useSelectionSnapshot = false
    setTimeout(() => {
      const activeElement = document.activeElement as HTMLElement | null
      if (!activeElement?.closest?.("[data-formatting-input='true']")) {
        setFormattingInputActive(false, editor)
      }
    }, 0)
  }

  const handleLimitHint = (rawValue: string) => {
    const trimmed = rawValue.trim()
    if (!trimmed) {
      setFontSizeLimitHint("")
      return ""
    }
    const parsed = Number.parseInt(trimmed, 10)
    if (!Number.isFinite(parsed)) {
      setFontSizeLimitHint("")
      return ""
    }
    if (parsed < fontSizeRange.min) {
      setFontSizeLimitHint(`Min ${fontSizeRange.min}pt`)
    } else if (parsed > fontSizeRange.max) {
      setFontSizeLimitHint(`Max ${fontSizeRange.max}pt`)
    } else {
      setFontSizeLimitHint("")
    }
    let cleaned = rawValue.replace(/[^0-9]/g, "")
    let digitsCount = cleaned.length
    if (digitsCount <= 4) return cleaned

    const chars = cleaned.split("")
    for (let i = chars.length - 1; i >= 0 && digitsCount > 4; i -= 1) {
      if (/\d/.test(chars[i])) {
        chars.splice(i, 1)
        digitsCount -= 1
      }
    }
    return chars.join("")
  }

  return (
    <DropdownMenu>
      <Tooltip>
        <TooltipTrigger asChild>
          <DropdownMenuTrigger asChild>
            <Toggle
              variant={variant}
              size={size}
              pressed={false}
              aria-label="Font size"
              onMouseDown={(e) => {
                e.preventDefault()
                e.stopPropagation()
              }}
            >
              <Type className="h-4 w-4" />
            </Toggle>
          </DropdownMenuTrigger>
        </TooltipTrigger>
        <TooltipContent>
          <p>Font size</p>
        </TooltipContent>
      </Tooltip>
      <DropdownMenuContent align="start" onCloseAutoFocus={(e) => e.preventDefault()}>
        <div className="px-2 py-2">
          <Label className="text-xs text-muted-foreground">Exact (pt)</Label>
          <Input
            type="number"
            min={fontSizeRange.min}
            max={fontSizeRange.max}
            step={fontSizeRange.step}
            value={customFontSize}
            data-formatting-input="true"
            onFocus={handleInputFocus}
            onChange={(e) => {
              const nextValue = handleLimitHint(e.target.value)
              setCustomFontSize(nextValue)
              applyFontSizeIfValid(nextValue)
            }}
            onBlur={(e) => {
              applyCustomFontSize(e.target.value, { focus: false })
              handleInputBlur()
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault()
                e.stopPropagation()
                applyCustomFontSize((e.target as HTMLInputElement).value, { focus: false })
              }
            }}
            className="mt-1"
            inputMode="numeric"
          />
          {fontSizeLimitHint && (
            <p className="mt-1 text-[10px] text-muted-foreground">{fontSizeLimitHint}</p>
          )}
        </div>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

export function MoreFormattingMenu({ editor, variant = "default", size = "sm" }: FormattingButtonProps) {
  return (
    <DropdownMenu>
      <Tooltip>
        <TooltipTrigger asChild>
          <DropdownMenuTrigger asChild>
            <Toggle
              variant={variant}
              size={size}
              pressed={false}
              aria-label="More formatting"
              onMouseDown={(e) => {
                e.preventDefault()
                e.stopPropagation()
              }}
            >
              <MoreHorizontal className="h-4 w-4" />
            </Toggle>
          </DropdownMenuTrigger>
        </TooltipTrigger>
        <TooltipContent>
          <p>More formatting</p>
        </TooltipContent>
      </Tooltip>
      <DropdownMenuContent align="start" onCloseAutoFocus={(e) => e.preventDefault()}>
        <DropdownMenuItem
          onClick={(e) => {
            e.preventDefault()
            editor.chain().focus().toggleCode().run()
          }}
          className={cn(editor.isActive("code") && "bg-accent")}
        >
          <Code className="mr-2 h-4 w-4" />
          Inline Code
        </DropdownMenuItem>
        <DropdownMenuItem
          onClick={(e) => {
            e.preventDefault()
            editor.chain().focus().toggleCodeBlock().run()
          }}
          className={cn(editor.isActive("codeBlock") && "bg-accent")}
        >
          <Code2 className="mr-2 h-4 w-4" />
          Code Block
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
