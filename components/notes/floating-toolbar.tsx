"use client"

import * as React from "react"
import { useEditor } from "@tiptap/react"
import type { Editor } from "@tiptap/core"
import { Separator } from "@/components/ui/separator"
import { cn } from "@/lib/utils"
import {
  BoldButton,
  ItalicButton,
  UnderlineButton,
  StrikethroughButton,
  HeadingMenu,
  BulletListButton,
  OrderedListButton,
  TaskListButton,
  AlignmentMenu,
  IndentSpacingMenu,
  FontSizeMenu,
  MoreFormattingMenu,
  LinkButton,
} from "./formatting-controls"

interface FloatingToolbarProps {
  editor: Editor
  forcedPosition?: { top: number; left: number } | null
  forceVisible?: boolean
  onRequestClose?: () => void
  suppress?: boolean
}

export function FloatingToolbar({
  editor,
  forcedPosition,
  forceVisible = false,
  onRequestClose,
  suppress = false,
}: FloatingToolbarProps) {
  const [isVisible, setIsVisible] = React.useState(false)
  const [position, setPosition] = React.useState({ top: 0, left: 0 })
  const toolbarRef = React.useRef<HTMLDivElement>(null)
  const lastSelectionRef = React.useRef<{ from: number; to: number } | null>(null)
  const isInteractingRef = React.useRef(false)
  const [, forceRender] = React.useState(0)

  const updatePosition = React.useCallback(() => {
    if (forceVisible && forcedPosition) {
      setPosition(forcedPosition)
      setIsVisible(true)
      return
    }

    // Don't update position if user is interacting with toolbar
    if (isInteractingRef.current) {
      return
    }

    const { state } = editor
    const { selection } = state

    // Check if selection actually changed
    const currentSelection = { from: selection.from, to: selection.to }
    if (
      lastSelectionRef.current &&
      lastSelectionRef.current.from === currentSelection.from &&
      lastSelectionRef.current.to === currentSelection.to
    ) {
      return // Selection hasn't changed, don't update position
    }
    lastSelectionRef.current = currentSelection

    // Don't show toolbar if selection is empty (collapsed cursor)
    if (selection.empty) {
      setIsVisible(false)
      return
    }

    // Get the coordinates of the selection
    const { from, to } = selection

    try {
      const start = state.doc.resolve(from)
      const end = state.doc.resolve(to)

      // Get the DOM range for the selection
      const domSelection = window.getSelection()
      if (!domSelection || domSelection.rangeCount === 0) {
        setIsVisible(false)
        return
      }

      const range = domSelection.getRangeAt(0)
      const rect = range.getBoundingClientRect()

      // Calculate position above the selection
      const toolbarHeight = toolbarRef.current?.offsetHeight || 40
      const top = rect.top - toolbarHeight - 8 // 8px gap
      const left = rect.left + rect.width / 2

      setPosition({
        top: Math.max(8, top), // Ensure toolbar doesn't go above viewport
        left: left,
      })
      setIsVisible(true)
    } catch (error) {
      // If there's any error calculating position, hide toolbar
      setIsVisible(false)
    }
  }, [editor, forceVisible, forcedPosition])

  React.useEffect(() => {
    if (forceVisible && forcedPosition) {
      setPosition(forcedPosition)
      setIsVisible(true)
      forceRender((prev) => prev + 1)
    }
  }, [forceVisible, forcedPosition])

  React.useEffect(() => {
    let updateTimeout: NodeJS.Timeout

    const handleSelectionUpdate = () => {
      forceRender((prev) => prev + 1)
      // Debounce position updates to avoid rapid repositioning
      clearTimeout(updateTimeout)
      updateTimeout = setTimeout(() => {
        updatePosition()
      }, 50)
    }

    const handleScroll = () => {
      if (isVisible && !isInteractingRef.current) {
        updatePosition()
      }
    }

    const handleResize = () => {
      if (isVisible && !isInteractingRef.current) {
        updatePosition()
      }
    }

    // Listen to editor selection changes
    editor.on("selectionUpdate", handleSelectionUpdate)

    // Listen to scroll and resize events to reposition toolbar
    window.addEventListener("scroll", handleScroll, true)
    window.addEventListener("resize", handleResize)

    // Initial check
    updatePosition()

    return () => {
      clearTimeout(updateTimeout)
      editor.off("selectionUpdate", handleSelectionUpdate)
      window.removeEventListener("scroll", handleScroll, true)
      window.removeEventListener("resize", handleResize)
    }
  }, [editor, updatePosition, isVisible])

  // Hide toolbar when clicking outside
  React.useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (
        toolbarRef.current &&
        !toolbarRef.current.contains(event.target as Node) &&
        !editor.isDestroyed
      ) {
        if (forceVisible) {
          onRequestClose?.()
          return
        }

        // Only hide if selection is empty
        if (editor.state.selection.empty) {
          setIsVisible(false)
        }
      }
    }

    if (isVisible || forceVisible) {
      document.addEventListener("mousedown", handleClickOutside)
      return () => {
        document.removeEventListener("mousedown", handleClickOutside)
      }
    }
  }, [isVisible, editor, forceVisible, onRequestClose])

  const shouldShow = forceVisible || isVisible

  const finalPosition = forceVisible && forcedPosition ? forcedPosition : position

  return (
    <div
      ref={toolbarRef}
      className={cn(
        "fixed z-50 flex items-center gap-1 rounded-md border bg-popover p-1 shadow-lg",
        "animate-in fade-in-0 zoom-in-95",
      )}
      style={{
        top: `${finalPosition.top}px`,
        left: `${finalPosition.left}px`,
        transform: "translateX(-50%)", // Center the toolbar horizontally
        display: suppress ? "none" : shouldShow ? "flex" : "none",
      }}
      onMouseDown={(e) => {
        // Mark that user is interacting with toolbar
        isInteractingRef.current = true

        const target = e.target as HTMLElement
        const allowsFocus = target.closest("input,textarea,select")

        if (!allowsFocus) {
          e.preventDefault()
        }
        e.stopPropagation()
      }}
      onMouseUp={() => {
        // Reset interaction flag after a short delay
        setTimeout(() => {
          isInteractingRef.current = false
        }, 100)
      }}
    >
      {/* Text Formatting */}
      <BoldButton editor={editor} />
      <ItalicButton editor={editor} />
      <UnderlineButton editor={editor} />
      <StrikethroughButton editor={editor} />

      <Separator orientation="vertical" className="h-6" />

      {/* Headings */}
      <HeadingMenu editor={editor} />
      <FontSizeMenu editor={editor} />

      <Separator orientation="vertical" className="h-6" />

      {/* Lists */}
      <OrderedListButton editor={editor} />
      <BulletListButton editor={editor} />
      <TaskListButton editor={editor} />

      <Separator orientation="vertical" className="h-6" />

      {/* Text Alignment */}
      <AlignmentMenu editor={editor} />
      <IndentSpacingMenu editor={editor} />

      <Separator orientation="vertical" className="h-6" />

      {/* More Formatting (Code, Code Block) */}
      <MoreFormattingMenu editor={editor} />

      <Separator orientation="vertical" className="h-6" />

      {/* Link */}
      <LinkButton editor={editor} />
    </div>
  )
}
