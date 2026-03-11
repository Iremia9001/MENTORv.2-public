"use client"

import * as React from "react"

import { useState, useEffect, useRef } from "react"
import {
  ArrowLeft,
  Sparkles,
  Palette,
  Tag,
  MoreHorizontal,
  FileText,
  Upload,
  Download,
  AlertCircle,
  Loader2,
  CheckCircle2,
  Settings,
  Link as LinkIcon,
  Trash2,
  ExternalLink,
  Info,
  X,
  ChevronRight,
} from "lucide-react"
import { jsPDF } from "jspdf"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Badge } from "@/components/ui/badge"
import { Textarea } from "@/components/ui/textarea"
import { RichTextEditor } from "@/components/notes/rich-text-editor"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { useRouter, useSearchParams } from "next/navigation"
import { decodeHtmlEntities, formatDate } from "@/lib/utils"
import { cn } from "@/lib/utils"
import { useToast } from "@/hooks/use-toast"
import { Alert, AlertDescription } from "@/components/ui/alert"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { useNotes } from "@/contexts/notes-context"
import { useUser } from "@/contexts/user-context"
import type { Note } from "@/types/note"
import { isDefaultUntitledNote } from "@/types/note"
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip"
import { useVerificationStatus } from "@/hooks/use-verification-status"
import {
  buildExportBodyFromContent,
  normalizeExportText,
  generatePdfDocument,
} from "@/lib/note-export"
import { ManageCategoriesDialog } from "@/components/manage-categories-dialog"
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet"
import {
  NOTE_CATEGORY_LABELS,
  normalizeCategories,
  suggestCategories,
} from "@/lib/note-categories"
import { sanitizeSearchQuery, sanitizeUserText } from "@/lib/text-security"

// Allow picking up to 5 categories per note
const MAX_CATEGORIES = 5

const noteColors = [
  { name: "Default", value: "default", class: "bg-background" },
  { name: "Red", value: "red", class: "bg-red-50 dark:bg-red-950/20" },
  { name: "Orange", value: "orange", class: "bg-orange-50 dark:bg-orange-950/20" },
  { name: "Yellow", value: "yellow", class: "bg-yellow-50 dark:bg-yellow-950/20" },
  { name: "Green", value: "green", class: "bg-green-50 dark:bg-green-950/20" },
  { name: "Blue", value: "blue", class: "bg-blue-50 dark:bg-blue-950/20" },
  { name: "Purple", value: "purple", class: "bg-purple-50 dark:bg-purple-950/20" },
  { name: "Pink", value: "pink", class: "bg-pink-50 dark:bg-pink-950/20" },
]

const commonPhrases = [
  "Review for interview",
  "Practice coding problems",
  "Study data structures",
  "Meeting notes",
  "Project deadline",
  "Shopping list",
  "Book recommendations",
  "Ideas for project",
]

const ALLOWED_OCR_TYPES = [
  "application/pdf",
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/heic",
  "text/plain",
]
const MAX_OCR_FILE_SIZE = 10 * 1024 * 1024 // 10MB

export default function CreateNotePage() {
  const router = useRouter()
  const { toast } = useToast()
  const searchParams = useSearchParams()
  const initialNoteIdParam = searchParams?.get("noteId")
  const initialNoteId = initialNoteIdParam ? Number.parseInt(initialNoteIdParam, 10) : null
  const initialParentFolderIdParam = searchParams?.get("parentFolderId")
  const initialParentFolderId =
    initialParentFolderIdParam && !Number.isNaN(Number.parseInt(initialParentFolderIdParam, 10))
      ? Number.parseInt(initialParentFolderIdParam, 10)
      : null
  const fromTrash = searchParams?.get("fromTrash") === "1"
  const fromArchive = searchParams?.get("fromArchive") === "1"
  const fromFavorites = searchParams?.get("fromFavorites") === "1"
  const isReadOnly = fromTrash || fromArchive

  const [noteId, setNoteId] = useState<number | null>(initialNoteId && !Number.isNaN(initialNoteId) ? initialNoteId : null)
  const [noteTitle, setNoteTitle] = useState("")
  const [noteContent, setNoteContent] = useState("")
  const [titleHasBeenTouched, setTitleHasBeenTouched] = useState(false)
  const [createdAt, setCreatedAt] = useState<string | null>(null)
  const [updatedAt, setUpdatedAt] = useState<string | null>(null)
  const [selectedCategories, setSelectedCategories] = useState<string[]>(["Personal"])
  const [categoriesTouched, setCategoriesTouched] = useState(false)
  const [noteColor, setNoteColor] = useState("default")
  const [suggestions, setSuggestions] = useState<string[]>([])
  const [showSuggestions, setShowSuggestions] = useState(false)
  const [isSaving, setIsSaving] = useState(false)
  const [saveFailed, setSaveFailed] = useState(false)
  const [lastSavedSnapshot, setLastSavedSnapshot] = useState<{
    title: string
    content: string
    category: string
    categories: string[]
    color: string
  } | null>(null)
  const [isOcrOpen, setIsOcrOpen] = useState(false)
  const [isOcrLoading, setIsOcrLoading] = useState(false)
  const [ocrText, setOcrText] = useState("")
  const [ocrFileName, setOcrFileName] = useState("")
  const [ocrError, setOcrError] = useState("")
  const [noteReferences, setNoteReferences] = useState<any[]>([])
  const [isResourcesSheetOpen, setIsResourcesSheetOpen] = useState(false)
  const [isManageCategoriesOpen, setIsManageCategoriesOpen] = useState(false)
  const [showConflictDialog, setShowConflictDialog] = useState(false)

  const saveTimeoutRef = useRef<NodeJS.Timeout | null>(null)
  const syncChannelRef = useRef<BroadcastChannel | null>(null)
  const tabIdRef = useRef<string>(
    typeof crypto !== "undefined" && "randomUUID" in crypto
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(16).slice(2)}`,
  )
  const ocrInputRef = useRef<HTMLInputElement | null>(null)
  const isCreatingRef = useRef(false)
  const noteIdRef = useRef<number | null>(noteId)
  const [isLoadingNote, setIsLoadingNote] = useState<boolean>(!!noteId)
  const { setNotes, notes } = useNotes()
  const { profile, isLoading: isUserLoading } = useUser()
  const availableCategories = React.useMemo(() => {
    if (isUserLoading) return NOTE_CATEGORY_LABELS
    return profile?.customCategories && profile.customCategories.length > 0
      ? profile.customCategories
      : NOTE_CATEGORY_LABELS
  }, [isUserLoading, profile?.customCategories])

  const getSyncChannel = React.useCallback(() => {
    if (typeof window === "undefined") return null
    if (!syncChannelRef.current) {
      syncChannelRef.current = new BroadcastChannel("notes-sync")
    }
    return syncChannelRef.current
  }, [])

  const broadcastNoteUpdate = React.useCallback(
    (targetId: number) => {
      const payload = {
        type: "note-updated",
        noteId: targetId,
        senderId: tabIdRef.current,
      }

      const channel = getSyncChannel()
      if (!channel) return

      try {
        channel.postMessage(payload)
      } catch {
        try {
          channel.close()
        } catch {
          // Ignore cleanup errors
        }
        syncChannelRef.current = null

        const nextChannel = getSyncChannel()
        if (!nextChannel) return
        try {
          nextChannel.postMessage(payload)
        } catch (error) {
          console.error("Failed to broadcast note update:", error)
        }
      }
    },
    [getSyncChannel],
  )
  const hasUnsavedChanges = React.useCallback(() => {
    if (!lastSavedSnapshot) return false
    return (
      noteTitle !== lastSavedSnapshot.title ||
      noteContent !== lastSavedSnapshot.content ||
      selectedCategories.join(",") !== lastSavedSnapshot.categories.join(",") ||
      noteColor !== lastSavedSnapshot.color
    )
  }, [noteTitle, noteContent, selectedCategories, noteColor, lastSavedSnapshot])

  const fetchNote = React.useCallback(
    async (targetId: number, showLoading = true) => {
      if (!targetId) return
      try {
        if (showLoading) {
          setIsLoadingNote(true)
        }
        const res = await fetch(`/api/notes/${targetId}`)
        if (!res.ok) return
        const data = await res.json()
        const note = data.note as Note

        setNoteTitle(note.title ?? "")
        const normalizedCategories = normalizeCategories(
          note.categories ?? note.category ?? "Personal",
          // If profile is still loading, pass null for custom categories to allow any existing category
          isUserLoading ? null : availableCategories
        )
        setNoteContent(normalizeContentForDisplay(note.content ?? ""))
        setSelectedCategories(normalizedCategories.length > 0 ? normalizedCategories : ["Personal"])
        setNoteColor(note.color ?? "default")
        setCreatedAt(note.createdAt ?? note.timestamp)
        setUpdatedAt(note.updatedAt ?? note.timestamp)
        setNoteReferences(note.references || [])
        setTitleHasBeenTouched(true)
        setLastSavedSnapshot({
          title: note.title ?? "",
          content: normalizeContentForDisplay(note.content ?? ""),
          category: normalizedCategories[0] ?? "Personal",
          categories: normalizedCategories,
          color: note.color ?? "default",
        })
        setNotes((prev) =>
          prev.map((entry) => (entry.id === note.id ? { ...entry, ...note } : entry)),
        )
      } catch (error) {
        console.error("Failed to load note for editing:", error)
      } finally {
        if (showLoading) {
          setIsLoadingNote(false)
        }
      }
    },
    [setNotes],
  )

  // Load existing note only when opening from URL (noteId in params). Don't refetch when we just created the note in-session.
  useEffect(() => {
    if (!noteId) {
      const nowIso = new Date().toISOString()
      setCreatedAt(nowIso)
      setUpdatedAt(nowIso)
      setIsLoadingNote(false)
      return
    }
    if (noteId !== initialNoteId) return
    void fetchNote(noteId, true)
    noteIdRef.current = noteId
  }, [noteId, initialNoteId, fetchNote])

  useEffect(() => {
    if (typeof window === "undefined") return

    const channel = getSyncChannel()
    if (!channel) return

    const handleMessage = (event: MessageEvent) => {
      const data = event.data as {
        type?: string
        noteId?: number
        senderId?: string
      }

      if (!data || data.type !== "note-updated") return
      if (!noteId || data.noteId !== noteId) return
      if (data.senderId === tabIdRef.current) return

      if (hasUnsavedChanges()) {
        setShowConflictDialog(true)
      } else {
        void fetchNote(noteId, false)
      }
    }

    channel.addEventListener("message", handleMessage)

    return () => {
      channel.removeEventListener("message", handleMessage)
      channel.close()
      if (syncChannelRef.current === channel) {
        syncChannelRef.current = null
      }
    }
  }, [noteId, fetchNote, getSyncChannel, toast])

  // Helper to extract plain text from JSON content for suggestions
  const extractPlainText = (jsonContent: string): string => {
    if (!jsonContent || jsonContent.trim() === "") return ""

    try {
      const parsed = JSON.parse(jsonContent)
      if (parsed && typeof parsed === "object" && parsed.type === "doc" && parsed.content) {
        const extractText = (node: any): string => {
          if (node.type === "text") {
            return decodeHtmlEntities(node.text || "")
          }
          if (node.content && Array.isArray(node.content)) {
            return node.content.map(extractText).join("")
          }
          return ""
        }
        return parsed.content.map(extractText).join(" ").trim()
      }
    } catch {
      // Not JSON, return as-is (plain text)
      return decodeHtmlEntities(jsonContent)
    }

    return decodeHtmlEntities(jsonContent)
  }

  const normalizeContentForDisplay = (rawContent: string) => {
    if (!rawContent) return ""

    try {
      const parsed = JSON.parse(rawContent)
      if (parsed && typeof parsed === "object" && parsed.type) {
        const decodeNode = (node: any): any => {
          if (node.type === "text") {
            return { ...node, text: decodeHtmlEntities(node.text || "") }
          }
          if (node.content && Array.isArray(node.content)) {
            return { ...node, content: node.content.map(decodeNode) }
          }
          return node
        }
        const decoded = decodeNode(parsed)
        return JSON.stringify(decoded)
      }
    } catch {
      // Not JSON, fall through
    }

    return decodeHtmlEntities(rawContent)
  }

  const normalizeTitle = (value: string) => value.trim().toLowerCase()

  const stripCounterSuffix = (value: string) => {
    const match = value.trim().match(/^(.*?)(?:\s\((\d+)\))?$/)
    if (!match) return value.trim()
    return match[1].trim() || value.trim()
  }

  const getUniqueTitle = (baseTitle: string) => {
    const base = stripCounterSuffix(baseTitle) || baseTitle
    const existingTitles = new Set(
      notes
        .filter((note) =>
          note.parentFolderId === initialParentFolderId &&
          !note.isFolder &&
          note.id !== noteId &&
          !note.deleted,
        )
        .map((note) => normalizeTitle(note.title)),
    )

    if (!existingTitles.has(normalizeTitle(base))) {
      return base
    }

    let counter = 2
    while (existingTitles.has(normalizeTitle(`${base} (${counter})`))) {
      counter += 1
    }
    return `${base} (${counter})`
  }

  const hasTitleConflict = (title: string) =>
    notes.some((note) =>
      note.parentFolderId === initialParentFolderId &&
      !note.isFolder &&
      note.id !== noteId &&
      !note.deleted &&
      normalizeTitle(note.title) === normalizeTitle(title),
    )

  const handleContentChange = (value: string) => {
    setNoteContent(value)

    // Extract plain text for suggestions
    const plainText = extractPlainText(value)

    if (plainText.length > 2) {
      const matches = commonPhrases.filter((phrase) => phrase.toLowerCase().startsWith(plainText.toLowerCase().trim()))
      setSuggestions(matches.slice(0, 3))
      setShowSuggestions(matches.length > 0)
    } else {
      setShowSuggestions(false)
    }
  }

  const handleNotePageContextMenu = (event: React.MouseEvent<HTMLDivElement>) => {
    if (isReadOnly) return
    const target = event.target as HTMLElement
    if (target.closest("input,textarea,button,select,option,[role='menu'],[role='dialog'],[contenteditable='true']")) {
      return
    }

    event.preventDefault()
    window.dispatchEvent(
      new CustomEvent("open-formatting-toolbar", {
        detail: { top: event.clientY, left: event.clientX },
      }),
    )
  }

  const applySuggestion = (suggestion: string) => {
    // Convert plain text suggestion to JSON format
    const jsonContent = JSON.stringify({
      type: "doc",
      content: suggestion.split("\n").map((line) => ({
        type: "paragraph",
        content: line ? [{ type: "text", text: line }] : [],
      })),
    })
    setNoteContent(jsonContent)
    setShowSuggestions(false)
  }

  const openOcrPicker = () => {
    ocrInputRef.current?.click()
  }

  const handleUnlinkResource = async (url: string) => {
    if (!noteId) return
    try {
      const response = await fetch("/api/resources/unlink", {
        method: "POST",
        body: JSON.stringify({ noteId: Number(noteId), url })
      })

      if (response.ok) {
        setNoteReferences(prev => prev.filter(ref => ref.url !== url))
        toast({
          title: "Reference Removed",
          description: "This source has been unlinked from your note.",
        })
      }
    } catch (err) {
      console.error("Unlink failed", err)
    }
  }

  const appendOcrTextToNote = (text: string) => {
    const trimmed = text.trim()
    if (!trimmed) return

    setNoteContent((prev) => {
      const normalizedText = trimmed.replace(/\r\n/g, "\n")
      const lines = normalizedText.split("\n")
      const newParagraphs = lines.map((line) => ({
        type: "paragraph",
        content: line ? [{ type: "text", text: line }] : [],
      }))

      if (!prev || !prev.trim()) {
        return JSON.stringify({ type: "doc", content: newParagraphs })
      }

      try {
        const parsed = JSON.parse(prev)
        if (parsed && parsed.type === "doc" && Array.isArray(parsed.content)) {
          const merged = {
            ...parsed,
            content: [...parsed.content, ...newParagraphs],
          }
          return JSON.stringify(merged)
        }
      } catch {
        // Treat as plain text if not valid JSON
      }

      const separator = prev.endsWith("\n") ? "" : "\n"
      return `${prev}${separator}${normalizedText}`
    })
  }

  const handleOcrUpload = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const files = event.target.files
    if (!files || files.length === 0) return

    const file = files[0]
    event.target.value = ""
    setOcrError("")
    setOcrText("")
    setOcrFileName(file.name)

    if (!ALLOWED_OCR_TYPES.includes(file.type)) {
      setOcrError("File type is not supported. Use PDF, JPG, PNG, WEBP, or HEIC.")
      return
    }

    if (file.size > MAX_OCR_FILE_SIZE) {
      setOcrError("File exceeds 10MB limit.")
      return
    }

    setIsOcrLoading(true)
    try {
      const formData = new FormData()
      formData.append("file", file)

      const response = await fetch("/api/notes/ocr", {
        method: "POST",
        body: formData,
      })

      if (!response.ok) {
        let message = "Failed to extract text. Please try again."
        try {
          const errorData = (await response.json()) as { error?: string }
          if (errorData?.error) {
            message = errorData.error
          }
        } catch {
          try {
            const errorText = await response.text()
            if (errorText && errorText.length < 200) {
              message = errorText
            }
          } catch {
            // use default message
          }
        }
        setOcrError(message)
        if (process.env.NODE_ENV === "development") {
          console.error("OCR request failed:", response.status, message)
        }
        return
      }

      const data = (await response.json()) as { text?: string }
      if (!data.text) {
        setOcrError("No text was detected in the file.")
        return
      }

      setOcrText(data.text)
      setIsOcrOpen(true)
    } catch (error) {
      let message = "Failed to extract text. Please try again."
      if (typeof error === "string") {
        message = error
      } else if (error instanceof Error && error.message) {
        message = error.message
      } else if (error != null && typeof (error as { message?: string }).message === "string") {
        message = (error as { message: string }).message
      }
      if (process.env.NODE_ENV === "development") {
        console.error("OCR request failed:", error ?? message)
      }
      setOcrError(message)
    } finally {
      setIsOcrLoading(false)
    }
  }

  const { isVerified } = useVerificationStatus()
  const primaryCategory = selectedCategories[0] ?? "Personal"
  const categoryLabel = selectedCategories.length > 0 ? selectedCategories.join(", ") : "Personal"

  const areCategoriesEqual = (left: string[], right: string[]) => {
    if (left.length !== right.length) return false
    const leftSorted = [...left].sort()
    const rightSorted = [...right].sort()
    return leftSorted.every((value, index) => value === rightSorted[index])
  }

  const safeFetch = React.useCallback(async (input: RequestInfo | URL, init?: RequestInit) => {
    try {
      return await fetch(input, init)
    } catch (error) {
      if (error instanceof TypeError && error.message === "Failed to fetch") {
        return null
      }
      throw error
    }
  }, [])


  const handleExport = (format: "txt" | "pdf") => {
    if (isVerified === false) {
      toast({
        title: "Account Not Verified",
        description: "Your account is not yet verified. Please verify your account to export notes.",
        variant: "destructive",
      })
      return
    }

    const exportTitle = normalizeExportText(noteTitle)
    const exportCategories = normalizeExportText(categoryLabel)
    const exportBody = normalizeExportText(buildExportBodyFromContent(noteContent))
    const content = `${exportTitle}\n\nCategories: ${exportCategories}\nDate: ${formatDate(new Date())}\n\n${exportBody}`

    if (format === "txt") {
      const element = document.createElement("a")
      element.setAttribute("href", "data:text/plain;charset=utf-8," + encodeURIComponent(content))
      element.setAttribute("download", `${exportTitle || "note"}.txt`)
      element.style.display = "none"
      document.body.appendChild(element)
      element.click()
      document.body.removeChild(element)
      toast({
        title: "Exported",
        description: "Note exported as TXT",
      })
    } else {
      setIsSaving(true)
      generatePdfDocument(exportTitle, exportBody, exportCategories, noteContent)
        .then((blob) => {
          const url = window.URL.createObjectURL(blob)
          const a = document.createElement("a")
          a.href = url
          a.download = `${exportTitle || "note"}.pdf`
          document.body.appendChild(a)
          a.click()
          window.URL.revokeObjectURL(url)
          document.body.removeChild(a)

          toast({
            title: "Exported",
            description: "Note exported as PDF",
          })
        })
        .catch((error) => {
          console.error("PDF generation error", error)
          toast({
            title: "Export Failed",
            description: "Could not generate PDF. Please try again.",
            variant: "destructive",
          })
        })
        .finally(() => {
          setIsSaving(false)
        })
    }
  }

  const handleSave = async (applyTitle = false) => {
    // ALWAYS use the Ref for the ID during async operations to avoid stale closure issues
    const currentNoteId = noteIdRef.current

    const trimmedTitle = noteTitle.trim()
    let finalTitle = trimmedTitle ? trimmedTitle : getUniqueTitle("Untitled")

    // Automatically resolve title conflicts by appending a counter
    if (trimmedTitle && hasTitleConflict(trimmedTitle)) {
      finalTitle = getUniqueTitle(trimmedTitle)
    }

    const finalContent = noteContent.trim()
    const normalizedContent = normalizeContentForDisplay(noteContent)

    const payload = {
      title: finalTitle,
      content: normalizedContent,
      category: primaryCategory,
      categories: selectedCategories,
      color: noteColor === "default" ? undefined : noteColor,
      type: "created" as const,
      parentFolderId: initialParentFolderId,
    }

    // Skip if nothing changed compared to last saved snapshot
    // Note: compare with currentNoteId from ref
    if (
      lastSavedSnapshot &&
      lastSavedSnapshot.title === payload.title &&
      lastSavedSnapshot.content === payload.content &&
      lastSavedSnapshot.category === payload.category &&
      areCategoriesEqual(lastSavedSnapshot.categories, payload.categories) &&
      lastSavedSnapshot.color === (noteColor === "default" ? "default" : noteColor)
    ) {
      return
    }

    setIsSaving(true)
    try {
      if (!currentNoteId) {
        if (isCreatingRef.current) {
          return
        }
        isCreatingRef.current = true
        // Create new note
        const response = await safeFetch("/api/notes", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify(payload),
        })

        if (!response) {
          setSaveFailed(true)
          toast({
            title: "Couldn't save",
            description: "Check your connection. Changes will retry when you're back online.",
            variant: "destructive",
          })
          return
        }

        if (!response.ok) {
          let errorMessage = ""
          let suggestedTitle: string | undefined
          try {
            const data = (await response.json()) as { error?: string; suggestedTitle?: string }
            errorMessage = data?.error || ""
            suggestedTitle = data?.suggestedTitle
          } catch {
            errorMessage = await response.text()
          }

          if (response.status === 409) {
            const isConcurrent = errorMessage.toLowerCase().includes("concurrent edit")
            if (!isConcurrent && suggestedTitle && !noteId) {
              // Retry create once with server-suggested unique title (e.g. "Untitled (2)")
              const retryPayload = { ...payload, title: suggestedTitle }
              const retryResponse = await safeFetch("/api/notes", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(retryPayload),
              })
              if (retryResponse?.ok) {
                setSaveFailed(false)
                const retryData = await retryResponse.json()
                const created = retryData.note as Note
                if (applyTitle) setNoteTitle(suggestedTitle)
                setNoteId(created.id)
                noteIdRef.current = created.id
                setCreatedAt(created.createdAt ?? created.timestamp)
                setUpdatedAt(created.updatedAt ?? created.timestamp)
                setNotes((prev) => [...prev, created])
                setLastSavedSnapshot({
                  title: suggestedTitle,
                  content: retryPayload.content,
                  category: retryPayload.category,
                  categories: retryPayload.categories,
                  color: noteColor === "default" ? "default" : noteColor,
                })
                broadcastNoteUpdate(created.id)
                return
              }
            }
            if (process.env.NODE_ENV === "development") {
              console.error("Failed to save note:", response.status, errorMessage)
            }
            toast({
              title: isConcurrent ? "Sync conflict" : "Name already exists",
              description: isConcurrent
                ? "This note was updated elsewhere. Refresh and try again."
                : "Choose a different title for this note.",
              variant: "destructive",
            })
          }
          return
        }

        setSaveFailed(false)
        const data = await response.json()
        const created = data.note as Note
        if (applyTitle && !trimmedTitle) setNoteTitle(created.title)
        setNoteId(created.id)
        noteIdRef.current = created.id
        setCreatedAt(created.createdAt ?? created.timestamp)
        setUpdatedAt(created.updatedAt ?? created.timestamp)
        // Add new note into global context so it appears on dashboard without reload
        setNotes((prev) => [...prev, created])
        setLastSavedSnapshot({
          title: payload.title,
          content: payload.content,
          category: payload.category,
          categories: payload.categories,
          color: noteColor === "default" ? "default" : noteColor,
        })
        broadcastNoteUpdate(created.id)
      } else {
        // Update existing note
        const response = await safeFetch(`/api/notes/${currentNoteId}`, {
          method: "PATCH",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify(payload),
        })

        if (!response) {
          setSaveFailed(true)
          toast({
            title: "Couldn't save",
            description: "Check your connection. Changes will retry when you're back online.",
            variant: "destructive",
          })
          return
        }

        if (!response.ok) {
          let errorMessage = ""
          try {
            const data = await response.json()
            errorMessage = data?.error || ""
          } catch {
            errorMessage = await response.text()
          }
          // Don't log 404 errors if viewing from trash (note might be deleted)
          if (response.status === 404 && isReadOnly) {
            // Silently fail - note is in trash and shouldn't be updated
            return
          }
          console.error("Failed to update note:", response.status, errorMessage)
          if (response.status === 409) {
            const isConcurrent = errorMessage.toLowerCase().includes("concurrent edit")
            toast({
              title: isConcurrent ? "Sync conflict" : "Name already exists",
              description: isConcurrent
                ? "This note was updated elsewhere. Refresh and try again."
                : "Choose a different title for this note.",
              variant: "destructive",
            })
          }
          return
        }

        setSaveFailed(false)
        const data = await response.json()
        const updated = data.note as Note
        setUpdatedAt(updated.updatedAt ?? updated.timestamp)
        // Update existing note in global context
        setNotes((prev) =>
          prev.map((note) => (note.id === updated.id ? { ...note, ...updated } : note)),
        )
        setLastSavedSnapshot({
          title: payload.title,
          content: payload.content,
          category: payload.category,
          categories: payload.categories,
          color: noteColor === "default" ? "default" : noteColor,
        })
        broadcastNoteUpdate(updated.id)
      }
    } catch (error) {
      console.error("Unexpected error while saving note:", error)
    } finally {
      isCreatingRef.current = false
      setIsSaving(false)
    }
  }

  // Debounced autosave on changes (disabled when viewing from trash).
  // Skip autosave only when both title and content are empty; otherwise save but don't fill title with "Untitled (N)".
  const isEmptyNewNote = (): boolean => {
    if (noteId) return false
    const t = noteTitle.trim()
    const noTitle = !t || t === "Untitled" || /^Untitled\s*\(\d+\)$/.test(t)
    return noTitle && !noteContent.trim()
  }

  useEffect(() => {
    if (isReadOnly) return
    if (isEmptyNewNote()) {
      if (saveTimeoutRef.current) {
        clearTimeout(saveTimeoutRef.current)
        saveTimeoutRef.current = null
      }
      return
    }

    if (saveTimeoutRef.current) {
      clearTimeout(saveTimeoutRef.current)
    }

    saveTimeoutRef.current = setTimeout(() => {
      void handleSave(false) // autosave: do not put "Untitled (N)" in title field
    }, 1500)

    return () => {
      if (saveTimeoutRef.current) {
        clearTimeout(saveTimeoutRef.current)
      }
    }
  }, [noteTitle, noteContent, selectedCategories, noteColor, isReadOnly])

  const selectedColorClass = noteColors.find((c) => c.value === noteColor)?.class || "bg-background"

  return (
    <div className="min-h-screen bg-muted/30">
      <div className="sticky top-0 z-10 border-b bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/60">
        <div className="container max-w-4xl mx-auto px-4 py-3 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Button
              variant="ghost"
              size="icon"
              onClick={async () => {
                if (!isReadOnly) {
                  // If note already exists (e.g. from autosave), save in background and navigate immediately so we don't block.
                  // If note doesn't exist yet, we must await create so we don't lose it.
                  if (noteId) {
                    void handleSave(true)
                  } else {
                    await handleSave(true)
                  }
                }
                if (fromTrash) {
                  if (initialParentFolderId !== null) {
                    router.push(`/trash?folderId=${initialParentFolderId}`)
                  } else {
                    router.push("/trash")
                  }
                } else if (fromFavorites) {
                  if (initialParentFolderId !== null) {
                    router.push(`/favorites?folderId=${initialParentFolderId}`)
                  } else {
                    router.push("/favorites")
                  }
                } else if (fromArchive) {
                  router.push("/archived")
                } else {
                  if (initialParentFolderId !== null) {
                    router.push(`/dashboard?folderId=${initialParentFolderId}`)
                  } else {
                    router.push("/dashboard")
                  }
                }
              }}
            >
              <ArrowLeft className="h-4 w-4" />
            </Button>
          </div>
          <div className="flex items-center gap-2">
            {!isReadOnly && (
              <Tooltip>
                <TooltipTrigger asChild>
                  <Button variant="ghost" size="icon" onClick={openOcrPicker}>
                    <Upload className="h-4 w-4" />
                  </Button>
                </TooltipTrigger>
                <TooltipContent>
                  <p className="text-xs">Extract Handwriting | Allowed: PDF, PNG, JPG, WEBP, HEIC, TXT (max 10MB)</p>
                </TooltipContent>
              </Tooltip>
            )}
            {!isReadOnly && (
              <>
                <Tooltip>
                  <TooltipTrigger asChild>
                    <div>
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button variant="ghost" size="icon" disabled={isVerified === false}>
                            <Download className="h-4 w-4" />
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end">
                          <DropdownMenuLabel>Export As</DropdownMenuLabel>
                          <DropdownMenuSeparator />
                          <DropdownMenuItem onClick={() => handleExport("txt")} disabled={isVerified === false}>
                            Text (.txt)
                          </DropdownMenuItem>
                          <DropdownMenuItem onClick={() => handleExport("pdf")} disabled={isVerified === false}>
                            PDF (.pdf)
                          </DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </div>
                  </TooltipTrigger>
                  {isVerified === false && (
                    <TooltipContent>
                      <p>Your account is not yet verified</p>
                    </TooltipContent>
                  )}
                </Tooltip>
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button variant="ghost" size="icon">
                      <Palette className="h-4 w-4" />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end">
                    <DropdownMenuLabel>Page Color</DropdownMenuLabel>
                    <DropdownMenuSeparator />
                    <div className="grid grid-cols-4 gap-2 p-2">
                      {noteColors.map((color) => (
                        <button
                          key={color.value}
                          onClick={() => setNoteColor(color.value)}
                          className={cn(
                            "h-8 w-8 rounded-md border-2 transition-all",
                            color.class,
                            noteColor === color.value
                              ? "border-primary ring-2 ring-primary ring-offset-2"
                              : "border-border hover:border-primary/50",
                          )}
                          title={color.name}
                        />
                      ))}
                    </div>
                  </DropdownMenuContent>
                </DropdownMenu>
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button variant="ghost" size="icon">
                      <MoreHorizontal className="h-4 w-4" />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end">
                    <DropdownMenuLabel>Category</DropdownMenuLabel>
                    <DropdownMenuSeparator />
                    <div className="max-h-[200px] overflow-y-auto overflow-x-hidden">
                      {availableCategories.map((cat: string) => {
                        const isSelected = selectedCategories.includes(cat)
                        return (
                          <DropdownMenuItem
                            key={cat}
                            onSelect={(event) => event.preventDefault()}
                            onClick={() => {
                              setCategoriesTouched(true)
                              setSelectedCategories((prev) => {
                                if (isSelected) {
                                  const next = prev.filter((value) => value !== cat)
                                  return next.length > 0 ? next : ["Personal"]
                                }
                                if (prev.length >= MAX_CATEGORIES) return prev
                                return [...prev, cat]
                              })
                            }}
                          >
                            {cat}
                            {isSelected && " ✓"}
                          </DropdownMenuItem>
                        )
                      })}
                    </div>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem
                      onSelect={(event) => event.preventDefault()}
                      onClick={() => setIsManageCategoriesOpen(true)}
                    >
                      <Settings className="w-4 h-4 mr-2" />
                      Manage Categories
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </>
            )}
            {!isReadOnly && (
              <span className="text-xs text-muted-foreground inline-flex items-center gap-1 min-w-[62px] justify-end">
                {isSaving ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    Syncing
                  </>
                ) : saveFailed ? (
                  <>
                    <AlertCircle className="h-3.5 w-3.5 text-destructive" />
                    Couldn't save
                  </>
                ) : (
                  <>
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    Saved
                  </>
                )}
              </span>
            )}
            {fromTrash && <span className="text-xs text-muted-foreground">Read-only (from Trash)</span>}
            {fromArchive && <span className="text-xs text-muted-foreground">Read-only (from Archive)</span>}
          </div>
        </div>
      </div>

      <div className="container max-w-5xl mx-auto px-4 py-12">
        {isLoadingNote ? (
          <div
            className="flex items-center justify-center min-h-[40vh] text-muted-foreground"
            aria-live="polite"
            aria-busy="true"
          >
            <div className="text-center">
              <Loader2 className="h-8 w-8 animate-spin mx-auto mb-4" />
              <p>Loading note...</p>
            </div>
          </div>
        ) : (
          <div
            className={cn(
              "mx-auto max-w-[850px] min-h-[1100px] bg-background shadow-lg rounded-sm p-20 transition-colors note-page-shadow",
              selectedColorClass,
            )}
            onContextMenu={handleNotePageContextMenu}
          >
            <div className="space-y-8">
              {!isReadOnly && (
                <>
                  <input
                    ref={ocrInputRef}
                    id="ocr-upload"
                    type="file"
                    accept=".pdf,.png,.jpg,.jpeg,.webp,.heic,.txt"
                    onChange={handleOcrUpload}
                    aria-label="Upload a file for OCR"
                    className="hidden"
                  />
                  {isOcrLoading && (
                    <div className="flex items-center gap-2 text-xs text-muted-foreground">
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      Extracting text from {ocrFileName || "file"}...
                    </div>
                  )}
                  {ocrError && !isOcrLoading && (
                    <Alert variant="destructive">
                      <AlertCircle className="h-4 w-4" />
                      <AlertDescription>{ocrError}</AlertDescription>
                    </Alert>
                  )}
                </>
              )}
              <div className="flex items-center gap-2 min-w-0">
                <Input
                  placeholder="Untitled"
                  value={noteTitle}
                  onChange={(e) => {
                    // Allow spaces while typing; trim/normalize on exit/save instead.
                    // Also strip angle brackets to avoid HTML-like injection in titles.
                    const next = sanitizeUserText(e.target.value).replace(/[<>]/g, "").slice(0, 100)
                    setNoteTitle(next)
                    setTitleHasBeenTouched(true)
                  }}
                  maxLength={100}
                  onFocus={() => {
                    if (!titleHasBeenTouched) {
                      setTitleHasBeenTouched(true)
                    }
                  }}
                  onBlur={() => {
                    // Don't set "Untitled (N)" here; only save (and apply unique title) when leaving the editor
                  }}
                  readOnly={isReadOnly}
                  disabled={isReadOnly}
                  className={cn(
                    "text-5xl font-bold border-0 px-0 focus-visible:ring-0 focus-visible:ring-offset-0 placeholder:text-muted-foreground/30 bg-transparent leading-tight flex-1 min-w-0",
                    (() => {
                      if (!noteId || noteTitle !== "Untitled" || noteContent.trim()) return false
                      const currentNote: Note = {
                        id: noteId,
                        title: noteTitle,
                        type: "created",
                        category: primaryCategory,
                        timestamp: formatDate(updatedAt ? new Date(updatedAt) : createdAt ? new Date(createdAt) : new Date()),
                        createdAt: createdAt || undefined,
                        updatedAt: updatedAt || undefined,
                        content: noteContent,
                        starred: false,
                        archived: false,
                        deleted: false,
                        parentFolderId: initialParentFolderId,
                      }
                      return isDefaultUntitledNote(currentNote)
                    })() && "text-muted-foreground",
                  )}
                />
              </div>

              <div className="flex items-center gap-3 text-sm text-muted-foreground border-b pb-4">
                <FileText className="h-4 w-4" />
                <Tooltip>
                  <TooltipTrigger asChild>
                    <Badge variant="outline" className="gap-1">
                      <Tag className="h-3 w-3" />
                      {selectedCategories.slice(0, 2).join(", ")}
                      {selectedCategories.length > 2 && ` +${selectedCategories.length - 2}`}
                    </Badge>
                  </TooltipTrigger>
                  <TooltipContent>
                    <p className="text-xs">{categoryLabel}</p>
                  </TooltipContent>
                </Tooltip>
                <span>•</span>
                <span className="flex flex-col sm:flex-row sm:items-center gap-1">
                  <span>
                    Last Updated:{" "}
                    {formatDate(
                      updatedAt || createdAt || new Date(),
                      { year: "numeric", month: "short", day: "numeric" },
                    )}
                  </span>
                  <span className="hidden sm:inline">•</span>
                  <span>
                    Date Created:{" "}
                    {formatDate(
                      createdAt || updatedAt || new Date(),
                      { year: "numeric", month: "short", day: "numeric" },
                    )}
                  </span>
                </span>
                {noteReferences.length > 0 && (
                  <>
                    <span>•</span>
                    <Sheet open={isResourcesSheetOpen} onOpenChange={setIsResourcesSheetOpen}>
                      <SheetTrigger asChild>
                        <Badge
                          variant="outline"
                          className="px-2 py-0 h-4 bg-primary/10 text-primary border-primary/20 font-black text-[10px] flex items-center gap-1 uppercase tracking-tighter cursor-pointer hover:bg-primary/20 transition-all"
                        >
                          <LinkIcon className="h-3 w-3" />
                          {noteReferences.length} Sources
                        </Badge>
                      </SheetTrigger>
                      <SheetContent side="right" className="w-[400px] sm:w-[540px] p-0 border-l border-primary/10">
                        <div className="flex flex-col h-full bg-background/95 backdrop-blur-xl">
                          <SheetHeader className="p-8 pb-4 border-b border-primary/5">
                            <div className="flex items-center gap-3 mb-2">
                              <div className="w-10 h-10 rounded-2xl bg-primary/10 flex items-center justify-center">
                                <LinkIcon className="h-5 w-5 text-primary" />
                              </div>
                              <div>
                                <SheetTitle className="text-2xl font-black tracking-tighter">Linked Resources</SheetTitle>
                                <SheetDescription className="text-xs font-bold uppercase tracking-widest text-primary/60">
                                  Supporting Research for this Note
                                </SheetDescription>
                              </div>
                            </div>
                          </SheetHeader>

                          <div className="p-6">
                            <Alert className="bg-primary/5 border-primary/10 mb-6 font-medium">
                              <Info className="h-4 w-4 text-primary" />
                              <AlertDescription className="text-xs leading-relaxed">
                                <b className="text-primary uppercase tracking-wider block mb-1">Mentor's Perspective</b>
                                Linking resources provides quick access to your research while you write. It keeps your sources organized and easily accessible for citations and deeper reading.
                              </AlertDescription>
                            </Alert>

                            <div className="space-y-4">
                              {noteReferences.map((ref, i) => (
                                <div key={i} className="group p-4 rounded-2xl bg-muted/30 border border-primary/5 hover:border-primary/10 transition-all">
                                  <div className="flex items-start justify-between gap-4">
                                    <div className="min-w-0 flex-1">
                                      <h4 className="font-bold text-sm line-clamp-2 leading-snug group-hover:text-primary transition-colors mb-1">{ref.title}</h4>
                                      <p className="text-[10px] text-muted-foreground truncate font-medium opacity-60 mb-2">{ref.url}</p>
                                      <div className="flex items-center gap-2">
                                        <Badge variant="secondary" className="bg-primary/5 text-primary/70 text-[9px] font-black tracking-tighter px-1.5 py-0 h-4 rounded-md">
                                          {ref.type || "Source"}
                                        </Badge>
                                        <a href={ref.url} target="_blank" rel="noopener noreferrer" className="text-[10px] font-bold text-primary flex items-center gap-1 hover:underline">
                                          Visit Source <ExternalLink className="h-2.5 w-2.5" />
                                        </a>
                                      </div>
                                    </div>
                                    <Button
                                      variant="ghost"
                                      size="icon"
                                      onClick={() => handleUnlinkResource(ref.url)}
                                      className="h-8 w-8 rounded-xl bg-destructive/5 hover:bg-destructive hover:text-white transition-all text-destructive border border-destructive/10"
                                    >
                                      <Trash2 className="h-4 w-4" />
                                    </Button>
                                  </div>
                                </div>
                              ))}
                            </div>
                          </div>
                        </div>
                      </SheetContent>
                    </Sheet>
                  </>
                )}
              </div>

              <div className="relative">
                <RichTextEditor
                  content={noteContent}
                  onChange={handleContentChange}
                  placeholder="Start typing your notes here..."
                  editable={!isReadOnly}
                  className="border-0 px-0 bg-transparent"
                  minHeight="700px"
                />

                {showSuggestions && suggestions.length > 0 && (
                  <div className="absolute z-10 w-full max-w-md mt-1 bg-popover border border-border rounded-lg shadow-lg">
                    <div className="p-2 space-y-1">
                      <div className="flex items-center gap-2 px-2 py-1 text-xs text-muted-foreground">
                        <Sparkles className="h-3 w-3" />
                        AI Suggestions
                      </div>
                      {suggestions.map((suggestion, i) => (
                        <button
                          key={i}
                          onClick={() => applySuggestion(suggestion)}
                          className="w-full text-left px-3 py-2 text-sm rounded-md hover:bg-accent transition-colors"
                        >
                          {suggestion}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        <Dialog open={isOcrOpen} onOpenChange={setIsOcrOpen}>
          <DialogContent className="max-w-3xl p-0 overflow-hidden border-primary/10 shadow-2xl rounded-3xl">
            <div className="flex flex-col bg-background/95 backdrop-blur-xl">
              <DialogHeader className="p-8 pb-4 bg-muted/30 border-b border-primary/5">
                <div className="flex items-center gap-4">
                  <div className="w-12 h-12 rounded-2xl bg-primary/10 flex items-center justify-center">
                    <Sparkles className="h-6 w-6 text-primary animate-pulse" />
                  </div>
                  <div>
                    <DialogTitle className="text-2xl font-black tracking-tighter">Extracted Text</DialogTitle>
                    <DialogDescription className="text-sm font-bold uppercase tracking-widest text-primary/60">
                      Mentor's Intelligent Transcription
                    </DialogDescription>
                  </div>
                </div>
              </DialogHeader>

              <div className="p-8 pt-6">
                <Alert className="bg-primary/5 border-primary/10 mb-6 py-3">
                  <Info className="h-4 w-4 text-primary" />
                  <AlertDescription className="text-xs font-medium text-muted-foreground leading-relaxed">
                    Review and edit the extracted text before merging it into your note. Mentor preserves handwriting and structure where possible.
                  </AlertDescription>
                </Alert>

                <div className="relative group">
                  <div className="absolute -inset-1 bg-gradient-to-r from-primary/20 to-secondary/20 rounded-2xl blur opacity-25 group-hover:opacity-40 transition duration-1000 group-hover:duration-200"></div>
                  <Textarea
                    value={ocrText}
                    onChange={(event) => setOcrText(sanitizeUserText(event.target.value))}
                    className="relative min-h-[300px] max-h-[50vh] overflow-y-auto bg-background/80 border-primary/10 focus-visible:ring-primary/20 rounded-xl font-mono text-sm leading-relaxed p-6"
                  />
                </div>
              </div>

              <DialogFooter className="p-8 pt-0 flex sm:justify-between items-center gap-4">
                <Button
                  variant="ghost"
                  className="font-bold text-muted-foreground hover:text-destructive hover:bg-destructive/5"
                  onClick={() => {
                    setOcrText("")
                    setIsOcrOpen(false)
                  }}
                >
                  Discard Transcription
                </Button>
                <Button
                  className="bg-primary hover:bg-primary/90 text-primary-foreground font-black px-8 py-6 rounded-2xl shadow-lg hover:shadow-primary/20 transition-all flex items-center gap-2 group"
                  onClick={() => {
                    appendOcrTextToNote(ocrText)
                    setIsOcrOpen(false)
                  }}
                >
                  Merge into Note
                  <ChevronRight className="h-4 w-4 group-hover:translate-x-1 transition-transform" />
                </Button>
              </DialogFooter>
            </div>
          </DialogContent>
        </Dialog>

        <ManageCategoriesDialog
          open={isManageCategoriesOpen}
          onOpenChange={setIsManageCategoriesOpen}
        />

        <Dialog open={showConflictDialog} onOpenChange={setShowConflictDialog}>
          <DialogContent className="max-w-md">
            <DialogHeader>
              <DialogTitle>Conflict Detected</DialogTitle>
              <DialogDescription>
                This note was updated in another tab. Do you want to keep your unsaved changes or load the latest version?
              </DialogDescription>
            </DialogHeader>
            <DialogFooter className="flex-col sm:flex-row gap-2">
              <Button
                variant="outline"
                onClick={() => {
                  setShowConflictDialog(false)
                  toast({
                    title: "Note Overwritten",
                    description: "Your local changes were discarded.",
                  })
                  if (noteId) void fetchNote(noteId, false)
                }}
              >
                Load Latest
              </Button>
              <Button
                onClick={() => {
                  setShowConflictDialog(false)
                  toast({
                    title: "Keeping Local Changes",
                    description: "You are currently working on a version that might be outdated.",
                  })
                }}
              >
                Keep My Changes
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </div>
    </div>
  )
}
