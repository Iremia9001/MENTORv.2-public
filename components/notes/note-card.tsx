"use client"

import type React from "react"
import { useRef, useState } from "react"

import { Card, CardContent } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { File, FileText, Star, Archive, MoreVertical, Pencil, Copy } from "lucide-react"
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
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuSub,
  ContextMenuSubContent,
  ContextMenuSubTrigger,
  ContextMenuTrigger,
} from "@/components/ui/context-menu"
import { cn } from "@/lib/utils"
import { formatDate } from "@/lib/utils"
import type { Note } from "@/types/note"
import { NotePreview } from "./note-preview"
import { useUser } from "@/contexts/user-context"

interface NoteCardProps {
  note: Note
  onStar: (id: number) => void
  onArchive: (id: number) => void
  onUnarchive?: (id: number) => void
  onRename?: (id: number) => void
  onDelete: (id: number) => void
  onPermanentDelete?: (id: number) => void
  onDuplicate?: (note: Note) => void
  onExport?: (note: Note, format: "txt" | "pdf") => void
  onClick: (event: React.MouseEvent<HTMLDivElement>) => void
  draggable?: boolean
  onDragStart?: (event: React.DragEvent<HTMLDivElement>) => void
  onDragEnd?: () => void
  isSelected?: boolean
  hideMenu?: boolean
  isTrash?: boolean
  disableContextMenu?: boolean
}

export function NoteCard({
  note,
  onStar,
  onArchive,
  onUnarchive,
  onRename,
  onDelete,
  onPermanentDelete,
  onDuplicate,
  onExport,
  onClick,
  draggable,
  onDragStart,
  onDragEnd,
  isSelected = false,
  hideMenu = false,
  isTrash = false,
  disableContextMenu = false,
}: NoteCardProps) {
  const { profile } = useUser()
  const [isExportMenuOpen, setIsExportMenuOpen] = useState(false)
  const exportCloseTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const lastUpdated = note.updatedAt || note.timestamp
  const deletedAt = note.deletedAt
  const categories = note.categories && note.categories.length > 0
    ? note.categories
    : note.category
      ? [note.category]
      : []
  const categoryLabel = categories.join(", ")

  const menuItems = [
    {
      key: "star",
      label: note.starred ? "Unfavorite" : "Favorite",
      icon: <Star className={cn("mr-2 h-4 w-4", note.starred && "fill-yellow-500 text-yellow-500")} />,
      onAction: () => onStar(note.id),
    },
    {
      key: "archive",
      label: onUnarchive ? "Unarchive" : "Archive",
      icon: <Archive className="mr-2 h-4 w-4" />,
      onAction: () => (onUnarchive ? onUnarchive(note.id) : onArchive(note.id)),
    },
    onRename
      ? {
        key: "rename",
        label: "Rename",
        icon: <Pencil className="mr-2 h-4 w-4" />,
        onAction: () => onRename(note.id),
      }
      : null,
    onDuplicate
      ? {
        key: "duplicate",
        label: "Duplicate",
        icon: <Copy className="mr-2 h-4 w-4" />,
        onAction: () => onDuplicate(note),
      }
      : null,
  ].filter(Boolean) as Array<{
    key: string
    label: string
    icon: JSX.Element
    onAction: () => void
  }>

  const exportItems = onExport
    ? [
      {
        key: "export-txt",
        label: "Text (.txt)",
        icon: <FileText className="mr-2 h-4 w-4" />,
        onAction: () => onExport(note, "txt"),
      },
      {
        key: "export-pdf",
        label: "PDF (.pdf)",
        icon: <File className="mr-2 h-4 w-4" />,
        onAction: () => onExport(note, "pdf"),
      },
    ]
    : []

  const isImmediateDeleteMode = profile?.trashDeletionMode === "immediate"
  const deleteLabel = isImmediateDeleteMode ? "Delete Note" : "Move to Trash"
  const handleDeleteAction = () => {
    if (isImmediateDeleteMode && onPermanentDelete) {
      onPermanentDelete(note.id)
      return
    }
    onDelete(note.id)
  }

  const renderDropdownMenuItems = () => (
    <>
      {menuItems.map((item) => (
        <DropdownMenuItem
          key={item.key}
          onClick={(event) => {
            event.stopPropagation()
            item.onAction()
          }}
        >
          {item.icon}
          {item.label}
        </DropdownMenuItem>
      ))}
      {onExport && (
        <DropdownMenuSub>
          <DropdownMenuSubTrigger
            onSelect={(e) => e.preventDefault()}
            onPointerDown={(e) => {
              e.preventDefault()
              e.stopPropagation()
            }}
            onClick={(e) => {
              e.preventDefault()
              e.stopPropagation()
            }}
          >
            <File className="mr-2 h-4 w-4" />
            Export
          </DropdownMenuSubTrigger>
          <DropdownMenuSubContent
            onPointerDown={(e) => e.stopPropagation()}
            onContextMenu={(e) => {
              e.preventDefault()
              e.stopPropagation()
            }}
          >
            {exportItems.map((item) => (
              <DropdownMenuItem
                key={item.key}
                onClick={(event) => {
                  event.stopPropagation()
                  item.onAction()
                }}
              >
                {item.icon}
                {item.label}
              </DropdownMenuItem>
            ))}
          </DropdownMenuSubContent>
        </DropdownMenuSub>
      )}
      <DropdownMenuSeparator />
      <DropdownMenuItem
        className="text-destructive"
        onClick={(event) => {
          event.stopPropagation()
          handleDeleteAction()
        }}
      >
        {deleteLabel}
      </DropdownMenuItem>
    </>
  )

  const renderContextMenuItems = () => (
    <>
      {menuItems.map((item) => (
        <ContextMenuItem key={item.key} onSelect={item.onAction}>
          {item.icon}
          {item.label}
        </ContextMenuItem>
      ))}
      {onExport && (
        <ContextMenuSub open={isExportMenuOpen} onOpenChange={setIsExportMenuOpen}>
          <ContextMenuSubTrigger
            onSelect={(e) => {
              e.preventDefault()
            }}
            onPointerEnter={() => {
              if (exportCloseTimeoutRef.current) {
                clearTimeout(exportCloseTimeoutRef.current)
                exportCloseTimeoutRef.current = null
              }
              setIsExportMenuOpen(true)
            }}
            onPointerLeave={() => {
              exportCloseTimeoutRef.current = setTimeout(() => {
                setIsExportMenuOpen(false)
              }, 120)
            }}
            onFocus={() => {
              setIsExportMenuOpen(true)
            }}
            onPointerDown={(event) => {
              event.preventDefault()
              event.stopPropagation()
            }}
            onClick={(event) => {
              event.preventDefault()
              event.stopPropagation()
              setIsExportMenuOpen(true)
            }}
          >
            <File className="mr-2 h-4 w-4" />
            Export
          </ContextMenuSubTrigger>
          <ContextMenuSubContent
            onPointerEnter={() => {
              if (exportCloseTimeoutRef.current) {
                clearTimeout(exportCloseTimeoutRef.current)
                exportCloseTimeoutRef.current = null
              }
              setIsExportMenuOpen(true)
            }}
            onPointerLeave={() => {
              exportCloseTimeoutRef.current = setTimeout(() => {
                setIsExportMenuOpen(false)
              }, 120)
            }}
            onContextMenu={(event) => {
              event.preventDefault()
              event.stopPropagation()
            }}
            onContextMenuCapture={(event) => {
              event.preventDefault()
              event.stopPropagation()
            }}
          >
            {exportItems.map((item) => (
              <ContextMenuItem key={item.key} onSelect={item.onAction}>
                {item.icon}
                {item.label}
              </ContextMenuItem>
            ))}
          </ContextMenuSubContent>
        </ContextMenuSub>
      )}
      <ContextMenuSeparator />
      <ContextMenuItem className="text-destructive" onSelect={handleDeleteAction}>
        {deleteLabel}
      </ContextMenuItem>
    </>
  )

  const card = (
    <Card
      className={cn(
        "w-full min-w-0 max-w-full hover:bg-accent/50 transition-colors cursor-pointer group relative",
        isSelected && "ring-2 ring-primary ring-offset-2 ring-offset-background",
      )}
      onClick={onClick}
      draggable={draggable}
      onDragStart={onDragStart}
      onDragEnd={onDragEnd}
    >
      <CardContent className="p-4">
        <div
          className={cn(
            "mb-3 rounded-md h-32 sm:h-40 bg-gradient-to-br from-background to-muted border border-border/60 overflow-hidden relative",
            note.color || "bg-muted",
          )}
        >
          <div className="h-full w-full bg-card/95 p-2 sm:p-3 overflow-hidden relative">
            {note.content && note.content.trim().length > 0 ? (
              <div className="h-full w-full overflow-hidden relative">
                <NotePreview content={note.content} className="h-full" />
              </div>
            ) : (
              <p className="text-[10px] sm:text-[11px] text-muted-foreground italic h-full flex items-center">
                Start typing your notes to see a preview here.
              </p>
            )}
          </div>
        </div>
        <div className="space-y-1">
          <div className="flex items-start justify-between gap-2 min-w-0">
            <div className="flex items-center gap-1.5 min-w-0 flex-1">
              <h3
                className="font-medium text-sm flex-1 min-w-0 line-clamp-2 break-words"
              >
                {note.title}
              </h3>
            </div>
            {!hideMenu && (
              <DropdownMenu>
                <DropdownMenuTrigger asChild onClick={(e) => e.stopPropagation()}>
                  <Button variant="ghost" size="icon" className="h-6 w-6 opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 data-[state=open]:opacity-100 focus:opacity-100 hover:opacity-100 transition-opacity z-10 shrink-0">
                    <MoreVertical className="h-3 w-3 text-foreground" />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent
                  align="end"
                  onPointerDown={(e) => e.stopPropagation()}
                  onClick={(e) => e.stopPropagation()}
                  onContextMenu={(e) => {
                    e.preventDefault()
                    e.stopPropagation()
                  }}
                >
                  {renderDropdownMenuItems()}
                </DropdownMenuContent>
              </DropdownMenu>
            )}
          </div>
          <div className="flex items-center gap-1 text-xs text-muted-foreground">
            {note.starred && <Star className="h-3 w-3 fill-yellow-500 text-yellow-500" />}
            <span>
              {isTrash ? "Date Deleted:" : "Last Updated:"}{" "}
              {isTrash && deletedAt
                ? formatDate(new Date(deletedAt), { year: "numeric", month: "short", day: "numeric" })
                : formatDate(lastUpdated, { year: "numeric", month: "short", day: "numeric" })}
            </span>
          </div>
          {categories.length > 0 && (
            <div className="flex flex-wrap items-center gap-1 text-xs text-muted-foreground">
              {categories.slice(0, 2).map((category) => (
                <Badge key={category} variant="outline" className="text-[10px] px-1.5 py-0.5">
                  {category}
                </Badge>
              ))}
              {categories.length > 2 && (
                <Tooltip>
                  <TooltipTrigger asChild>
                    <Badge variant="outline" className="text-[10px] px-1.5 py-0.5">
                      +{categories.length - 2}
                    </Badge>
                  </TooltipTrigger>
                  <TooltipContent>
                    <p className="text-xs">{categoryLabel}</p>
                  </TooltipContent>
                </Tooltip>
              )}
            </div>
          )}
        </div>
      </CardContent>
    </Card>
  )

  if (disableContextMenu) {
    return card
  }

  return (
    <ContextMenu>
      <ContextMenuTrigger asChild>{card}</ContextMenuTrigger>
      <ContextMenuContent
        onPointerDown={(event) => {
          event.stopPropagation()
        }}
        onClick={(event) => {
          event.stopPropagation()
        }}
        onContextMenu={(event) => {
          event.preventDefault()
          event.stopPropagation()
        }}
        onContextMenuCapture={(event) => {
          event.preventDefault()
          event.stopPropagation()
        }}
      >
        {renderContextMenuItems()}
      </ContextMenuContent>
    </ContextMenu>
  )
}

