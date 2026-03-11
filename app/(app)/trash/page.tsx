"use client"

import { Button } from "@/components/ui/button"
import { Trash2, FileText, Folder, Grid3x3, List, RotateCcw, X, AlertTriangle, Clock, ArrowUp, ArrowDown, Search } from "lucide-react"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { useState, useMemo, useEffect } from "react"
import type { Note } from "@/types/note"
import { NoteCard } from "@/components/notes/note-card"
import { FolderCard } from "@/components/dashboard/folder-card"
import { FolderBreadcrumb } from "@/components/dashboard/folder-breadcrumb"
import { useToast } from "@/hooks/use-toast"
import { useNotes } from "@/contexts/notes-context"
import { useUser } from "@/contexts/user-context"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { cn } from "@/lib/utils"
import {
  sanitizeSearchQuery,
  SEARCH_QUERY_MAX_LENGTH,
  normalizeForSearchMatch,
} from "@/lib/text-security"
import { Input } from "@/components/ui/input"
import { formatDate } from "@/lib/utils"
import { useRouter, useSearchParams } from "next/navigation"

export default function TrashPage() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const { toast } = useToast()
  const { notes, handleStar, handleRestore, handlePermanentDelete } = useNotes()
  const { profile } = useUser()
  const [searchQuery, setSearchQuery] = useState("")
  const [sortBy, setSortBy] = useState<"name" | "deleted">("deleted")
  const [sortOrder, setSortOrder] = useState<"asc" | "desc">("asc")
  const [viewMode, setViewMode] = useState<"grid" | "list">("grid")
  const [restoreDialogOpen, setRestoreDialogOpen] = useState(false)
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false)
  const [deleteAllDialogOpen, setDeleteAllDialogOpen] = useState(false)
  const [selectedNote, setSelectedNote] = useState<Note | null>(null)
  const [selectedIds, setSelectedIds] = useState<number[]>([])
  const [restoreMode, setRestoreMode] = useState<"single" | "selected" | "all" | null>(null)
  const [currentFolderId, setCurrentFolderId] = useState<number | null>(null)

  const trashAutoDeleteEnabled = profile?.trashAutoDeleteEnabled ?? true
  const trashAutoDeleteDays = profile?.trashAutoDeleteDays ?? 30

  // Sync currentFolderId from URL (e.g. /trash?folderId=123)
  useEffect(() => {
    const folderIdParam = searchParams.get("folderId")
    if (folderIdParam === null) {
      setCurrentFolderId(null)
      return
    }
    const id = Number.parseInt(folderIdParam, 10)
    if (Number.isNaN(id)) return
    const folder = notes.find((n) => n.id === id && n.isFolder && n.deleted)
    if (folder) setCurrentFolderId(id)
    else setCurrentFolderId(null)
  }, [searchParams, notes])

  // Restore sort options from localStorage (client-only)
  useEffect(() => {
    if (typeof window === "undefined") return
    const savedBy = localStorage.getItem("trash_sortBy")
    const savedOrder = localStorage.getItem("trash_sortOrder")
    if (savedBy === "name" || savedBy === "deleted") setSortBy(savedBy)
    if (savedOrder === "asc" || savedOrder === "desc") setSortOrder(savedOrder)
  }, [])

  // Get deleted items
  const deletedItems = useMemo(() => {
    return notes.filter((note) => note.deleted)
  }, [notes])

  const handleFolderClick = (folderId: number) => {
    setCurrentFolderId(folderId)
    router.replace(`/trash?folderId=${folderId}`)
  }

  // Get current folder path for breadcrumbs
  const folderPath = useMemo(() => {
    const path: Note[] = []
    let currentId = currentFolderId
    while (currentId !== null) {
      const folder = deletedItems.find((n) => n.id === currentId && n.isFolder)
      if (folder) {
        path.unshift(folder)
        currentId = folder.parentFolderId ?? null
      } else {
        break
      }
    }
    return path
  }, [currentFolderId, deletedItems])

  // Get items in current folder
  // - If viewing trash root (currentFolderId === null): show only deleted items
  // - If viewing inside a deleted folder (currentFolderId !== null): show ALL items (deleted or not) that are children of that folder
  const currentItems = useMemo(() => {
    if (currentFolderId === null) {
      // Trash root: only show deleted items
      return deletedItems
    } else {
      // Inside a deleted folder: show ALL items (deleted or not) that are children of this folder
      // This allows viewing notes that were inside the folder when it was deleted
      return notes.filter((note) => note.parentFolderId === currentFolderId)
    }
  }, [deletedItems, currentFolderId, notes])

  const sanitizedSearch = useMemo(
    () => sanitizeSearchQuery(searchQuery).slice(0, SEARCH_QUERY_MAX_LENGTH),
    [searchQuery],
  )

  const searchFilteredItems = useMemo(() => {
    if (!sanitizedSearch) return currentItems
    const q = normalizeForSearchMatch(sanitizedSearch)
    return currentItems.filter((item) =>
      normalizeForSearchMatch(item.title ?? "").includes(q),
    )
  }, [currentItems, sanitizedSearch])

  const toggleSortOrder = () => {
    const next = sortOrder === "asc" ? "desc" : "asc"
    setSortOrder(next)
    if (typeof window !== "undefined") localStorage.setItem("trash_sortOrder", next)
  }

  const sortedItems = useMemo(() => {
    const resolveDeletedTime = (item: Note) => {
      if (!item.deletedAt) return 0
      const parsed = new Date(item.deletedAt).getTime()
      return Number.isNaN(parsed) ? 0 : parsed
    }

    return [...searchFilteredItems].sort((a, b) => {
      let comparison = 0
      switch (sortBy) {
        case "name":
          comparison = a.title.localeCompare(b.title)
          break
        case "deleted":
          comparison = resolveDeletedTime(a) - resolveDeletedTime(b)
          break
        default:
          comparison = 0
      }
      return sortOrder === "asc" ? comparison : -comparison
    })
  }, [searchFilteredItems, sortBy, sortOrder])

  // Separate folders and notes from current items
  const deletedFolders = sortedItems.filter((item) => item.isFolder)
  const deletedNotes = sortedItems.filter((item) => !item.isFolder)

  const clearSelection = () => {
    setSelectedIds([])
  }

  // Helper function to restore a note, moving it to root if parent folder is deleted
  const restoreNoteWithParentCheck = async (itemId: number) => {
    const item = notes.find((n) => n.id === itemId)
    if (!item) return

    // Check if parent folder exists and is not deleted
    let newParentFolderId = item.parentFolderId
    if (item.parentFolderId !== null && item.parentFolderId !== undefined) {
      const parentFolder = notes.find((n) => n.id === item.parentFolderId)
      // If parent folder doesn't exist or is deleted, move item to root
      if (!parentFolder || parentFolder.deleted) {
        newParentFolderId = null
      }
    }

    // Restore the item (handles parent changes and name conflicts)
    handleRestore(itemId, { parentFolderId: newParentFolderId })
  }

  const handleRestoreWithToast = (noteId?: number) => {
    if (restoreMode === "single" && noteId !== undefined) {
      // Single-item restore
      void restoreNoteWithParentCheck(noteId)
      setSelectedIds((prev) => prev.filter((id) => id !== noteId))
      toast({
        title: "Restored",
        description: "The item has been restored.",
      })
    } else if (restoreMode === "selected" && selectedIds.length > 0) {
      // Bulk restore selected
      selectedIds.forEach((id) => {
        void restoreNoteWithParentCheck(id)
      })
      toast({
        title: "Items restored",
        description: `${selectedIds.length} item${selectedIds.length === 1 ? "" : "s"} restored.`,
      })
      clearSelection()
    } else if (restoreMode === "all") {
      // Restore all deleted items in current view (trash root or folder)
      const itemsToRestore = currentFolderId === null
        ? deletedItems
        : currentItems.filter((item) => item.deleted) // Only restore deleted items
      if (itemsToRestore.length > 0) {
        itemsToRestore.forEach((item) => {
          void restoreNoteWithParentCheck(item.id)
        })
        toast({
          title: "Items restored",
          description: `All ${itemsToRestore.length} item${itemsToRestore.length === 1 ? "" : "s"} restored.`,
        })
        clearSelection()
      }
    }

    setRestoreDialogOpen(false)
    setSelectedNote(null)
    setRestoreMode(null)
  }

  const handlePermanentDeleteWithToast = (noteId?: number) => {
    if (noteId !== undefined) {
      const target = notes.find((note) => note.id === noteId)
      if (target?.starred) {
        toast({
          title: "Cannot delete favorite",
          description: "Remove from favorites before deleting.",
          variant: "destructive",
        })
        return
      }
      // Single-item delete
      handlePermanentDelete(noteId)
      setSelectedIds((prev) => prev.filter((id) => id !== noteId))
      toast({
        title: "Permanently Deleted",
        description: "The item has been permanently deleted.",
      })
    } else if (selectedIds.length > 0) {
      const selectedItems = selectedIds
        .map((id) => notes.find((note) => note.id === id))
        .filter((note): note is Note => Boolean(note))
      const blocked = selectedItems.filter((item) => item.starred)
      const allowed = selectedItems.filter((item) => !item.starred)

      if (blocked.length > 0) {
        toast({
          title: "Cannot delete favorites",
          description: "Remove from favorites before deleting.",
          variant: "destructive",
        })
      }

      if (allowed.length > 0) {
        allowed.forEach((item) => {
          handlePermanentDelete(item.id)
        })
        toast({
          title: "Items deleted",
          description: `${allowed.length} item${allowed.length === 1 ? "" : "s"} permanently deleted.`,
        })
      }
      clearSelection()
    }

    setDeleteDialogOpen(false)
    setSelectedNote(null)
  }

  const handleItemClick = (item: Note, event: React.MouseEvent<HTMLDivElement>) => {
    event.stopPropagation()

    const isMultiSelectKey = event.ctrlKey || event.metaKey

    if (isMultiSelectKey) {
      setSelectedIds((prev) =>
        prev.includes(item.id) ? prev.filter((id) => id !== item.id) : [...prev, item.id],
      )
      return
    }

    // Regular click: navigate within trash context
    if (item.isFolder) {
      setCurrentFolderId(item.id)
      router.replace(`/trash?folderId=${item.id}`)
    } else {
      const parentFolderId = item.parentFolderId
      if (parentFolderId !== null && parentFolderId !== undefined) {
        router.push(`/create-notes?noteId=${item.id}&parentFolderId=${parentFolderId}&fromTrash=1`)
      } else {
        router.push(`/create-notes?noteId=${item.id}&fromTrash=1`)
      }
    }
  }

  const openRestoreDialog = (note: Note) => {
    setSelectedNote(note)
    setRestoreMode("single")
    setRestoreDialogOpen(true)
  }

  const openDeleteDialog = (note: Note) => {
    setSelectedNote(note)
    setDeleteDialogOpen(true)
  }

  // Calculate days until auto-deletion
  const getDaysUntilDeletion = (deletedAt?: string): number | null => {
    if (!trashAutoDeleteEnabled) return null
    if (!deletedAt) return null
    const deletedDate = new Date(deletedAt)
    const autoDeleteDate = new Date(deletedDate)
    autoDeleteDate.setDate(autoDeleteDate.getDate() + trashAutoDeleteDays)
    const today = new Date()
    const diffTime = autoDeleteDate.getTime() - today.getTime()
    const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24))
    return diffDays
  }

  // Format auto-deletion date
  const getAutoDeleteDate = (deletedAt?: string): string | null => {
    if (!trashAutoDeleteEnabled) return null
    if (!deletedAt) return null
    const deletedDate = new Date(deletedAt)
    const autoDeleteDate = new Date(deletedDate)
    autoDeleteDate.setDate(autoDeleteDate.getDate() + trashAutoDeleteDays)
    return autoDeleteDate.toLocaleDateString("en-US", {
      year: "numeric",
      month: "long",
      day: "numeric",
    })
  }

  const handleDeleteSelected = () => {
    if (selectedIds.length === 0) return
    setDeleteDialogOpen(true)
  }

  const handleDeleteAllConfirm = () => {
    const itemsToDelete = currentFolderId === null ? deletedItems : currentItems
    if (itemsToDelete.length === 0) return

    const blocked = itemsToDelete.filter((item) => item.starred)
    const allowed = itemsToDelete.filter((item) => !item.starred)

    if (blocked.length > 0) {
      toast({
        title: "Cannot delete favorites",
        description: "Remove from favorites before deleting.",
        variant: "destructive",
      })
    }

    if (allowed.length > 0) {
      allowed.forEach((item) => {
        handlePermanentDelete(item.id)
      })
      toast({
        title: "Items deleted",
        description: `All ${allowed.length} item${allowed.length === 1 ? "" : "s"} permanently deleted.`,
      })
    }

    clearSelection()
    setDeleteAllDialogOpen(false)
  }

  const handleDeleteAll = () => {
    const itemsToDelete = currentFolderId === null ? deletedItems : currentItems
    if (itemsToDelete.length === 0) return
    setDeleteAllDialogOpen(true)
  }

  const formatAutoDeleteDateShort = (deletedAt?: string): string | null => {
    if (!deletedAt) return null
    const deletedDate = new Date(deletedAt)
    const autoDeleteDate = new Date(deletedDate)
    autoDeleteDate.setDate(autoDeleteDate.getDate() + trashAutoDeleteDays)
    const month = String(autoDeleteDate.getMonth() + 1).padStart(2, "0")
    const day = String(autoDeleteDate.getDate()).padStart(2, "0")
    const year = autoDeleteDate.getFullYear()
    return `${month}-${day}-${year}`
  }

  const getAutoDeleteLabel = (deletedAt?: string): string | null => {
    if (!deletedAt) return null
    if (!trashAutoDeleteEnabled) return "Auto-delete is off"

    const deletedDate = new Date(deletedAt)
    const autoDeleteDate = new Date(deletedDate)
    autoDeleteDate.setDate(autoDeleteDate.getDate() + trashAutoDeleteDays)
    const diffMs = autoDeleteDate.getTime() - Date.now()
    const dateLabel = formatAutoDeleteDateShort(deletedAt)

    if (diffMs <= 0) {
      return "Expired - Will be deleted soon"
    }

    const minutes = Math.ceil(diffMs / (1000 * 60))
    if (minutes < 60) {
      return `${minutes} minute${minutes === 1 ? "" : "s"} until auto-deletion on ${dateLabel}`
    }

    const hours = Math.ceil(diffMs / (1000 * 60 * 60))
    if (hours < 24) {
      return `${hours} hour${hours === 1 ? "" : "s"} until auto-deletion on ${dateLabel}`
    }

    const days = Math.ceil(diffMs / (1000 * 60 * 60 * 24))
    return `${days} day${days === 1 ? "" : "s"} until auto-deletion on ${dateLabel}`
  }

  return (
    <div
      className="space-y-6 w-full overflow-x-hidden"
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          clearSelection()
        }
      }}
    >
      <div className="sticky top-14 z-10 bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/80 py-2">
        <div className="flex flex-col gap-2">
          <div className="flex items-center gap-3">
            <Trash2 className="h-6 w-6 text-muted-foreground shrink-0" />
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight">Trash</h1>
          </div>
          {folderPath.length > 0 && (
            <div className="min-w-0 flex-shrink-0">
              <FolderBreadcrumb
                folderPath={folderPath}
                rootLabel="Trash"
                rootIcon={<Trash2 className="h-4 w-4 group-hover:text-white" />}
                onRootClick={() => {
                  setCurrentFolderId(null)
                  router.replace("/trash")
                }}
                onFolderClick={handleFolderClick}
                rootButtonClassName="group"
              />
            </div>
          )}
          <div className="flex flex-wrap items-center gap-2 justify-between">
            <div className="relative min-w-[200px] max-w-[280px]">
              <Search className="absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                placeholder="Search notes and folders"
                value={searchQuery}
                onChange={(e) =>
                  setSearchQuery(sanitizeSearchQuery(e.target.value).slice(0, SEARCH_QUERY_MAX_LENGTH))
                }
                className="pl-8 h-8"
                maxLength={SEARCH_QUERY_MAX_LENGTH + 50}
                aria-label="Search notes and folders"
              />
            </div>
            <div className="flex items-center gap-2 flex-shrink-0 ml-auto">
              {currentItems.length > 0 && (
                <>
                  <Button
                    variant="default"
                    size="sm"
                    onClick={() => {
                      setSelectedNote(null)
                      setRestoreMode("all")
                      setRestoreDialogOpen(true)
                    }}
                    className="h-8"
                  >
                    Restore All
                  </Button>
                  <Button
                    variant="destructive"
                    size="sm"
                    onClick={handleDeleteAll}
                    className="h-8"
                  >
                    Delete All
                  </Button>
                </>
              )}
              <Button variant="outline" size="sm" onClick={toggleSortOrder} className="h-8 gap-2">
                {sortOrder === "asc" ? <ArrowUp className="h-4 w-4" /> : <ArrowDown className="h-4 w-4" />}
                <span className="hidden sm:inline">Sort</span>
              </Button>
              <Select
                value={sortBy}
                onValueChange={(value) => {
                  setSortBy(value as "name" | "deleted")
                  if (typeof window !== "undefined") localStorage.setItem("trash_sortBy", value)
                }}
              >
                <SelectTrigger className="w-[120px] h-8">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="name">Name</SelectItem>
                  <SelectItem value="deleted">Deleted</SelectItem>
                </SelectContent>
              </Select>
              <Button
                variant="outline"
                size="icon"
                onClick={() => setViewMode(viewMode === "grid" ? "list" : "grid")}
                className="h-8 w-8 cursor-pointer"
                title={viewMode === "grid" ? "Switch to list view" : "Switch to grid view"}
              >
                {viewMode === "grid" ? <List className="h-4 w-4" /> : <Grid3x3 className="h-4 w-4" />}
              </Button>
            </div>
          </div>
        </div>
        <Alert className="mt-3 border-amber-200 dark:border-amber-900 bg-amber-50 dark:bg-amber-950/20">
          <AlertTriangle className="h-4 w-4 text-amber-600 dark:text-amber-400" />
          <AlertTitle className="text-amber-900 dark:text-amber-100">Automatic Deletion Notice</AlertTitle>
          <AlertDescription className="text-amber-800 dark:text-amber-200">
            {trashAutoDeleteEnabled
              ? `Items in trash are automatically permanently deleted after ${trashAutoDeleteDays} day${trashAutoDeleteDays === 1 ? "" : "s"} from the deletion date.`
              : "Auto-delete is currently turned off. Items will remain in trash until you delete them."}
          </AlertDescription>
        </Alert>
      </div>

      {currentItems.length > 0 && (
        <div className="flex items-center justify-between gap-2 py-2 border-b text-sm">
          <span className="text-muted-foreground">
            {selectedIds.length} item{selectedIds.length === 1 ? "" : "s"} selected
          </span>
          {selectedIds.length > 0 && (
            <div className="flex items-center gap-2">
              <Button
                variant="default"
                size="sm"
                onClick={() => {
                  setSelectedNote(null)
                  setRestoreMode("selected")
                  setRestoreDialogOpen(true)
                }}
              >
                Restore Selected
              </Button>
              <Button
                variant="destructive"
                size="sm"
                onClick={handleDeleteSelected}
              >
                Delete Selected
              </Button>
            </div>
          )}
        </div>
      )}

      {currentItems.length === 0 && currentFolderId === null ? (
        <div className="text-center py-12 text-muted-foreground">
          <Trash2 className="h-12 w-12 mx-auto mb-4 opacity-50" />
          <p>Trash is empty</p>
        </div>
      ) : currentItems.length === 0 && currentFolderId !== null ? (
        <div className="text-center py-12 text-muted-foreground">
          <Folder className="h-12 w-12 mx-auto mb-4 opacity-50" />
          <p>This folder is empty</p>
        </div>
      ) : (
        <>
          {/* Folders */}
          {deletedFolders.length > 0 && (
            <div className="space-y-4">
              <h2 className="text-lg font-semibold">Folders</h2>
              {viewMode === "grid" ? (
                <div className="flex flex-wrap gap-4">
                  {deletedFolders.map((folder) => {
                    const autoDeleteLabel = getAutoDeleteLabel(folder.deletedAt)
                    return (
                      <div
                        key={folder.id}
                        className={cn(
                          "relative group pt-9 overflow-visible",
                          selectedIds.includes(folder.id) &&
                          "ring-2 ring-primary ring-offset-2 ring-offset-background rounded-lg",
                        )}
                        onClick={(event) => handleItemClick(folder, event)}
                      >
                        <FolderCard
                          folder={folder}
                          onStar={handleStar}
                          onRename={() => { }}
                          onDelete={() => openDeleteDialog(folder)}
                          onClick={(event) => handleItemClick(folder, event)}
                          hideMenu
                          disableContextMenu
                        />
                        {autoDeleteLabel && (
                          <div className="pointer-events-none absolute -top-6 left-2 z-50 flex items-center gap-2 opacity-0 group-hover:opacity-100 transition-opacity">
                            <div className="max-w-[min(420px,90vw)] rounded-full border border-border bg-background px-3 py-1 text-xs text-foreground shadow-sm inline-flex items-center gap-1">
                              <Clock className="h-3 w-3 shrink-0 text-muted-foreground" />
                              <span className="whitespace-nowrap text-left">{autoDeleteLabel}</span>
                            </div>
                          </div>
                        )}
                        <div className="absolute top-2 right-2 opacity-0 translate-y-1 scale-95 group-hover:opacity-100 group-hover:translate-y-0 group-hover:scale-100 transition-all duration-150">
                          <div className="flex gap-1 rounded-md border border-border bg-background/95 px-1 py-1 shadow-sm">
                            {folder.deleted && (
                              <Button
                                variant="ghost"
                                size="icon"
                                className="h-7 w-7"
                                onClick={(e) => {
                                  e.stopPropagation()
                                  openRestoreDialog(folder)
                                }}
                                title="Restore"
                              >
                                <RotateCcw className="h-3 w-3" />
                              </Button>
                            )}
                            <Button
                              variant="ghost"
                              size="icon"
                              className="h-7 w-7 text-destructive"
                              onClick={(e) => {
                                e.stopPropagation()
                                openDeleteDialog(folder)
                              }}
                              title="Permanently Delete"
                            >
                              <X className="h-3 w-3" />
                            </Button>
                          </div>
                        </div>
                      </div>
                    )
                  })}
                </div>
              ) : (
                <div className="space-y-2">
                  {deletedFolders.map((folder) => {
                    const autoDeleteLabel = getAutoDeleteLabel(folder.deletedAt)
                    return (
                      <div
                        key={folder.id}
                        className={cn(
                          "flex items-center gap-3 p-3 rounded-lg border hover:bg-accent/50 transition-colors cursor-pointer relative group overflow-visible pr-16",
                          selectedIds.includes(folder.id) &&
                          "ring-2 ring-primary ring-offset-2 ring-offset-background",
                        )}
                        onClick={(event) => handleItemClick(folder, event)}
                      >
                        <Folder className="h-5 w-5 text-yellow-600 dark:text-yellow-400 shrink-0" />
                        <div className="flex-1 min-w-0">
                          <h3 className="font-medium text-sm truncate">{folder.title}</h3>
                          <div className="flex flex-col gap-0.5">
                            <p className="text-xs text-muted-foreground">
                              {folder.deletedAt
                                ? `Date Deleted: ${new Date(folder.deletedAt).toLocaleDateString()}`
                                : `Date Deleted: ${folder.timestamp}`}
                            </p>
                          </div>
                        </div>
                        {autoDeleteLabel && (
                          <div className="pointer-events-none absolute -top-6 left-2 z-50 flex items-center gap-2 opacity-0 group-hover:opacity-100 transition-opacity">
                            <div className="max-w-[min(420px,90vw)] rounded-full border border-border bg-background px-3 py-1 text-xs text-foreground shadow-sm inline-flex items-center gap-1">
                              <Clock className="h-3 w-3 shrink-0 text-muted-foreground" />
                              <span className="whitespace-nowrap text-left">{autoDeleteLabel}</span>
                            </div>
                          </div>
                        )}
                        <div className="absolute top-2 right-2 opacity-0 translate-y-1 scale-95 group-hover:opacity-100 group-hover:translate-y-0 group-hover:scale-100 transition-all duration-150">
                          <div className="flex gap-1 rounded-md border border-border bg-background/95 px-1 py-1 shadow-sm">
                            {folder.deleted && (
                              <Button
                                variant="ghost"
                                size="icon"
                                className="h-8 w-8"
                                onClick={(e) => {
                                  e.stopPropagation()
                                  openRestoreDialog(folder)
                                }}
                                title="Restore"
                              >
                                <RotateCcw className="h-4 w-4" />
                              </Button>
                            )}
                            <Button
                              variant="ghost"
                              size="icon"
                              className="h-8 w-8 text-destructive"
                              onClick={(e) => {
                                e.stopPropagation()
                                openDeleteDialog(folder)
                              }}
                              title="Permanently Delete"
                            >
                              <X className="h-4 w-4" />
                            </Button>
                          </div>
                        </div>
                      </div>
                    )
                  })}
                </div>
              )}
            </div>
          )}

          {/* Notes */}
          {deletedNotes.length > 0 && (
            <div className="space-y-4">
              <h2 className="text-lg font-semibold">Notes</h2>
              {viewMode === "grid" ? (
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-4">
                  {deletedNotes.map((note) => {
                    const autoDeleteLabel = getAutoDeleteLabel(note.deletedAt)
                    return (
                      <div
                        key={note.id}
                        className={cn(
                          "relative group pt-9 overflow-visible",
                          selectedIds.includes(note.id) &&
                          "ring-2 ring-primary ring-offset-2 ring-offset-background rounded-lg",
                        )}
                        onClick={(event) => handleItemClick(note, event)}
                      >
                        <NoteCard
                          note={note}
                          onStar={handleStar}
                          onArchive={() => { }}
                          onUnarchive={undefined}
                          onDelete={() => openDeleteDialog(note)}
                          onClick={(event) => handleItemClick(note, event)}
                          hideMenu
                          isTrash
                          disableContextMenu
                        />
                        {autoDeleteLabel && (
                          <div className="pointer-events-none absolute -top-6 left-2 z-50 flex items-center gap-2 opacity-0 group-hover:opacity-100 transition-opacity">
                            <div className="max-w-[min(420px,90vw)] rounded-full border border-border bg-background px-3 py-1 text-xs text-foreground shadow-sm inline-flex items-center gap-1">
                              <Clock className="h-3 w-3 shrink-0 text-muted-foreground" />
                              <span className="whitespace-nowrap text-left">{autoDeleteLabel}</span>
                            </div>
                          </div>
                        )}
                        <div className="absolute top-2 right-2 opacity-0 translate-y-1 scale-95 group-hover:opacity-100 group-hover:translate-y-0 group-hover:scale-100 transition-all duration-150">
                          <div className="flex gap-1 rounded-md border border-border bg-background/95 px-1 py-1 shadow-sm">
                            {note.deleted && (
                              <Button
                                variant="ghost"
                                size="icon"
                                className="h-7 w-7"
                                onClick={(e) => {
                                  e.stopPropagation()
                                  openRestoreDialog(note)
                                }}
                                title="Restore"
                              >
                                <RotateCcw className="h-3 w-3" />
                              </Button>
                            )}
                            <Button
                              variant="ghost"
                              size="icon"
                              className="h-7 w-7 text-destructive"
                              onClick={(e) => {
                                e.stopPropagation()
                                openDeleteDialog(note)
                              }}
                              title="Permanently Delete"
                            >
                              <X className="h-3 w-3" />
                            </Button>
                          </div>
                        </div>
                      </div>
                    )
                  })}
                </div>
              ) : (
                <div className="space-y-2">
                  {deletedNotes.map((note) => {
                    const autoDeleteLabel = getAutoDeleteLabel(note.deletedAt)
                    return (
                      <div
                        key={note.id}
                        className={cn(
                          "flex items-center gap-3 p-3 rounded-lg border hover:bg-accent/50 transition-colors cursor-pointer relative group overflow-visible pr-16",
                          selectedIds.includes(note.id) &&
                          "ring-2 ring-primary ring-offset-2 ring-offset-background",
                        )}
                        onClick={(event) => handleItemClick(note, event)}
                      >
                        {note.isFolder ? (
                          <Folder className="h-5 w-5 text-yellow-600 dark:text-yellow-400 shrink-0" />
                        ) : (
                          <FileText className="h-5 w-5 text-muted-foreground shrink-0" />
                        )}
                        <div className="flex-1 min-w-0">
                          <h3 className="font-medium text-sm truncate">{note.title}</h3>
                          <div className="flex flex-col gap-0.5">
                            <p className="text-xs text-muted-foreground">
                              {note.deletedAt
                                ? `Date Deleted: ${formatDate(new Date(note.deletedAt))}`
                                : `Date Deleted: ${note.timestamp}`}
                            </p>
                          </div>
                        </div>
                        {autoDeleteLabel && (
                          <div className="pointer-events-none absolute -top-6 left-2 z-50 flex items-center gap-2 opacity-0 group-hover:opacity-100 transition-opacity">
                            <div className="max-w-[min(420px,90vw)] rounded-full border border-border bg-background px-3 py-1 text-xs text-foreground shadow-sm inline-flex items-center gap-1">
                              <Clock className="h-3 w-3 shrink-0 text-muted-foreground" />
                              <span className="whitespace-nowrap text-left">{autoDeleteLabel}</span>
                            </div>
                          </div>
                        )}
                        <div className="absolute top-2 right-2 opacity-0 translate-y-1 scale-95 group-hover:opacity-100 group-hover:translate-y-0 group-hover:scale-100 transition-all duration-150">
                          <div className="flex gap-1 rounded-md border border-border bg-background/95 px-1 py-1 shadow-sm">
                            {note.deleted && (
                              <Button
                                variant="ghost"
                                size="icon"
                                className="h-8 w-8"
                                onClick={(e) => {
                                  e.stopPropagation()
                                  openRestoreDialog(note)
                                }}
                                title="Restore"
                              >
                                <RotateCcw className="h-4 w-4" />
                              </Button>
                            )}
                            <Button
                              variant="ghost"
                              size="icon"
                              className="h-8 w-8 text-destructive"
                              onClick={(e) => {
                                e.stopPropagation()
                                openDeleteDialog(note)
                              }}
                              title="Permanently Delete"
                            >
                              <X className="h-4 w-4" />
                            </Button>
                          </div>
                        </div>
                      </div>
                    )
                  })}
                </div>
              )}
            </div>
          )}
        </>
      )}

      {/* Restore Dialog */}
      <Dialog open={restoreDialogOpen} onOpenChange={setRestoreDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Restore Item</DialogTitle>
            <DialogDescription>
              {restoreMode === "selected" && selectedIds.length > 0
                ? `Are you sure you want to restore ${selectedIds.length} selected item${selectedIds.length === 1 ? "" : "s"
                }? They will be moved back to your dashboard.`
                : restoreMode === "all"
                  ? `Are you sure you want to restore all ${currentFolderId === null
                    ? deletedItems.length
                    : currentItems.filter((item) => item.deleted).length
                  } deleted item${(currentFolderId === null
                    ? deletedItems.length
                    : currentItems.filter((item) => item.deleted).length) === 1 ? "" : "s"
                  }${currentFolderId === null ? " in trash" : " in this folder"}? They will be moved back to your dashboard.`
                  : `Are you sure you want to restore "${selectedNote?.title}"? It will be moved back to your dashboard.`}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setRestoreDialogOpen(false)}>
              Cancel
            </Button>
            <Button onClick={() => handleRestoreWithToast(selectedNote?.id)}>
              {restoreMode === "selected"
                ? "Restore Selected"
                : restoreMode === "all"
                  ? "Restore All"
                  : "Restore"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Permanent Delete Dialog */}
      <Dialog open={deleteDialogOpen} onOpenChange={setDeleteDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Permanently Delete</DialogTitle>
            <DialogDescription>
              {selectedIds.length > 0 && !selectedNote
                ? `Are you sure you want to permanently delete ${selectedIds.length} selected item${selectedIds.length === 1 ? "" : "s"
                }? This action cannot be undone.`
                : `Are you sure you want to permanently delete "${selectedNote?.title}"? This action cannot be undone.`}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeleteDialogOpen(false)}>
              Cancel
            </Button>
            <Button
              variant="destructive"
              onClick={() => handlePermanentDeleteWithToast(selectedNote?.id)}
            >
              {selectedIds.length > 0 && !selectedNote ? "Delete Selected" : "Delete Forever"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete All Confirmation Dialog */}
      <Dialog open={deleteAllDialogOpen} onOpenChange={setDeleteAllDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Empty Trash</DialogTitle>
            <DialogDescription>
              Are you sure you want to permanently delete all items in Trash? This action cannot be undone.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeleteAllDialogOpen(false)}>
              Cancel
            </Button>
            <Button variant="destructive" onClick={handleDeleteAllConfirm}>
              Delete All
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
