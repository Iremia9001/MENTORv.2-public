"use client"

import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { Star, Folder, Grid3x3, List, File, ArrowUp, ArrowDown, Filter, Search } from "lucide-react"
import { useMemo, useState, useEffect } from "react"
import { useRouter, useSearchParams } from "next/navigation"
import { NoteCard } from "@/components/notes/note-card"
import { FolderCard } from "@/components/dashboard/folder-card"
import { useToast } from "@/hooks/use-toast"
import { useNotes } from "@/contexts/notes-context"
import { useUser } from "@/contexts/user-context"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Note } from "@/types/note"
import { NOTE_CATEGORY_LABELS } from "@/lib/note-categories"
import {
  sanitizeSearchQuery,
  SEARCH_QUERY_MAX_LENGTH,
  normalizeForSearchMatch,
} from "@/lib/text-security"
import { Input } from "@/components/ui/input"
import { FolderBreadcrumb } from "@/components/dashboard/folder-breadcrumb"

export default function FavoritesPage() {
  const router = useRouter()
  const { toast } = useToast()
  const { notes, handleStar, handleArchive, handleUnarchive, handleDelete, handlePermanentDelete } =
    useNotes()
  const { profile } = useUser()
  const availableCategories = profile?.customCategories && profile.customCategories.length > 0
    ? profile.customCategories
    : NOTE_CATEGORY_LABELS
  const [viewMode, setViewMode] = useState<"grid" | "list">("grid")
  const [sortBy, setSortBy] = useState<"name" | "modified">("modified")
  const [sortOrder, setSortOrder] = useState<"asc" | "desc">("asc")
  const [searchQuery, setSearchQuery] = useState("")
  const [filterBy, setFilterBy] = useState<"all" | "type" | "modified" | "category">("all")
  const [filterType, setFilterType] = useState<string | null>(null)
  const [filterModified, setFilterModified] = useState<string | null>(null)
  const [filterCategories, setFilterCategories] = useState<string[]>([])
  const [filterCategoryMode, setFilterCategoryMode] = useState<"any" | "all">("any")
  const [categoryFilterOpen, setCategoryFilterOpen] = useState(false)
  const [currentFolderId, setCurrentFolderId] = useState<number | null>(null)
  const searchParams = useSearchParams()

  // Sync currentFolderId from URL
  useEffect(() => {
    if (!searchParams) return
    const folderIdParam = searchParams.get("folderId")
    if (folderIdParam === null) {
      setCurrentFolderId(null)
      return
    }
    const id = Number.parseInt(folderIdParam, 10)
    if (Number.isNaN(id)) return
    const folder = notes.find((n) => n.id === id && n.isFolder && !n.deleted)
    if (folder) setCurrentFolderId(id)
    else setCurrentFolderId(null)
  }, [searchParams, notes])

  // Restore sort options from localStorage (client-only)
  useEffect(() => {
    if (typeof window === "undefined") return
    const savedBy = localStorage.getItem("favorites_sortBy")
    const savedOrder = localStorage.getItem("favorites_sortOrder")
    if (savedBy === "name" || savedBy === "modified") setSortBy(savedBy)
    if (savedOrder === "asc" || savedOrder === "desc") setSortOrder(savedOrder)
  }, [])

  const favoriteItems = useMemo(() => {
    // Top-level favorites view: show ALL starred items regardless of physical folder depth
    if (currentFolderId === null) {
      return notes.filter((note) => note.starred && !note.deleted && !note.archived)
    }
    // Inside a favorited folder view: act like a normal folder, show all non-deleted, non-archived contents
    return notes.filter(
      (note) => !note.deleted && !note.archived && note.parentFolderId === currentFolderId
    )
  }, [notes, currentFolderId])

  const sanitizedSearch = useMemo(
    () => sanitizeSearchQuery(searchQuery).slice(0, SEARCH_QUERY_MAX_LENGTH),
    [searchQuery],
  )

  const filteredItems = useMemo(() => {
    return favoriteItems.filter((item) => {
      if (sanitizedSearch) {
        const titleNorm = normalizeForSearchMatch(item.title ?? "")
        if (!titleNorm.includes(normalizeForSearchMatch(sanitizedSearch))) return false
      }
      if (filterBy === "type" && filterType) {
        if (filterType === "all") return true
        if (filterType === "folders") return item.isFolder === true
        if (filterType === "notes") return !item.isFolder
        if (filterType === "favorites") return item.starred === true
        return true
      }
      if (filterBy === "modified" && filterModified) {
        const noteDate = new Date(item.timestamp)
        const now = new Date()
        const diffMs = now.getTime() - noteDate.getTime()
        const diffDays = Math.floor(diffMs / (1000 * 60 * 60 * 24))
        switch (filterModified) {
          case "today":
            return diffDays === 0
          case "yesterday":
            return diffDays === 1
          case "this-week":
            return diffDays <= 7
          case "this-month":
            return diffDays <= 30
          case "older":
            return diffDays > 30
          default:
            return true
        }
      }
      if (filterBy === "category" && filterCategories.length > 0) {
        const categories =
          item.categories && item.categories.length > 0
            ? item.categories
            : item.category
              ? [item.category]
              : []
        return filterCategoryMode === "all"
          ? filterCategories.every((selected) => categories.includes(selected))
          : filterCategories.some((selected) => categories.includes(selected))
      }
      return true
    })
  }, [
    favoriteItems,
    sanitizedSearch,
    filterBy,
    filterType,
    filterModified,
    filterCategories,
    filterCategoryMode,
  ])

  const sortedItems = useMemo(() => {
    return [...filteredItems].sort((a, b) => {
      let comparison = 0
      switch (sortBy) {
        case "name":
          comparison = a.title.localeCompare(b.title)
          break
        case "modified":
          comparison = new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime()
          break
        default:
          comparison = 0
      }
      return sortOrder === "asc" ? comparison : -comparison
    })
  }, [filteredItems, sortBy, sortOrder])

  // Separate starred vs unstarred for the divider view
  const starredItems = useMemo(() => sortedItems.filter((item) => item.starred), [sortedItems])
  const regularItems = useMemo(() => sortedItems.filter((item) => !item.starred), [sortedItems])

  // Backwards compatible variables for the rest of the file
  const favoriteFolders = sortedItems.filter((item) => item.isFolder)
  const favoriteNotes = sortedItems.filter((item) => !item.isFolder)

  const handleUnarchiveWithToast = (noteId: number) => {
    handleUnarchive(noteId)
    toast({
      title: "Unarchived",
      description: "The item has been unarchived.",
    })
  }

  const handleDeleteWithToast = (noteId: number) => {
    const target = notes.find((note) => note.id === noteId)
    if (target?.starred) {
      toast({
        title: "Cannot delete favorites",
        description: "Remove from favorites before deleting.",
        variant: "destructive",
      })
      return
    }
    if (profile?.trashDeletionMode === "immediate") {
      handlePermanentDelete(noteId)
      toast({
        title: "Deleted permanently",
        description: "1 item deleted permanently.",
      })
      return
    }
    handleDelete(noteId)
    toast({
      title: "Moved to Trash",
      description: "1 item moved to trash.",
    })
  }

  const handleFolderClick = (folderId: number) => {
    setCurrentFolderId(folderId)
    router.replace(`/favorites?folderId=${folderId}`)
  }

  const folderPath = useMemo(() => {
    const path: Note[] = []
    let currentId = currentFolderId
    while (currentId !== null) {
      const folder = notes.find((n) => n.id === currentId && n.isFolder)
      if (folder) {
        path.unshift(folder)
        currentId = folder.parentFolderId ?? null
      } else break
    }
    return path
  }, [currentFolderId, notes])

  const handleNoteClick = (note: Note) => {
    if (note.isFolder) {
      router.push(`/favorites?folderId=${note.id}`)
      return
    }
    const parentFolderId = note.parentFolderId
    const fromArchive = note.archived ? "&fromArchive=1" : ""
    const fromFavorites = "&fromFavorites=1"
    if (parentFolderId != null) {
      router.push(
        `/create-notes?noteId=${note.id}&parentFolderId=${parentFolderId}${fromFavorites}${fromArchive}`,
      )
    } else {
      router.push(`/create-notes?noteId=${note.id}${fromFavorites}${fromArchive}`)
    }
  }

  const toggleSortOrder = () => {
    const next = sortOrder === "asc" ? "desc" : "asc"
    setSortOrder(next)
    if (typeof window !== "undefined") localStorage.setItem("favorites_sortOrder", next)
  }

  return (
    <div className="space-y-6 w-full overflow-x-hidden">
      <div className="flex flex-col gap-2">
        <div className="flex items-center gap-3">
          <Star className="h-6 w-6 text-muted-foreground" />
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight">Favorites</h1>
        </div>
        {folderPath.length > 0 && (
          <FolderBreadcrumb
            folderPath={folderPath}
            rootLabel="Favorites"
            rootIcon={<Star className="h-4 w-4" />}
            onRootClick={() => {
              setCurrentFolderId(null)
              router.replace("/favorites")
            }}
            onFolderClick={handleFolderClick}
          />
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
          <Select
            value={filterBy}
            onValueChange={(value) => {
              setFilterBy(value as "all" | "type" | "modified" | "category")
              if (value !== "type") setFilterType(null)
              if (value !== "modified") setFilterModified(null)
              if (value !== "category") setFilterCategories([])
            }}
          >
            <SelectTrigger className="min-w-fit w-auto h-8">
              <Filter className="h-3 w-3 mr-2" />
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All</SelectItem>
              <SelectItem value="type">Type</SelectItem>
              <SelectItem value="modified">Modified</SelectItem>
              <SelectItem value="category">Category</SelectItem>
            </SelectContent>
          </Select>

          {filterBy === "type" && (
            <Select value={filterType || ""} onValueChange={setFilterType}>
              <SelectTrigger className="min-w-fit w-auto h-8">
                <SelectValue placeholder="Select type" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All</SelectItem>
                <SelectItem value="folders">Folders</SelectItem>
                <SelectItem value="notes">Notes</SelectItem>
                <SelectItem value="favorites">Favorites</SelectItem>
              </SelectContent>
            </Select>
          )}

          {filterBy === "modified" && (
            <Select value={filterModified || ""} onValueChange={setFilterModified}>
              <SelectTrigger className="min-w-fit w-auto h-8">
                <SelectValue placeholder="Select time" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="today">Today</SelectItem>
                <SelectItem value="yesterday">Yesterday</SelectItem>
                <SelectItem value="this-week">This week</SelectItem>
                <SelectItem value="this-month">This month</SelectItem>
                <SelectItem value="older">Older</SelectItem>
              </SelectContent>
            </Select>
          )}

          {filterBy === "category" && (
            <div className="flex items-center gap-2">
              <DropdownMenu open={categoryFilterOpen} onOpenChange={setCategoryFilterOpen}>
                <DropdownMenuTrigger asChild>
                  <Button variant="outline" size="sm" className="h-8">
                    {filterCategories.length > 0
                      ? `Categories (${filterCategories.length})`
                      : "Select categories"}
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="start">
                  <DropdownMenuLabel>Categories</DropdownMenuLabel>
                  <DropdownMenuSeparator />
                  <div className="max-h-[200px] overflow-y-auto overflow-x-hidden">
                    {availableCategories.map((label: string) => (
                      <DropdownMenuCheckboxItem
                        key={label}
                        onSelect={(e) => e.preventDefault()}
                        checked={filterCategories.includes(label)}
                        onCheckedChange={(checked) => {
                          setFilterCategories((prev) =>
                            checked ? [...prev, label] : prev.filter((v) => v !== label),
                          )
                        }}
                      >
                        {label}
                      </DropdownMenuCheckboxItem>
                    ))}
                  </div>
                  <DropdownMenuSeparator />
                  <div className="flex items-center justify-between gap-2 px-2 py-1">
                    <Button
                      variant="outline"
                      size="sm"
                      className="h-7 border border-transparent hover:border-red-400 hover:bg-red-50 hover:text-red-700"
                      onClick={() => setFilterCategories([])}
                    >
                      Clear
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      className="h-7"
                      onClick={() => setCategoryFilterOpen(false)}
                    >
                      OK
                    </Button>
                  </div>
                </DropdownMenuContent>
              </DropdownMenu>
              <div className="flex items-center gap-1">
                <Button
                  variant={filterCategoryMode === "all" ? "default" : "outline"}
                  size="sm"
                  className="h-8"
                  onClick={() => setFilterCategoryMode("all")}
                >
                  AND
                </Button>
                <Button
                  variant={filterCategoryMode === "any" ? "default" : "outline"}
                  size="sm"
                  className="h-8"
                  onClick={() => setFilterCategoryMode("any")}
                >
                  OR
                </Button>
              </div>
            </div>
          )}
          <div className="flex items-center gap-2 flex-shrink-0 ml-auto">
            <Button variant="outline" size="sm" onClick={toggleSortOrder} className="h-8 gap-2">
              {sortOrder === "asc" ? <ArrowUp className="h-4 w-4" /> : <ArrowDown className="h-4 w-4" />}
              <span className="hidden sm:inline">Sort</span>
            </Button>
            <Select
              value={sortBy}
              onValueChange={(value) => {
                setSortBy(value as "name" | "modified")
                if (typeof window !== "undefined") localStorage.setItem("favorites_sortBy", value)
              }}
            >
              <SelectTrigger className="w-[120px] h-8">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="name">Name</SelectItem>
                <SelectItem value="modified">Modified</SelectItem>
              </SelectContent>
            </Select>
            <Button
              variant="outline"
              size="icon"
              onClick={() => setViewMode(viewMode === "grid" ? "list" : "grid")}
              className="h-8 w-8"
            >
              {viewMode === "grid" ? <List className="h-4 w-4" /> : <Grid3x3 className="h-4 w-4" />}
            </Button>
          </div>
        </div>
        {filterBy === "category" && filterCategories.length > 0 && (
          <div className="flex flex-wrap items-center gap-1">
            <span className="text-xs text-muted-foreground">
              Match {filterCategoryMode === "all" ? "all" : "any"}:
            </span>
            {filterCategories.map((category) => (
              <Badge key={category} variant="secondary" className="gap-1">
                <span>{category}</span>
                <button
                  type="button"
                  className="text-muted-foreground hover:text-foreground"
                  aria-label={`Remove ${category}`}
                  onClick={() =>
                    setFilterCategories((prev) => prev.filter((v) => v !== category))
                  }
                >
                  x
                </button>
              </Badge>
            ))}
          </div>
        )}
      </div>

      {sortedItems.length === 0 ? (
        <div className="text-center py-12 text-muted-foreground">
          <Star className="h-12 w-12 mx-auto mb-4 opacity-50" />
          <p>No favorites yet</p>
        </div>
      ) : (
        <>
          <div className="space-y-4">
            {/* Folders */}
            {(starredItems.filter((item) => item.isFolder).length > 0 ||
              regularItems.filter((item) => item.isFolder).length > 0) && (
                <div className="space-y-2 min-w-0">
                  {/* Favorite folders */}
                  {starredItems.filter((item) => item.isFolder).length > 0 && (
                    <div className="space-y-2">
                      <h2 className="text-sm font-semibold text-muted-foreground">Favorites</h2>
                      <div className="flex flex-wrap gap-4 min-w-0">
                        {starredItems
                          .filter((item) => item.isFolder)
                          .map((folder) => (
                            <FolderCard
                              key={folder.id}
                              folder={folder}
                              onStar={handleStar}
                              onRename={() => { }}
                              onDelete={handleDeleteWithToast}
                              onClick={() => handleNoteClick(folder)}
                            />
                          ))}
                      </div>
                    </div>
                  )}
                  {starredItems.filter((item) => item.isFolder).length > 0 &&
                    regularItems.filter((item) => item.isFolder).length > 0 && (
                      <hr className="border-border my-2" aria-hidden />
                    )}
                  {/* Regular folders */}
                  {regularItems.filter((item) => item.isFolder).length > 0 && (
                    <div className="space-y-2">
                      {currentFolderId !== null && (
                        <h2 className="text-sm font-semibold text-muted-foreground">Folders</h2>
                      )}
                      <div className="flex flex-wrap gap-4 min-w-0">
                        {regularItems
                          .filter((item) => item.isFolder)
                          .map((folder) => (
                            <FolderCard
                              key={folder.id}
                              folder={folder}
                              onStar={handleStar}
                              onRename={() => { }}
                              onDelete={handleDeleteWithToast}
                              onClick={() => handleNoteClick(folder)}
                            />
                          ))}
                      </div>
                    </div>
                  )}
                </div>
              )}

            {/* Notes */}
            {(starredItems.filter((item) => !item.isFolder).length > 0 ||
              regularItems.filter((item) => !item.isFolder).length > 0) && (
                <div className="space-y-2 min-w-0">
                  {/* Favorite notes */}
                  {starredItems.filter((item) => !item.isFolder).length > 0 && (
                    <div className="space-y-2">
                      <h2 className="text-sm font-semibold text-muted-foreground">Favorites</h2>
                      {viewMode === "grid" ? (
                        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-4 min-w-0 w-full">
                          {starredItems
                            .filter((item) => !item.isFolder)
                            .map((note) => (
                              <NoteCard
                                key={note.id}
                                note={note}
                                onStar={handleStar}
                                onArchive={handleArchive}
                                onUnarchive={note.archived ? handleUnarchiveWithToast : undefined}
                                onDelete={handleDeleteWithToast}
                                onClick={() => handleNoteClick(note)}
                              />
                            ))}
                        </div>
                      ) : (
                        <div className="space-y-2">
                          {starredItems
                            .filter((item) => !item.isFolder)
                            .map((note) => (
                              <div
                                key={note.id}
                                className="flex items-center gap-3 p-3 rounded-lg border hover:bg-accent/50 transition-colors cursor-pointer"
                                onClick={() => handleNoteClick(note)}
                              >
                                <File className="h-5 w-5 text-muted-foreground shrink-0" />
                                <div className="flex-1 min-w-0">
                                  <h3 className="font-medium text-sm truncate">{note.title}</h3>
                                  <p className="text-xs text-muted-foreground">{note.timestamp}</p>
                                </div>
                              </div>
                            ))}
                        </div>
                      )}
                    </div>
                  )}
                  {starredItems.filter((item) => !item.isFolder).length > 0 &&
                    regularItems.filter((item) => !item.isFolder).length > 0 && (
                      <hr className="border-border my-2" aria-hidden />
                    )}
                  {/* Regular notes */}
                  {regularItems.filter((item) => !item.isFolder).length > 0 && (
                    <div className="space-y-2">
                      {currentFolderId !== null && (
                        <h2 className="text-sm font-semibold text-muted-foreground">Notes</h2>
                      )}
                      {viewMode === "grid" ? (
                        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-4 min-w-0 w-full">
                          {regularItems
                            .filter((item) => !item.isFolder)
                            .map((note) => (
                              <NoteCard
                                key={note.id}
                                note={note}
                                onStar={handleStar}
                                onArchive={handleArchive}
                                onUnarchive={note.archived ? handleUnarchiveWithToast : undefined}
                                onDelete={handleDeleteWithToast}
                                onClick={() => handleNoteClick(note)}
                              />
                            ))}
                        </div>
                      ) : (
                        <div className="space-y-2">
                          {regularItems
                            .filter((item) => !item.isFolder)
                            .map((note) => (
                              <div
                                key={note.id}
                                className="flex items-center gap-3 p-3 rounded-lg border hover:bg-accent/50 transition-colors cursor-pointer"
                                onClick={() => handleNoteClick(note)}
                              >
                                <File className="h-5 w-5 text-muted-foreground shrink-0" />
                                <div className="flex-1 min-w-0">
                                  <h3 className="font-medium text-sm truncate">{note.title}</h3>
                                  <p className="text-xs text-muted-foreground">{note.timestamp}</p>
                                </div>
                              </div>
                            ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}
          </div>
        </>
      )}
    </div>
  )
}
