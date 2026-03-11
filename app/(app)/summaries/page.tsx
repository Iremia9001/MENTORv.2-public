"use client"

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import {
  FileCheck,
  Loader2,
  Sparkles,
  Search,
  FileText,
  StickyNote,
  ArrowUp,
  ArrowDown,
  Copy,
  CheckCircle2,
  Clock,
  Timer,
  Hourglass,
  List,
  AlignLeft,
  Layers,
  Trash2,
  MoreVertical,
  Info,
} from "lucide-react"
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { Checkbox } from "@/components/ui/checkbox"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { useState, useEffect, Suspense } from "react"
import { useSearchParams, useRouter } from "next/navigation"
import { useToast } from "@/hooks/use-toast"
import { Badge } from "@/components/ui/badge"
import { Input } from "@/components/ui/input"
import { cn } from "@/lib/utils"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Label } from "@/components/ui/label"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { useNotes } from "@/contexts/notes-context"
import { useSession } from "next-auth/react"
import { useVerificationStatus } from "@/hooks/use-verification-status"
import { NotePreview } from "@/components/notes/note-preview"
import { sanitizeSearchQuery } from "@/lib/text-security"

type SummaryNote = {
  id: string
  title: string
  type: "uploaded" | "created"
  date: string
  category: string
  categories: string[]
  color?: string
}

type RecentSummary = {
  id: string
  noteId: number
  summary: string
  style: string
  lengthLabel: string
  createdAt: string
}

function SummariesPageContent() {
  const searchParams = useSearchParams()
  const router = useRouter()
  const { notes } = useNotes()
  const { data: session } = useSession()
  const { isVerified } = useVerificationStatus()
  const [selectedNote, setSelectedNote] = useState<string | null>(null)
  const [searchQuery, setSearchQuery] = useState("")
  const [isGenerating, setIsGenerating] = useState(false)
  const [generationCount, setGenerationCount] = useState(0)
  const [recentSummaries, setRecentSummaries] = useState<RecentSummary[]>([])
  const [isLoadingSummaries, setIsLoadingSummaries] = useState(true)
  const [historySummaries, setHistorySummaries] = useState<RecentSummary[]>([])
  const [isLoadingHistory, setIsLoadingHistory] = useState(true)
  const [viewSummary, setViewSummary] = useState<RecentSummary | null>(null)
  const [sortBy, setSortBy] = useState("recent")
  const [sortOrder, setSortOrder] = useState<"asc" | "desc">("asc")
  const [summaryLength, setSummaryLength] = useState("")
  const [summaryStyle, setSummaryStyle] = useState("")
  const [customLength, setCustomLength] = useState("")
  const [selectedSummaries, setSelectedSummaries] = useState<string[]>([])
  const [historySearch, setHistorySearch] = useState("")
  const [historyStyleFilter, setHistoryStyleFilter] = useState("all")
  const [historySortBy, setHistorySortBy] = useState("recent")
  const [isDeleting, setIsDeleting] = useState(false)
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false)
  const [summaryToDelete, setSummaryToDelete] = useState<string | "bulk" | null>(null)

  // Derived Navigation State (Source of Truth: URL)
  const activeTab = searchParams.get("tab") === "history" ? "history" : "generate"
  const historyPage = parseInt(searchParams.get("page") || "1") || 1

  // URL Update Helper
  const updateUrl = (params: Record<string, string | null>) => {
    const nextParams = new URLSearchParams(searchParams.toString())
    Object.entries(params).forEach(([key, value]) => {
      if (value === null) nextParams.delete(key)
      else nextParams.set(key, value)
    })
    router.replace(`/summaries?${nextParams.toString()}`, { scroll: false })
  }
  const HISTORY_PAGE_SIZE = 5

  // Load generation count from localStorage
  useEffect(() => {
    if (typeof window !== "undefined") {
      const savedCount = localStorage.getItem("summaryGenerationCount")
      const savedDate = localStorage.getItem("summaryGenerationDate")
      const today = new Date().toDateString()

      if (savedDate === today && savedCount) {
        setGenerationCount(Number.parseInt(savedCount, 10))
      } else {
        setGenerationCount(0)
        localStorage.setItem("summaryGenerationDate", today)
      }
    }
  }, [])

  // Fetch recent summaries from API
  useEffect(() => {
    const fetchRecentSummaries = async () => {
      if (!session?.user?.id) {
        setIsLoadingSummaries(false)
        return
      }

      try {
        const response = await fetch("/api/summaries/recent")

        if (!response.ok) {
          throw new Error("Failed to fetch summaries")
        }

        const data = await response.json()
        setRecentSummaries(data.summaries || [])
      } catch (error) {
        console.error("Error fetching recent summaries:", error)
        setRecentSummaries([])
      } finally {
        setIsLoadingSummaries(false)
      }
    }

    fetchRecentSummaries()
  }, [session?.user?.id])

  useEffect(() => {
    const fetchHistorySummaries = async () => {
      if (!session?.user?.id) {
        setIsLoadingHistory(false)
        return
      }

      try {
        const response = await fetch("/api/summaries/history")

        if (!response.ok) {
          throw new Error("Failed to fetch summaries")
        }

        const data = await response.json()
        setHistorySummaries(data.summaries || [])
      } catch (error) {
        console.error("Error fetching summary history:", error)
        setHistorySummaries([])
      } finally {
        setIsLoadingHistory(false)
      }
    }

    fetchHistorySummaries()
  }, [session?.user?.id])

  // Consolidated Navigation & Sort State Synchronization
  useEffect(() => {
    if (typeof window === "undefined") return

    // Sync localStorage back to state (One-time and on-change)
    const savedBy = localStorage.getItem("summaries_sortBy")
    const savedOrder = localStorage.getItem("summaries_sortOrder")
    const savedHistoryBy = localStorage.getItem("summaries_history_sortBy")

    if (savedBy && savedBy !== sortBy && ["recent", "modified", "alphabetical"].includes(savedBy)) setSortBy(savedBy)
    if (savedOrder && savedOrder !== sortOrder && (savedOrder === "asc" || savedOrder === "desc")) setSortOrder(savedOrder as "asc" | "desc")
    if (savedHistoryBy && savedHistoryBy !== historySortBy && ["recent", "oldest", "alphabetical"].includes(savedHistoryBy)) setHistorySortBy(savedHistoryBy)
  }, [sortBy, sortOrder, historySortBy])


  // Maximum generations for unverified users: 3 per day
  const MAX_GENERATIONS_UNVERIFIED = 3
  const { toast } = useToast()

  const allNotes: SummaryNote[] = (notes || [])
    .filter((note) => !note.deleted && !note.archived && !note.isFolder)
    .map((note) => ({
      id: String(note.id),
      title: note.title,
      type: note.type === "uploaded" ? "uploaded" : "created",
      date: note.timestamp,
      category: note.category,
      categories: note.categories && note.categories.length > 0
        ? note.categories
        : note.category
          ? [note.category]
          : [],
      color: note.color,
    }))

  // Handle note selection from dashboard
  // Using `notes` (the stable source) instead of `allNotes` (re-created every render)
  useEffect(() => {
    const noteId = searchParams.get("noteId")
    if (!noteId || !notes || notes.length === 0) return
    const filteredNotesList = notes.filter((n) => !n.deleted && !n.archived && !n.isFolder)
    if (filteredNotesList.length === 0) return
    const note = filteredNotesList.find((n) => String(n.id) === noteId) ?? filteredNotesList[0]
    setSelectedNote(String(note.id))
    toast({
      title: "File selected",
      description: `Selected "${note.title}" for summary generation.`,
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [notes, searchParams])

  const toggleSortOrder = () => {
    const next = sortOrder === "asc" ? "desc" : "asc"
    setSortOrder(next)
    if (typeof window !== "undefined") localStorage.setItem("summaries_sortOrder", next)
  }

  const handleGenerate = async () => {
    if (!selectedNote) {
      toast({
        title: "Error",
        description: "Please select a note first.",
        variant: "destructive",
      })
      return
    }

    // Check generation limit for unverified users
    if (isVerified === false) {
      if (generationCount >= MAX_GENERATIONS_UNVERIFIED) {
        toast({
          title: "Generation Limit Reached",
          description: `You have reached the daily limit of ${MAX_GENERATIONS_UNVERIFIED} summaries. Please verify your account for unlimited access.`,
          variant: "destructive",
        })
        return
      }
    }

    const note = allNotes.find((n) => n.id === selectedNote)
    if (!note) {
      toast({
        title: "Error",
        description: "Selected note could not be found.",
        variant: "destructive",
      })
      return
    }

    const fullNote = notes.find((n) => String(n.id) === note.id)
    const noteContent = fullNote?.content || ""
    if (!noteContent.trim()) {
      toast({
        title: "Note is empty",
        description: "Selected note has no content. Please add content and try again.",
        variant: "destructive",
      })
      return
    }

    // Length Validation
    const wordCount = noteContent.trim().split(/\s+/).length
    const lengthLabel = customLength ? `${customLength} words` : summaryLength

    // Thresholds: short (~100-200), medium (~300-500), long (~800-1200)
    let isTooShort = false
    let suggestion = ""

    if (customLength) {
      const requestedWords = parseInt(customLength)
      if (requestedWords > wordCount * 1.5 && wordCount < 500) {
        isTooShort = true
        suggestion = `Your note only has ${wordCount} words. Requesting ${requestedWords} words might cause the AI to hallucinate or repeat information.`
      }
    } else if (summaryLength === "long" && wordCount < 300) {
      isTooShort = true
      suggestion = `This note is quite short (${wordCount} words). A "Long" summary might be repetitive. Consider "Medium" or "Short" instead.`
    } else if (summaryLength === "medium" && wordCount < 100) {
      isTooShort = true
      suggestion = `This note is very short (${wordCount} words). A "Medium" summary might add unnecessary fluff.`
    }

    if (isTooShort) {
      toast({
        title: "Length Warning",
        description: suggestion,
        variant: "warning", // Assuming a warning variant exists or defaults to destructive-like UI but with specific color
      })
      // We don't return early here, just warn the user. They can still click generate if they want.
      // But actually, the user requested "create a toast for user if length chosen... is not suitable".
      // Usually these warnings are blocking or non-blocking depending on UX. 
      // I'll make it non-blocking but very visible.
    }

    setIsGenerating(true)

    // Increment generation count for unverified users
    if (isVerified === false) {
      const newCount = generationCount + 1
      setGenerationCount(newCount)
      if (typeof window !== "undefined") {
        localStorage.setItem("summaryGenerationCount", newCount.toString())
      }
    }

    // Redirect to summary output page with loading state
    const params = new URLSearchParams({
      noteId: note.id,
      noteTitle: note.title,
      lengthLabel,
      style: summaryStyle,
    })
    router.push(`/summaries/output?${params.toString()}`)
  }

  const filteredNotes = allNotes
    .filter(
      (note) =>
        note.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
        note.categories.join(" ").toLowerCase().includes(searchQuery.toLowerCase()),
    )
    .sort((a, b) => {
      if (sortBy === "recent") {
        return sortOrder === "asc"
          ? new Date(a.date).getTime() - new Date(b.date).getTime()
          : new Date(b.date).getTime() - new Date(a.date).getTime()
      }
      if (sortBy === "modified") {
        return sortOrder === "asc"
          ? new Date(a.date).getTime() - new Date(b.date).getTime()
          : new Date(b.date).getTime() - new Date(a.date).getTime()
      }
      if (sortBy === "alphabetical") {
        return sortOrder === "asc" ? a.title.localeCompare(b.title) : b.title.localeCompare(a.title)
      }
      return 0
    })

  // Filter history summaries
  const filteredHistory = historySummaries
    .filter((item) => {
      const note = notes.find((n) => n.id === item.noteId)
      const noteTitle = note?.title || "Untitled Note"
      const matchesSearch = noteTitle.toLowerCase().includes(historySearch.toLowerCase())
      const matchesStyle = historyStyleFilter === "all" || item.style === historyStyleFilter
      return matchesSearch && matchesStyle
    })

  const historyTotalPages = Math.max(1, Math.ceil(filteredHistory.length / HISTORY_PAGE_SIZE))
  const historyPageSafe = Math.min(historyPage, historyTotalPages)
  const historyStartIndex = (historyPageSafe - 1) * HISTORY_PAGE_SIZE
  const paginatedHistory = filteredHistory.slice(
    historyStartIndex,
    historyStartIndex + HISTORY_PAGE_SIZE,
  )
    .sort((a, b) => {
      if (historySortBy === "recent") {
        return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
      }
      if (historySortBy === "oldest") {
        return new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()
      }
      if (historySortBy === "alphabetical") {
        const noteA = notes.find((n) => n.id === a.noteId)?.title || ""
        const noteB = notes.find((n) => n.id === b.noteId)?.title || ""
        return noteA.localeCompare(noteB)
      }
      return 0
    })

  const handleHistoryOpen = (item: RecentSummary) => {
    const note = notes.find((n) => n.id === item.noteId)
    const noteTitle = note?.title || "Untitled Note"
    const params = new URLSearchParams({
      noteId: String(item.noteId),
      noteTitle,
      lengthLabel: item.lengthLabel || "medium",
      style: item.style || "bullet-points",
      summaryId: item.id,
      source: "history",
      retTab: activeTab,
      retPage: String(historyPage),
    })
    router.push(`/summaries/output?${params.toString()}`)
  }

  const toggleSelectSummary = (id: string) => {
    setSelectedSummaries((prev) =>
      prev.includes(id) ? prev.filter((i) => i !== id) : [...prev, id]
    )
  }

  const toggleSelectAll = () => {
    if (selectedSummaries.length === paginatedHistory.length) {
      setSelectedSummaries([])
    } else {
      setSelectedSummaries(paginatedHistory.map((s) => s.id))
    }
  }

  const handleDeleteIndividual = (id: string, e: React.MouseEvent) => {
    e.stopPropagation()
    setSummaryToDelete(id)
    setDeleteConfirmOpen(true)
  }

  const handleDeleteSelected = () => {
    if (selectedSummaries.length === 0) return
    setSummaryToDelete("bulk")
    setDeleteConfirmOpen(true)
  }

  const confirmDelete = async () => {
    setIsDeleting(true)
    try {
      if (summaryToDelete === "bulk") {
        const response = await fetch("/api/summaries/bulk-delete", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ ids: selectedSummaries }),
        })
        if (!response.ok) throw new Error("Failed to delete summaries")

        setHistorySummaries((prev) => prev.filter((s) => !selectedSummaries.includes(s.id)))
        setRecentSummaries((prev) => prev.filter((s) => !selectedSummaries.includes(s.id)))
        setSelectedSummaries([])
        toast({ title: "Deleted", description: `${selectedSummaries.length} summaries deleted.` })
      } else if (summaryToDelete) {
        const response = await fetch(`/api/summaries/${summaryToDelete}`, {
          method: "DELETE",
        })
        if (!response.ok) throw new Error("Failed to delete summary")

        setHistorySummaries((prev) => prev.filter((s) => s.id !== summaryToDelete))
        setRecentSummaries((prev) => prev.filter((s) => s.id !== summaryToDelete))
        setSelectedSummaries((prev) => prev.filter((id) => id !== summaryToDelete))
        toast({ title: "Deleted", description: "Summary deleted." })
      }
    } catch (error) {
      console.error("Error deleting:", error)
      toast({ title: "Error", description: "Failed to delete summary.", variant: "destructive" })
    } finally {
      setIsDeleting(false)
      setDeleteConfirmOpen(false)
      setSummaryToDelete(null)
    }
  }

  return (
    <div className="space-y-6">
      {isGenerating && (
        <div className="fixed inset-0 z-50 bg-background/70 backdrop-blur-sm flex items-center justify-center">
          <div className="flex flex-col items-center gap-3">
            <Loader2 className="h-8 w-8 animate-spin text-primary" />
            <p className="text-sm text-muted-foreground">Generating your summary...</p>
          </div>
        </div>
      )}
      <div>
        <h2 className="text-3xl font-bold tracking-tight">Summaries</h2>
        <p className="text-muted-foreground mt-1">Create AI-powered summaries and view your history</p>
      </div>

      <Tabs value={activeTab} onValueChange={(v) => updateUrl({ tab: v, page: "1" })} className="w-full">
        <TabsList className="grid w-full max-w-md grid-cols-2">
          <TabsTrigger value="generate">Generate</TabsTrigger>
          <TabsTrigger value="history">History</TabsTrigger>
        </TabsList>

        <TabsContent value="generate" className="mt-6">

          <div className="flex gap-6">
            {/* Main Content */}
            <div className="flex-1">
              <Card>
                <CardContent className="pt-6 space-y-6">
                  {/* Search and Sort */}
                  <div className="flex items-center justify-between gap-4">
                    <div className="relative w-full max-w-sm">
                      <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                      <Input
                        placeholder="Search notes..."
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(sanitizeSearchQuery(e.target.value))}
                        className="pl-9"
                      />
                    </div>
                    <div className="flex items-center gap-2">
                      <Button variant="outline" size="sm" onClick={toggleSortOrder} className="h-9 gap-2">
                        {sortOrder === "asc" ? <ArrowUp className="h-4 w-4" /> : <ArrowDown className="h-4 w-4" />}
                      </Button>
                      <Select
                        value={sortBy}
                        onValueChange={(v) => {
                          setSortBy(v)
                          if (typeof window !== "undefined") localStorage.setItem("summaries_sortBy", v)
                        }}
                      >
                        <SelectTrigger className="w-[110px] h-9">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="recent">Time</SelectItem>
                          <SelectItem value="modified">Modified</SelectItem>
                          <SelectItem value="alphabetical">Name</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                  </div>

                  {/* Notes Grid */}
                  <div className="max-h-[420px] overflow-y-auto">
                    <div className="grid grid-cols-5 gap-3 pr-2">
                      {filteredNotes.length === 0 ? (
                        <p className="text-sm text-muted-foreground text-center py-8 col-span-full">No notes found</p>
                      ) : (
                        <>
                          {filteredNotes.map((note) => (
                            <Card
                              key={note.id}
                              onClick={() => setSelectedNote(prev => prev === note.id ? null : note.id)}
                              className={cn(
                                "hover:bg-accent/50 transition-colors cursor-pointer",
                                selectedNote === note.id && "border-primary bg-primary/10",
                              )}
                            >
                              <CardContent className="p-3">
                                <div
                                  className={cn(
                                    "mb-2 rounded-md h-24 overflow-hidden relative",
                                    note.color || "bg-muted",
                                  )}
                                >
                                  {(() => {
                                    const fullNote = notes.find((n) => String(n.id) === note.id)
                                    const noteContent = fullNote?.content || ""
                                    return noteContent && noteContent.trim().length > 0 ? (
                                      <div className="h-full w-full bg-card p-2 overflow-hidden select-none">
                                        <NotePreview content={noteContent} className="h-full" />
                                      </div>
                                    ) : (
                                      <div className="h-full flex items-center justify-center">
                                        {note.type === "uploaded" ? (
                                          <FileText className="h-6 w-6 text-muted-foreground" />
                                        ) : (
                                          <StickyNote className="h-6 w-6 text-muted-foreground" />
                                        )}
                                      </div>
                                    )
                                  })()}
                                </div>
                                <h3 className="font-medium text-xs line-clamp-2 mb-1.5">{note.title}</h3>
                                <div className="flex flex-col gap-0.5">
                                  <Badge variant="secondary" className="text-[10px] w-fit px-1.5 py-0">
                                    {note.category}
                                  </Badge>
                                </div>
                              </CardContent>
                            </Card>
                          ))}
                        </>
                      )}
                    </div>
                  </div>

                  {/* Divider */}
                  <div className="border-t pt-6" />

                  {/* Summary Settings */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                    {/* Summary Length */}
                    <div className="space-y-4">
                      <div>
                        <Label className="text-base font-semibold">Summary Length <span className="text-red-500">*</span></Label>
                        <p className="text-sm text-muted-foreground">Choose your preferred summary length</p>
                      </div>
                      <div className="space-y-2">
                        <div
                          onClick={() => {
                            setSummaryLength((prev) => (prev === "short" ? "" : "short"))
                            setCustomLength("")
                          }}
                          className={cn(
                            "flex items-start space-x-3 rounded-lg border-2 p-4 cursor-pointer transition-all hover:bg-accent/50",
                            summaryLength === "short" ? "border-primary bg-primary/5" : "border-border"
                          )}
                        >
                          <div
                            className={cn(
                              "rounded-full p-2 mt-0.5",
                              summaryLength === "short" ? "bg-primary/10" : "bg-muted"
                            )}
                          >
                            <Clock
                              className={cn(
                                "h-5 w-5",
                                summaryLength === "short" ? "text-primary" : "text-muted-foreground"
                              )}
                            />
                          </div>
                          <div className="flex-1">
                            <div className="font-medium">Short</div>
                            <p className="text-sm text-muted-foreground">1-2 min read</p>
                          </div>
                          {summaryLength === "short" && <CheckCircle2 className="h-5 w-5 text-primary mt-1" />}
                        </div>

                        <div
                          onClick={() => {
                            setSummaryLength((prev) => (prev === "medium" ? "" : "medium"))
                            setCustomLength("")
                          }}
                          className={cn(
                            "flex items-start space-x-3 rounded-lg border-2 p-4 cursor-pointer transition-all hover:bg-accent/50",
                            summaryLength === "medium" ? "border-primary bg-primary/5" : "border-border"
                          )}
                        >
                          <div
                            className={cn(
                              "rounded-full p-2 mt-0.5",
                              summaryLength === "medium" ? "bg-primary/10" : "bg-muted"
                            )}
                          >
                            <Timer
                              className={cn(
                                "h-5 w-5",
                                summaryLength === "medium" ? "text-primary" : "text-muted-foreground"
                              )}
                            />
                          </div>
                          <div className="flex-1">
                            <div className="font-medium">Medium</div>
                            <p className="text-sm text-muted-foreground">3-5 min read</p>
                          </div>
                          {summaryLength === "medium" && <CheckCircle2 className="h-5 w-5 text-primary mt-1" />}
                        </div>

                        <div
                          onClick={() => {
                            setSummaryLength((prev) => (prev === "long" ? "" : "long"))
                            setCustomLength("")
                          }}
                          className={cn(
                            "flex items-start space-x-3 rounded-lg border-2 p-4 cursor-pointer transition-all hover:bg-accent/50",
                            summaryLength === "long" ? "border-primary bg-primary/5" : "border-border"
                          )}
                        >
                          <div
                            className={cn(
                              "rounded-full p-2 mt-0.5",
                              summaryLength === "long" ? "bg-primary/10" : "bg-muted"
                            )}
                          >
                            <Hourglass
                              className={cn(
                                "h-5 w-5",
                                summaryLength === "long" ? "text-primary" : "text-muted-foreground"
                              )}
                            />
                          </div>
                          <div className="flex-1">
                            <div className="font-medium">Long</div>
                            <p className="text-sm text-muted-foreground">10+ min read</p>
                          </div>
                          {summaryLength === "long" && <CheckCircle2 className="h-5 w-5 text-primary mt-1" />}
                        </div>
                      </div>

                      <div className="pt-2 border-t">
                        <Label htmlFor="custom-length" className="text-sm font-medium flex items-center gap-1.5">
                          Custom Length
                          <span className="text-muted-foreground text-xs">(Optional)</span>
                          <TooltipProvider>
                            <Tooltip>
                              <TooltipTrigger asChild>
                                <Info className="h-3.5 w-3.5 text-muted-foreground cursor-help" />
                              </TooltipTrigger>
                              <TooltipContent>
                                <p className="max-w-[200px]">
                                  The number of words will be approximate and may vary based on content complexity.
                                </p>
                              </TooltipContent>
                            </Tooltip>
                          </TooltipProvider>
                        </Label>
                        <Input
                          id="custom-length"
                          type="number"
                          placeholder="(e.g. 500)"
                          value={customLength}
                          onChange={(e) => {
                            // Sanitize input: only allow digits, max 4 digits
                            const sanitized = e.target.value.replace(/[^\d]/g, "").slice(0, 4)
                            setCustomLength(sanitized)
                            if (sanitized) setSummaryLength("")
                          }}
                          onKeyDown={(e) => {
                            // Prevent non-numeric characters (except control keys)
                            if (
                              !/^\d$/.test(e.key) &&
                              !["Backspace", "Delete", "ArrowLeft", "ArrowRight", "Tab", "Enter"].includes(e.key)
                            ) {
                              e.preventDefault()
                            }
                          }}
                          onPaste={(e) => {
                            // Sanitize pasted content
                            e.preventDefault()
                            const pastedText = e.clipboardData.getData("text")
                            const sanitized = pastedText.replace(/[^\d]/g, "").slice(0, 4)
                            setCustomLength(sanitized)
                            if (sanitized) setSummaryLength("")
                          }}
                          className="mt-2 w-40"
                          min="50"
                          max="5000"
                        />
                      </div>
                    </div>

                    {/* Summary Style */}
                    <div className="space-y-4">
                      <div>
                        <Label className="text-base font-semibold">Summary Style <span className="text-red-500">*</span></Label>
                        <p className="text-sm text-muted-foreground">Choose your preferred summary style</p>
                      </div>
                      <div className="space-y-2">
                        <div
                          onClick={() => setSummaryStyle((prev) => (prev === "bullet-points" ? "" : "bullet-points"))}
                          className={cn(
                            "flex items-start space-x-3 rounded-lg border-2 p-4 cursor-pointer transition-all hover:bg-accent/50",
                            summaryStyle === "bullet-points" ? "border-primary bg-primary/5" : "border-border"
                          )}
                        >
                          <div
                            className={cn(
                              "rounded-full p-2 mt-0.5",
                              summaryStyle === "bullet-points" ? "bg-primary/10" : "bg-muted"
                            )}
                          >
                            <List
                              className={cn(
                                "h-5 w-5",
                                summaryStyle === "bullet-points" ? "text-primary" : "text-muted-foreground"
                              )}
                            />
                          </div>
                          <div className="flex-1">
                            <div className="font-medium">Bullet Points</div>
                            <p className="text-sm text-muted-foreground">Key points in list format</p>
                          </div>
                          {summaryStyle === "bullet-points" && <CheckCircle2 className="h-5 w-5 text-primary mt-1" />}
                        </div>

                        <div
                          onClick={() => setSummaryStyle((prev) => (prev === "paragraph" ? "" : "paragraph"))}
                          className={cn(
                            "flex items-start space-x-3 rounded-lg border-2 p-4 cursor-pointer transition-all hover:bg-accent/50",
                            summaryStyle === "paragraph" ? "border-primary bg-primary/5" : "border-border"
                          )}
                        >
                          <div
                            className={cn(
                              "rounded-full p-2 mt-0.5",
                              summaryStyle === "paragraph" ? "bg-primary/10" : "bg-muted"
                            )}
                          >
                            <AlignLeft
                              className={cn(
                                "h-5 w-5",
                                summaryStyle === "paragraph" ? "text-primary" : "text-muted-foreground"
                              )}
                            />
                          </div>
                          <div className="flex-1">
                            <div className="font-medium">Paragraph</div>
                            <p className="text-sm text-muted-foreground">Flowing narrative text</p>
                          </div>
                          {summaryStyle === "paragraph" && <CheckCircle2 className="h-5 w-5 text-primary mt-1" />}
                        </div>

                        <div
                          onClick={() => setSummaryStyle((prev) => (prev === "structured" ? "" : "structured"))}
                          className={cn(
                            "flex items-start space-x-3 rounded-lg border-2 p-4 cursor-pointer transition-all hover:bg-accent/50",
                            summaryStyle === "structured" ? "border-primary bg-primary/5" : "border-border"
                          )}
                        >
                          <div
                            className={cn(
                              "rounded-full p-2 mt-0.5",
                              summaryStyle === "structured" ? "bg-primary/10" : "bg-muted"
                            )}
                          >
                            <Layers
                              className={cn(
                                "h-5 w-5",
                                summaryStyle === "structured" ? "text-primary" : "text-muted-foreground"
                              )}
                            />
                          </div>
                          <div className="flex-1">
                            <div className="font-medium">Structured</div>
                            <p className="text-sm text-muted-foreground">Organized with sections</p>
                          </div>
                          {summaryStyle === "structured" && <CheckCircle2 className="h-5 w-5 text-primary mt-1" />}
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Divider */}
                  <div className="border-t pt-6" />

                  {/* Generate Button */}
                  <div className="flex items-center justify-between gap-4">
                    {isVerified === false && (
                      <p className="text-sm text-muted-foreground">
                        {generationCount < MAX_GENERATIONS_UNVERIFIED
                          ? `${MAX_GENERATIONS_UNVERIFIED - generationCount} generation(s) remaining today`
                          : "Daily limit reached. Verify your account for unlimited access."}
                      </p>
                    )}
                    <Button
                      onClick={handleGenerate}
                      disabled={
                        !selectedNote ||
                        isGenerating ||
                        (isVerified === false && generationCount >= MAX_GENERATIONS_UNVERIFIED) ||
                        (!summaryLength && !customLength) ||
                        !summaryStyle
                      }
                      className="w-fit px-6"
                    >
                      {isGenerating ? (
                        <>
                          <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                          Generating...
                        </>
                      ) : (
                        <>
                          <Sparkles className="mr-2 h-4 w-4" />
                          Generate Summary
                        </>
                      )}
                    </Button>
                  </div>
                </CardContent>
              </Card>
            </div>

            {/* Recent Summaries Sidebar */}
            <div className="w-80 shrink-0 hidden lg:block">
              <Card>
                <CardHeader>
                  <CardTitle>Recent Summaries</CardTitle>
                  <CardDescription>Your summary history</CardDescription>
                </CardHeader>
                <CardContent>
                  {isLoadingSummaries ? (
                    <div className="flex items-center justify-center py-8">
                      <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
                    </div>
                  ) : recentSummaries.length === 0 ? (
                    <div className="flex flex-col items-center justify-center py-8 text-center">
                      <FileCheck className="h-8 w-8 text-muted-foreground mb-2" />
                      <p className="text-sm text-muted-foreground">No summaries yet</p>
                      <p className="text-xs text-muted-foreground">Generate your first summary to see it here</p>
                    </div>
                  ) : (
                    <div className="space-y-2 max-h-[calc(100vh-250px)] overflow-y-auto">
                      {recentSummaries.map((item) => {
                        const note = notes.find((n) => n.id === item.noteId)
                        const noteTitle = note?.title || "Untitled Note"
                        const createdDate = new Date(item.createdAt)
                        const now = new Date()
                        const diffTime = Math.abs(now.getTime() - createdDate.getTime())
                        const diffDays = Math.floor(diffTime / (1000 * 60 * 60 * 24))
                        const diffWeeks = Math.floor(diffDays / 7)

                        let timeAgo = ""
                        if (diffDays === 0) timeAgo = "Today"
                        else if (diffDays < 7) timeAgo = `${diffDays} day${diffDays > 1 ? 's' : ''} ago`
                        else if (diffWeeks < 4) timeAgo = `${diffWeeks} week${diffWeeks > 1 ? 's' : ''} ago`
                        else timeAgo = createdDate.toLocaleDateString()

                        return (
                          <div
                            key={item.id}
                            className="p-3 rounded-lg border hover:bg-accent transition-colors cursor-pointer"
                            onClick={() => setViewSummary(item)}
                          >
                            <p className="text-sm font-medium line-clamp-2 mb-1">{noteTitle}</p>
                            <div className="flex items-center gap-2">
                              <p className="text-xs text-muted-foreground">{timeAgo}</p>
                              <Badge variant="outline" className="text-[10px] h-4 px-1">
                                {item.style === "bullet-points" ? "bullet" : item.style === "paragraph" ? "paragraph" : "structured"}
                              </Badge>
                            </div>
                          </div>
                        )
                      })}
                    </div>
                  )}
                </CardContent>
              </Card>
            </div>
          </div>
        </TabsContent>

        <TabsContent value="history" className="mt-6">
          <Card>
            <CardHeader>
              <CardTitle>Summary History</CardTitle>
              <CardDescription>View and manage all your generated summaries</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              {/* Filters */}
              <div className="flex flex-col sm:flex-row gap-3">
                <div className="relative flex-1">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                  <Input
                    placeholder="Search by note title..."
                    value={historySearch}
                    onChange={(e) => {
                      setHistorySearch(sanitizeSearchQuery(e.target.value))
                      updateUrl({ page: "1" })
                    }}
                    className="pl-9"
                  />
                </div>
                <Select
                  value={historyStyleFilter}
                  onValueChange={(v) => {
                    setHistoryStyleFilter(v)
                    updateUrl({ page: "1" })
                  }}
                >
                  <SelectTrigger className="w-full sm:w-[180px]">
                    <SelectValue placeholder="Filter by style" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All Styles</SelectItem>
                    <SelectItem value="bullet-points">Bullet Points</SelectItem>
                    <SelectItem value="paragraph">Paragraph</SelectItem>
                    <SelectItem value="structured">Structured</SelectItem>
                  </SelectContent>
                </Select>
                <Select
                  value={historySortBy}
                  onValueChange={(v) => {
                    setHistorySortBy(v)
                    updateUrl({ page: "1" })
                    if (typeof window !== "undefined") localStorage.setItem("summaries_history_sortBy", v)
                  }}
                >
                  <SelectTrigger className="w-full sm:w-[180px]">
                    <SelectValue placeholder="Sort by" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="recent">Most Recent</SelectItem>
                    <SelectItem value="oldest">Oldest First</SelectItem>
                    <SelectItem value="alphabetical">Alphabetical</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              {/* Bulk Actions */}
              {filteredHistory.length > 0 && (
                <div className="flex items-center justify-between py-2 border-b">
                  <div className="flex items-center gap-2">
                    <Checkbox
                      id="select-all"
                      checked={paginatedHistory.length > 0 && selectedSummaries.length === paginatedHistory.length}
                      onCheckedChange={toggleSelectAll}
                    />
                    <Label htmlFor="select-all" className="text-xs font-medium cursor-pointer">
                      Select All (Page)
                    </Label>
                  </div>
                  {selectedSummaries.length > 0 && (
                    <Button
                      variant="destructive"
                      size="sm"
                      onClick={handleDeleteSelected}
                      className="h-8 gap-2"
                      disabled={isDeleting}
                    >
                      <Trash2 className="h-4 w-4" />
                      Delete Selected ({selectedSummaries.length})
                    </Button>
                  )}
                </div>
              )}

              {/* History List */}
              {isLoadingHistory ? (
                <div className="flex items-center justify-center py-12">
                  <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
                </div>
              ) : filteredHistory.length === 0 ? (
                <div className="flex flex-col items-center justify-center py-12 text-center">
                  <FileCheck className="h-12 w-12 text-muted-foreground mb-3" />
                  <p className="text-sm font-medium">No summaries found</p>
                  <p className="text-xs text-muted-foreground mt-1">
                    {historySummaries.length === 0
                      ? "Generate your first summary to see it here"
                      : "Try adjusting your filters"}
                  </p>
                </div>
              ) : (
                <div className="grid gap-3">
                  {paginatedHistory.map((item) => {
                    const note = notes.find((n) => n.id === item.noteId)
                    const noteTitle = note?.title || "Untitled Note"
                    const noteType = note?.type || "created"
                    const createdDate = new Date(item.createdAt)

                    return (
                      <div
                        key={item.id}
                        className={cn(
                          "flex items-center gap-3 p-4 rounded-lg border hover:bg-accent/50 transition-colors cursor-pointer group",
                          selectedSummaries.includes(item.id) && "bg-accent/50 border-primary"
                        )}
                        onClick={() => handleHistoryOpen(item)}
                      >
                        <div onClick={(e) => e.stopPropagation()}>
                          <Checkbox
                            checked={selectedSummaries.includes(item.id)}
                            onCheckedChange={() => toggleSelectSummary(item.id)}
                          />
                        </div>
                        <div className="flex-1 flex items-start justify-between gap-4">
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center gap-2 mb-2">
                              {noteType === "uploaded" ? (
                                <FileText className="h-4 w-4 text-muted-foreground shrink-0" />
                              ) : (
                                <StickyNote className="h-4 w-4 text-muted-foreground shrink-0" />
                              )}
                              <h3 className="font-medium text-sm truncate group-hover:text-foreground">{noteTitle}</h3>
                            </div>
                            <div className="flex flex-wrap items-center gap-2">
                              <Badge variant="secondary" className="text-xs bg-secondary hover:bg-secondary">
                                {item.style === "bullet-points" ? "Bullet Points" : item.style === "paragraph" ? "Paragraph" : "Structured"}
                              </Badge>
                              <Badge variant="secondary" className="text-xs bg-secondary hover:bg-secondary">
                                {item.lengthLabel}
                              </Badge>
                              <div className="flex items-center gap-1 text-xs text-muted-foreground group-hover:text-foreground">
                                <Clock className="h-3 w-3" />
                                {createdDate.toLocaleDateString("en-US", {
                                  month: "short",
                                  day: "numeric",
                                  year: "numeric",
                                  hour: "numeric",
                                  minute: "2-digit"
                                })}
                              </div>
                            </div>
                          </div>
                          <div className="flex items-center gap-2">
                            <div className="text-xs font-medium text-muted-foreground group-hover:text-primary transition-colors">
                              View
                            </div>
                            <DropdownMenu>
                              <DropdownMenuTrigger asChild onClick={(e) => e.stopPropagation()}>
                                <Button variant="ghost" size="icon" className="h-8 w-8">
                                  <MoreVertical className="h-4 w-4" />
                                </Button>
                              </DropdownMenuTrigger>
                              <DropdownMenuContent align="end">
                                <DropdownMenuItem
                                  className="text-destructive focus:text-destructive"
                                  onClick={(e) => handleDeleteIndividual(item.id, e)}
                                >
                                  <Trash2 className="h-4 w-4 mr-2" />
                                  Delete
                                </DropdownMenuItem>
                              </DropdownMenuContent>
                            </DropdownMenu>
                          </div>
                        </div>
                      </div>
                    )
                  })}
                </div>
              )}
              {filteredHistory.length > 0 && historyTotalPages > 1 && (
                <div className="flex items-center justify-between pt-2">
                  <p className="text-xs text-muted-foreground">
                    Page {historyPageSafe} of {historyTotalPages}
                  </p>
                  <div className="flex gap-2">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => updateUrl({ page: String(Math.max(historyPage - 1, 1)) })}
                      disabled={historyPageSafe === 1}
                    >
                      Previous
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => updateUrl({ page: String(Math.min(historyPage + 1, historyTotalPages)) })}
                      disabled={historyPageSafe === historyTotalPages}
                    >
                      Next
                    </Button>
                  </div>
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      {/* Summary View Dialog */}
      <Dialog open={viewSummary !== null} onOpenChange={(open) => !open && setViewSummary(null)}>
        <DialogContent className="max-w-2xl max-h-[80vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <FileCheck className="h-5 w-5" />
              {viewSummary && notes.find((n) => n.id === viewSummary.noteId)?.title}
            </DialogTitle>
            <DialogDescription className="flex items-center gap-3 pt-2">
              <Badge variant="outline" className="text-xs">
                {viewSummary?.lengthLabel || "medium"}
              </Badge>
              <Badge variant="outline" className="text-xs">
                {viewSummary?.style === "bullet-points" ? "Bullet Points" : viewSummary?.style === "paragraph" ? "Paragraph" : "Structured"}
              </Badge>
            </DialogDescription>
          </DialogHeader>
          {viewSummary && (
            <div className="space-y-4 mt-4">
              <div className="prose prose-sm dark:prose-invert max-w-none bg-muted/50 p-4 rounded-lg border">
                <div
                  className="text-sm leading-relaxed font-normal"
                  dangerouslySetInnerHTML={{ __html: viewSummary.summary }}
                />
              </div>
              <div className="flex gap-2 justify-end pt-4 border-t">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    // Create a temporary element to extract text without HTML tags
                    const tempDiv = document.createElement('div')
                    tempDiv.innerHTML = viewSummary.summary
                    const textContent = tempDiv.textContent || tempDiv.innerText || ''
                    navigator.clipboard.writeText(textContent)
                    toast({
                      title: "Copied",
                      description: "Summary copied to clipboard",
                    })
                  }}
                >
                  <Copy className="h-4 w-4 mr-2" />
                  Copy
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setViewSummary(null)}
                >
                  Close
                </Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* Delete Confirmation Modal */}
      <AlertDialog open={deleteConfirmOpen} onOpenChange={setDeleteConfirmOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Are you sure?</AlertDialogTitle>
            <AlertDialogDescription>
              {summaryToDelete === "bulk"
                ? `This will permanently delete ${selectedSummaries.length} summaries. This action cannot be undone.`
                : "This will permanently delete this summary. This action cannot be undone."}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={confirmDelete}
            >
              {isDeleting ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : <Trash2 className="h-4 w-4 mr-2" />}
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}

export default function SummariesPage() {
  return (
    <Suspense fallback={<div className="flex items-center justify-center min-h-screen">Loading...</div>}>
      <SummariesPageContent />
    </Suspense>
  )
}
