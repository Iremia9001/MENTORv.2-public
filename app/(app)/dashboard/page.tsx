"use client"

import type React from "react"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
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
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import {
  ChevronRight,
  ArrowUp,
  ArrowDown,
  Archive,
  Grid3x3,
  List,
  Filter,
  FileText,
  Home,
  Folder,
  File,
  Search,
  Pencil,
  Copy,
  Download,
  MoreVertical,
  Star,
  Trash2,
} from "lucide-react"
import { useState, useMemo, useEffect } from "react"
import { useRouter, useSearchParams } from "next/navigation"
import { getGreeting } from "@/lib/greeting"
import { cn, formatDate } from "@/lib/utils"
import { NOTE_CATEGORY_LABELS } from "@/lib/note-categories"
import {
  sanitizeSearchQuery,
  SEARCH_QUERY_MAX_LENGTH,
  normalizeForSearchMatch,
} from "@/lib/text-security"
import type { Note } from "@/types/note"
import { NoteCard } from "@/components/notes/note-card"
import { FolderCard } from "@/components/dashboard/folder-card"
import { FolderBreadcrumb } from "@/components/dashboard/folder-breadcrumb"
import { NewMenu } from "@/components/dashboard/new-menu"
import { AILearningCards } from "@/components/dashboard/ai-learning-cards"
import { useToast } from "@/hooks/use-toast"
import { useAuth } from "@/lib/auth/client"
import { useNotes } from "@/contexts/notes-context"
import { useUser } from "@/contexts/user-context"
import StudentIDUploadModal from "@/components/modals/student-id-upload-modal"
import { useSession } from "next-auth/react"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import { AlertCircle, X } from "lucide-react"
import JSZip from "jszip"
import {
  buildExportBodyFromContent,
  normalizeExportText,
  generatePdfDocument,
} from "@/lib/note-export"

export default function DashboardPage() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const { toast } = useToast()
  const { user } = useAuth()
  const { data: session } = useSession()
  const { profile, isVerified, refreshProfile } = useUser()
  const availableCategories = profile?.customCategories && profile.customCategories.length > 0
    ? profile.customCategories
    : NOTE_CATEGORY_LABELS
  const { notes, handleStar, handleArchive, handleDelete, handlePermanentDelete, setNotes, isLoading } = useNotes()
  const [currentFolderId, setCurrentFolderId] = useState<number | null>(null)
  const [showStudentIDModal, setShowStudentIDModal] = useState(false)
  const [hasCheckedStudentID, setHasCheckedStudentID] = useState(false)
  const [sortBy, setSortBy] = useState("modified")
  const [sortOrder, setSortOrder] = useState<"asc" | "desc">("asc")
  const [searchQuery, setSearchQuery] = useState("")
  const [filterBy, setFilterBy] = useState("all")
  const [filterType, setFilterType] = useState<string | null>(null)
  const [filterModified, setFilterModified] = useState<string | null>(null)
  const [filterCategories, setFilterCategories] = useState<string[]>([])
  const [filterCategoryMode, setFilterCategoryMode] = useState<"any" | "all">("any")
  const [categoryFilterOpen, setCategoryFilterOpen] = useState(false)
  const [viewMode, setViewMode] = useState<"grid" | "list">("grid")
  const [renameDialogOpen, setRenameDialogOpen] = useState(false)
  const [itemToRename, setItemToRename] = useState<Note | null>(null)
  const [newItemName, setNewItemName] = useState("")
  const [moveConflictDialogOpen, setMoveConflictDialogOpen] = useState(false)
  const [pendingMove, setPendingMove] = useState<{
    itemIds: number[]
    targetFolderId: number | null
    conflicts: Note[]
    source: "drag" | "cut"
  } | null>(null)
  const [isResolvingMoveConflict, setIsResolvingMoveConflict] = useState(false)
  const [draggedIds, setDraggedIds] = useState<number[] | null>(null)
  const [selectedIds, setSelectedIds] = useState<number[]>([])
  const [lastSelectedId, setLastSelectedId] = useState<number | null>(null)
  const [cutIds, setCutIds] = useState<number[] | null>(null)

  // Restore sort options from localStorage (client-only)
  useEffect(() => {
    if (typeof window === "undefined") return
    const savedBy = localStorage.getItem("dashboard_sortBy")
    const savedOrder = localStorage.getItem("dashboard_sortOrder")
    if (savedBy === "name" || savedBy === "modified" || savedBy === "type") setSortBy(savedBy)
    if (savedOrder === "asc" || savedOrder === "desc") setSortOrder(savedOrder)
  }, [])

  // Check if user has uploaded student ID using centralized profile
  useEffect(() => {
    if (!profile || hasCheckedStudentID) return

    // Check if user has dismissed the prompt
    const isDismissed = localStorage.getItem("mentor_dismissed_id_prompt") === "true"

    if (profile.studentIdStatus !== "uploaded" && !isDismissed) {
      setShowStudentIDModal(true)
    }
    setHasCheckedStudentID(true)
  }, [profile, hasCheckedStudentID])

  // Open folder from URL when landing from create-notes back button (e.g. /dashboard?folderId=123)
  useEffect(() => {
    const folderIdParam = searchParams.get("folderId")
    if (folderIdParam === null) return
    const id = Number.parseInt(folderIdParam, 10)
    if (Number.isNaN(id)) return
    const folder = notes.find((n) => n.id === id && n.isFolder && !n.deleted)
    if (folder) {
      setCurrentFolderId(id)
    }
  }, [searchParams, notes])

  const getCategoryLabel = (note: Note) => {
    const categories = note.categories && note.categories.length > 0
      ? note.categories
      : note.category
        ? [note.category]
        : []
    return categories.length > 0 ? categories.join(", ") : "Personal"
  }

  const renderCategoryBadges = (note: Note) => {
    const categories = note.categories && note.categories.length > 0
      ? note.categories
      : note.category
        ? [note.category]
        : []

    if (categories.length === 0) return null

    const visible = categories.slice(0, 2)
    const remaining = categories.length - visible.length

    return (
      <div className="mt-1 flex flex-wrap items-center gap-1">
        {visible.map((category) => (
          <Badge key={category} variant="secondary" className="text-[10px] px-1.5 py-0">
            {category}
          </Badge>
        ))}
        {remaining > 0 && (
          <Badge variant="secondary" className="text-[10px] px-1.5 py-0">
            +{remaining}
          </Badge>
        )}
      </div>
    )
  }

  const getExportParts = (note: Note) => {
    const plainText = buildExportBodyFromContent(note.content ?? "")
    return {
      title: normalizeExportText(note.title || "Untitled"),
      categories: normalizeExportText(getCategoryLabel(note)),
      body: normalizeExportText(plainText),
    }
  }

  const buildExportContent = (note: Note) => {
    const { title, categories, body } = getExportParts(note)
    return `${title}\n\nCategories: ${categories}\nDate: ${formatDate(new Date())}\n\n${body}`
  }

  const sanitizeFileName = (value: string) => {
    const trimmed = value.trim()
    const sanitized = trimmed.replace(/[<>:"/\\|?*\x00-\x1F]/g, "").replace(/\s+/g, " ")
    return sanitized.slice(0, 100).trim() || "Untitled"
  }

  const downloadBlob = (blob: Blob, fileName: string) => {
    const url = URL.createObjectURL(blob)
    const link = document.createElement("a")
    link.href = url
    link.download = fileName
    link.style.display = "none"
    document.body.appendChild(link)
    link.click()
    document.body.removeChild(link)
    URL.revokeObjectURL(url)
  }



  const sanitizedSearch = useMemo(
    () => sanitizeSearchQuery(searchQuery).slice(0, SEARCH_QUERY_MAX_LENGTH),
    [searchQuery],
  )

  // Get items in current folder with filtering (search applies first, then other filters)
  const currentItems = useMemo(() => {
    let filtered = notes.filter((note) => {
      if (note.archived) return false
      if (note.deleted) return false
      const parentMatch = note.parentFolderId === currentFolderId
      if (!parentMatch) return false

      if (sanitizedSearch) {
        const titleNorm = normalizeForSearchMatch(note.title ?? "")
        if (!titleNorm.includes(normalizeForSearchMatch(sanitizedSearch))) return false
      }

      // Apply type filter (All, Folders, Notes, Favorites)
      if (filterBy === "type" && filterType) {
        if (filterType === "all") return true
        if (filterType === "folders") return note.isFolder === true
        if (filterType === "notes") return !note.isFolder
        if (filterType === "favorites") return note.starred === true
        return true
      }

      // Apply modified filter
      if (filterBy === "modified" && filterModified) {
        const noteDate = new Date(note.timestamp)
        const now = new Date()
        const diffMs = now.getTime() - noteDate.getTime()
        const diffDays = Math.floor(diffMs / (1000 * 60 * 60 * 24))
        const diffHours = Math.floor(diffMs / (1000 * 60 * 60))
        const diffMinutes = Math.floor(diffMs / (1000 * 60))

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

      // Apply category filter
      if (filterBy === "category" && filterCategories.length > 0) {
        const categories = note.categories && note.categories.length > 0
          ? note.categories
          : note.category
            ? [note.category]
            : []
        return filterCategoryMode === "all"
          ? filterCategories.every((selected) => categories.includes(selected))
          : filterCategories.some((selected) => categories.includes(selected))
      }

      return true
    })
    return filtered
  }, [notes, currentFolderId, sanitizedSearch, filterBy, filterType, filterModified, filterCategories, filterCategoryMode])

  // Build breadcrumb path for current folder.
  const folderPath = useMemo(() => {
    const path: Note[] = []
    let currentId = currentFolderId
    while (currentId !== null) {
      const folder = notes.find((note) => note.id === currentId && note.isFolder)
      if (folder) {
        path.unshift(folder)
        currentId = folder.parentFolderId ?? null
      } else {
        break
      }
    }
    return path
  }, [currentFolderId, notes])

  // Sort items and separate starred items
  const { starredItems, regularItems, sortedItems } = useMemo(() => {
    const sorted = [...currentItems].sort((a, b) => {
      // Folders first
      if (a.isFolder && !b.isFolder) return -1
      if (!a.isFolder && b.isFolder) return 1

      let comparison = 0
      switch (sortBy) {
        case "name":
          comparison = a.title.localeCompare(b.title)
          break
        case "modified":
          comparison = new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime()
          break
        case "type":
          comparison = a.type.localeCompare(b.type)
          break
        default:
          comparison = 0
      }
      return sortOrder === "asc" ? comparison : -comparison
    })

    // Separate starred and regular items
    const starred = sorted.filter((item) => item.starred)
    const regular = sorted.filter((item) => !item.starred)

    return { starredItems: starred, regularItems: regular, sortedItems: sorted }
  }, [currentItems, sortBy, sortOrder])

  const normalizeTitle = (value: string) => value.trim().toLowerCase()

  const stripCounterSuffix = (value: string) => {
    const match = value.trim().match(/^(.*?)(?:\s\((\d+)\))?$/)
    if (!match) return value.trim()
    return match[1].trim() || value.trim()
  }

  const getUniqueTitle = (
    baseTitle: string,
    parentFolderId: number | null,
    isFolder: boolean,
    excludeIds: number[] = [],
    existingTitles?: Set<string>,
  ) => {
    const base = stripCounterSuffix(baseTitle) || baseTitle
    const existing = existingTitles
      ? new Set(existingTitles)
      : new Set(
        notes
          .filter((note) =>
            note.parentFolderId === parentFolderId &&
            Boolean(note.isFolder) === isFolder &&
            !excludeIds.includes(note.id) &&
            !note.deleted,
          )
          .map((note) => normalizeTitle(note.title)),
      )

    if (!existing.has(normalizeTitle(base))) {
      return base
    }

    let counter = 2
    while (existing.has(normalizeTitle(`${base} (${counter})`))) {
      counter += 1
    }
    return `${base} (${counter})`
  }

  const hasNameConflict = (
    title: string,
    parentFolderId: number | null,
    isFolder: boolean,
    excludeId?: number,
  ) =>
    notes.some((note) =>
      note.parentFolderId === parentFolderId &&
      Boolean(note.isFolder) === isFolder &&
      note.id !== excludeId &&
      !note.deleted &&
      normalizeTitle(note.title) === normalizeTitle(title),
    )

  const getTitleSetsForFolder = (parentFolderId: number | null, excludeIds: number[]) => {
    const sets = {
      folder: new Set<string>(),
      note: new Set<string>(),
    }

    notes
      .filter((note) =>
        note.parentFolderId === parentFolderId &&
        !excludeIds.includes(note.id) &&
        !note.deleted,
      )
      .forEach((note) => {
        const key = note.isFolder ? "folder" : "note"
        sets[key].add(normalizeTitle(note.title))
      })

    return sets
  }

  const buildMoveUpdates = (
    itemIds: number[],
    targetFolderId: number | null,
    allowRename: boolean,
  ) => {
    const items = notes.filter((note) => itemIds.includes(note.id))
    const existingTitles = getTitleSetsForFolder(targetFolderId, itemIds)
    const conflicts: Note[] = []
    const updates: { id: number; parentFolderId: number | null; title?: string }[] = []

    items.forEach((item) => {
      const typeKey = item.isFolder ? "folder" : "note"
      const desiredTitle = item.title
      const normalized = normalizeTitle(desiredTitle)
      const hasConflict = existingTitles[typeKey].has(normalized)

      if (hasConflict) {
        conflicts.push(item)
      }

      if (hasConflict && allowRename) {
        const nextTitle = getUniqueTitle(
          desiredTitle,
          targetFolderId,
          Boolean(item.isFolder),
          itemIds,
          existingTitles[typeKey],
        )
        existingTitles[typeKey].add(normalizeTitle(nextTitle))
        updates.push({ id: item.id, parentFolderId: targetFolderId, title: nextTitle })
      } else {
        existingTitles[typeKey].add(normalized)
        updates.push({ id: item.id, parentFolderId: targetFolderId })
      }
    })

    return { updates, conflicts }
  }

  const moveManyOnApi = async (updates: { id: number; parentFolderId: number | null; title?: string }[]) => {
    await Promise.all(
      updates.map((update) =>
        fetch(`/api/notes/${update.id}`, {
          method: "PATCH",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ parentFolderId: update.parentFolderId, title: update.title }),
        }),
      ),
    )
  }

  const buildMoveToastDescription = (itemIds: number[]) => {
    const items = notes.filter((note) => itemIds.includes(note.id))
    const folderCount = items.filter((item) => item.isFolder).length
    const noteCount = items.length - folderCount

    if (folderCount > 0 && noteCount > 0) {
      return `Moved ${noteCount} note${noteCount === 1 ? "" : "s"} and ${folderCount} folder${folderCount === 1 ? "" : "s"}.`
    }

    if (folderCount > 0) {
      return `Moved ${folderCount} folder${folderCount === 1 ? "" : "s"}.`
    }

    return `Moved ${noteCount} note${noteCount === 1 ? "" : "s"}.`
  }

  const applyMoveUpdates = async (
    updates: { id: number; parentFolderId: number | null; title?: string }[],
    source: "drag" | "cut",
    itemIds: number[],
  ) => {
    setNotes((prev) =>
      prev.map((note) => {
        const update = updates.find((entry) => entry.id === note.id)
        if (!update) return note
        return {
          ...note,
          parentFolderId: update.parentFolderId,
          title: update.title ?? note.title,
        }
      }),
    )

    await moveManyOnApi(updates)

    if (source === "cut") {
      setSelectedIds(itemIds)
      setLastSelectedId(itemIds[itemIds.length - 1] ?? null)
      setCutIds(null)
    }

    toast({
      title: "Items moved",
      description: buildMoveToastDescription(itemIds),
    })
  }

  const startMove = async (
    itemIds: number[],
    targetFolderId: number | null,
    source: "drag" | "cut",
  ) => {
    const items = notes.filter((note) => itemIds.includes(note.id))
    if (items.length === 0) return

    const allAlreadyInTarget = items.every((item) => item.parentFolderId === targetFolderId)
    if (allAlreadyInTarget) {
      if (source === "cut") {
        setSelectedIds(itemIds)
        setLastSelectedId(itemIds[itemIds.length - 1] ?? null)
        setCutIds(null)
      }
      return
    }

    const { updates, conflicts } = buildMoveUpdates(itemIds, targetFolderId, false)
    if (conflicts.length > 0) {
      setPendingMove({ itemIds, targetFolderId, conflicts, source })
      setMoveConflictDialogOpen(true)
      return
    }

    await applyMoveUpdates(updates, source, itemIds)

  }

  const handleCreateNote = () => {
    if (currentFolderId !== null) {
      router.push(`/create-notes?parentFolderId=${currentFolderId}`)
    } else {
      router.push("/create-notes")
    }
  }

  const createFolderOnApi = async (title: string, parentFolderId: number | null) => {
    try {
      const response = await fetch("/api/notes", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          title,
          type: "folder" as const,
          category: "Personal",
          isFolder: true,
          parentFolderId,
        }),
      })

      if (!response.ok) {
        const errorText = await response.text()
        console.error("Failed to create folder:", response.status, errorText)
        toast({
          title: "Could not create folder",
          description: "An error occurred while saving the folder.",
          variant: "destructive",
        })
        return null
      }

      const data = await response.json()
      return data.note as Note
    } catch (error) {
      console.error("Unexpected error while creating folder:", error)
      toast({
        title: "Could not create folder",
        description: "An unexpected error occurred while saving the folder.",
        variant: "destructive",
      })
      return null
    }
  }

  const createItemOnApi = async (payload: {
    title: string
    content?: string
    category?: string
    categories?: string[]
    color?: string | null
    type?: Note["type"]
    parentFolderId?: number | null
    isFolder?: boolean
  }) => {
    try {
      const response = await fetch("/api/notes", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify(payload),
      })

      if (!response.ok) {
        const errorText = await response.text()
        console.error("Failed to create item:", response.status, errorText)
        toast({
          title: "Could not duplicate",
          description: "An error occurred while saving the copy.",
          variant: "destructive",
        })
        return null
      }

      const data = await response.json()
      return data.note as Note
    } catch (error) {
      console.error("Unexpected error while creating item:", error)
      toast({
        title: "Could not duplicate",
        description: "An unexpected error occurred while saving the copy.",
        variant: "destructive",
      })
      return null
    }
  }

  const buildCopyTitle = (value: string) => {
    const base = stripCounterSuffix(value) || value
    return `${base} (copy)`
  }

  const handleDuplicateNote = (note: Note) => {
    void (async () => {
      const parentFolderId = note.parentFolderId ?? null
      const nextTitle = getUniqueTitle(buildCopyTitle(note.title), parentFolderId, false)
      const created = await createItemOnApi({
        title: nextTitle,
        content: note.content ?? "",
        category: note.category,
        categories: note.categories,
        color: note.color ?? null,
        type: note.type ?? "created",
        parentFolderId,
        isFolder: false,
      })

      if (!created) return

      setNotes((prev) => [...prev, created])
      toast({
        title: "Note duplicated",
        description: `Created "${created.title}".`,
      })
    })()
  }

  const handleDuplicateFolder = (folder: Note) => {
    void (async () => {
      const parentFolderId = folder.parentFolderId ?? null
      const rootTitle = getUniqueTitle(buildCopyTitle(folder.title), parentFolderId, true)
      const createdRoot = await createItemOnApi({
        title: rootTitle,
        type: "folder",
        category: "Personal",
        isFolder: true,
        parentFolderId,
      })

      if (!createdRoot) return

      const createdItems: Note[] = [createdRoot]
      const titleCache = new Map<number, { folder: Set<string>; note: Set<string> }>()
      titleCache.set(createdRoot.id, { folder: new Set(), note: new Set() })

      const childrenByParent = new Map<number, Note[]>()
      notes
        .filter((entry) => !entry.deleted && !entry.archived)
        .forEach((entry) => {
          if (typeof entry.parentFolderId !== "number") return
          const list = childrenByParent.get(entry.parentFolderId) ?? []
          list.push(entry)
          childrenByParent.set(entry.parentFolderId, list)
        })

      const ensureTitleCache = (parentId: number) => {
        const existing = titleCache.get(parentId)
        if (existing) return existing
        const next = { folder: new Set<string>(), note: new Set<string>() }
        titleCache.set(parentId, next)
        return next
      }

      const duplicateChildren = async (sourceParentId: number, targetParentId: number) => {
        const children = childrenByParent.get(sourceParentId) ?? []
        const cache = ensureTitleCache(targetParentId)

        for (const child of children) {
          if (child.isFolder) {
            const nextTitle = getUniqueTitle(child.title, targetParentId, true, [], cache.folder)
            cache.folder.add(normalizeTitle(nextTitle))

            const newFolder = await createItemOnApi({
              title: nextTitle,
              type: "folder",
              category: "Personal",
              isFolder: true,
              parentFolderId: targetParentId,
            })

            if (!newFolder) {
              continue
            }

            createdItems.push(newFolder)
            titleCache.set(newFolder.id, { folder: new Set(), note: new Set() })
            await duplicateChildren(child.id, newFolder.id)
            continue
          }

          const nextTitle = getUniqueTitle(child.title, targetParentId, false, [], cache.note)
          cache.note.add(normalizeTitle(nextTitle))

          const newNote = await createItemOnApi({
            title: nextTitle,
            content: child.content ?? "",
            category: child.category,
            categories: child.categories,
            color: child.color ?? null,
            type: child.type ?? "created",
            parentFolderId: targetParentId,
            isFolder: false,
          })

          if (newNote) {
            createdItems.push(newNote)
          }
        }
      }

      await duplicateChildren(folder.id, createdRoot.id)

      setNotes((prev) => [...prev, ...createdItems])
      toast({
        title: "Folder duplicated",
        description: `Created ${createdItems.length} item${createdItems.length === 1 ? "" : "s"}.`,
      })
    })()
  }

  const handleExportNote = async (note: Note, format: "txt" | "pdf") => {
    if (isVerified === false) {
      toast({
        title: "Account Not Verified",
        description: "Your account is not yet verified. Please verify your account to export notes.",
        variant: "destructive",
      })
      return
    }

    const { title, categories, body } = getExportParts(note)
    const safeTitle = sanitizeFileName(title || "note")

    if (format === "txt") {
      const content = buildExportContent(note)
      const blob = new Blob([content], { type: "text/plain;charset=utf-8" })
      downloadBlob(blob, `${safeTitle}.txt`)
      toast({
        title: "Exported",
        description: "Note exported as TXT.",
      })
      return
    }

    const pdfBlob = await generatePdfDocument(title, body, categories, note.content ?? "")
    downloadBlob(pdfBlob, `${safeTitle}.pdf`)
    toast({
      title: "Exported",
      description: "Note exported as PDF.",
    })
  }

  const handleExportFolder = (folder: Note, format: "txt" | "pdf") => {
    if (isVerified === false) {
      toast({
        title: "Account Not Verified",
        description: "Your account is not yet verified. Please verify your account to export notes.",
        variant: "destructive",
      })
      return
    }

    void (async () => {
      const zip = new JSZip()
      const rootName = sanitizeFileName(folder.title || "Folder")
      const rootZip = zip.folder(rootName) ?? zip

      const childrenByParent = new Map<number, Note[]>()
      notes
        .filter((entry) => !entry.deleted && !entry.archived)
        .forEach((entry) => {
          if (typeof entry.parentFolderId !== "number") return
          const list = childrenByParent.get(entry.parentFolderId) ?? []
          list.push(entry)
          childrenByParent.set(entry.parentFolderId, list)
        })

      const ensureUniqueName = (baseName: string, registry: Map<string, number>) => {
        const key = baseName.toLowerCase()
        const count = (registry.get(key) ?? 0) + 1
        registry.set(key, count)
        return count === 1 ? baseName : `${baseName} (${count})`
      }

      const addFolderToZip = async (sourceParentId: number, targetZip: JSZip) => {
        const children = childrenByParent.get(sourceParentId) ?? []
        const folderNameRegistry = new Map<string, number>()
        const fileNameRegistry = new Map<string, number>()

        for (const child of children) {
          if (child.isFolder) {
            const baseName = sanitizeFileName(child.title || "Folder")
            const folderName = ensureUniqueName(baseName, folderNameRegistry)
            const nextZip = targetZip.folder(folderName) ?? targetZip
            await addFolderToZip(child.id, nextZip)
            continue
          }

          const baseName = sanitizeFileName(child.title || "Untitled")
          const fileBaseName = ensureUniqueName(baseName, fileNameRegistry)
          const { title, categories, body } = getExportParts(child)

          if (format === "txt") {
            const content = buildExportContent(child)
            targetZip.file(`${fileBaseName}.txt`, content)
          } else {
            const pdfBlob = await generatePdfDocument(title, body, categories, child.content ?? "")
            const pdfBuffer = await pdfBlob.arrayBuffer()
            targetZip.file(`${fileBaseName}.pdf`, pdfBuffer)
          }
        }
      }

      toast({
        title: "Exporting folder",
        description: "Preparing your ZIP file...",
      })

      await addFolderToZip(folder.id, rootZip)
      const zipBlob = await zip.generateAsync({ type: "blob" })
      downloadBlob(zipBlob, `${rootName}-${format}.zip`)

      toast({
        title: "Exported",
        description: `Folder exported as ${format.toUpperCase()} ZIP.`,
      })
    })()
  }

  const clearSelection = () => {
    setSelectedIds([])
    setLastSelectedId(null)
    setDraggedIds(null)
  }

  const handleNewFolder = () => {
    void (async () => {
      const uniqueTitle = getUniqueTitle("New Folder", currentFolderId, true)
      const createdFolder = await createFolderOnApi(uniqueTitle, currentFolderId)
      if (createdFolder) {
        setNotes((prev) => [...prev, createdFolder])
        toast({
          title: "Folder created",
          description: "New folder has been created.",
        })
      }
    })()
  }

  const handleFileUpload = () => {
    const input = document.createElement("input")
    input.type = "file"
    input.multiple = true
    // Only accept text and document files
    input.accept = ".txt,.md,.doc,.docx,.pdf,.rtf,.odt,.xls,.xlsx,.ppt,.pptx,.csv,.png,.jpg,.jpeg,.webp"
    input.onchange = async (e) => {
      const files = (e.target as HTMLInputElement).files
      if (!files || files.length === 0) return

      const allowedExtensions = [
        ".txt", ".md", ".doc", ".docx", ".pdf", ".rtf", ".odt",
        ".xls", ".xlsx", ".ppt", ".pptx", ".csv",
        ".png", ".jpg", ".jpeg", ".webp"
      ]
      const validFiles: File[] = []

      Array.from(files).forEach((file) => {
        const fileExtension = "." + file.name.split(".").pop()?.toLowerCase()
        if (allowedExtensions.includes(fileExtension)) {
          validFiles.push(file)
        }
      })

      if (validFiles.length === 0) {
        toast({
          title: "Invalid file type",
          description: "Please select supported document or image files.",
          variant: "destructive",
        })
        return
      }

      toast({
        title: "Processing files",
        description: `Uploading ${validFiles.length} file(s)...`,
      })

      const createdItems: Note[] = []

      for (const file of validFiles) {
        const title = sanitizeFileName(file.name.replace(/\.[^/.]+$/, "")) // Remove extension and truncate to 100
        let content = ""

        const fileExtension = "." + file.name.split(".").pop()?.toLowerCase()
        const isImage = [".png", ".jpg", ".jpeg", ".webp"].includes(fileExtension)
        const isPdf = fileExtension === ".pdf"
        const isDocx = fileExtension === ".docx"

        if ([".txt", ".md"].includes(fileExtension)) {
          try {
            content = await file.text()
          } catch (error) {
            console.error(`Error reading file ${file.name}:`, error)
            content = `Attached file: ${file.name}`
          }
        } else if (isImage || isPdf || isDocx) {
          // Automated OCR/Extraction for images, PDFs, and Word files
          try {
            const formData = new FormData()
            formData.append("file", file)

            const response = await fetch("/api/notes/ocr", {
              method: "POST",
              body: formData,
            })

            if (response.ok) {
              const data = (await response.json()) as { text?: string }
              content = data.text?.trim() || `Attached file: ${file.name}`
            } else {
              content = `Attached file: ${file.name}`
            }
          } catch (error) {
            console.error(`OCR failed for ${file.name}:`, error)
            content = `Attached file: ${file.name}`
          }
        } else {
          content = `Attached file: ${file.name}`
        }

        const created = await createItemOnApi({
          title: getUniqueTitle(title, currentFolderId, false),
          content: content,
          category: "Personal",
          isFolder: false,
          parentFolderId: currentFolderId,
          type: "created",
        })

        if (created) {
          createdItems.push(created)
        }
      }

      if (createdItems.length > 0) {
        setNotes((prev) => [...prev, ...createdItems])
        toast({
          title: "Upload complete",
          description: `Successfully uploaded ${createdItems.length} file(s).`,
        })
      }
    }
    input.click()
  }


  const handleDeleteWithToast = (noteId: number) => {
    const target = notes.find((note) => note.id === noteId)
    if (target?.starred) {
      toast({
        title: "Cannot move favorite",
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

  const handleRename = (itemId: number) => {
    const item = notes.find((n) => n.id === itemId)
    if (item) {
      setItemToRename(item)
      setNewItemName(item.title)
      setRenameDialogOpen(true)
    }
  }

  const handleRenameConfirm = () => {
    if (!itemToRename || !newItemName.trim()) return

    const trimmedName = newItemName.trim().slice(0, 100)
    const isFolder = Boolean(itemToRename.isFolder)
    const parentFolderId = itemToRename.parentFolderId ?? null

    if (hasNameConflict(trimmedName, parentFolderId, isFolder, itemToRename.id)) {
      toast({
        title: "Name already exists",
        description: `Choose a different name for this ${isFolder ? "folder" : "note"}.`,
        variant: "destructive",
      })
      return
    }

    setNotes((prevNotes) =>
      prevNotes.map((note) =>
        note.id === itemToRename.id ? { ...note, title: trimmedName } : note,
      ),
    )

    void (async () => {
      try {
        const response = await fetch(`/api/notes/${itemToRename.id}`, {
          method: "PATCH",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ title: trimmedName }),
        })

        if (!response.ok) {
          const errorText = await response.text()
          console.error("Error renaming item on API:", response.status, errorText)
          toast({
            title: "Rename failed",
            description: "Please try again.",
            variant: "destructive",
          })
        }
      } catch (error) {
        console.error("Error renaming item on API:", error)
        toast({
          title: "Rename failed",
          description: "Please try again.",
          variant: "destructive",
        })
      }
    })()

    toast({
      title: isFolder ? "Folder renamed" : "Note renamed",
      description: `${isFolder ? "Folder" : "Note"} renamed to "${trimmedName}".`,
    })
    setRenameDialogOpen(false)
    setItemToRename(null)
    setNewItemName("")
  }

  const handleFolderClick = (folderId: number) => {
    clearSelection()
    setCurrentFolderId(folderId)
    router.replace(`/dashboard?folderId=${folderId}`)
  }

  const handleItemClick = (item: Note, event: React.MouseEvent<HTMLDivElement>) => {
    event.stopPropagation()

    const isMultiSelectKey = event.ctrlKey || event.metaKey
    const isRangeSelectKey = event.shiftKey

    if (isMultiSelectKey) {
      setSelectedIds((prev) =>
        prev.includes(item.id) ? prev.filter((id) => id !== item.id) : [...prev, item.id],
      )
      setLastSelectedId(item.id)
      return
    }

    if (isRangeSelectKey && lastSelectedId !== null) {
      const inCurrentFolder = sortedItems.map((n) => n.id)
      const startIndex = inCurrentFolder.indexOf(lastSelectedId)
      const endIndex = inCurrentFolder.indexOf(item.id)
      if (startIndex !== -1 && endIndex !== -1) {
        const [from, to] = startIndex < endIndex ? [startIndex, endIndex] : [endIndex, startIndex]
        const rangeIds = inCurrentFolder.slice(from, to + 1)
        setSelectedIds(Array.from(new Set([...selectedIds, ...rangeIds])))
      } else {
        setSelectedIds([item.id])
      }
      setLastSelectedId(item.id)
      return
    }

    // Normal click: clear any selection and just open
    clearSelection()

    if (item.isFolder) {
      handleFolderClick(item.id)
    } else {
      handleNoteClick(item)
    }
  }

  const handleDragStart = (item: Note) => (event: React.DragEvent<HTMLDivElement>) => {
    let idsToDrag: number[]

    if (selectedIds.length > 0 && selectedIds.includes(item.id)) {
      idsToDrag = selectedIds
    } else {
      // Drag just this item without changing selection state
      idsToDrag = [item.id]
    }

    setDraggedIds(idsToDrag)
    event.dataTransfer.effectAllowed = "move"
  }

  const handleDragEnd = () => {
    setDraggedIds(null)
  }

  const handleDropOnFolder = (folderId: number) => async (event: React.DragEvent<HTMLDivElement>) => {
    event.preventDefault()
    if (!draggedIds || draggedIds.length === 0) return

    const idsToMove = draggedIds.filter((id) => id !== folderId)
    if (idsToMove.length === 0) return

    await startMove(idsToMove, folderId, "drag")
    setDraggedIds(null)
  }

  const handleDropOnRoot = async (event: React.DragEvent<HTMLButtonElement>) => {
    event.preventDefault()
    if (!draggedIds || draggedIds.length === 0) return

    await startMove(draggedIds, null, "drag")
    setDraggedIds(null)
  }

  const handleRootDragOver = (event: React.DragEvent<HTMLButtonElement>) => {
    if (!draggedIds || draggedIds.length === 0) return
    event.preventDefault()
    event.dataTransfer.dropEffect = "move"
  }

  const handleNoteClick = (note: Note) => {
    const parentFolderId = note.parentFolderId
    if (parentFolderId !== null && parentFolderId !== undefined) {
      router.push(`/create-notes?noteId=${note.id}&parentFolderId=${parentFolderId}`)
    } else {
      router.push(`/create-notes?noteId=${note.id}`)
    }
  }

  const toggleSortOrder = () => {
    const next = sortOrder === "asc" ? "desc" : "asc"
    setSortOrder(next)
    if (typeof window !== "undefined") localStorage.setItem("dashboard_sortOrder", next)
  }

  const handleBulkDelete = () => {
    if (selectedIds.length === 0) return

    const selectedNotes = notes.filter((note) => selectedIds.includes(note.id))
    const starredCount = selectedNotes.filter((note) => note.starred).length
    if (starredCount > 0) {
      toast({
        title: "Cannot delete favorites",
        description: "Remove from favorites before deleting.",
        variant: "destructive",
      })
      return
    }

    if (profile?.trashDeletionMode === "immediate") {
      selectedIds.forEach((id) => {
        handlePermanentDelete(id)
      })
      toast({
        title: "Deleted permanently",
        description: `${selectedIds.length} item${selectedIds.length === 1 ? "" : "s"} deleted permanently.`,
      })
      clearSelection()
      return
    }

    selectedIds.forEach((id) => {
      handleDelete(id)
    })

    toast({
      title: "Moved to Trash",
      description: `${selectedIds.length} item${selectedIds.length === 1 ? "" : "s"} moved to trash.`,
    })

    clearSelection()
  }

  // Keyboard shortcuts for cut/paste (Ctrl/Cmd + X / V)
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      const isMeta = event.metaKey || event.ctrlKey
      if (!isMeta) return

      // Cut
      if (event.key.toLowerCase() === "x") {
        if (selectedIds.length === 0) return
        event.preventDefault()
        setCutIds(selectedIds)
        toast({
          title: "Items cut",
          description: `${selectedIds.length} item(s) ready to move.`,
        })
      }

      // Paste
      if (event.key.toLowerCase() === "v") {
        if (!cutIds || cutIds.length === 0) return
        event.preventDefault()

        const idsToMove = cutIds
        void startMove(idsToMove, currentFolderId, "cut")
      }
    }

    window.addEventListener("keydown", handleKeyDown)
    return () => {
      window.removeEventListener("keydown", handleKeyDown)
    }
  }, [selectedIds, cutIds, currentFolderId, startMove, toast])

  // Get user's first name from session
  const getUserFirstName = () => {
    if (user?.name) {
      // Extract first name from full name (e.g., "John Doe" -> "John")
      const firstName = user.name.trim().split(/\s+/)[0]
      return firstName
    }
    // Fallback: try to extract from email if name is not available
    if (user?.email) {
      const emailPrefix = user.email.split("@")[0]
      // Capitalize first letter
      return emailPrefix.charAt(0).toUpperCase() + emailPrefix.slice(1)
    }
    // Final fallback - use generic greeting without name
    return ""
  }

  const firstName = getUserFirstName()

  return (
    <div
      className="space-y-6 w-full min-w-0 max-w-full"
      onClick={() => {
        clearSelection()
      }}
    >
      {/* Verification Warning/Rejection Banner */}
      {isVerified === false && (
        <>
          {profile?.verificationRejected ? (
            <Alert variant="destructive" className="border-red-500/50 bg-red-50 dark:bg-red-950/20 dark:border-red-900/50">
              <AlertCircle className="h-4 w-4 text-red-600 dark:text-red-400" />
              <AlertTitle className="text-red-900 dark:text-red-100">Verification Rejected</AlertTitle>
              <AlertDescription className="text-red-800 dark:text-red-200 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <p>
                  Your identification was rejected: <span className="font-semibold">{profile.verificationRejectionReason || "Please re-upload a clearer image of your ID."}</span>
                </p>
                <Button
                  variant="outline"
                  size="sm"
                  className="h-8 border-red-400 bg-red-100 hover:bg-red-200 text-red-900 font-semibold dark:border-red-700 dark:bg-red-900/40 dark:hover:bg-red-900/60 dark:text-red-100 shrink-0"
                  onClick={(e) => {
                    e.stopPropagation()
                    setShowStudentIDModal(true)
                  }}
                >
                  Update Student ID
                </Button>
              </AlertDescription>
            </Alert>
          ) : (
            <Alert variant="default" className="border-yellow-500 bg-yellow-50 dark:bg-yellow-950/20 dark:border-yellow-900">
              <AlertCircle className="h-4 w-4 text-yellow-600 dark:text-yellow-400" />
              <AlertTitle className="text-yellow-900 dark:text-yellow-100">Account Not Verified</AlertTitle>
              <AlertDescription className="text-yellow-800 dark:text-yellow-200 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <span>
                  Your account is currently pending verification. Some features may be limited until an admin verifies your account.
                </span>
                {profile?.studentIdStatus !== "uploaded" && (
                  <Button
                    variant="outline"
                    size="sm"
                    className="h-8 border-yellow-400 bg-yellow-100 hover:bg-yellow-200 text-yellow-900 font-semibold dark:border-yellow-700 dark:bg-yellow-900/40 dark:hover:bg-yellow-900/60 dark:text-yellow-100 shrink-0"
                    onClick={() => setShowStudentIDModal(true)}
                  >
                    Upload Student ID
                  </Button>
                )}
              </AlertDescription>
            </Alert>
          )}
        </>
      )}

      {/* Header */}
      <div className="flex items-center justify-between min-w-0 gap-4">
        <div className="min-w-0 flex-1">
          <h2 className="text-3xl sm:text-4xl font-bold tracking-tight text-balance truncate">
            {firstName ? `${getGreeting()}, ${firstName}` : getGreeting()}
          </h2>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <NewMenu
            onNewFolder={handleNewFolder}
            onFileUpload={handleFileUpload}
            onCreateNote={handleCreateNote}
          />
        </div>
      </div>

      {/* Breadcrumbs */}
      <div className="min-w-0 flex-1">
        <FolderBreadcrumb
          folderPath={folderPath}
          rootLabel="My Notes"
          rootIcon={<Home className="h-4 w-4 group-hover:text-white" />}
          onRootClick={() => {
            clearSelection()
            setCurrentFolderId(null)
            router.replace("/dashboard")
          }}
          onFolderClick={handleFolderClick}
          rootButtonClassName="group"
          rootButtonProps={{
            onDragOver: handleRootDragOver,
            onDrop: handleDropOnRoot,
          }}
        />
      </div>

      {/* Search and Filters */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 pb-2 border-b">
        <div className="flex flex-col gap-2">
          <div className="flex flex-wrap items-center gap-2">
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
                setFilterBy(value)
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

            {/* Modified sub-filter */}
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

            {/* Category sub-filter */}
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
                          onSelect={(event) => event.preventDefault()}
                          checked={filterCategories.includes(label)}
                          onCheckedChange={(checked) => {
                            setFilterCategories((prev) =>
                              checked
                                ? [...prev, label]
                                : prev.filter((value) => value !== label),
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
                      setFilterCategories((prev) => prev.filter((value) => value !== category))
                    }
                  >
                    <X className="h-3 w-3" />
                  </button>
                </Badge>
              ))}
              <Button
                variant="ghost"
                size="sm"
                className="h-7 px-2 text-xs"
                onClick={() => setFilterCategories([])}
              >
                Clear
              </Button>
            </div>
          )}
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" onClick={toggleSortOrder} className="h-8 gap-2">
            {sortOrder === "asc" ? <ArrowUp className="h-4 w-4" /> : <ArrowDown className="h-4 w-4" />}
            <span className="hidden sm:inline">Sort</span>
          </Button>
          <Select
            value={sortBy}
            onValueChange={(v) => {
              setSortBy(v)
              if (typeof window !== "undefined") localStorage.setItem("dashboard_sortBy", v)
            }}
          >
            <SelectTrigger className="w-[120px] h-8">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="name">Name</SelectItem>
              <SelectItem value="modified">Modified</SelectItem>
              <SelectItem value="type">Type</SelectItem>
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

      {selectedIds.length > 0 && (
        <div className="flex items-center justify-between gap-2 py-2 border-b text-sm">
          <span className="text-muted-foreground">
            {selectedIds.length} item{selectedIds.length > 1 ? "s" : ""} selected
          </span>
          <Button variant="destructive" size="sm" onClick={handleBulkDelete}>
            {profile?.trashDeletionMode === "immediate" ? "Delete Items" : "Move to Trash"}
          </Button>
        </div>
      )}

      {/* Loading state while notes are being fetched */}
      {isLoading && notes.length === 0 ? (
        <div className="flex items-center justify-center w-full min-h-screen py-24">
          <div className="text-center text-muted-foreground">
            <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary mx-auto mb-4" />
            <p>Loading your notes...</p>
          </div>
        </div>
      ) : viewMode === "grid" ? (
        <div
          className="space-y-4"
          onClick={(event) => {
            if (event.target === event.currentTarget) {
              clearSelection()
            }
          }}
        >
          {/* Folders - Small icons in a row */}
          {(starredItems.filter((item) => item.isFolder).length > 0 ||
            regularItems.filter((item) => item.isFolder).length > 0) && (
              <div className="space-y-2 min-w-0">
                {/* Favorite folders */}
                {starredItems.filter((item) => item.isFolder).length > 0 && (
                  <div className="space-y-2">
                    <h2 className="text-sm font-semibold text-muted-foreground">Favorites</h2>
                    <div className="flex flex-wrap gap-2 min-w-0">
                      {starredItems
                        .filter((item) => item.isFolder)
                        .map((item) => (
                          <FolderCard
                            key={item.id}
                            folder={item}
                            onStar={handleStar}
                            onRename={handleRename}
                            onDelete={handleDeleteWithToast}
                            onDuplicate={handleDuplicateFolder}
                            onExport={handleExportFolder}
                            onClick={(event) => handleItemClick(item, event)}
                            draggable
                            onDragStart={handleDragStart(item)}
                            onDragEnd={handleDragEnd}
                            onDragOver={(e) => {
                              if (draggedIds && draggedIds.length > 0) {
                                e.preventDefault()
                                e.dataTransfer.dropEffect = "move"
                              }
                            }}
                            onDrop={handleDropOnFolder(item.id)}
                            isSelected={selectedIds.includes(item.id)}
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
                  <div className="flex flex-wrap gap-2 min-w-0">
                    {regularItems
                      .filter((item) => item.isFolder)
                      .map((item) => (
                        <FolderCard
                          key={item.id}
                          folder={item}
                          onStar={handleStar}
                          onRename={handleRename}
                          onDelete={handleDeleteWithToast}
                          onDuplicate={handleDuplicateFolder}
                          onExport={handleExportFolder}
                          onClick={(event) => handleItemClick(item, event)}
                          draggable
                          onDragStart={handleDragStart(item)}
                          onDragEnd={handleDragEnd}
                          onDragOver={(e) => {
                            if (draggedIds && draggedIds.length > 0) {
                              e.preventDefault()
                              e.dataTransfer.dropEffect = "move"
                            }
                          }}
                          onDrop={handleDropOnFolder(item.id)}
                          isSelected={selectedIds.includes(item.id)}
                        />
                      ))}
                  </div>
                )}
              </div>
            )}
          {/* Notes - Large cards in grid */}
          {(starredItems.filter((item) => !item.isFolder).length > 0 ||
            regularItems.filter((item) => !item.isFolder).length > 0) && (
              <>
                {/* Favorite notes */}
                {starredItems.filter((item) => !item.isFolder).length > 0 && (
                  <div className="space-y-2">
                    <h2 className="text-sm font-semibold text-muted-foreground">Favorites</h2>
                    <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-4 min-w-0 w-full">
                      {starredItems
                        .filter((item) => !item.isFolder)
                        .map((item) => (
                          <NoteCard
                            key={item.id}
                            note={item}
                            onStar={handleStar}
                            onArchive={handleArchive}
                            onDelete={handleDeleteWithToast}
                            onRename={handleRename}
                            onDuplicate={handleDuplicateNote}
                            onExport={handleExportNote}
                            draggable
                            onDragStart={handleDragStart(item)}
                            onDragEnd={handleDragEnd}
                            onClick={(event) => handleItemClick(item, event)}
                            isSelected={selectedIds.includes(item.id)}
                          />
                        ))}
                    </div>
                  </div>
                )}
                {starredItems.filter((item) => !item.isFolder).length > 0 &&
                  regularItems.filter((item) => !item.isFolder).length > 0 && (
                    <hr className="border-border my-2" aria-hidden />
                  )}
                {/* Regular notes */}
                {regularItems.filter((item) => !item.isFolder).length > 0 && (
                  <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-4 min-w-0 w-full">
                    {regularItems
                      .filter((item) => !item.isFolder)
                      .map((item) => (
                        <NoteCard
                          key={item.id}
                          note={item}
                          onStar={handleStar}
                          onArchive={handleArchive}
                          onDelete={handleDeleteWithToast}
                          onRename={handleRename}
                          onDuplicate={handleDuplicateNote}
                          onExport={handleExportNote}
                          draggable
                          onDragStart={handleDragStart(item)}
                          onDragEnd={handleDragEnd}
                          onClick={(event) => handleItemClick(item, event)}
                          isSelected={selectedIds.includes(item.id)}
                        />
                      ))}
                  </div>
                )}
              </>
            )}
        </div>
      ) : (
        <div
          className="space-y-4"
          onClick={(event) => {
            if (event.target === event.currentTarget) {
              clearSelection()
            }
          }}
        >
          {/* Favorites */}
          {starredItems.length > 0 && (
            <div className="space-y-2">
              <h2 className="text-sm font-semibold text-muted-foreground">Favorites</h2>
              <div className="space-y-2">
                {starredItems.map((item) => (
                  <ContextMenu key={item.id}>
                    <ContextMenuTrigger>
                      <div
                        className={cn(
                          "flex items-center gap-4 p-3 rounded-lg hover:bg-accent/50 cursor-pointer group relative",
                          selectedIds.includes(item.id) && "ring-2 ring-primary ring-offset-2 ring-offset-background",
                        )}
                        onClick={(event) => handleItemClick(item, event)}
                        draggable
                        onDragStart={handleDragStart(item)}
                        onDragEnd={handleDragEnd}
                      >
                        <div className="w-10 h-10 flex items-center justify-center shrink-0">
                          {item.isFolder ? (
                            <Folder className="h-6 w-6 text-yellow-600 dark:text-yellow-400" />
                          ) : (
                            <File className="h-6 w-6 text-muted-foreground" />
                          )}
                        </div>
                        <div className="flex-1 min-w-0">
                          <div className="font-medium truncate">{item.title}</div>
                          <div className="text-xs text-muted-foreground">
                            Last Updated:{" "}
                            {formatDate(item.timestamp, { year: "numeric", month: "short", day: "numeric" })}
                          </div>
                          {!item.isFolder && renderCategoryBadges(item)}
                        </div>
                        <div className="flex gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                          <Button
                            variant="ghost"
                            size="icon"
                            className="h-8 w-8"
                            onClick={(e) => {
                              e.stopPropagation()
                              if (item.isFolder) handleFolderClick(item.id)
                              else handleNoteClick(item)
                            }}
                          >
                            <ChevronRight className="h-4 w-4" />
                          </Button>
                        </div>
                      </div>
                    </ContextMenuTrigger>
                    <ContextMenuContent className="w-56">
                      <ContextMenuItem onClick={() => {
                        if (item.isFolder) handleFolderClick(item.id)
                        else handleNoteClick(item)
                      }}>
                        <ChevronRight className="mr-2 h-4 w-4" /> Open
                      </ContextMenuItem>
                      <ContextMenuItem onClick={() => handleStar(item.id)}>
                        <Star className={cn("mr-2 h-4 w-4", item.starred && "fill-yellow-500 text-yellow-500")} />
                        {item.starred ? "Unfavorite" : "Favorite"}
                      </ContextMenuItem>
                      <ContextMenuItem onClick={() => handleRename(item.id)}>
                        <Pencil className="mr-2 h-4 w-4" /> Rename
                      </ContextMenuItem>
                      <ContextMenuSeparator />
                      {item.isFolder && (
                        <ContextMenuSub>
                          <ContextMenuSubTrigger>
                            <Download className="mr-2 h-4 w-4" /> Export Zip
                          </ContextMenuSubTrigger>
                          <ContextMenuSubContent>
                            <ContextMenuItem onClick={() => handleExportFolder(item, "txt")}>
                              Text (.txt)
                            </ContextMenuItem>
                            <ContextMenuItem onClick={() => handleExportFolder(item, "pdf")}>
                              PDF (.pdf)
                            </ContextMenuItem>
                          </ContextMenuSubContent>
                        </ContextMenuSub>
                      )}
                      {!item.isFolder && (
                        <>
                          <ContextMenuItem onClick={() => handleDuplicateNote(item)}>
                            <Copy className="mr-2 h-4 w-4" /> Duplicate
                          </ContextMenuItem>
                          <ContextMenuSub>
                            <ContextMenuSubTrigger>
                              <Download className="mr-2 h-4 w-4" /> Export
                            </ContextMenuSubTrigger>
                            <ContextMenuSubContent>
                              <ContextMenuItem onClick={() => handleExportNote(item, "txt")}>
                                Text (.txt)
                              </ContextMenuItem>
                              <ContextMenuItem onClick={() => handleExportNote(item, "pdf")}>
                                PDF (.pdf)
                              </ContextMenuItem>
                            </ContextMenuSubContent>
                          </ContextMenuSub>
                          <ContextMenuSeparator />
                          <ContextMenuItem onClick={() => handleArchive(item.id)}>
                            <Archive className="mr-2 h-4 w-4" /> Archive
                          </ContextMenuItem>
                        </>
                      )}
                      <ContextMenuSeparator />
                      <ContextMenuItem
                        className="text-destructive focus:bg-destructive focus:text-white"
                        onClick={() => handleDeleteWithToast(item.id)}
                      >
                        <Trash2 className="mr-2 h-4 w-4" />
                        {profile?.trashDeletionMode === "immediate" ? "Delete permanently" : "Move to Trash"}
                      </ContextMenuItem>
                    </ContextMenuContent>
                  </ContextMenu>
                ))}
              </div>
            </div>
          )}
          {starredItems.length > 0 && regularItems.length > 0 && (
            <hr className="border-border my-2" aria-hidden />
          )}
          {/* Regular items */}
          {regularItems.length > 0 && (
            <div className="space-y-2">
              {regularItems.map((item) => (
                <ContextMenu key={item.id}>
                  <ContextMenuTrigger>
                    <div
                      className={cn(
                        "flex items-center gap-4 p-3 rounded-lg hover:bg-accent/50 cursor-pointer group relative",
                        selectedIds.includes(item.id) && "ring-2 ring-primary ring-offset-2 ring-offset-background",
                      )}
                      onClick={(event) => handleItemClick(item, event)}
                      draggable
                      onDragStart={handleDragStart(item)}
                      onDragEnd={handleDragEnd}
                    >
                      <div className="w-10 h-10 flex items-center justify-center shrink-0">
                        {item.isFolder ? (
                          <Folder className="h-6 w-6 text-yellow-600 dark:text-yellow-400" />
                        ) : (
                          <File className="h-6 w-6 text-muted-foreground" />
                        )}
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="font-medium truncate">{item.title}</div>
                        <div className="text-xs text-muted-foreground">
                          Last Updated:{" "}
                          {formatDate(item.timestamp, { year: "numeric", month: "short", day: "numeric" })}
                        </div>
                        {!item.isFolder && renderCategoryBadges(item)}
                      </div>
                      <div className="flex gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-8 w-8"
                          onClick={(e) => {
                            e.stopPropagation()
                            if (item.isFolder) handleFolderClick(item.id)
                            else handleNoteClick(item)
                          }}
                        >
                          <ChevronRight className="h-4 w-4" />
                        </Button>
                      </div>
                    </div>
                  </ContextMenuTrigger>
                  <ContextMenuContent className="w-56">
                    <ContextMenuItem onClick={() => {
                      if (item.isFolder) handleFolderClick(item.id)
                      else handleNoteClick(item)
                    }}>
                      <ChevronRight className="mr-2 h-4 w-4" /> Open
                    </ContextMenuItem>
                    <ContextMenuItem onClick={() => handleStar(item.id)}>
                      <Star className={cn("mr-2 h-4 w-4", item.starred && "fill-yellow-500 text-yellow-500")} />
                      {item.starred ? "Unfavorite" : "Favorite"}
                    </ContextMenuItem>
                    <ContextMenuItem onClick={() => handleRename(item.id)}>
                      <Pencil className="mr-2 h-4 w-4" /> Rename
                    </ContextMenuItem>
                    <ContextMenuSeparator />
                    {item.isFolder && (
                      <ContextMenuSub>
                        <ContextMenuSubTrigger>
                          <Download className="mr-2 h-4 w-4" /> Export Zip
                        </ContextMenuSubTrigger>
                        <ContextMenuSubContent>
                          <ContextMenuItem onClick={() => handleExportFolder(item, "txt")}>
                            Text (.txt)
                          </ContextMenuItem>
                          <ContextMenuItem onClick={() => handleExportFolder(item, "pdf")}>
                            PDF (.pdf)
                          </ContextMenuItem>
                        </ContextMenuSubContent>
                      </ContextMenuSub>
                    )}
                    {!item.isFolder && (
                      <>
                        <ContextMenuItem onClick={() => handleDuplicateNote(item)}>
                          <Copy className="mr-2 h-4 w-4" /> Duplicate
                        </ContextMenuItem>
                        <ContextMenuSub>
                          <ContextMenuSubTrigger>
                            <Download className="mr-2 h-4 w-4" /> Export
                          </ContextMenuSubTrigger>
                          <ContextMenuSubContent>
                            <ContextMenuItem onClick={() => handleExportNote(item, "txt")}>
                              Text (.txt)
                            </ContextMenuItem>
                            <ContextMenuItem onClick={() => handleExportNote(item, "pdf")}>
                              PDF (.pdf)
                            </ContextMenuItem>
                          </ContextMenuSubContent>
                        </ContextMenuSub>
                        <ContextMenuSeparator />
                        <ContextMenuItem onClick={() => handleArchive(item.id)}>
                          <Archive className="mr-2 h-4 w-4" /> Archive
                        </ContextMenuItem>
                      </>
                    )}
                    <ContextMenuSeparator />
                    <ContextMenuItem
                      className="text-destructive focus:bg-destructive focus:text-white"
                      onClick={() => handleDeleteWithToast(item.id)}
                    >
                      <Trash2 className="mr-2 h-4 w-4" />
                      {profile?.trashDeletionMode === "immediate" ? "Delete permanently" : "Move to Trash"}
                    </ContextMenuItem>
                  </ContextMenuContent>
                </ContextMenu>
              ))}
            </div>
          )}
        </div>
      )}

      {starredItems.length === 0 && regularItems.length === 0 && (
        <div className="text-center py-12 text-muted-foreground">
          <FileText className="h-12 w-12 mx-auto mb-4 opacity-50" />
          <p>No items in this folder</p>
        </div>
      )}

      {/* Only show AI Learning Cards when in root folder */}
      {currentFolderId === null && <AILearningCards notes={notes} />}

      {/* Student ID Upload Modal */}
      <StudentIDUploadModal
        isOpen={showStudentIDModal}
        onClose={() => setShowStudentIDModal(false)}
        onSuccess={() => {
          setShowStudentIDModal(false)
        }}
      />

      {/* Rename Item Dialog */}
      <Dialog
        open={renameDialogOpen}
        onOpenChange={(open) => {
          setRenameDialogOpen(open)
          if (!open) {
            setItemToRename(null)
            setNewItemName("")
          }
        }}
      >
        <DialogContent className="sm:max-w-[425px]">
          <DialogHeader>
            <DialogTitle>
              Rename {itemToRename?.isFolder ? "Folder" : "Note"}
            </DialogTitle>
            <DialogDescription>
              Enter a new name for this {itemToRename?.isFolder ? "folder" : "note"}.
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-4 py-4">
            <Input
              id="folder-name"
              value={newItemName}
              onChange={(e) => setNewItemName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault()
                  handleRenameConfirm()
                }
                if (e.key === "Escape") {
                  setRenameDialogOpen(false)
                }
              }}
              placeholder="Item name"
              autoFocus
              maxLength={100}
            />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setRenameDialogOpen(false)}>
              Cancel
            </Button>
            <Button onClick={handleRenameConfirm} disabled={!newItemName.trim()}>
              Rename
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Move Conflict Dialog */}
      <Dialog
        open={moveConflictDialogOpen}
        onOpenChange={(open) => {
          setMoveConflictDialogOpen(open)
          if (!open) {
            setPendingMove(null)
            setIsResolvingMoveConflict(false)
          }
        }}
      >
        <DialogContent className="sm:max-w-[520px]">
          <DialogHeader>
            <DialogTitle>Name conflict</DialogTitle>
            <DialogDescription>
              Some items already exist in {pendingMove?.targetFolderId === null
                ? "My Notes"
                : notes.find((note) => note.id === pendingMove?.targetFolderId)?.title || "this folder"}. Choose whether to keep both by auto-renaming the moved items.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2 text-sm">
            {pendingMove?.conflicts.map((item) => (
              <div key={item.id} className="flex items-center justify-between gap-2">
                <span className="text-muted-foreground">
                  {item.isFolder ? "Folder" : "Note"}
                </span>
                <span className="flex-1 truncate">{item.title}</span>
              </div>
            ))}
          </div>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => {
                setMoveConflictDialogOpen(false)
                setPendingMove(null)
              }}
            >
              Cancel
            </Button>
            <Button
              onClick={() => {
                if (!pendingMove || isResolvingMoveConflict) return
                const move = pendingMove
                setIsResolvingMoveConflict(true)
                setMoveConflictDialogOpen(false)
                setPendingMove(null)
                void (async () => {
                  const { updates } = buildMoveUpdates(
                    move.itemIds,
                    move.targetFolderId,
                    true,
                  )
                  await applyMoveUpdates(updates, move.source, move.itemIds)
                  setIsResolvingMoveConflict(false)
                })()
              }}
              disabled={isResolvingMoveConflict}
            >
              Keep Both
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
