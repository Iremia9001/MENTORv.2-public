"use client"

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"
import { Folder, File, Home, ChevronRight } from "lucide-react"
import { FolderBreadcrumb } from "@/components/dashboard/folder-breadcrumb"
import { useEffect, useRef, useState } from "react"
import type { Note } from "@/types/note"
import type React from "react"
import { cn } from "@/lib/utils"

interface FileSelectDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  notes: Note[]
  onSelect: (note: Note) => void
  title: string
  description: string
  actionLabel?: string
}

export function FileSelectDialog({
  open,
  onOpenChange,
  notes,
  onSelect,
  title,
  description,
  actionLabel = "Generate",
}: FileSelectDialogProps) {
  const [currentFolderId, setCurrentFolderId] = useState<number | null>(null)
  const [selectedItem, setSelectedItem] = useState<Note | null>(null)
  const dialogContentRef = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    if (!open) {
      setSelectedItem(null)
      setCurrentFolderId(null)
    }
  }, [open])

  useEffect(() => {
    setSelectedItem(null)
  }, [currentFolderId])

  // Get current folder path for breadcrumbs
  const folderPath: Note[] = []
  let currentId = currentFolderId
  while (currentId !== null) {
    const folder = notes.find((n) => n.id === currentId && n.isFolder)
    if (folder) {
      folderPath.unshift(folder)
      currentId = folder.parentFolderId ?? null
    } else {
      break
    }
  }

  // Get items in current folder (only non-archived)
  const currentItems = notes.filter((note) => {
    if (note.archived) return false
    const parentMatch = note.parentFolderId === currentFolderId
    return parentMatch
  })

  // Separate folders and documents
  const folders = currentItems.filter((item) => item.isFolder)
  const documents = currentItems.filter((item) => !item.isFolder)

        const handleFolderClick = (folder: Note, event?: React.MouseEvent) => {
          // If double-click or if it's a folder selection context, allow selecting the folder
          if (event?.detail === 2 || event?.ctrlKey || event?.metaKey) {
            onSelect(folder)
            onOpenChange(false)
            setCurrentFolderId(null)
          } else {
            // Single click navigates into folder
            setCurrentFolderId(folder.id)
          }
        }

        const handleDocumentClick = (document: Note) => {
          onSelect(document)
          onOpenChange(false)
          setCurrentFolderId(null) // Reset folder navigation
        }

        const handleFolderSelect = (folder: Note) => {
          onSelect(folder)
          onOpenChange(false)
          setCurrentFolderId(null)
        }

  const handleBackToRoot = () => {
    setCurrentFolderId(null)
  }

  const handleConfirmSelection = () => {
    if (!selectedItem || selectedItem.isFolder) return
    onSelect(selectedItem)
    onOpenChange(false)
    setSelectedItem(null)
    setCurrentFolderId(null)
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        ref={dialogContentRef}
        tabIndex={-1}
        onOpenAutoFocus={(event) => {
          event.preventDefault()
          dialogContentRef.current?.focus()
        }}
        className="sm:max-w-[600px] max-h-[80vh] overflow-hidden flex flex-col"
      >
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>

        {/* Breadcrumbs */}
        <div className="min-w-0 border-b pb-2">
          <FolderBreadcrumb
            folderPath={folderPath}
            rootLabel="My Notes"
            rootIcon={<Home className="h-3 w-3" />}
            onRootClick={handleBackToRoot}
            onFolderClick={setCurrentFolderId}
            className="text-sm"
          />
        </div>

        {/* File List */}
        <div className="flex-1 overflow-y-auto space-y-1 min-h-0">
                {/* Folders */}
                {folders.length > 0 && (
                  <div className="space-y-1">
                    {folders.map((folder) => (
                      <div
                        key={folder.id}
                        className="flex items-center gap-3 p-3 rounded-lg hover:bg-accent/50 cursor-pointer transition-colors group"
                      >
                        <div
                          className="flex items-center gap-3 flex-1 min-w-0"
                          onClick={(e) => handleFolderClick(folder, e)}
                          onDoubleClick={(e) => {
                            e.stopPropagation()
                            handleFolderSelect(folder)
                          }}
                        >
                          <Folder className="h-5 w-5 text-yellow-600 dark:text-yellow-400 shrink-0" />
                          <div className="flex-1 min-w-0">
                            <div className="font-medium text-sm truncate">{folder.title}</div>
                            <div className="text-xs text-muted-foreground">Double-click or use Select button to choose folder</div>
                          </div>
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          <Button
                            variant="ghost"
                            size="sm"
                            className="h-7 px-2 opacity-0 group-hover:opacity-100 transition-opacity"
                            onClick={(e) => {
                              e.stopPropagation()
                              handleFolderSelect(folder)
                            }}
                            title="Select this folder"
                          >
                            Select
                          </Button>
                          <ChevronRight className="h-4 w-4 text-muted-foreground shrink-0" />
                        </div>
                      </div>
                    ))}
                  </div>
                )}

          {/* Documents */}
          {documents.length > 0 && (
            <div className="space-y-1">
              {documents.map((document) => (
                <div
                  key={document.id}
                  onClick={() => setSelectedItem(document)}
                  onDoubleClick={() => handleDocumentClick(document)}
                  className={cn(
                    "flex items-center gap-3 p-3 rounded-lg hover:bg-accent/50 cursor-pointer transition-colors",
                    selectedItem?.id === document.id && "bg-accent/60 border border-primary/30",
                  )}
                >
                  <File className="h-5 w-5 text-muted-foreground shrink-0" />
                  <div className="flex-1 min-w-0">
                    <div className="font-medium text-sm truncate">{document.title}</div>
                    <div className="text-xs text-muted-foreground">{document.timestamp}</div>
                  </div>
                </div>
              ))}
            </div>
          )}

          {currentItems.length === 0 && (
            <div className="text-center py-8 text-muted-foreground">
              <p className="text-sm">No items in this folder</p>
            </div>
          )}
        </div>

        <div className="border-t pt-3 flex items-center justify-between gap-3">
          <div className="text-xs text-muted-foreground truncate">
            {selectedItem && !selectedItem.isFolder
              ? `Selected: ${selectedItem.title}`
              : "Select a note to continue"}
          </div>
          <Button
            type="button"
            onClick={handleConfirmSelection}
            disabled={!selectedItem || selectedItem.isFolder}
          >
            {actionLabel}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  )
}
