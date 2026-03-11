"use client"

import type React from "react"
import { useRef, useState } from "react"

import { Button } from "@/components/ui/button"
import { Folder, MoreVertical, Star, Pencil, Copy, Download } from "lucide-react"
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
import type { Note } from "@/types/note"
import { useUser } from "@/contexts/user-context"

interface FolderCardProps {
  folder: Note
  onStar: (id: number) => void
  onRename: (id: number) => void
  onDelete: (id: number) => void
  onPermanentDelete?: (id: number) => void
  onDuplicate?: (folder: Note) => void
  onExport?: (folder: Note, format: "txt" | "pdf") => void
  onClick: (event: React.MouseEvent<HTMLDivElement>) => void
  draggable?: boolean
  onDragStart?: (event: React.DragEvent<HTMLDivElement>) => void
  onDragEnd?: () => void
  onDragOver?: (event: React.DragEvent<HTMLDivElement>) => void
  onDrop?: (event: React.DragEvent<HTMLDivElement>) => void
  isSelected?: boolean
  hideMenu?: boolean
  disableContextMenu?: boolean
}

export function FolderCard({
  folder,
  onStar,
  onRename,
  onDelete,
  onPermanentDelete,
  onDuplicate,
  onExport,
  onClick,
  draggable,
  onDragStart,
  onDragEnd,
  onDragOver,
  onDrop,
  isSelected = false,
  hideMenu = false,
  disableContextMenu = false,
}: FolderCardProps) {
  const { profile } = useUser()
  const [isExportMenuOpen, setIsExportMenuOpen] = useState(false)
  const exportCloseTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  const isImmediateDeleteMode = profile?.trashDeletionMode === "immediate"
  const deleteLabel = isImmediateDeleteMode ? "Delete Folder" : "Move to Trash"
  const handleDeleteAction = () => {
    if (isImmediateDeleteMode && onPermanentDelete) {
      onPermanentDelete(folder.id)
      return
    }
    onDelete(folder.id)
  }

  const menuItems = [
    {
      key: "star",
      label: folder.starred ? "Unfavorite" : "Favorite",
      icon: <Star className={cn("mr-2 h-4 w-4", folder.starred && "fill-yellow-500 text-yellow-500")} />,
      onAction: () => onStar(folder.id),
    },
    {
      key: "rename",
      label: "Rename",
      icon: <Pencil className="mr-2 h-4 w-4" />,
      onAction: () => onRename(folder.id),
    },
    onDuplicate
      ? {
        key: "duplicate",
        label: "Duplicate",
        icon: <Copy className="mr-2 h-4 w-4" />,
        onAction: () => onDuplicate(folder),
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
        icon: <Download className="mr-2 h-4 w-4" />,
        onAction: () => onExport(folder, "txt"),
      },
      {
        key: "export-pdf",
        label: "PDF (.pdf)",
        icon: <Download className="mr-2 h-4 w-4" />,
        onAction: () => onExport(folder, "pdf"),
      },
    ]
    : []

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
            <Download className="mr-2 h-4 w-4" />
            Export Zip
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
            <Download className="mr-2 h-4 w-4" />
            Export Zip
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
    <div
      className={cn(
        "flex items-center gap-3 p-3 rounded-lg bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 shadow-sm hover:shadow-md hover:border-gray-300 dark:hover:border-gray-600 transition-all cursor-pointer group relative min-w-0 max-w-full",
        isSelected && "ring-2 ring-primary ring-offset-2 ring-offset-background",
      )}
      onClick={onClick}
      draggable={draggable}
      onDragStart={onDragStart}
      onDragEnd={onDragEnd}
      onDragOver={onDragOver}
      onDrop={onDrop}
    >
      <div className="flex items-center justify-center w-10 h-10 shrink-0">
        <Folder className="h-6 w-6 text-yellow-600 dark:text-yellow-400" />
      </div>
      <div className="flex-1 min-w-0">
        <h3 className="font-medium text-sm truncate">{folder.title}</h3>
      </div>
      {!hideMenu && (
        <DropdownMenu>
          <DropdownMenuTrigger asChild onClick={(e) => e.stopPropagation()}>
            <Button variant="ghost" size="icon" className="h-6 w-6 opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 data-[state=open]:opacity-100 focus:opacity-100 hover:opacity-100 transition-opacity shrink-0 z-10">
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
