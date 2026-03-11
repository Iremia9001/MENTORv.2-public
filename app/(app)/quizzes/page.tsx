"use client"

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import {
  ClipboardList,
  Loader2,
  Sparkles,
  CheckCircle2,
  XCircle,
  Search,
  FileText,
  StickyNote,
  ArrowLeft,
  ArrowUp,
  ArrowDown,
  RotateCcw,
  MessageSquare,
  ListChecks,
  Eye,
  Binary,
  PenLine,
  Smile,
  Zap,
  Flame,
  Clock,
  AlertCircle,
  Trash2,
  ChevronDown,
  ChevronRight,
  Play,
  Copy,
} from "lucide-react"
import React, { useState, useEffect, useCallback, Suspense, type ReactNode } from "react"
import { useSearchParams, useRouter } from "next/navigation"
import { useSession } from "next-auth/react"
import ReactMarkdown from "react-markdown"
import remarkGfm from "remark-gfm"
import remarkMath from "remark-math"
import rehypeKatex from "rehype-katex"
import "katex/dist/katex.min.css"
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group"
import { Label } from "@/components/ui/label"
import { Progress } from "@/components/ui/progress"
import { Badge } from "@/components/ui/badge"
import { Input } from "@/components/ui/input"
import { cn, isIdentificationCorrect } from "@/lib/utils"
import { formatMathForKatex } from "@/lib/math-format"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { useQuizContext } from "@/contexts/quiz-context"
import { useNotes } from "@/contexts/notes-context"
import { useToast } from "@/hooks/use-toast"
import { useVerificationStatus } from "@/hooks/use-verification-status"
import { useUser } from "@/contexts/user-context"
import { sanitizeSearchQuery } from "@/lib/text-security"
import { MAX_MC_OPTIONS, MIN_CUSTOM_QUESTIONS, MAX_CUSTOM_QUESTIONS } from "@/lib/quiz-constants"
import { NotePreview } from "@/components/notes/note-preview"
import type {
  MultipleChoiceQuestion,
  TrueFalseQuestion,
  IdentificationQuestion,
  QuizType,
  QuizAnswers,
  QuestionType,
} from "@/types/quiz"

type QuizNote = {
  id: string
  title: string
  type: "uploaded" | "created"
  date: string
  category: string
  categories: string[]
  color?: string
}

const normalizeLatexEscapes = (text: string) =>
  text.replace(/\u0008/g, "\\b").replace(/\u000c/g, "\\f")

type QuizQuestionWithType = (MultipleChoiceQuestion | TrueFalseQuestion | IdentificationQuestion) & {
  type: QuestionType
}

type RawQuizQuestion = {
  type?: QuestionType
  question?: unknown
  options?: unknown
  correctAnswer?: unknown
  explanation?: unknown
}

const resolveQuestionType = (value: unknown, fallback: QuestionType): QuestionType => {
  const normalized = String(value ?? "")
  if (normalized === "multiple-choice" || normalized === "true-false" || normalized === "identification") {
    return normalized
  }
  return fallback
}

const renderMathMarkdown = (text: string, className?: string) => (
  <ReactMarkdown
    className={className}
    remarkPlugins={[remarkGfm, remarkMath]}
    rehypePlugins={[rehypeKatex]}
    components={{
      p: ({ children }: { children?: ReactNode }) => <span>{children}</span>,
    }}
  >
    {formatMathForKatex(normalizeLatexEscapes(text))}
  </ReactMarkdown>
)

type RecentQuiz = {
  id: string
  noteId: string
  quizType: string
  quizTypes?: string[]
  numQuestions: number
  score?: number
  correctAnswers?: number
  incorrectAnswers?: number
  totalQuestions?: number
  difficulty?: "easy" | "medium" | "hard" | "n/a"
  resultId?: string
  createdAt: string
  attempts?: {
    id: string
    score: number
    correctAnswers: number
    incorrectAnswers: number
    totalQuestions: number
    createdAt: string
  }[]
}

type CustomQuiz = {
  id: string
  title: string
  subject: string
  difficulty?: "easy" | "medium" | "hard" | "n/a"
  questions: Array<{
    id?: string
    type?: "multiple-choice" | "true-false" | "identification"
    question: string
    options: string[]
    correctOptionIndex: number
    correctAnswer?: number
    explanation?: string
  }>
  timestamp: string
  createdAtISO?: string
  numQuestions?: number
  score?: number
  correctAnswers?: number
}

type CustomQuizQuestion = {
  id: string
  type: "multiple-choice" | "true-false" | "identification"
  question: string
  options: string[]
  correctAnswer: number
  explanation: string
}

type AiQuizListItem = {
  id: string
  noteId: string
  quizType: string
  quizTypes: string[]
  numQuestions: number
  difficulty: "easy" | "medium" | "hard"
  createdAt: string
  source: "ai"
}

type CreatedTabItem =
  | (CustomQuiz & { source: "custom" })
  | (AiQuizListItem & { title: string })

const normalizeCreatedQuestionType = (
  value: CustomQuiz["questions"][number]["type"] | undefined,
): "multiple-choice" | "true-false" | "identification" => {
  if (value === "multiple-choice" || value === "true-false" || value === "identification") {
    return value
  }
  return "multiple-choice"
}

function QuizzesPageContent() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const { setIsQuizActive } = useQuizContext()
  const { notes } = useNotes()
  const { data: session } = useSession()
  const { isVerified } = useVerificationStatus()
  const { profile: user } = useUser()
  const { toast } = useToast()
  const [selectedNote, setSelectedNote] = useState<string | null>(null)
  const [searchQuery, setSearchQuery] = useState("")
  const [isGenerating, setIsGenerating] = useState(false)
  const [generationCount, setGenerationCount] = useState(0)
  const [recentQuizzes, setRecentQuizzes] = useState<RecentQuiz[]>([])
  const [isLoadingQuizzes, setIsLoadingQuizzes] = useState(true)
  const [selectedRecentQuiz, setSelectedRecentQuiz] = useState<RecentQuiz | null>(null)
  const [historyQuizzes, setHistoryQuizzes] = useState<RecentQuiz[]>([])
  const [isLoadingHistory, setIsLoadingHistory] = useState(true)
  const [createdQuizzes, setCreatedQuizzes] = useState<CustomQuiz[]>([])
  const [aiQuizzesList, setAiQuizzesList] = useState<AiQuizListItem[]>([])
  const [isLoadingCreated, setIsLoadingCreated] = useState(false)
  const [selectedCreatedQuiz, setSelectedCreatedQuiz] = useState<CreatedTabItem | null>(null)
  const [isSavingCreatedQuiz, setIsSavingCreatedQuiz] = useState(false)
  const [deletingCreatedQuizId, setDeletingCreatedQuizId] = useState<string | null>(null)
  const [deletingCreatedQuizSource, setDeletingCreatedQuizSource] = useState<"custom" | "ai" | null>(null)
  const [showDeleteCreatedConfirm, setShowDeleteCreatedConfirm] = useState(false)
  const [editCreatedTitle, setEditCreatedTitle] = useState("")
  const [editCreatedDifficulty, setEditCreatedDifficulty] = useState<"easy" | "medium" | "hard" | "n/a">("medium")
  type CreatedQuizQuestion = {
    id: string
    type: "multiple-choice" | "true-false" | "identification"
    question: string
    options: string[]
    correctAnswer: number
    explanation?: string
  }
  const [editCreatedQuestions, setEditCreatedQuestions] = useState<CreatedQuizQuestion[]>([])
  const [activeTab, setActiveTab] = useState("generate")
  const [historySearch, setHistorySearch] = useState("")
  const [historyTypeFilter, setHistoryTypeFilter] = useState("all")
  const [historySortBy, setHistorySortBy] = useState("recent")
  const [historySortOrder, setHistorySortOrder] = useState<"asc" | "desc">("desc")
  const [historyPage, setHistoryPage] = useState(1)
  const [createdSearch, setCreatedSearch] = useState("")
  const [createdSortBy, setCreatedSortBy] = useState("recent")
  const [createdSortOrder, setCreatedSortOrder] = useState<"asc" | "desc">("desc")
  const [createdPage, setCreatedPage] = useState(1)
  const [deletingHistoryQuizId, setDeletingHistoryQuizId] = useState<string | null>(null)
  const [showDeleteHistoryConfirm, setShowDeleteHistoryConfirm] = useState(false)
  const [historyQuizToDelete, setHistoryQuizToDelete] = useState<string | null>(null)
  const [expandedHistoryQuizId, setExpandedHistoryQuizId] = useState<string | null>(null)
  const [showProceedQuizModal, setShowProceedQuizModal] = useState(false)
  const HISTORY_PAGE_SIZE = 20

  // Custom Quiz Creation State
  const [showCreateCustomQuiz, setShowCreateCustomQuiz] = useState(false)
  const [customQuizTitle, setCustomQuizTitle] = useState("")
  const [customQuizDifficulty, setCustomQuizDifficulty] = useState<"easy" | "medium" | "hard" | "n/a">("medium")
  const [customQuizCategory, setCustomQuizCategory] = useState("")
  const [selectedCustomQuizNote, setSelectedCustomQuizNote] = useState<string | null>(null)
  const [customQuizQuestions, setCustomQuizQuestions] = useState<CustomQuizQuestion[]>([])
  const [isValidatingQuiz, setIsValidatingQuiz] = useState(false)
  const [quizValidationResult, setQuizValidationResult] = useState<{
    isValid: boolean
    feedback: string
    suggestions?: string[]
    suggestedEdits?: {
      questionIndex: number
      proposedQuestion?: string
      proposedOptions?: string[]
      proposedCorrectAnswer?: number
      rationale?: string
    }[]
  } | null>(null)
  const [showSuggestionsDialog, setShowSuggestionsDialog] = useState(false)

  // Structural validity for Create Quiz (no AI validation required)
  const isCustomQuizStructurallyValid = React.useMemo(() => {
    if (!customQuizTitle.trim() || customQuizQuestions.length < MIN_CUSTOM_QUESTIONS || customQuizQuestions.length > MAX_CUSTOM_QUESTIONS) {
      return false
    }
    for (const q of customQuizQuestions) {
      if (!q.question.trim()) return false
      if (q.type === "identification") {
        if (!q.options[0]?.trim()) return false
        if (q.correctAnswer !== 0) return false
      } else {
        if (q.options.length < 2) return false
        if (q.correctAnswer < 0 || q.correctAnswer >= q.options.length) return false
        if (!q.options.every((o) => o.trim().length > 0)) return false
      }
    }
    return true
  }, [customQuizTitle, customQuizQuestions])

  // Quiz Rankings State
  const [quizRankings, setQuizRankings] = useState<{
    totalQuizzes: number
    averageScore: number
    totalCorrect: number
    totalIncorrect: number
    bySubject: Array<{
      subject: string
      count: number
      avgScore: number
      totalCorrect: number
    }>
    scoreDistribution: {
      excellent: number
      good: number
      average: number
      needsImprovement: number
    }
  } | null>(null)
  const [isLoadingRankings, setIsLoadingRankings] = useState(false)

  // Restore sort options from localStorage (client-only)
  useEffect(() => {
    if (typeof window === "undefined") return
    const hBy = localStorage.getItem("quizzes_history_sortBy")
    const hOrder = localStorage.getItem("quizzes_history_sortOrder")
    const cBy = localStorage.getItem("quizzes_created_sortBy")
    const cOrder = localStorage.getItem("quizzes_created_sortOrder")
    const gBy = localStorage.getItem("quizzes_generate_sortBy")
    const gOrder = localStorage.getItem("quizzes_generate_sortOrder")
    if (hBy === "recent" || hBy === "alphabetical") setHistorySortBy(hBy)
    if (hOrder === "asc" || hOrder === "desc") setHistorySortOrder(hOrder)
    if (cBy === "recent" || cBy === "title") setCreatedSortBy(cBy)
    if (cOrder === "asc" || cOrder === "desc") setCreatedSortOrder(cOrder)
    if (gBy === "recent" || gBy === "modified" || gBy === "alphabetical") setSortBy(gBy)
    if (gOrder === "asc" || gOrder === "desc") setSortOrder(gOrder)
  }, [])

  // Load generation count from localStorage
  useEffect(() => {
    if (typeof window !== "undefined") {
      const savedCount = localStorage.getItem("quizGenerationCount")
      const savedDate = localStorage.getItem("quizGenerationDate")
      const today = new Date().toDateString()

      if (savedDate === today && savedCount) {
        setGenerationCount(Number.parseInt(savedCount, 10))
      } else {
        setGenerationCount(0)
        localStorage.setItem("quizGenerationDate", today)
      }
    }
  }, [])

  // Fetch recent quizzes from API
  const fetchRecentQuizzes = useCallback(async () => {
    if (!session?.user?.id) {
      setIsLoadingQuizzes(false)
      return
    }

    try {
      const response = await fetch("/api/ai/quizzes/recent")

      if (!response.ok) {
        throw new Error("Failed to fetch quizzes")
      }

      const data = await response.json()
      setRecentQuizzes((data.quizzes || []).map((quiz: RecentQuiz) => ({
        ...quiz,
        noteId: quiz.noteId != null ? String(quiz.noteId) : "",
      })))
    } catch (error) {
      console.error("Error fetching recent quizzes:", error)
      setRecentQuizzes([])
    } finally {
      setIsLoadingQuizzes(false)
    }
  }, [session?.user?.id])

  const fetchHistoryQuizzes = useCallback(async () => {
    if (!session?.user?.id) {
      setIsLoadingHistory(false)
      return
    }

    try {
      const response = await fetch("/api/ai/quizzes/history")

      if (!response.ok) {
        throw new Error("Failed to fetch quizzes")
      }

      const data = await response.json()
      setHistoryQuizzes(data.quizzes || [])
    } catch (error) {
      console.error("Error fetching quiz history:", error)
      setHistoryQuizzes([])
    } finally {
      setIsLoadingHistory(false)
    }
  }, [session?.user?.id])

  useEffect(() => {
    fetchRecentQuizzes()
  }, [fetchRecentQuizzes])

  // Fetch full quiz history from API
  useEffect(() => {
    fetchHistoryQuizzes()
  }, [fetchHistoryQuizzes])

  useEffect(() => {
    setHistoryPage(1)
  }, [historySearch, historyTypeFilter, historySortBy, historyQuizzes])

  // Fetch created quizzes from API
  useEffect(() => {
    const fetchCreatedQuizzes = async () => {
      if (!session?.user?.id) {
        setIsLoadingCreated(false)
        return
      }

      try {
        setIsLoadingCreated(true)
        const searchParams = new URLSearchParams({
          sortBy: createdSortBy,
          search: createdSearch,
          page: "1",
          pageSize: "500",
        })

        const response = await fetch(`/api/ai/quizzes/created?${searchParams}`)

        if (!response.ok) {
          throw new Error("Failed to fetch created quizzes")
        }

        const data = await response.json()
        setCreatedQuizzes(data.quizzes || [])
      } catch (error) {
        console.error("Error fetching created quizzes:", error)
        setCreatedQuizzes([])
      } finally {
        setIsLoadingCreated(false)
      }
    }

    if (activeTab === "created") {
      fetchCreatedQuizzes()
      fetch(`/api/ai/quizzes/list`)
        .then((res) => (res.ok ? res.json() : { quizzes: [] }))
        .then((data) => setAiQuizzesList(data.quizzes || []))
        .catch(() => setAiQuizzesList([]))
    }
  }, [activeTab, session?.user?.id, createdSearch, createdSortBy])

  useEffect(() => {
    if (createdSearch !== "" || createdSortBy !== "recent") {
      setCreatedPage(1)
    }
  }, [createdSearch, createdSortBy])

  const mergedCreatedTabQuizzes = React.useMemo((): CreatedTabItem[] => {
    const customWithSource: CreatedTabItem[] = createdQuizzes.map((q) => ({
      ...q,
      source: "custom" as const,
    }))
    const aiWithTitle: CreatedTabItem[] = aiQuizzesList.map((a) => ({
      ...a,
      title: (a as { title?: string | null }).title ?? (notes || []).find((n) => String(n.id) === a.noteId)?.title ?? "Quiz",
    }))
    const merged = [...customWithSource, ...aiWithTitle]
    const getSortDate = (item: CreatedTabItem) =>
      item.source === "custom"
        ? (item.createdAtISO || item.timestamp || "")
        : item.source === "ai"
          ? item.createdAt
          : ""
    return merged.sort((a, b) => new Date(getSortDate(a)).getTime() - new Date(getSortDate(b)).getTime())
  }, [createdQuizzes, aiQuizzesList, notes])

  const toEditableCreatedQuestions = (quiz: CustomQuiz): CreatedQuizQuestion[] =>
    quiz.questions.map((q, index) => {
      const safeType = normalizeCreatedQuestionType(q.type)
      let options = Array.isArray(q.options) ? [...q.options] : []
      if (safeType === "true-false") {
        options = ["True", "False"]
      }
      if (safeType === "identification") {
        options = options.length > 0 ? [options[0]] : [""]
      }
      const safeCorrect = Math.min(Math.max(0, q.correctOptionIndex ?? 0), Math.max(options.length - 1, 0))
      const qWithExpl = q as { explanation?: string }
      return {
        id: `${quiz.id}-${index}`,
        type: safeType,
        question: q.question,
        options,
        correctAnswer: safeCorrect,
        explanation: qWithExpl.explanation ?? "",
      }
    })

  const openCreatedQuiz = (quiz: CustomQuiz) => {
    setSelectedCreatedQuiz({ ...quiz, source: "custom" })
    setEditCreatedTitle(quiz.title)
    setEditCreatedDifficulty(quiz.difficulty ?? "medium")
    setEditCreatedQuestions(toEditableCreatedQuestions(quiz))
  }

  const openCreatedQuizForEdit = (item: CreatedTabItem) => {
    if (item.source === "custom") {
      openCreatedQuiz(item)
      return
    }
    setSelectedCreatedQuiz(item)
    setEditCreatedTitle(item.title)
    setEditCreatedDifficulty("medium")
    setEditCreatedQuestions([])
  }

  const saveCreatedQuizEdits = async () => {
    if (!selectedCreatedQuiz) return
    if (!editCreatedTitle.trim()) {
      toast({
        title: "Error",
        description: "Please enter a quiz title",
        variant: "destructive",
      })
      return
    }

    if (selectedCreatedQuiz.source === "ai") {
      setIsSavingCreatedQuiz(true)
      try {
        const response = await fetch(`/api/ai/quizzes/${selectedCreatedQuiz.id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ title: editCreatedTitle.trim() }),
        })
        if (!response.ok) {
          const err = await response.json()
          throw new Error((err as { error?: string }).error || "Failed to update quiz")
        }
        fetch(`/api/ai/quizzes/list`)
          .then((r) => (r.ok ? r.json() : { quizzes: [] }))
          .then((d) => setAiQuizzesList(d.quizzes || []))
        setSelectedCreatedQuiz(null)
        toast({ title: "Quiz Updated", description: "Your changes have been saved." })
      } catch (e) {
        toast({
          title: "Error",
          description: e instanceof Error ? e.message : "Failed to update quiz",
          variant: "destructive",
        })
      } finally {
        setIsSavingCreatedQuiz(false)
      }
      return
    }

    if (editCreatedQuestions.length === 0) {
      toast({
        title: "Error",
        description: "Please add at least one question",
        variant: "destructive",
      })
      return
    }

    setIsSavingCreatedQuiz(true)
    try {
      const response = await fetch(`/api/ai/quizzes/created/${selectedCreatedQuiz.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: editCreatedTitle,
          difficulty: editCreatedDifficulty,
          questions: editCreatedQuestions.map((q) => ({
            type: q.type,
            question: q.question,
            options: q.options,
            correctOptionIndex: q.correctAnswer,
            explanation: q.explanation ?? "",
          })),
        }),
      })

      if (!response.ok) {
        const error = await response.json()
        throw new Error(error.error || "Failed to update quiz")
      }

      const data = await response.json()
      setCreatedQuizzes((prev) =>
        prev.map((quiz) => (quiz.id === selectedCreatedQuiz.id ? { ...quiz, ...data.quiz } : quiz)),
      )
      setSelectedCreatedQuiz(null)
      toast({
        title: "Quiz Updated",
        description: "Your changes have been saved.",
      })
    } catch (error) {
      console.error("Error updating created quiz:", error)
      toast({
        title: "Error",
        description: error instanceof Error ? error.message : "Failed to update quiz",
        variant: "destructive",
      })
    } finally {
      setIsSavingCreatedQuiz(false)
    }
  }

  const deleteCreatedQuiz = async () => {
    if (!deletingCreatedQuizId) return

    const isAi = deletingCreatedQuizSource === "ai"
    const url = isAi
      ? `/api/ai/quizzes/${deletingCreatedQuizId}?scope=quiz`
      : `/api/ai/quizzes/created/${deletingCreatedQuizId}`

    try {
      const response = await fetch(url, { method: "DELETE" })

      if (!response.ok) {
        const error = await response.json()
        throw new Error(error.error || "Failed to delete quiz")
      }

      if (isAi) {
        setAiQuizzesList((prev) => prev.filter((q) => q.id !== deletingCreatedQuizId))
      } else {
        setCreatedQuizzes((prev) => prev.filter((quiz) => quiz.id !== deletingCreatedQuizId))
      }

      setHistoryQuizzes((prev) => prev.filter((quiz) => quiz.id !== deletingCreatedQuizId))
      setRecentQuizzes((prev) => prev.filter((quiz) => quiz.id !== deletingCreatedQuizId))

      toast({
        title: "Quiz Deleted",
        description: "The quiz has been removed.",
      })
    } catch (error) {
      console.error("Error deleting created quiz:", error)
      toast({
        title: "Error",
        description: error instanceof Error ? error.message : "Failed to delete quiz",
        variant: "destructive",
      })
    } finally {
      setDeletingCreatedQuizId(null)
      setDeletingCreatedQuizSource(null)
      setShowDeleteCreatedConfirm(false)
    }
  }

  const handleDeleteHistoryQuiz = async () => {
    if (!historyQuizToDelete) return

    try {
      setDeletingHistoryQuizId(historyQuizToDelete)
      const response = await fetch(`/api/ai/quizzes/${historyQuizToDelete}`, {
        method: "DELETE",
      })

      if (!response.ok) {
        throw new Error("Failed to delete quiz")
      }

      setHistoryQuizzes((prev) => prev.filter((quiz) => quiz.id !== historyQuizToDelete))
      setRecentQuizzes((prev) => prev.filter((quiz) => quiz.id !== historyQuizToDelete))
      toast({
        title: "Quiz deleted",
        description: "The quiz has been deleted from history.",
      })
    } catch (error) {
      console.error("Error deleting quiz:", error)
      toast({
        title: "Error",
        description: "Failed to delete quiz. Please try again.",
        variant: "destructive",
      })
    } finally {
      setDeletingHistoryQuizId(null)
      setShowDeleteHistoryConfirm(false)
      setHistoryQuizToDelete(null)
    }
  }

  // Fetch quiz rankings
  useEffect(() => {
    const fetchRankings = async () => {
      if (!session?.user?.id) return

      setIsLoadingRankings(true)
      try {
        const response = await fetch("/api/ai/quiz-stats")
        if (!response.ok) throw new Error("Failed to fetch rankings")

        const data = await response.json()

        // Calculate rankings from history data
        const bySubject = new Map<string, { count: number; totalScore: number; totalCorrect: number }>()
        let totalCorrect = 0
        let totalIncorrect = 0
        const scoreDistribution = { excellent: 0, good: 0, average: 0, needsImprovement: 0 }

        historyQuizzes.forEach(quiz => {
          const note = notes?.find((n) => String(n.id) === quiz.noteId)
          const subject = note?.title || 'Uncategorized'
          const score = quiz.score ?? 0
          const correct = quiz.correctAnswers ?? 0
          const incorrect = quiz.incorrectAnswers ?? 0

          if (!bySubject.has(subject)) {
            bySubject.set(subject, { count: 0, totalScore: 0, totalCorrect: 0 })
          }

          const stats = bySubject.get(subject)!
          stats.count += 1
          stats.totalScore += score
          stats.totalCorrect += correct

          totalCorrect += correct
          totalIncorrect += incorrect

          if (score >= 90) scoreDistribution.excellent += 1
          else if (score >= 80) scoreDistribution.good += 1
          else if (score >= 70) scoreDistribution.average += 1
          else scoreDistribution.needsImprovement += 1
        })

        const rankings = {
          totalQuizzes: data.totalQuizzes || historyQuizzes.length,
          averageScore: data.averageScore || 0,
          totalCorrect,
          totalIncorrect,
          bySubject: Array.from(bySubject.entries()).map(([subject, stats]) => ({
            subject,
            count: stats.count,
            avgScore: Math.round(stats.totalScore / stats.count),
            totalCorrect: stats.totalCorrect
          })).sort((a, b) => b.avgScore - a.avgScore),
          scoreDistribution
        }

        setQuizRankings(rankings)
      } catch (error) {
        console.error("Error fetching rankings:", error)
      } finally {
        setIsLoadingRankings(false)
      }
    }

    if (activeTab === "rankings") {
      fetchRankings()
    }
  }, [activeTab, session?.user?.id, historyQuizzes, notes])

  // Validate custom quiz with AI
  const validateCustomQuiz = async () => {
    if (customQuizQuestions.length < MIN_CUSTOM_QUESTIONS || customQuizQuestions.length > MAX_CUSTOM_QUESTIONS) {
      toast({
        title: "Invalid question count",
        description: `Quiz must have between ${MIN_CUSTOM_QUESTIONS} and ${MAX_CUSTOM_QUESTIONS} questions.`,
        variant: "destructive",
      })
      return
    }
    setIsValidatingQuiz(true)
    try {
      const selectedNote = notes?.find(n => String(n.id) === selectedCustomQuizNote)
      const subject = selectedNote?.title || "Custom Quiz"
      const noteContent = selectedNote?.content || undefined

      const response = await fetch("/api/ai/quiz-validate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: customQuizTitle,
          subject: subject,
          questions: customQuizQuestions.map(q => ({
            question: q.question,
            options: q.options,
            correctAnswer: q.correctAnswer,
            explanation: q.explanation
          })),
          noteContent: noteContent
        })
      })

      if (!response.ok) {
        const error = await response.json()
        throw new Error(error.error || "Validation failed")
      }

      const result = await response.json()
      setQuizValidationResult(result)

      // Show suggestions dialog if there are suggestions
      if (result.suggestions && result.suggestions.length > 0) {
        setShowSuggestionsDialog(true)
      }
    } catch (error) {
      console.error("Validation error:", error)
      toast({
        title: "Validation Error",
        description: error instanceof Error ? error.message : "Unable to validate quiz. Please try again.",
        variant: "destructive"
      })
      setQuizValidationResult({
        isValid: false,
        feedback: error instanceof Error ? error.message : "Unable to validate quiz. Please check your internet connection and try again.",
        suggestions: ["Ensure all questions are complete", "Check that all answer options are filled in", "Verify the correct answer is selected"],
        suggestedEdits: []
      })
    } finally {
      setIsValidatingQuiz(false)
    }
  }

  // Apply suggestions from validation
  const applySuggestions = () => {
    if (!quizValidationResult?.suggestedEdits) {
      setShowSuggestionsDialog(false)
      return
    }

    // Apply all suggested edits to questions
    const updatedQuestions = [...customQuizQuestions]
    quizValidationResult.suggestedEdits.forEach((edit) => {
      const qIndex = edit.questionIndex
      if (!updatedQuestions[qIndex]) return

      if (edit.proposedQuestion) {
        updatedQuestions[qIndex].question = edit.proposedQuestion
      }
      if (edit.proposedOptions && edit.proposedOptions.length > 0) {
        updatedQuestions[qIndex].options = edit.proposedOptions
      }
      if (typeof edit.proposedCorrectAnswer === "number" && edit.proposedCorrectAnswer >= 0) {
        updatedQuestions[qIndex].correctAnswer = edit.proposedCorrectAnswer
      }
    })

    setCustomQuizQuestions(updatedQuestions)
    setShowSuggestionsDialog(false)
    setQuizValidationResult(null)
    toast({
      title: "Suggestions Applied",
      description: "AI suggestions have been applied to your quiz.",
    })
  }

  // Reject suggestions and keep current quiz
  const rejectSuggestions = () => {
    setShowSuggestionsDialog(false)
    setQuizValidationResult(null)
    // Quiz stays as is, user can continue editing or creating
  }

  // Save custom quiz to database
  const saveCustomQuiz = async () => {
    try {
      if (!customQuizTitle.trim()) {
        toast({
          title: "Error",
          description: "Please enter a quiz title",
          variant: "destructive",
        })
        return
      }

      if (customQuizQuestions.length < MIN_CUSTOM_QUESTIONS || customQuizQuestions.length > MAX_CUSTOM_QUESTIONS) {
        toast({
          title: "Invalid question count",
          description: `Quiz must have between ${MIN_CUSTOM_QUESTIONS} and ${MAX_CUSTOM_QUESTIONS} questions.`,
          variant: "destructive",
        })
        return
      }

      // Find the selected note
      const selectedNote = notes?.find((n) => String(n.id) === selectedCustomQuizNote)
      const noteName = selectedNote?.title || "Untitled"

      // Prepare the quiz data
      const quizData = {
        title: customQuizTitle,
        subject: noteName,
        category: customQuizCategory || "Uncategorized",
        noteId: selectedCustomQuizNote || "",
        questions: customQuizQuestions.map((q) => ({
          type: q.type,
          question: q.question,
          options: q.options,
          correctOptionIndex: q.correctAnswer,
        })),
      }

      // Save to database
      const response = await fetch("/api/ai/quizzes/save", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify(quizData),
      })

      if (!response.ok) {
        const error = await response.json()
        throw new Error(error.error || "Failed to save quiz")
      }

      await response.json()

      // Show success toast
      toast({
        title: "Quiz Created",
        description: `Your custom quiz "${customQuizTitle}" has been saved successfully!`,
      })

      // Reset form and close dialog
      setShowCreateCustomQuiz(false)
      setCustomQuizTitle("")
      setCustomQuizCategory("")
      setSelectedCustomQuizNote(null)
      setCustomQuizQuestions([])
      setQuizValidationResult(null)

      // Refresh the created quizzes list
      setCreatedPage(1)
      setCreatedSearch("")
      setCreatedSortBy("recent")
    } catch (error) {
      console.error("Error saving custom quiz:", error)
      toast({
        title: "Error",
        description: error instanceof Error ? error.message : "Failed to save custom quiz",
        variant: "destructive",
      })
    }
  }

  // NOTE: duplicate useEffect removed (was at line 399-401)

  // Maximum generations for unverified users: 3 per day
  const MAX_GENERATIONS_UNVERIFIED = 3
  const [quizStarted, setQuizStarted] = useState(false)
  const [answers, setAnswers] = useState<QuizAnswers>({})
  const [submitted, setSubmitted] = useState(false)
  const [showFeedback, setShowFeedback] = useState(false)
  const [aiFeedback, setAiFeedback] = useState("")
  const [isGeneratingFeedback, setIsGeneratingFeedback] = useState(false)
  const [sortBy, setSortBy] = useState("recent")
  const [sortOrder, setSortOrder] = useState<"asc" | "desc">("desc")
  const [selectedQuizTypes, setSelectedQuizTypes] = useState<QuestionType[]>(["multiple-choice"])
  const [quizDifficulty, setQuizDifficulty] = useState<"easy" | "medium" | "hard">("medium")
  const [questionCountInput, setQuestionCountInput] = useState<string>("10")
  const [quizQuestions, setQuizQuestions] = useState<QuizQuestionWithType[]>([])
  const [generatedQuizTypes, setGeneratedQuizTypes] = useState<QuestionType[]>([])
  const [generatedDifficulty, setGeneratedDifficulty] = useState<"easy" | "medium" | "hard" | null>(null)
  const [currentQuestionIndex, setCurrentQuestionIndex] = useState(0)
  const [isCachedQuiz, setIsCachedQuiz] = useState(false)
  const [showRegenerateNotice, setShowRegenerateNotice] = useState(false)
  const [showSubmitConfirm, setShowSubmitConfirm] = useState(false)
  const [showCloseConfirm, setShowCloseConfirm] = useState(false)
  const [currentQuizId, setCurrentQuizId] = useState<string | null>(null)
  const [userLeftTab, setUserLeftTab] = useState(false)
  const [quizStartTime, setQuizStartTime] = useState<number | null>(null)
  const [lastResultId, setLastResultId] = useState<string | null>(null)
  const [currentQuizCategory, setCurrentQuizCategory] = useState<string | null>(null)
  const processedRetakeQuizIdRef = React.useRef<string | null>(null)

  const allNotes: QuizNote[] = (notes || [])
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

  // Handle note selection from dashboard (e.g. "Generate new quiz" or deep link)
  // Using `notes` (the stable source) instead of `allNotes` (re-created every render)
  useEffect(() => {
    const noteId = searchParams.get("noteId")
    if (!noteId || !notes || notes.length === 0) return
    const filteredNotesList = notes.filter((n) => !n.deleted && !n.archived && !n.isFolder)
    if (filteredNotesList.length === 0) return
    const note = filteredNotesList.find((n) => String(n.id) === noteId) ?? filteredNotesList[0]
    setSelectedNote(String(note.id))
    setActiveTab("generate")
    setSelectedQuizTypes([])
    setQuizDifficulty("medium")
    setQuestionCountInput("10")
    toast({
      title: "File selected",
      description: `Selected "${note.title}" for quiz creation.`,
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [notes, searchParams])

  // Sync tab and expanded history row from URL (e.g. when returning from review with returnTab=history&expand=...)
  useEffect(() => {
    const tab = searchParams.get("tab")
    const expand = searchParams.get("expand")
    if (tab === "history") setActiveTab("history")
    if (expand) setExpandedHistoryQuizId(expand)
  }, [searchParams])

  useEffect(() => {
    setIsQuizActive(quizStarted && !submitted)
  }, [quizStarted, submitted, setIsQuizActive])

  // Detect when user switches browser tab during an active quiz (keep focus on quiz)
  useEffect(() => {
    if (!quizStarted || submitted) return
    const handleVisibility = () => {
      if (document.visibilityState === "hidden") {
        setUserLeftTab(true)
      }
    }
    document.addEventListener("visibilitychange", handleVisibility)
    return () => document.removeEventListener("visibilitychange", handleVisibility)
  }, [quizStarted, submitted])

  // Reset tab-leave warning when quiz ends or is submitted
  useEffect(() => {
    if (!quizStarted || submitted) setUserLeftTab(false)
  }, [quizStarted, submitted])

  // Prevent accidental navigation when quiz is active
  useEffect(() => {
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      if (quizStarted && !submitted) {
        e.preventDefault()
        e.returnValue = "" // Required for modern browsers
        return ""
      }
    }

    window.addEventListener("beforeunload", handleBeforeUnload)
    return () => window.removeEventListener("beforeunload", handleBeforeUnload)
  }, [quizStarted, submitted])

  // Persistent Quiz State (sessionStorage)
  // Save state when quiz is active
  useEffect(() => {
    if (quizStarted && !submitted && quizQuestions.length > 0) {
      const stateToSave = {
        quizQuestions,
        answers,
        currentQuestionIndex,
        quizStarted: true,
        submitted: false,
        quizStartTime,
        currentQuizId,
        generatedQuizTypes,
        generatedDifficulty,
        currentQuizCategory,
        selectedNote,
        activeTab: "generate", // Assume we want to return to generating/active tab
      }
      sessionStorage.setItem("mentor-ongoing-quiz", JSON.stringify(stateToSave))
    }
  }, [quizStarted, submitted, quizQuestions, answers, currentQuestionIndex, quizStartTime, currentQuizId, generatedQuizTypes, generatedDifficulty, currentQuizCategory, selectedNote])

  // Restore state on mount
  useEffect(() => {
    const saved = sessionStorage.getItem("mentor-ongoing-quiz")
    if (saved) {
      try {
        const state = JSON.parse(saved)
        // Only restore if there isn't ALREADY an active quiz session in memory (though unmount/mount usually clears it)
        if (!quizStarted) {
          setQuizQuestions(state.quizQuestions || [])
          setAnswers(state.answers || {})
          setCurrentQuestionIndex(state.currentQuestionIndex || 0)
          setQuizStarted(state.quizStarted || false)
          setSubmitted(state.submitted || false)
          setQuizStartTime(state.quizStartTime || null)
          setCurrentQuizId(state.currentQuizId || null)
          setGeneratedQuizTypes(state.generatedQuizTypes || [])
          setGeneratedDifficulty(state.generatedDifficulty || null)
          setCurrentQuizCategory(state.currentQuizCategory || "")
          setSelectedNote(state.selectedNote || null)
          if (state.activeTab) setActiveTab(state.activeTab)

          // If restoring a started quiz, mark it as active in context immediately
          if (state.quizStarted && !state.submitted) {
            setIsQuizActive(true)
          }
        }
      } catch (e) {
        console.error("Failed to restore quiz state:", e)
        sessionStorage.removeItem("mentor-ongoing-quiz")
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Clear persistence on submission or cancellation
  const clearQuizPersistence = useCallback(() => {
    sessionStorage.removeItem("mentor-ongoing-quiz")
  }, [])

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
          description: `You have reached the daily limit of ${MAX_GENERATIONS_UNVERIFIED} quizzes. Please verify your account for unlimited access.`,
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

    const requestedQuizTypes = selectedQuizTypes
    const requestedQuizType: QuizType = requestedQuizTypes.length === 1 ? requestedQuizTypes[0] : "mixed"
    const requestedDifficulty = quizDifficulty

    // Parse and validate question count (4–50)
    const parsedCount = Number.parseInt(questionCountInput.trim(), 10)
    if (Number.isNaN(parsedCount) || parsedCount < 4 || parsedCount > 50) {
      toast({
        title: "Invalid question count",
        description: "Question count must be between 4 and 50.",
        variant: "destructive",
      })
      return
    }
    const finalQuestionCount = parsedCount

    // Check if note has sufficient content for quiz generation
    const wordCount = noteContent.trim().split(/\s+/).length
    const minWordsRequired = finalQuestionCount * 20 // Approximately 20 words per question

    if (wordCount < minWordsRequired) {
      const maxSuggested = Math.min(50, Math.max(4, Math.floor(wordCount / 20)))
      toast({
        title: "Insufficient content",
        description: `This note doesn't have enough content for ${finalQuestionCount} questions. Try a lower number (4–50) or add more detail.${maxSuggested >= 4 ? ` Maximum suggested for this note: ${maxSuggested} questions.` : ""}`,
        variant: "destructive",
      })
      return
    }

    setIsGenerating(true)
    setQuizStarted(false)
    setAnswers({})
    setSubmitted(false)
    setIsCachedQuiz(false)
    setQuizQuestions([])
    setGeneratedQuizTypes([])
    setGeneratedDifficulty(null)
    setCurrentQuestionIndex(0)

    try {
      const response = await fetch("/api/ai/quizzes", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          noteId: fullNote ? String(fullNote.id) : undefined,
          noteContent: noteContent || `Title: ${note.title}\n\nCategory: ${note.category}`,
          noteTitle: note.title,
          quizType: requestedQuizType,
          quizTypes: requestedQuizTypes,
          difficulty: quizDifficulty,
          numQuestions: finalQuestionCount,
        }),
      })

      if (!response.ok) {
        const errorText = await response.text()
        console.error("Failed to generate quiz:", response.status, errorText)
        toast({
          title: "Quiz generation failed",
          description: "The AI service is unavailable. Using a basic quiz instead.",
          variant: "destructive",
        })
        return
      }

      const data = (await response.json()) as { questions?: RawQuizQuestion[]; cached?: boolean; quizId?: string; hasUserQuestions?: boolean }
      if (!data.questions || !Array.isArray(data.questions) || data.questions.length === 0) {
        toast({
          title: "Quiz generation failed",
          description: "The AI did not return any questions. Please try again.",
          variant: "destructive",
        })
        return
      }

      // Show notification if user questions were mixed in
      if (data.hasUserQuestions) {
        toast({
          title: "Mixed Quiz Generated",
          description: "Your custom questions have been included with AI-generated questions!",
          duration: 5000,
        })
      }

      const defaultQuestionType = requestedQuizTypes[0] ?? "multiple-choice"
      const mappedQuestions: QuizQuestionWithType[] = data.questions.map((q: RawQuizQuestion) => {
        const questionText = String(q.question ?? "").trim()
        const questionType =
          requestedQuizType === "mixed"
            ? resolveQuestionType(q.type, defaultQuestionType)
            : defaultQuestionType

        if (questionType === "multiple-choice") {
          const options = Array.isArray(q.options) ? q.options.map((opt) => String(opt)) : []
          const rawCorrect = q.correctAnswer
          const correctIndex =
            typeof rawCorrect === "number" ? rawCorrect : Number.parseInt(String(rawCorrect ?? 0), 10)

          return {
            type: questionType,
            question: questionText,
            options,
            correct: Number.isFinite(correctIndex) ? correctIndex : 0,
            explanation: String(q.explanation ?? ""),
          }
        }

        if (questionType === "true-false") {
          const rawCorrect = q.correctAnswer
          const correct =
            typeof rawCorrect === "boolean"
              ? rawCorrect
              : String(rawCorrect ?? "").toLowerCase() === "true"

          return {
            type: questionType,
            question: questionText,
            correct,
          }
        }

        return {
          type: questionType,
          question: questionText,
          answer: String(q.correctAnswer ?? "").trim(),
        }
      })

      if (mappedQuestions.length === 0) {
        toast({
          title: "Quiz generation failed",
          description: "The AI did not return any questions. Please try again.",
          variant: "destructive",
        })
        return
      }

      setQuizQuestions(mappedQuestions)
      setGeneratedQuizTypes(requestedQuizTypes)
      setGeneratedDifficulty(requestedDifficulty)
      setIsCachedQuiz(Boolean(data.cached))
      setCurrentQuizId(data.quizId || null)
      setShowProceedQuizModal(true)
    } catch (error) {
      console.error("Unexpected error while generating quiz:", error)
      toast({
        title: "Quiz generation failed",
        description: "An unexpected error occurred. Please try again.",
        variant: "destructive",
      })
    } finally {
      setIsGenerating(false)
    }
  }

  const handleProceedWithGeneratedQuiz = () => {
    setShowProceedQuizModal(false)
    setQuizStarted(true)
    setQuizStartTime(Date.now())
    const note = allNotes.find((n) => n.id === selectedNote)
    setCurrentQuizCategory(note?.category || "Uncategorized")
    fetchRecentQuizzes()
    if (isVerified === false) {
      const newCount = generationCount + 1
      setGenerationCount(newCount)
      if (typeof window !== "undefined") {
        localStorage.setItem("quizGenerationCount", newCount.toString())
      }
      if (newCount >= MAX_GENERATIONS_UNVERIFIED - 1) {
        toast({
          title: "Generation Limit Warning",
          description: `You have ${MAX_GENERATIONS_UNVERIFIED - newCount} quiz generation(s) remaining today. Verify your account for unlimited access.`,
          variant: "default",
        })
      }
    }
  }

  const handleSubmit = async () => {
    setSubmitted(true)
    clearQuizPersistence()

    // Save quiz result
    try {
      const currentQuiz = getCurrentQuiz()
      const score = calculateScore()
      const correctCount = Object.values(answers).filter((_, i) => {
        const q = currentQuiz[i] as QuizQuestionWithType
        const qType = q.type ?? "multiple-choice"
        if (qType === "multiple-choice") {
          return answers[i] === (q as MultipleChoiceQuestion).correct
        }
        if (qType === "true-false") {
          return answers[i] === ((q as TrueFalseQuestion).correct ? "true" : "false")
        }
        return isIdentificationCorrect(
          String(answers[i]),
          (q as IdentificationQuestion).answer,
          user?.quizSimilarityThreshold,
          user?.quizLenienceThreshold
        )
      }).length
      const incorrectCount = currentQuiz.length - correctCount

      // Calculate completion time
      const completionTimeSeconds = quizStartTime ? Math.round((Date.now() - quizStartTime) / 1000) : undefined

      // Serialize questions for storage (remove any non-serializable data)
      const serializedQuestions = currentQuiz.map((q) => {
        if (q.type === "multiple-choice") {
          const mc = q as MultipleChoiceQuestion
          return {
            type: "multiple-choice",
            question: mc.question,
            options: mc.options,
            correct: mc.correct,
            explanation: mc.explanation || "",
          }
        }
        if (q.type === "true-false") {
          const tf = q as TrueFalseQuestion
          return {
            type: "true-false",
            question: tf.question,
            correct: tf.correct,
          }
        }
        const id = q as IdentificationQuestion
        return {
          type: "identification",
          question: id.question,
          answer: id.answer,
        }
      })

      const currentNote = notes.find((n) => String(n.id) === String(selectedNote))
      const noteTitle = currentNote?.title || "Untitled Note"
      const noteCategories = currentQuizCategory ? [currentQuizCategory] : (currentNote?.categories || [currentNote?.category || "Uncategorized"])

      const resultResponse = await fetch("/api/ai/quiz-results", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          quizId: currentQuizId,
          noteId: selectedNote ?? null,
          noteTitle,
          noteCategories,
          score,
          correctAnswers: correctCount,
          incorrectAnswers: incorrectCount,
          totalQuestions: currentQuiz.length,
          difficulty: generatedDifficulty || "medium",
          quizTypes: generatedQuizTypes,
          userAnswers: answers, // Record<number, number | string>
          questions: serializedQuestions, // Array of question objects
          completionTimeSeconds,
        }),
      })

      if (resultResponse.ok) {
        const resultData = await resultResponse.json()
        const resultId = resultData.resultId

        // Store resultId for navigation to review
        setLastResultId(resultId)
        if (resultId && typeof window !== "undefined") {
          sessionStorage.setItem(`quiz-result-${currentQuizId}`, resultId)
        }

        // Wait a brief moment for database to commit, then refetch
        await new Promise(resolve => setTimeout(resolve, 500))

        // Refetch history and recent quizzes to update UI
        await Promise.all([
          fetchHistoryQuizzes(),
          fetchRecentQuizzes(),
        ])
      } else {
        console.error("Failed to save quiz result:", await resultResponse.text())
        toast({
          title: "Warning",
          description: "Quiz may not have been saved to history. Please check your History tab.",
          variant: "default",
        })
      }
    } catch (error) {
      console.error("Error saving quiz result:", error)
    }

    // Auto-open feedback after submission
    setTimeout(() => {
      handleReview()
    }, 300)
  }

  const handleCancelQuiz = async () => {
    if (currentQuizId && !isCachedQuiz && !submitted) {
      try {
        await fetch(`/api/ai/quizzes/${currentQuizId}`, { method: "DELETE" })
      } catch (error) {
        console.error("Error deleting canceled quiz:", error)
      }
    }

    if (currentQuizId) {
      setRecentQuizzes((prev) => prev.filter((quiz) => quiz.id !== currentQuizId))
      setHistoryQuizzes((prev) => prev.filter((quiz) => quiz.id !== currentQuizId))
    }

    setQuizStarted(false)
    setQuizQuestions([])
    setAnswers({})
    setSubmitted(false)
    setCurrentQuestionIndex(0)
    setCurrentQuizId(null)
    setIsCachedQuiz(false)
    clearQuizPersistence()
  }

  const handleReview = async () => {
    setShowFeedback(true)
    setIsGeneratingFeedback(true)
    setAiFeedback("")

    try {
      const score = calculateScore()
      const correctCount = Object.values(answers).filter((_, i) => {
        const q = currentQuiz[i] as QuizQuestionWithType
        const qType = q.type ?? defaultQuestionType
        if (qType === "multiple-choice") {
          return answers[i] === (q as MultipleChoiceQuestion).correct
        }
        if (qType === "true-false") {
          return answers[i] === ((q as TrueFalseQuestion).correct ? "true" : "false")
        }
        return isIdentificationCorrect(
          String(answers[i]),
          (q as IdentificationQuestion).answer,
          user?.quizSimilarityThreshold,
          user?.quizLenienceThreshold
        )
      }).length
      const incorrectCount = currentQuiz.length - correctCount

      const incorrectQuestions = currentQuiz.map((q, i) => {
        const isCorrect = Object.values(answers).some((_, idx) => {
          if (idx !== i) return false
          const question = q as QuizQuestionWithType
          const qType = question.type ?? defaultQuestionType
          if (qType === "multiple-choice") {
            return answers[i] === (question as MultipleChoiceQuestion).correct
          }
          if (qType === "true-false") {
            return answers[i] === ((question as TrueFalseQuestion).correct ? "true" : "false")
          }
          return isIdentificationCorrect(
            String(answers[i]),
            (question as IdentificationQuestion).answer,
            user?.quizSimilarityThreshold,
            user?.quizLenienceThreshold
          )
        })

        if (!isCorrect) {
          const question = q as QuizQuestionWithType
          let yourAnswerLabel = String(answers[i] || "No answer")
          let correctAnswerLabel = ""

          if (question.type === "multiple-choice") {
            const mcq = question as MultipleChoiceQuestion
            yourAnswerLabel = typeof answers[i] === 'number' ? mcq.options[answers[i] as number] : yourAnswerLabel
            correctAnswerLabel = mcq.options[mcq.correct]
          } else if (question.type === "true-false") {
            const tfq = question as TrueFalseQuestion
            correctAnswerLabel = tfq.correct ? "True" : "False"
          } else if (question.type === "identification") {
            const idq = question as IdentificationQuestion
            correctAnswerLabel = idq.answer
          }

          return {
            question: question.question,
            yourAnswer: yourAnswerLabel,
            correctAnswer: correctAnswerLabel
          }
        }
        return null
      }).filter(Boolean)

      const response = await fetch("/api/ai/quiz-feedback", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          score,
          correctAnswers: correctCount,
          incorrectAnswers: incorrectCount,
          totalQuestions: currentQuiz.length,
          difficulty: activeDifficulty,
          quizTypes: generatedQuizTypes,
          noteTitle: selectedNoteData?.title || "Quiz",
          incorrectQuestions: incorrectQuestions.slice(0, 5), // Limit to avoid token overflow
        }),
      })

      if (response.ok) {
        const data = await response.json()
        setAiFeedback(data.feedback)
      }
    } catch (error) {
      console.error("Error generating feedback:", error)
      setAiFeedback("Thank you for completing the quiz! Keep practicing to improve your skills.")
    } finally {
      setIsGeneratingFeedback(false)
    }
  }

  const handleRegenerateQuiz = () => {
    setShowFeedback(false)
    setQuizStarted(false)
    setAnswers({})
    setSubmitted(false)
    setAiFeedback("")
    setQuizQuestions([])
    setGeneratedQuizTypes([])
    setGeneratedDifficulty(null)
    setIsCachedQuiz(false)
    setCurrentQuestionIndex(0)
    setCurrentQuizId(null)
    setQuizStartTime(null)
    setLastResultId(null)

    // Refresh recent quizzes list
    fetchRecentQuizzes()
  }

  const handleRetakeSameQuestions = () => {
    // Restart the same quiz questions immediately (no regeneration).
    setShowFeedback(false)
    setAiFeedback("")
    setIsGeneratingFeedback(false)
    setAnswers({})
    setSubmitted(false)
    setCurrentQuestionIndex(0)
    setQuizStartTime(Date.now())
    setUserLeftTab(false)
    setLastResultId(null)
  }

  const loadQuizById = useCallback(
    async (quizId: string) => {
      try {
        const response = await fetch(`/api/ai/quizzes/${encodeURIComponent(quizId)}`)
        if (!response.ok) {
          const err = await response.json().catch(() => ({}))
          throw new Error(err.error || "Failed to load quiz")
        }
        const data = (await response.json()) as {
          questions?: RawQuizQuestion[]
          quizType?: string
          quizTypes?: string[]
          difficulty?: "easy" | "medium" | "hard"
        }
        if (!data.questions || !Array.isArray(data.questions) || data.questions.length === 0) {
          toast({
            title: "Could not load quiz",
            description: "No questions found for this quiz.",
            variant: "destructive",
          })
          return
        }
        const requestedQuizType =
          (data.quizTypes?.length ?? 0) > 1 ? "mixed" : (data.quizType || "multiple-choice")
        const requestedQuizTypes = (data.quizTypes ?? [data.quizType ?? "multiple-choice"]) as QuestionType[]
        const defaultQuestionType = requestedQuizTypes[0] ?? "multiple-choice"
        const mappedQuestions: QuizQuestionWithType[] = data.questions.map((q: RawQuizQuestion): QuizQuestionWithType => {
          const questionText = String(q.question ?? "").trim()
          const questionType =
            requestedQuizType === "mixed"
              ? resolveQuestionType(q.type, defaultQuestionType)
              : defaultQuestionType
          if (questionType === "multiple-choice") {
            const options = Array.isArray(q.options) ? q.options.map((opt) => String(opt)) : []
            const rawCorrect = q.correctAnswer
            const correctIndex =
              typeof rawCorrect === "number" ? rawCorrect : Number.parseInt(String(rawCorrect ?? 0), 10)
            return {
              type: "multiple-choice",
              question: questionText,
              options,
              correct: Number.isFinite(correctIndex) ? correctIndex : 0,
              explanation: String(q.explanation ?? ""),
            }
          }
          if (questionType === "true-false") {
            const rawCorrect = q.correctAnswer
            const correct =
              typeof rawCorrect === "boolean"
                ? rawCorrect
                : String(rawCorrect ?? "").toLowerCase() === "true"
            return {
              type: "true-false",
              question: questionText,
              correct,
              explanation: String(q.explanation ?? ""),
            }
          }
          return {
            type: "identification",
            question: questionText,
            answer: String(q.correctAnswer ?? "").trim(),
            explanation: String(q.explanation ?? ""),
          }
        })
        setQuizQuestions(mappedQuestions)
        setGeneratedQuizTypes(requestedQuizTypes as QuestionType[])
        setGeneratedDifficulty(data.difficulty as "easy" | "medium" | "hard" | "n/a" ?? "medium")
        setCurrentQuizCategory((data as any).category || "Uncategorized")
        setCurrentQuizId(quizId)
        setQuizStartTime(Date.now())
        setQuizStarted(true)
        setIsCachedQuiz(true)
        setShowFeedback(false)
        setAiFeedback("")
        setIsGeneratingFeedback(false)
        setAnswers({})
        setSubmitted(false)
        setCurrentQuestionIndex(0)
        setUserLeftTab(false)
        setLastResultId(null)
        setSelectedRecentQuiz(null)
        fetchRecentQuizzes()
      } catch (e) {
        console.error("Load quiz by id failed:", e)
        toast({
          title: "Could not load quiz",
          description: e instanceof Error ? e.message : "Please try again.",
          variant: "destructive",
        })
      }
    },
    [toast],
  )

  const loadCreatedQuizById = useCallback(
    async (quizId: string) => {
      try {
        const response = await fetch(`/api/ai/quizzes/created/${encodeURIComponent(quizId)}`)
        if (!response.ok) {
          const err = await response.json().catch(() => ({}))
          throw new Error(err.error || "Failed to load quiz")
        }
        const data = (await response.json()) as {
          id: string
          title: string
          difficulty?: "easy" | "medium" | "hard"
          questions: Array<{ type: string; question: string; options: string[]; correctAnswer: number; explanation?: string }>
        }
        if (!data.questions || !Array.isArray(data.questions) || data.questions.length === 0) {
          toast({
            title: "Could not load quiz",
            description: "No questions found for this quiz.",
            variant: "destructive",
          })
          return
        }
        const quizTypes = Array.from(
          new Set(data.questions.map((q) => (q.type === "true-false" ? "true-false" : q.type === "identification" ? "identification" : "multiple-choice"))),
        )
        const requestedQuizTypes = quizTypes.length > 0 ? quizTypes : ["multiple-choice"]
        const defaultQuestionType = requestedQuizTypes[0] ?? "multiple-choice"
        const mappedQuestions: QuizQuestionWithType[] = data.questions.map((q): QuizQuestionWithType => {
          const questionText = String(q.question ?? "").trim()
          const questionType = resolveQuestionType(q.type, defaultQuestionType)
          if (questionType === "multiple-choice") {
            const options = Array.isArray(q.options) ? q.options.map((opt) => String(opt)) : []
            const correctIndex = Number.isFinite(q.correctAnswer) ? q.correctAnswer : 0
            return {
              type: "multiple-choice",
              question: questionText,
              options,
              correct: correctIndex,
              explanation: String(q.explanation ?? ""),
            }
          }
          if (questionType === "true-false") {
            return {
              type: "true-false",
              question: questionText,
              correct: q.correctAnswer === 1,
              explanation: String(q.explanation ?? ""),
            }
          }
          return {
            type: "identification",
            question: questionText,
            answer: (Array.isArray(q.options) && q.options[q.correctAnswer] != null) ? String(q.options[q.correctAnswer]) : "",
            explanation: String(q.explanation ?? ""),
          }
        })
        setQuizQuestions(mappedQuestions)
        setGeneratedQuizTypes(requestedQuizTypes as QuestionType[])
        setGeneratedDifficulty(data.difficulty as "easy" | "medium" | "hard" | "n/a" ?? "medium")
        setCurrentQuizCategory((data as any).category || "Uncategorized")
        setCurrentQuizId(quizId)
        setQuizStartTime(Date.now())
        setQuizStarted(true)
        setIsCachedQuiz(true)
        setShowFeedback(false)
        setAiFeedback("")
        setIsGeneratingFeedback(false)
        setAnswers({})
        setSubmitted(false)
        setCurrentQuestionIndex(0)
        setUserLeftTab(false)
        setLastResultId(null)
        setSelectedCreatedQuiz(null)
        setSelectedRecentQuiz(null)
      } catch (e) {
        console.error("Load created quiz by id failed:", e)
        toast({
          title: "Could not load quiz",
          description: e instanceof Error ? e.message : "Please try again.",
          variant: "destructive",
        })
      }
    },
    [toast],
  )

  const duplicateCreatedQuizToCustom = useCallback(
    async (quiz: CustomQuiz) => {
      try {
        const response = await fetch("/api/ai/quizzes/save", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            title: `Duplicate of ${quiz.title}`,
            subject: quiz.subject || "",
            difficulty: quiz.difficulty || "medium",
            questions: quiz.questions.map((q) => ({
              type: normalizeCreatedQuestionType(q.type),
              question: q.question,
              options: q.options,
              correctOptionIndex: q.correctOptionIndex,
              explanation: q.explanation || "",
            })),
          }),
        })
        if (!response.ok) throw new Error("Failed to duplicate")
        toast({ title: "Duplicated", description: "Quiz duplicated to your quizzes.", variant: "default" })
        const fetchCreatedQuizzes = async () => {
          if (!session?.user?.id) return
          const res = await fetch(`/api/ai/quizzes/created?sortBy=${createdSortBy}&search=${encodeURIComponent(createdSearch)}&page=1&pageSize=500`)
          if (res.ok) {
            const data = await res.json()
            setCreatedQuizzes(data.quizzes || [])
          }
        }
        fetchCreatedQuizzes()
        fetch(`/api/ai/quizzes/list`)
          .then((r) => r.ok ? r.json() : { quizzes: [] })
          .then((d: { quizzes?: any[] }) => setAiQuizzesList(d.quizzes || []))
      } catch (e) {
        toast({ title: "Duplicate failed", description: e instanceof Error ? e.message : "Could not duplicate quiz.", variant: "destructive" })
      }
    },
    [toast, session?.user?.id, createdSortBy, createdSearch],
  )

  const duplicateAiQuizToCustom = useCallback(
    async (item: AiQuizListItem & { title: string }) => {
      try {
        const response = await fetch(`/api/ai/quizzes/${encodeURIComponent(item.id)}`)
        if (!response.ok) throw new Error("Failed to load quiz")
        const data = (await response.json()) as {
          questions?: Array<{ type?: string; question?: string; options?: unknown[]; correctAnswer?: number | boolean | string; explanation?: string }>
        }
        if (!data.questions?.length) throw new Error("No questions")
        const questions = data.questions.map((q) => {
          const opts = Array.isArray(q.options) ? q.options.map((o) => String(o)) : []
          let correctIndex = 0
          const raw = q.correctAnswer
          if (typeof raw === "number" && raw >= 0 && raw < opts.length) {
            correctIndex = raw
          } else if (typeof raw === "boolean") {
            const idx = opts.findIndex((o) => o.toLowerCase() === String(raw).toLowerCase())
            correctIndex = idx >= 0 ? idx : (raw ? 1 : 0)
          } else if (typeof raw === "string" && opts.length > 0) {
            const idx = opts.findIndex((o) => String(o).toLowerCase() === String(raw).toLowerCase())
            correctIndex = idx >= 0 ? idx : 0
          }
          correctIndex = Math.max(0, Math.min(correctIndex, opts.length - 1))
          return {
            type: (q.type === "true-false" || q.type === "identification" ? q.type : "multiple-choice") as "multiple-choice" | "true-false" | "identification",
            question: String(q.question ?? ""),
            options: opts,
            correctOptionIndex: correctIndex,
            explanation: String(q.explanation ?? ""),
          }
        })
        const saveRes = await fetch("/api/ai/quizzes/save", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            title: `Duplicate of ${item.title}`,
            subject: "",
            difficulty: item.difficulty || "medium",
            questions,
          }),
        })
        if (!saveRes.ok) {
          const errBody = await saveRes.json().catch(() => ({}))
          throw new Error((errBody as { error?: string }).error || "Failed to save duplicate")
        }
        toast({ title: "Duplicated", description: "Quiz duplicated to your quizzes. You can edit it from the list.", variant: "default" })
        const fetchCreatedQuizzes = async () => {
          if (!session?.user?.id) return
          const res = await fetch(`/api/ai/quizzes/created?sortBy=${createdSortBy}&search=${encodeURIComponent(createdSearch)}&page=1&pageSize=500`)
          if (res.ok) {
            const data = await res.json()
            setCreatedQuizzes(data.quizzes || [])
          }
        }
        fetchCreatedQuizzes()
        fetch(`/api/ai/quizzes/list`)
          .then((r) => r.ok ? r.json() : { quizzes: [] })
          .then((d: { quizzes?: any[] }) => setAiQuizzesList(d.quizzes || []))
      } catch (e) {
        toast({ title: "Duplicate failed", description: e instanceof Error ? e.message : "Could not duplicate quiz.", variant: "destructive" })
      }
    },
    [toast, session?.user?.id, createdSortBy, createdSearch],
  )

  // When URL has retakeQuizId, load that quiz and start it (same quiz, no generate step)
  useEffect(() => {
    const retakeQuizId = searchParams.get("retakeQuizId")
    if (!retakeQuizId) {
      processedRetakeQuizIdRef.current = null
      return
    }
    if (retakeQuizId === processedRetakeQuizIdRef.current) return
    processedRetakeQuizIdRef.current = retakeQuizId
    loadQuizById(retakeQuizId)
  }, [searchParams, loadQuizById])

  const handleBackToQuizzesFromFeedback = () => {
    // Exit the attempt view back to the main Quizzes page.
    handleRegenerateQuiz()
    setActiveTab("generate")
  }

  const getCurrentQuiz = (): QuizQuestionWithType[] => quizQuestions

  const calculateScore = () => {
    const currentQuiz = getCurrentQuiz()
    let correctCount = 0

    if (currentQuiz.length === 0) return 0

    currentQuiz.forEach((q, i) => {
      if (q.type === "multiple-choice") {
        if (answers[i] === (q as MultipleChoiceQuestion).correct) correctCount++
      } else if (q.type === "true-false") {
        if (answers[i] === ((q as TrueFalseQuestion).correct ? "true" : "false")) correctCount++
      } else if (q.type === "identification") {
        if (isIdentificationCorrect(
          String(answers[i]),
          (q as IdentificationQuestion).answer,
          user?.quizSimilarityThreshold,
          user?.quizLenienceThreshold
        )) {
          correctCount++
        }
      }
    })

    return Math.round((correctCount / currentQuiz.length) * 100)
  }

  // Filter history quizzes
  const getHistoryItemTitle = (item: RecentQuiz): string => {
    const note = notes.find((n) => String(n.id) === item.noteId)
    const titleVal = (item as any).title
    return typeof titleVal === "string" && titleVal ? titleVal : (note?.title || "Untitled Note")
  }
  const filteredHistory = historyQuizzes
    .filter((item) => {
      const searchTitle = getHistoryItemTitle(item)
      const matchesSearch = searchTitle.toLowerCase().includes(historySearch.toLowerCase())

      const quizTypes = item.quizTypes || [item.quizType]
      const matchesType = historyTypeFilter === "all" || quizTypes.includes(historyTypeFilter)

      return matchesSearch && matchesType
    })

  const sortedHistory = React.useMemo(() => {
    const order = historySortOrder === "asc" ? 1 : -1
    return [...filteredHistory].sort((a, b) => {
      let cmp = 0
      if (historySortBy === "recent") {
        const dateA = a.attempts && a.attempts.length > 0 ? new Date(a.attempts[0].createdAt).getTime() : new Date(a.createdAt).getTime()
        const dateB = b.attempts && b.attempts.length > 0 ? new Date(b.attempts[0].createdAt).getTime() : new Date(b.createdAt).getTime()
        cmp = dateA - dateB
      } else if (historySortBy === "alphabetical") {
        const titleA = getHistoryItemTitle(a)
        const titleB = getHistoryItemTitle(b)
        cmp = titleA.localeCompare(titleB)
      }
      return order * cmp
    })
  }, [filteredHistory, historySortBy, historySortOrder, notes])

  const historyTotalPages = Math.max(1, Math.ceil(sortedHistory.length / HISTORY_PAGE_SIZE))
  const historyPageSafe = Math.min(historyPage, historyTotalPages)
  const historyStartIndex = (historyPageSafe - 1) * HISTORY_PAGE_SIZE
  const paginatedHistory = sortedHistory.slice(historyStartIndex, historyStartIndex + HISTORY_PAGE_SIZE)

  const selectedNoteData = allNotes.find((n) => n.id === selectedNote)

  const toggleSortOrder = () => {
    const next = sortOrder === "asc" ? "desc" : "asc"
    setSortOrder(next)
    if (typeof window !== "undefined") localStorage.setItem("quizzes_generate_sortOrder", next)
  }

  const toggleHistorySortOrder = () => {
    setHistorySortOrder((o) => {
      const next = o === "asc" ? "desc" : "asc"
      if (typeof window !== "undefined") localStorage.setItem("quizzes_history_sortOrder", next)
      return next
    })
  }

  const toggleCreatedSortOrder = () => {
    setCreatedSortOrder((o) => {
      const next = o === "asc" ? "desc" : "asc"
      if (typeof window !== "undefined") localStorage.setItem("quizzes_created_sortOrder", next)
      return next
    })
  }

  const currentQuiz = getCurrentQuiz()
  const activeDifficulty = generatedDifficulty ?? quizDifficulty
  const totalQuestions = currentQuiz.length
  const safeQuestionIndex = Math.min(currentQuestionIndex, Math.max(totalQuestions - 1, 0))
  const isLastQuestion = safeQuestionIndex >= totalQuestions - 1
  const isReadyToSubmit =
    !submitted && totalQuestions > 0 && Object.keys(answers).length === totalQuestions
  const currentQuestion = totalQuestions > 0 ? currentQuiz[safeQuestionIndex] : null
  const defaultQuestionType = generatedQuizTypes[0] ?? selectedQuizTypes[0] ?? "multiple-choice"
  const currentQuestionType = currentQuestion
    ? (currentQuestion as QuizQuestionWithType).type ?? defaultQuestionType
    : defaultQuestionType
  const isQuestionAnswered = (index: number) => {
    const value = answers[index]
    if (value === undefined || value === null) return false
    if (typeof value === "string") return value.trim().length > 0
    return true
  }
  const answeredCount = currentQuiz.reduce(
    (count, _, index) => count + (isQuestionAnswered(index) ? 1 : 0),
    0,
  )

  return (
    <div className="space-y-6">
      {isGenerating && (
        <div className="fixed inset-0 z-50 bg-background/70 backdrop-blur-sm flex items-center justify-center">
          <div className="flex flex-col items-center gap-3">
            <Loader2 className="h-8 w-8 animate-spin text-primary" />
            <p className="text-sm text-muted-foreground">Generating your quiz...</p>
          </div>
        </div>
      )}
      <div>
        <h2 className="text-3xl font-bold tracking-tight">Quizzes</h2>
        <p className="text-muted-foreground mt-1">Test your knowledge with AI-generated quizzes and view your history</p>
      </div>

      {!quizStarted ? (
        <Tabs value={activeTab} onValueChange={setActiveTab} className="w-full">
          <TabsList className="grid w-full max-w-2xl grid-cols-4">
            <TabsTrigger value="generate">Generate</TabsTrigger>
            <TabsTrigger value="created">Created</TabsTrigger>
            <TabsTrigger value="history">History</TabsTrigger>
            <TabsTrigger value="rankings">Rankings</TabsTrigger>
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
                            if (typeof window !== "undefined") localStorage.setItem("quizzes_generate_sortBy", v)
                          }}
                        >
                          <SelectTrigger className="w-[110px] h-9">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="recent">Created</SelectItem>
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
                                  "hover:bg-accent/50 transition-colors cursor-pointer select-none",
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
                                        <div className="h-full w-full bg-card/95 p-2 overflow-hidden">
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

                    {/* Quiz Settings */}
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                      {/* Quiz Type */}
                      <div className="space-y-4">
                        <div className="flex items-center justify-between">
                          <div>
                            <Label className="text-base font-semibold">Quiz Type <span className="text-red-500">*</span></Label>
                            <p className="text-sm text-muted-foreground">Select one or more types</p>
                          </div>
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => {
                              const allTypes: QuestionType[] = ["multiple-choice", "true-false", "identification"]
                              if (selectedQuizTypes.length === allTypes.length) {
                                setSelectedQuizTypes([])
                              } else {
                                setSelectedQuizTypes(allTypes)
                              }
                            }}
                            className="text-xs"
                          >
                            {selectedQuizTypes.length === 3 ? "Clear All" : "Select All"}
                          </Button>
                        </div>
                        <div className="space-y-2">
                          <div
                            onClick={() => {
                              setSelectedQuizTypes(prev =>
                                prev.includes("multiple-choice")
                                  ? prev.filter(t => t !== "multiple-choice")
                                  : [...prev, "multiple-choice"]
                              )
                            }}
                            className={cn(
                              "flex items-start space-x-3 rounded-lg border-2 p-4 cursor-pointer transition-all hover:bg-accent/50 select-none",
                              selectedQuizTypes.includes("multiple-choice") ? "border-primary bg-primary/5" : "border-border"
                            )}
                          >
                            <div className={cn(
                              "rounded-full p-2 mt-0.5",
                              selectedQuizTypes.includes("multiple-choice") ? "bg-primary/10" : "bg-muted"
                            )}>
                              <ListChecks className={cn(
                                "h-5 w-5",
                                selectedQuizTypes.includes("multiple-choice") ? "text-primary" : "text-muted-foreground"
                              )} />
                            </div>
                            <div className="flex-1">
                              <div className="font-medium">Multiple Choice</div>
                              <p className="text-sm text-muted-foreground">Select from multiple options</p>
                            </div>
                            {selectedQuizTypes.includes("multiple-choice") && (
                              <CheckCircle2 className="h-5 w-5 text-primary mt-1" />
                            )}
                          </div>

                          <div
                            onClick={() => {
                              setSelectedQuizTypes(prev =>
                                prev.includes("true-false")
                                  ? prev.filter(t => t !== "true-false")
                                  : [...prev, "true-false"]
                              )
                            }}
                            className={cn(
                              "flex items-start space-x-3 rounded-lg border-2 p-4 cursor-pointer transition-all hover:bg-accent/50 select-none",
                              selectedQuizTypes.includes("true-false") ? "border-primary bg-primary/5" : "border-border"
                            )}
                          >
                            <div className={cn(
                              "rounded-full p-2 mt-0.5",
                              selectedQuizTypes.includes("true-false") ? "bg-primary/10" : "bg-muted"
                            )}>
                              <Binary className={cn(
                                "h-5 w-5",
                                selectedQuizTypes.includes("true-false") ? "text-primary" : "text-muted-foreground"
                              )} />
                            </div>
                            <div className="flex-1">
                              <div className="font-medium">True/False</div>
                              <p className="text-sm text-muted-foreground">Choose between true or false</p>
                            </div>
                            {selectedQuizTypes.includes("true-false") && (
                              <CheckCircle2 className="h-5 w-5 text-primary mt-1" />
                            )}
                          </div>

                          <div
                            onClick={() => {
                              setSelectedQuizTypes(prev =>
                                prev.includes("identification")
                                  ? prev.filter(t => t !== "identification")
                                  : [...prev, "identification"]
                              )
                            }}
                            className={cn(
                              "flex items-start space-x-3 rounded-lg border-2 p-4 cursor-pointer transition-all hover:bg-accent/50 select-none",
                              selectedQuizTypes.includes("identification") ? "border-primary bg-primary/5" : "border-border"
                            )}
                          >
                            <div className={cn(
                              "rounded-full p-2 mt-0.5",
                              selectedQuizTypes.includes("identification") ? "bg-primary/10" : "bg-muted"
                            )}>
                              <PenLine className={cn(
                                "h-5 w-5",
                                selectedQuizTypes.includes("identification") ? "text-primary" : "text-muted-foreground"
                              )} />
                            </div>
                            <div className="flex-1">
                              <div className="font-medium">Identification</div>
                              <p className="text-sm text-muted-foreground">Write short answers</p>
                            </div>
                            {selectedQuizTypes.includes("identification") && (
                              <CheckCircle2 className="h-5 w-5 text-primary mt-1" />
                            )}
                          </div>
                        </div>
                      </div>

                      {/* Quiz Difficulty */}
                      <div className="space-y-4">
                        <div>
                          <Label className="text-base font-semibold">Quiz Difficulty <span className="text-red-500">*</span></Label>
                          <p className="text-sm text-muted-foreground">Choose difficulty</p>
                        </div>
                        <div className="space-y-2">
                          <div
                            onClick={() => setQuizDifficulty((prev) => (prev === "easy" ? "medium" : "easy"))}
                            className={cn(
                              "flex items-start space-x-3 rounded-lg border-2 p-4 cursor-pointer transition-all hover:bg-accent/50 select-none",
                              quizDifficulty === "easy" ? "border-green-500 bg-green-500/5" : "border-border"
                            )}
                          >
                            <div className={cn(
                              "rounded-full p-2 mt-0.5",
                              quizDifficulty === "easy" ? "bg-green-500/10" : "bg-muted"
                            )}>
                              <Smile className={cn(
                                "h-5 w-5",
                                quizDifficulty === "easy" ? "text-green-600" : "text-muted-foreground"
                              )} />
                            </div>
                            <div className="flex-1">
                              <div className="font-medium">Easy</div>
                              <p className="text-sm text-muted-foreground">Basic concepts & simple questions</p>
                            </div>
                            <div className="flex items-center gap-2">
                              {quizDifficulty === "easy" && (
                                <CheckCircle2 className="h-5 w-5 text-green-600" />
                              )}
                            </div>
                          </div>

                          <div
                            onClick={() => setQuizDifficulty("medium")}
                            className={cn(
                              "flex items-start space-x-3 rounded-lg border-2 p-4 cursor-pointer transition-all hover:bg-accent/50 select-none",
                              quizDifficulty === "medium" ? "border-yellow-500 bg-yellow-500/5" : "border-border"
                            )}
                          >
                            <div className={cn(
                              "rounded-full p-2 mt-0.5",
                              quizDifficulty === "medium" ? "bg-yellow-500/10" : "bg-muted"
                            )}>
                              <Zap className={cn(
                                "h-5 w-5",
                                quizDifficulty === "medium" ? "text-yellow-600" : "text-muted-foreground"
                              )} />
                            </div>
                            <div className="flex-1">
                              <div className="font-medium">Medium</div>
                              <p className="text-sm text-muted-foreground">Intermediate knowledge required</p>
                            </div>
                            <div className="flex items-center gap-2">
                              {quizDifficulty === "medium" && (
                                <CheckCircle2 className="h-5 w-5 text-yellow-600" />
                              )}
                            </div>
                          </div>

                          <div
                            onClick={() => setQuizDifficulty((prev) => (prev === "hard" ? "medium" : "hard"))}
                            className={cn(
                              "flex items-start space-x-3 rounded-lg border-2 p-4 cursor-pointer transition-all hover:bg-accent/50 select-none",
                              quizDifficulty === "hard" ? "border-red-500 bg-red-500/5" : "border-border"
                            )}
                          >
                            <div className={cn(
                              "rounded-full p-2 mt-0.5",
                              quizDifficulty === "hard" ? "bg-red-500/10" : "bg-muted"
                            )}>
                              <Flame className={cn(
                                "h-5 w-5",
                                quizDifficulty === "hard" ? "text-red-600" : "text-muted-foreground"
                              )} />
                            </div>
                            <div className="flex-1">
                              <div className="font-medium">Hard</div>
                              <p className="text-sm text-muted-foreground">Advanced & challenging questions</p>
                            </div>
                            <div className="flex items-center gap-2">
                              {quizDifficulty === "hard" && (
                                <CheckCircle2 className="h-5 w-5 text-red-600" />
                              )}
                            </div>
                          </div>
                        </div>
                      </div>

                      {/* Number of questions (4-50) */}
                      <div className="space-y-4">
                        <div>
                          <Label className="text-base font-semibold">Number of questions (4–50)</Label>
                          <p className="text-sm text-muted-foreground">How many questions to generate</p>
                        </div>
                        <Input
                          type="number"
                          min={4}
                          max={50}
                          value={questionCountInput}
                          onChange={(e) => {
                            const raw = e.target.value.replace(/[^0-9]/g, "")
                            setQuestionCountInput(raw === "" ? "" : raw)
                          }}
                          onBlur={() => {
                            const parsed = Number.parseInt(questionCountInput.trim(), 10)
                            if (questionCountInput.trim() === "") {
                              setQuestionCountInput("10")
                              return
                            }
                            if (Number.isFinite(parsed)) {
                              const clamped = Math.min(50, Math.max(4, parsed))
                              setQuestionCountInput(String(clamped))
                            }
                          }}
                          className="w-24"
                          aria-label="Number of questions (4 to 50)"
                        />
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
                        <div className="flex gap-2">
                          <Button
                            onClick={() => setShowCreateCustomQuiz(true)}
                            variant="outline"
                            className="gap-2"
                          >
                            <PenLine className="h-4 w-4" />
                            Create Quiz
                          </Button>
                          <Button
                            onClick={handleGenerate}
                            disabled={!selectedNote || isGenerating || (isVerified === false && generationCount >= MAX_GENERATIONS_UNVERIFIED)}
                            className="gap-2"
                          >
                            <Sparkles className="h-4 w-4" />
                            Generate Quiz
                          </Button>
                        </div>
                      </div>
                    </div>
                  </CardContent>
                </Card>
              </div>

              {/* Recent Quizzes Sidebar */}
              <div className="w-80 shrink-0 hidden lg:block">
                <Card>
                  <CardHeader>
                    <CardTitle>Recent Quizzes</CardTitle>
                    <CardDescription>Your quiz history</CardDescription>
                  </CardHeader>
                  <CardContent>
                    {isLoadingQuizzes ? (
                      <div className="flex items-center justify-center py-8">
                        <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
                      </div>
                    ) : recentQuizzes.length === 0 ? (
                      <div className="text-center py-8 text-muted-foreground text-sm">
                        No recent quizzes yet
                      </div>
                    ) : (
                      <div className="space-y-2 max-h-[calc(100vh-250px)] overflow-y-auto">
                        {recentQuizzes.map((item) => {
                          const note = notes.find((n) => String(n.id) === item.noteId)
                          const noteTitle = note?.title || "Untitled Note"

                          const createdDate = new Date(item.createdAt)
                          const now = new Date()
                          const diffMs = now.getTime() - createdDate.getTime()
                          const diffDays = Math.floor(diffMs / (1000 * 60 * 60 * 24))
                          const diffWeeks = Math.floor(diffDays / 7)

                          let timeAgo = ""
                          if (diffDays === 0) timeAgo = "Today"
                          else if (diffDays < 7) timeAgo = `${diffDays} day${diffDays > 1 ? 's' : ''} ago`
                          else if (diffWeeks < 4) timeAgo = `${diffWeeks} week${diffWeeks > 1 ? 's' : ''} ago`
                          else timeAgo = createdDate.toLocaleDateString()

                          // Handle multiple quiz types
                          const quizTypes = item.quizTypes || [item.quizType]
                          const quizTypeLabel = quizTypes.length > 1
                            ? quizTypes.map((t: string) => t === "multiple-choice" ? "MC" : t === "true-false" ? "T/F" : "ID").join(", ")
                            : item.quizType === "multiple-choice" ? "MC" : item.quizType === "true-false" ? "T/F" : item.quizType === "identification" ? "ID" : "Mixed"

                          return (
                            <div
                              key={item.id}
                              className="p-3 rounded-lg border hover:bg-accent transition-colors cursor-pointer"
                              onClick={() => setSelectedRecentQuiz(item)}
                            >
                              <p className="text-sm font-medium line-clamp-2 mb-1">{noteTitle}</p>
                              <div className="flex items-center gap-2">
                                <p className="text-xs text-muted-foreground">{timeAgo}</p>
                                <Badge variant="outline" className="text-[10px] h-4 px-1">
                                  {quizTypeLabel}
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
                <CardTitle>Quiz History</CardTitle>
                <CardDescription>View and manage all your generated quizzes</CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                {/* Filters */}
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                  <div className="flex flex-col sm:flex-row gap-3 sm:gap-2">
                    <div className="relative w-full sm:max-w-sm">
                      <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                      <Input
                        placeholder="Search by note title..."
                        value={historySearch}
                        onChange={(e) => setHistorySearch(sanitizeSearchQuery(e.target.value))}
                        className="pl-9"
                      />
                    </div>
                    <Select value={historyTypeFilter} onValueChange={setHistoryTypeFilter}>
                      <SelectTrigger className="w-full sm:w-[180px]">
                        <SelectValue placeholder="Filter by type" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="all">All Types</SelectItem>
                        <SelectItem value="multiple-choice">Multiple Choice</SelectItem>
                        <SelectItem value="true-false">True/False</SelectItem>
                        <SelectItem value="identification">Identification</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="flex items-center gap-2 sm:ml-auto">
                    <Button variant="outline" size="sm" onClick={toggleHistorySortOrder} className="h-9 gap-2">
                      {historySortOrder === "asc" ? <ArrowUp className="h-4 w-4" /> : <ArrowDown className="h-4 w-4" />}
                    </Button>
                    <Select
                      value={historySortBy}
                      onValueChange={(v) => {
                        setHistorySortBy(v)
                        if (typeof window !== "undefined") localStorage.setItem("quizzes_history_sortBy", v)
                      }}
                    >
                      <SelectTrigger className="w-full sm:w-[180px]">
                        <SelectValue placeholder="Sort by" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="recent">Last Taken</SelectItem>
                        <SelectItem value="alphabetical">Title</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>

                {/* History List - scrollable */}
                <div className="overflow-y-auto max-h-[60vh] min-h-0">
                  {isLoadingHistory ? (
                    <div className="flex items-center justify-center py-12">
                      <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
                    </div>
                  ) : filteredHistory.length === 0 ? (
                    <div className="flex flex-col items-center justify-center py-12 text-center">
                      <ClipboardList className="h-12 w-12 text-muted-foreground mb-3" />
                      <p className="text-sm font-medium">No quizzes found</p>
                      <p className="text-xs text-muted-foreground mt-1">
                        {historyQuizzes.length === 0
                          ? "Generate your first quiz to see it here"
                          : "Try adjusting your filters"}
                      </p>
                    </div>
                  ) : (
                    <div className="grid gap-3">
                      {paginatedHistory.map((item) => {
                        const note = notes.find((n) => String(n.id) === item.noteId)
                        const displayTitle = getHistoryItemTitle(item)
                        const noteType = note?.type || "created"
                        const createdDate = new Date(item.createdAt)
                        const quizTypes = item.quizTypes || [item.quizType]

                        const attempts = item.attempts || []
                        const displayDate = attempts.length > 0 ? new Date(attempts[0].createdAt) : createdDate

                        return (
                          <div
                            key={item.id}
                            className="p-4 rounded-lg border hover:bg-accent/50 transition-colors group"
                          >
                            <div className="flex items-start justify-between gap-4">
                              <div
                                className="flex-1 min-w-0 cursor-pointer"
                                onClick={() => setSelectedRecentQuiz(item)}
                              >
                                <div className="flex items-center gap-2 mb-2">
                                  {noteType === "uploaded" ? (
                                    <FileText className="h-4 w-4 text-muted-foreground shrink-0" />
                                  ) : (
                                    <StickyNote className="h-4 w-4 text-muted-foreground shrink-0" />
                                  )}
                                  <h3 className="font-medium text-sm truncate group-hover:text-foreground">{displayTitle}</h3>
                                </div>
                                <div className="flex flex-wrap items-center gap-2">
                                  {quizTypes.map((type: string, idx: number) => (
                                    <Badge key={idx} variant="secondary" className="text-xs bg-secondary hover:bg-secondary">
                                      {type === "multiple-choice" ? "Multiple Choice" :
                                        type === "true-false" ? "True/False" : "Identification"}
                                    </Badge>
                                  ))}
                                  <Badge variant="secondary" className="text-xs bg-secondary hover:bg-secondary">
                                    {item.numQuestions} {item.numQuestions === 1 ? "question" : "questions"}
                                  </Badge>
                                  {item.difficulty && (
                                    <Badge variant="secondary" className="text-xs bg-secondary hover:bg-secondary">
                                      {item.difficulty[0].toUpperCase()}{item.difficulty.slice(1)}
                                    </Badge>
                                  )}
                                  {item.score !== undefined && (
                                    <Badge className={item.score >= 70 ? "bg-green-600 text-white hover:bg-green-600" : "bg-amber-600 text-white hover:bg-amber-600"}>
                                      Score: {item.score}%
                                    </Badge>
                                  )}
                                  <div className="flex items-center gap-1 text-xs text-muted-foreground group-hover:text-foreground">
                                    <Clock className="h-3 w-3" />
                                    {displayDate.toLocaleDateString("en-US", {
                                      month: "short",
                                      day: "numeric",
                                      year: "numeric",
                                      hour: "numeric",
                                      minute: "2-digit"
                                    })}
                                  </div>
                                </div>
                              </div>
                              <Button
                                variant="ghost"
                                size="sm"
                                onClick={(e) => {
                                  e.stopPropagation()
                                  setHistoryQuizToDelete(item.id)
                                  setShowDeleteHistoryConfirm(true)
                                }}
                                className="opacity-0 group-hover:opacity-100 transition-opacity shrink-0"
                                disabled={deletingHistoryQuizId === item.id}
                              >
                                {deletingHistoryQuizId === item.id ? (
                                  <Loader2 className="h-4 w-4 animate-spin" />
                                ) : (
                                  <Trash2 className="h-4 w-4 text-destructive" />
                                )}
                              </Button>
                            </div>

                            <Collapsible
                              open={expandedHistoryQuizId === item.id}
                              onOpenChange={(open) => setExpandedHistoryQuizId(open ? item.id : null)}
                            >
                              <CollapsibleTrigger
                                className="mt-3 flex items-center gap-1.5 text-xs font-medium text-muted-foreground hover:text-foreground focus:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 rounded py-1.5 px-2 -ml-2"
                                aria-expanded={expandedHistoryQuizId === item.id}
                                aria-controls={`history-attempts-${item.id}`}
                                id={`history-attempts-trigger-${item.id}`}
                                onClick={(e) => e.stopPropagation()}
                              >
                                {expandedHistoryQuizId === item.id ? (
                                  <ChevronDown className="h-3.5 w-3.5 shrink-0" aria-hidden />
                                ) : (
                                  <ChevronRight className="h-3.5 w-3.5 shrink-0" aria-hidden />
                                )}
                                <span>
                                  {attempts.length} {attempts.length === 1 ? "attempt" : "attempts"}
                                </span>
                              </CollapsibleTrigger>
                              <CollapsibleContent
                                id={`history-attempts-${item.id}`}
                                aria-labelledby={`history-attempts-trigger-${item.id}`}
                                className="mt-2"
                              >
                                <div className="rounded-md border bg-muted/40 p-3 space-y-2">
                                  <p className="text-xs font-medium text-muted-foreground sr-only">
                                    Attempts for {displayTitle}
                                  </p>
                                  <ul className="space-y-2 text-xs">
                                    {attempts.map((attempt) => (
                                      <li
                                        key={attempt.id}
                                        className="flex items-center justify-between gap-3 flex-wrap"
                                      >
                                        <span className="text-muted-foreground">
                                          {new Date(attempt.createdAt).toLocaleDateString("en-US", {
                                            month: "short",
                                            day: "numeric",
                                            year: "numeric",
                                            hour: "numeric",
                                            minute: "2-digit",
                                          })}
                                        </span>
                                        <span className="text-muted-foreground">
                                          {attempt.score}% ({attempt.correctAnswers}/{attempt.totalQuestions})
                                        </span>
                                        <Button
                                          variant="ghost"
                                          size="sm"
                                          className="h-7 text-xs shrink-0"
                                          onClick={(e) => {
                                            e.stopPropagation()
                                            router.push(`/quizzes/review/${attempt.id}?returnTab=history&returnExpand=${encodeURIComponent(item.id)}`)
                                          }}
                                        >
                                          <Eye className="h-3 w-3 mr-1" />
                                          Review
                                        </Button>
                                      </li>
                                    ))}
                                  </ul>
                                </div>
                              </CollapsibleContent>
                            </Collapsible>
                          </div>
                        )
                      })}
                    </div>
                  )}
                </div>

                {filteredHistory.length > 0 && historyTotalPages > 1 && (
                  <div className="flex items-center justify-between pt-2">
                    <p className="text-xs text-muted-foreground">
                      Page {historyPageSafe} of {historyTotalPages}
                    </p>
                    <div className="flex gap-2">
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => setHistoryPage((prev) => Math.max(prev - 1, 1))}
                        disabled={historyPageSafe === 1}
                      >
                        Previous
                      </Button>
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => setHistoryPage((prev) => Math.min(prev + 1, historyTotalPages))}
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

          {/* Created Quizzes Tab */}
          <TabsContent value="created" className="mt-6">
            <Card>
              <CardHeader>
                <CardTitle>Created Quizzes</CardTitle>
                <CardDescription>View and take your quizzes.</CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                {/* Filters */}
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                  <div className="relative w-full sm:max-w-sm">
                    <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                    <Input
                      placeholder="Search by title..."
                      value={createdSearch}
                      onChange={(e) => setCreatedSearch(e.target.value)}
                      className="pl-9"
                    />
                  </div>
                  <div className="flex items-center gap-2 sm:ml-auto">
                    <Button variant="outline" size="sm" onClick={toggleCreatedSortOrder} className="h-9 gap-2">
                      {createdSortOrder === "asc" ? <ArrowUp className="h-4 w-4" /> : <ArrowDown className="h-4 w-4" />}
                    </Button>
                    <Select
                      value={createdSortBy}
                      onValueChange={(v) => {
                        setCreatedSortBy(v)
                        if (typeof window !== "undefined") localStorage.setItem("quizzes_created_sortBy", v)
                      }}
                    >
                      <SelectTrigger className="min-w-[160px] w-[180px]">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="recent">Created</SelectItem>
                        <SelectItem value="title">Title</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>

                {/* Created Quizzes List - scrollable */}
                <div className="overflow-y-auto max-h-[60vh] min-h-0">
                  {isLoadingCreated ? (
                    <div className="flex items-center justify-center py-8">
                      <Loader2 className="h-6 w-6 animate-spin" />
                    </div>
                  ) : mergedCreatedTabQuizzes.length === 0 ? (
                    <div className="text-center py-8">
                      <PenLine className="h-12 w-12 text-muted-foreground mx-auto mb-2 opacity-50" />
                      <p className="text-muted-foreground">No quizzes yet</p>
                      <p className="text-sm text-muted-foreground mt-1">Create a custom quiz or generate one from a note above</p>
                    </div>
                  ) : (
                    <div className="space-y-2">
                      {mergedCreatedTabQuizzes
                        .filter((item) => item.title.toLowerCase().includes(createdSearch.toLowerCase()))
                        .sort((a, b) => {
                          const order = createdSortOrder === "asc" ? 1 : -1
                          let cmp: number
                          if (createdSortBy === "title") {
                            cmp = a.title.localeCompare(b.title)
                          } else {
                            const dateA = a.source === "custom" ? (a.createdAtISO || a.timestamp || "") : a.createdAt
                            const dateB = b.source === "custom" ? (b.createdAtISO || b.timestamp || "") : b.createdAt
                            cmp = new Date(dateA).getTime() - new Date(dateB).getTime()
                          }
                          return order * cmp
                        })
                        .slice((createdPage - 1) * HISTORY_PAGE_SIZE, createdPage * HISTORY_PAGE_SIZE)
                        .map((item) => (
                          <Card
                            key={`${item.source}-${item.id}`}
                            className="hover:bg-accent/50 transition-colors"
                          >
                            <CardContent className="p-4 flex items-center justify-between gap-3">
                              <div
                                className="flex-1 cursor-pointer min-w-0"
                                onClick={() => item.source === "custom" && openCreatedQuiz(item)}
                              >
                                <div className="flex items-center gap-2 flex-wrap">
                                  <h4 className="font-semibold truncate">{item.title}</h4>
                                  {item.source === "custom" ? (
                                    <Badge variant="secondary" className="text-xs shrink-0">Custom</Badge>
                                  ) : (
                                    <Badge variant="secondary" className="text-xs shrink-0 gap-1">
                                      <Sparkles className="h-3 w-3" />
                                      AI-generated
                                    </Badge>
                                  )}
                                </div>
                                <p className="text-sm text-muted-foreground mt-0.5">
                                  {item.source === "custom"
                                    ? `${(item as CustomQuiz).questions.length} questions`
                                    : `${item.numQuestions} questions`}
                                  {item.difficulty ? ` • ${item.difficulty[0].toUpperCase()}${item.difficulty.slice(1)}` : ""}
                                  {" • "}
                                  {new Date(item.source === "custom" ? (item.createdAtISO || item.timestamp || "") : item.createdAt).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" })}
                                </p>
                              </div>
                              <div className="text-right flex items-center gap-2 shrink-0">
                                {"score" in item && item.score !== undefined && (
                                  <div>
                                    <p className="text-lg font-bold">{item.score}%</p>
                                    <p className="text-xs text-muted-foreground">
                                      {(item as CustomQuiz).correctAnswers ?? 0}/{(item as CustomQuiz).questions?.length ?? 0} correct
                                    </p>
                                  </div>
                                )}
                                <Button
                                  variant="default"
                                  size="sm"
                                  onClick={(e) => {
                                    e.stopPropagation()
                                    if (item.source === "custom") {
                                      loadCreatedQuizById(item.id)
                                    } else {
                                      loadQuizById(item.id)
                                    }
                                  }}
                                  className="gap-1.5"
                                >
                                  <Play className="h-4 w-4" />
                                  Take
                                </Button>
                                <Button
                                  variant="outline"
                                  size="sm"
                                  onClick={(e) => {
                                    e.stopPropagation()
                                    openCreatedQuizForEdit(item)
                                  }}
                                >
                                  Edit
                                </Button>
                                <Button
                                  variant="outline"
                                  size="sm"
                                  onClick={(e) => {
                                    e.stopPropagation()
                                    if (item.source === "custom") {
                                      duplicateCreatedQuizToCustom(item)
                                    } else {
                                      duplicateAiQuizToCustom(item)
                                    }
                                  }}
                                  className="gap-1"
                                >
                                  <Copy className="h-4 w-4" />
                                  Duplicate
                                </Button>
                                <Button
                                  variant="ghost"
                                  size="icon"
                                  onClick={(e) => {
                                    e.stopPropagation()
                                    setDeletingCreatedQuizId(item.id)
                                    setDeletingCreatedQuizSource(item.source)
                                    setShowDeleteCreatedConfirm(true)
                                  }}
                                  className="text-red-500 hover:text-red-600 hover:bg-red-50"
                                >
                                  <Trash2 className="h-4 w-4" />
                                </Button>
                              </div>
                            </CardContent>
                          </Card>
                        ))}
                    </div>
                  )}
                </div>

                {/* Pagination */}
                {Math.ceil(
                  mergedCreatedTabQuizzes.filter((q) => q.title.toLowerCase().includes(createdSearch.toLowerCase())).length / HISTORY_PAGE_SIZE
                ) > 1 && (
                    <div className="flex items-center justify-center gap-2 mt-4">
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => setCreatedPage(Math.max(1, createdPage - 1))}
                        disabled={createdPage === 1}
                      >
                        Previous
                      </Button>
                      <span className="text-sm text-muted-foreground">
                        Page {createdPage} of{" "}
                        {Math.ceil(
                          mergedCreatedTabQuizzes.filter((q) => q.title.toLowerCase().includes(createdSearch.toLowerCase())).length /
                          HISTORY_PAGE_SIZE
                        )}
                      </span>
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() =>
                          setCreatedPage(
                            Math.min(
                              Math.ceil(
                                mergedCreatedTabQuizzes.filter((q) => q.title.toLowerCase().includes(createdSearch.toLowerCase())).length /
                                HISTORY_PAGE_SIZE
                              ),
                              createdPage + 1
                            )
                          )
                        }
                        disabled={
                          createdPage ===
                          Math.ceil(
                            mergedCreatedTabQuizzes.filter((q) => q.title.toLowerCase().includes(createdSearch.toLowerCase())).length /
                            HISTORY_PAGE_SIZE
                          )
                        }
                      >
                        Next
                      </Button>
                    </div>
                  )}
              </CardContent>
            </Card>
          </TabsContent>

          {/* Rankings Tab */}
          <TabsContent value="rankings" className="mt-6">
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Flame className="h-5 w-5 text-orange-500" />
                  Your Quiz Rankings
                </CardTitle>
                <CardDescription>Performance metrics and progress tracking</CardDescription>
              </CardHeader>
              <CardContent className="space-y-6">
                {isLoadingRankings ? (
                  <div className="flex items-center justify-center py-12">
                    <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
                  </div>
                ) : quizRankings ? (
                  <>
                    {/* Overall Statistics */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                      <Card>
                        <CardContent className="pt-6">
                          <div className="text-center">
                            <p className="text-xs text-muted-foreground">Total Quizzes</p>
                            <p className="text-3xl font-bold">{quizRankings.totalQuizzes}</p>
                          </div>
                        </CardContent>
                      </Card>
                      <Card>
                        <CardContent className="pt-6">
                          <div className="text-center">
                            <p className="text-xs text-muted-foreground">Average Score</p>
                            <p className="text-3xl font-bold text-blue-600">{quizRankings.averageScore}%</p>
                          </div>
                        </CardContent>
                      </Card>
                      <Card>
                        <CardContent className="pt-6">
                          <div className="text-center">
                            <p className="text-xs text-muted-foreground">Correct Answers</p>
                            <p className="text-3xl font-bold text-green-600">{quizRankings.totalCorrect}</p>
                          </div>
                        </CardContent>
                      </Card>
                      <Card>
                        <CardContent className="pt-6">
                          <div className="text-center">
                            <p className="text-xs text-muted-foreground">Incorrect Answers</p>
                            <p className="text-3xl font-bold text-red-600">{quizRankings.totalIncorrect}</p>
                          </div>
                        </CardContent>
                      </Card>
                    </div>

                    {/* Score Distribution */}
                    <Card>
                      <CardHeader className="pb-3">
                        <CardTitle className="text-base">Score Distribution</CardTitle>
                      </CardHeader>
                      <CardContent className="space-y-4">
                        <div className="space-y-3">
                          {[
                            { label: "Excellent (90-100%)", count: quizRankings.scoreDistribution.excellent, color: "bg-green-500" },
                            { label: "Good (80-89%)", count: quizRankings.scoreDistribution.good, color: "bg-blue-500" },
                            { label: "Average (70-79%)", count: quizRankings.scoreDistribution.average, color: "bg-yellow-500" },
                            { label: "Needs Improvement (<70%)", count: quizRankings.scoreDistribution.needsImprovement, color: "bg-red-500" }
                          ].map((item) => (
                            <div key={item.label} className="flex items-center justify-between">
                              <div className="flex items-center gap-2">
                                <div className={`h-3 w-3 rounded-full ${item.color}`} />
                                <span className="text-sm">{item.label}</span>
                              </div>
                              <Badge variant="secondary">{item.count}</Badge>
                            </div>
                          ))}
                        </div>
                      </CardContent>
                    </Card>

                    {/* Subject Performance Rankings */}
                    {quizRankings.bySubject.length > 0 && (
                      <Card>
                        <CardHeader className="pb-3">
                          <CardTitle className="text-base">Performance by Subject</CardTitle>
                        </CardHeader>
                        <CardContent>
                          <div className="space-y-4">
                            {quizRankings.bySubject.map((subject, idx) => (
                              <div key={subject.subject} className="space-y-2">
                                <div className="flex items-center justify-between">
                                  <div className="flex items-center gap-2">
                                    <Badge variant="outline" className="text-xs">#{idx + 1}</Badge>
                                    <span className="font-medium text-sm">{subject.subject}</span>
                                  </div>
                                  <div className="flex items-center gap-4">
                                    <span className={`text-sm font-semibold ${subject.avgScore >= 80 ? 'text-green-600' : subject.avgScore >= 70 ? 'text-yellow-600' : 'text-red-600'}`}>
                                      {subject.avgScore}%
                                    </span>
                                    <span className="text-xs text-muted-foreground">{subject.count} quiz{subject.count !== 1 ? 'zes' : ''}</span>
                                  </div>
                                </div>
                                <Progress value={subject.avgScore} className="h-2" />
                                <p className="text-xs text-muted-foreground">{subject.totalCorrect} correct answers</p>
                              </div>
                            ))}
                          </div>
                        </CardContent>
                      </Card>
                    )}
                  </>
                ) : (
                  <div className="flex flex-col items-center justify-center py-12 text-center">
                    <Flame className="h-12 w-12 text-muted-foreground mb-3" />
                    <p className="text-sm font-medium">No quiz data yet</p>
                    <p className="text-xs text-muted-foreground mt-1">
                      Complete quizzes to see your rankings and performance metrics
                    </p>
                  </div>
                )}
              </CardContent>
            </Card>
          </TabsContent>
        </Tabs>
      ) : (
        <div className="space-y-6">
          {userLeftTab && !submitted && (
            <Alert variant="default" className="border-amber-500 bg-amber-500/10 text-amber-700 dark:text-amber-400 dark:bg-amber-950/30 dark:border-amber-700">
              <AlertTitle className="font-semibold">Stay focused on your quiz</AlertTitle>
              <AlertDescription>
                You switched to another tab. Please stay on this tab to complete your quiz without distraction.
              </AlertDescription>
            </Alert>
          )}
          <Card>
            <CardHeader>
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                <div className="min-w-0">
                  <CardTitle className="text-lg sm:text-xl truncate flex items-center gap-2">
                    {selectedNoteData?.title} Quiz
                  </CardTitle>
                  <CardDescription className="text-sm">
                    {currentQuestionType === "multiple-choice"
                      ? "Select the correct answer"
                      : currentQuestionType === "true-false"
                        ? "Select True or False"
                        : "Type your answer"}
                    <span className="ml-2 text-xs text-muted-foreground">• {activeDifficulty} difficulty</span>
                  </CardDescription>
                </div>
                {submitted && (
                  <div className="text-right">
                    <div className="text-3xl font-bold text-primary">{calculateScore()}%</div>
                    <p className="text-sm text-muted-foreground">Your Score</p>
                  </div>
                )}
              </div>
              {!submitted && (
                <div className="mt-4 space-y-2">
                  <div className="flex items-center justify-between text-xs text-muted-foreground">
                    <span>Progress</span>
                    <span>{answeredCount} of {totalQuestions} answered</span>
                  </div>
                  <Progress
                    value={totalQuestions > 0 ? (answeredCount / totalQuestions) * 100 : 0}
                  />
                </div>
              )}
            </CardHeader>
            <CardContent className="space-y-6">
              {currentQuestionType === "multiple-choice" && (
                <>
                  {currentQuestion ? (
                    <Card key={safeQuestionIndex}>
                      <CardContent className="pt-6">
                        <div className="space-y-4">
                          <div className="flex items-start gap-3">
                            <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground text-sm font-medium">
                              {safeQuestionIndex + 1}
                            </span>
                            <div className="font-medium leading-relaxed">
                              {renderMathMarkdown((currentQuestion as MultipleChoiceQuestion).question)}
                            </div>
                          </div>
                          <RadioGroup
                            value={answers[safeQuestionIndex]?.toString()}
                            onValueChange={(value) =>
                              setAnswers({ ...answers, [safeQuestionIndex]: Number.parseInt(value) })
                            }
                            disabled={submitted}
                            className="grid gap-3 sm:grid-cols-2"
                          >
                            {(currentQuestion as MultipleChoiceQuestion).options.map((option, j) => (
                              <label
                                key={j}
                                htmlFor={`q${safeQuestionIndex}-${j}`}
                                className={`flex items-start gap-3 rounded-lg border p-3 transition-colors cursor-pointer ${submitted
                                  ? j === (currentQuestion as MultipleChoiceQuestion).correct
                                    ? "border-green-500 bg-green-500/10"
                                    : answers[safeQuestionIndex] === j
                                      ? "border-red-500 bg-red-500/10"
                                      : ""
                                  : "hover:bg-muted/40"
                                  }`}
                              >
                                <RadioGroupItem value={j.toString()} id={`q${safeQuestionIndex}-${j}`} />
                                <span className="mt-0.5 flex h-7 w-7 items-center justify-center rounded-full bg-muted text-xs font-semibold text-muted-foreground">
                                  {String.fromCharCode(65 + j)}
                                </span>
                                <span className="flex-1 text-sm leading-snug line-clamp-2">
                                  {renderMathMarkdown(option, "text-sm")}
                                </span>
                                {submitted && j === (currentQuestion as MultipleChoiceQuestion).correct && (
                                  <CheckCircle2 className="h-5 w-5 text-green-500" />
                                )}
                                {submitted && answers[safeQuestionIndex] === j &&
                                  j !== (currentQuestion as MultipleChoiceQuestion).correct && (
                                    <XCircle className="h-5 w-5 text-red-500" />
                                  )}
                              </label>
                            ))}
                          </RadioGroup>
                          {submitted && (
                            <div className="mt-4 p-3 bg-blue-500/10 border border-blue-500/30 rounded-lg">
                              <p className="text-sm font-medium text-blue-600 dark:text-blue-400 mb-1">Explanation:</p>
                              {renderMathMarkdown(
                                (currentQuestion as MultipleChoiceQuestion).explanation ||
                                "The correct answer is: " +
                                (currentQuestion as MultipleChoiceQuestion).options[
                                (currentQuestion as MultipleChoiceQuestion).correct
                                ],
                                "text-sm text-muted-foreground",
                              )}
                            </div>
                          )}
                        </div>
                      </CardContent>
                    </Card>
                  ) : (
                    <p className="text-sm text-muted-foreground">No questions available.</p>
                  )}
                </>
              )}

              {currentQuestionType === "true-false" && (
                <>
                  {currentQuestion ? (
                    <Card key={safeQuestionIndex}>
                      <CardContent className="pt-6">
                        <div className="space-y-4">
                          <div className="flex items-start gap-3">
                            <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground text-sm font-medium">
                              {safeQuestionIndex + 1}
                            </span>
                            <div className="font-medium leading-relaxed">
                              {renderMathMarkdown((currentQuestion as TrueFalseQuestion).question)}
                            </div>
                          </div>
                          <RadioGroup
                            value={answers[safeQuestionIndex]?.toString()}
                            onValueChange={(value) => setAnswers({ ...answers, [safeQuestionIndex]: value })}
                            disabled={submitted}
                            className="grid gap-3 sm:grid-cols-2"
                          >
                            {["true", "false"].map((option) => (
                              <label
                                key={option}
                                htmlFor={`q${safeQuestionIndex}-${option}`}
                                className={`flex items-center gap-3 rounded-lg border p-3 transition-colors cursor-pointer ${submitted
                                  ? option === ((currentQuestion as TrueFalseQuestion).correct ? "true" : "false")
                                    ? "border-green-500 bg-green-500/10"
                                    : answers[safeQuestionIndex] === option
                                      ? "border-red-500 bg-red-500/10"
                                      : ""
                                  : "hover:bg-muted/40"
                                  }`}
                              >
                                <RadioGroupItem value={option} id={`q${safeQuestionIndex}-${option}`} />
                                <span className="flex h-7 w-7 items-center justify-center rounded-full bg-muted text-xs font-semibold text-muted-foreground uppercase">
                                  {option === "true" ? "T" : "F"}
                                </span>
                                <span className="flex-1 text-sm font-medium capitalize">
                                  {renderMathMarkdown(option, "text-sm")}
                                </span>
                                {submitted && option === ((currentQuestion as TrueFalseQuestion).correct ? "true" : "false") && (
                                  <CheckCircle2 className="h-5 w-5 text-green-500" />
                                )}
                                {submitted && answers[safeQuestionIndex] === option &&
                                  option !== ((currentQuestion as TrueFalseQuestion).correct ? "true" : "false") && (
                                    <XCircle className="h-5 w-5 text-red-500" />
                                  )}
                              </label>
                            ))}
                          </RadioGroup>
                        </div>
                      </CardContent>
                    </Card>
                  ) : (
                    <p className="text-sm text-muted-foreground">No questions available.</p>
                  )}
                </>
              )}

              {currentQuestionType === "identification" && (
                <>
                  {currentQuestion ? (
                    <Card key={safeQuestionIndex}>
                      <CardContent className="pt-6">
                        <div className="space-y-4">
                          <div className="flex items-start gap-3">
                            <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground text-sm font-medium">
                              {safeQuestionIndex + 1}
                            </span>
                            <div className="font-medium leading-relaxed">
                              {renderMathMarkdown((currentQuestion as IdentificationQuestion).question)}
                            </div>
                          </div>
                          <div className="space-y-2">
                            <Input
                              placeholder="Type your answer..."
                              value={answers[safeQuestionIndex]?.toString() || ""}
                              onChange={(e) =>
                                setAnswers({ ...answers, [safeQuestionIndex]: e.target.value })
                              }
                              disabled={submitted}
                              className={
                                submitted
                                  ? isIdentificationCorrect(
                                    String(answers[safeQuestionIndex]),
                                    (currentQuestion as IdentificationQuestion).answer,
                                    user?.quizSimilarityThreshold,
                                    user?.quizLenienceThreshold
                                  )
                                    ? "border-green-500 bg-green-500/10"
                                    : "border-red-500 bg-red-500/10"
                                  : ""
                              }
                            />
                            {submitted && (
                              <div className="flex items-center gap-2 text-sm">
                                {(() => {
                                  const isCorrect = isIdentificationCorrect(
                                    String(answers[safeQuestionIndex]),
                                    (currentQuestion as IdentificationQuestion).answer,
                                    user?.quizSimilarityThreshold,
                                    user?.quizLenienceThreshold
                                  )
                                  const isExact = String(answers[safeQuestionIndex]).trim().toLowerCase() === (currentQuestion as IdentificationQuestion).answer.trim().toLowerCase()

                                  if (isCorrect) {
                                    return (
                                      <>
                                        <CheckCircle2 className="h-4 w-4 text-green-500" />
                                        <span className="text-green-600">
                                          Correct! {!isExact && `(Expected: ${(currentQuestion as IdentificationQuestion).answer})`}
                                        </span>
                                      </>
                                    )
                                  }
                                  return (
                                    <>
                                      <XCircle className="h-4 w-4 text-red-500" />
                                      <span className="text-red-600">
                                        Expected: {renderMathMarkdown((currentQuestion as IdentificationQuestion).answer)}
                                      </span>
                                    </>
                                  )
                                })()}
                              </div>
                            )}
                          </div>
                        </div>
                      </CardContent>
                    </Card>
                  ) : (
                    <p className="text-sm text-muted-foreground">No questions available.</p>
                  )}
                </>
              )}

              {totalQuestions > 0 && (
                <div className="space-y-4">
                  <div className="flex items-center justify-between">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => setCurrentQuestionIndex((prev) => Math.max(0, prev - 1))}
                      disabled={safeQuestionIndex === 0}
                    >
                      Previous
                    </Button>
                    <p className="text-sm text-muted-foreground">
                      {safeQuestionIndex + 1} / {totalQuestions}
                    </p>
                    <Button
                      size="sm"
                      onClick={() => {
                        if (isLastQuestion) {
                          setShowSubmitConfirm(true)
                          return
                        }
                        setCurrentQuestionIndex((prev) => Math.min(totalQuestions - 1, prev + 1))
                      }}
                      disabled={isLastQuestion ? !isReadyToSubmit : safeQuestionIndex >= totalQuestions - 1}
                    >
                      {isLastQuestion ? "Submit Quiz" : "Next"}
                    </Button>
                  </div>
                  <div className="rounded-xl border bg-muted/30 p-4">
                    <div className="flex items-center justify-between">
                      <p className="text-xs font-medium text-muted-foreground tracking-wide">QUESTIONS</p>
                      <div className="flex items-center gap-3 text-xs text-muted-foreground">
                        <span className="flex items-center gap-1">
                          <span className="h-2 w-2 rounded-full bg-primary" />
                          Answered
                        </span>
                        <span className="flex items-center gap-1">
                          <span className="h-2 w-2 rounded-full bg-muted-foreground/50" />
                          Remaining
                        </span>
                      </div>
                    </div>
                    <div className="mt-3 flex flex-wrap gap-2">
                      {Array.from({ length: totalQuestions }).map((_, index) => {
                        const isActive = index === safeQuestionIndex
                        const answered = isQuestionAnswered(index)

                        return (
                          <Button
                            key={index}
                            type="button"
                            variant={isActive ? "default" : "outline"}
                            size="sm"
                            onClick={() => setCurrentQuestionIndex(index)}
                            className={
                              answered && !isActive
                                ? "border-primary/40 text-primary"
                                : ""
                            }
                          >
                            {index + 1}
                          </Button>
                        )
                      })}
                    </div>
                  </div>
                </div>
              )}

              {!submitted && (
                <div className="flex flex-col sm:flex-row gap-3">
                  <Button
                    variant="outline"
                    onClick={() => setShowCloseConfirm(true)}
                    className="w-full sm:w-auto"
                  >
                    Cancel
                  </Button>
                </div>
              )}
            </CardContent>
          </Card>

          <Dialog open={showRegenerateNotice} onOpenChange={setShowRegenerateNotice}>
            <DialogContent className="max-w-md">
              <DialogHeader>
                <DialogTitle>Quiz attempt will be recorded</DialogTitle>
                <DialogDescription>
                  This quiz will be recorded to track your performance in your subjects. Continue to generate a new quiz?
                </DialogDescription>
              </DialogHeader>
              <DialogFooter>
                <Button variant="outline" onClick={() => setShowRegenerateNotice(false)}>
                  Cancel
                </Button>
                <Button
                  onClick={() => {
                    setShowRegenerateNotice(false)
                    handleRegenerateQuiz()
                  }}
                >
                  Continue
                </Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>


          <Dialog open={showSubmitConfirm} onOpenChange={setShowSubmitConfirm}>
            <DialogContent className="max-w-md">
              <DialogHeader>
                <DialogTitle>Submit quiz?</DialogTitle>
                <DialogDescription>
                  Submitting will calculate your grade and record your performance for tracking.
                </DialogDescription>
              </DialogHeader>
              <DialogFooter>
                <Button variant="outline" onClick={() => setShowSubmitConfirm(false)}>
                  Cancel
                </Button>
                <Button
                  onClick={() => {
                    setShowSubmitConfirm(false)
                    handleSubmit()
                  }}
                >
                  Submit Quiz
                </Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>

          <Dialog open={showCloseConfirm} onOpenChange={setShowCloseConfirm}>
            <DialogContent className="max-w-md">
              <DialogHeader>
                <DialogTitle>Exit quiz?</DialogTitle>
                <DialogDescription>
                  Your progress may not be recorded. Proceeding will cancel this quiz attempt.
                </DialogDescription>
              </DialogHeader>
              <DialogFooter>
                <Button variant="outline" onClick={() => setShowCloseConfirm(false)}>
                  Stay
                </Button>
                <Button
                  variant="destructive"
                  onClick={() => {
                    setShowCloseConfirm(false)
                    handleCancelQuiz()
                  }}
                >
                  Exit Quiz
                </Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>

          {showFeedback && (
            <Card>
              <CardHeader>
                <CardTitle>Quiz Feedback & Review</CardTitle>
                <CardDescription>Detailed analysis of your quiz performance</CardDescription>
              </CardHeader>
              <CardContent className="space-y-6">
                {/* AI-Generated Feedback */}
                {isGeneratingFeedback ? (
                  <Card className="bg-gradient-to-br from-primary/5 to-primary/10 border-primary/20">
                    <CardContent className="pt-6">
                      <div className="flex items-center gap-3">
                        <Loader2 className="h-5 w-5 animate-spin text-primary" />
                        <p className="text-sm text-muted-foreground">Generating personalized feedback...</p>
                      </div>
                    </CardContent>
                  </Card>
                ) : aiFeedback ? (
                  <Card className="bg-gradient-to-br from-primary/5 to-primary/10 border-primary/20">
                    <CardContent className="pt-6">
                      <div className="flex items-start gap-3">
                        <div className="rounded-full bg-primary/10 p-2">
                          <MessageSquare className="h-5 w-5 text-primary" />
                        </div>
                        <div className="flex-1">
                          <h4 className="font-semibold text-sm mb-3">AI Tutor Feedback</h4>
                          <div className="text-sm leading-relaxed text-muted-foreground prose prose-sm dark:prose-invert max-w-none">
                            <ReactMarkdown
                              remarkPlugins={[remarkGfm, remarkMath]}
                              rehypePlugins={[rehypeKatex]}
                              components={{
                                p: ({ children }) => <p className="mb-2">{children}</p>,
                                h1: ({ children }) => <h1 className="text-base font-bold mt-3 mb-2">{children}</h1>,
                                h2: ({ children }) => <h2 className="text-sm font-bold mt-2 mb-1">{children}</h2>,
                                h3: ({ children }) => <h3 className="text-sm font-semibold mt-2 mb-1">{children}</h3>,
                                ul: ({ children }) => <ul className="list-disc list-inside mb-2 space-y-1">{children}</ul>,
                                ol: ({ children }) => <ol className="list-decimal list-inside mb-2 space-y-1">{children}</ol>,
                                li: ({ children }) => <li className="ml-2">{children}</li>,
                                strong: ({ children }) => <strong className="font-bold">{children}</strong>,
                                em: ({ children }) => <em className="italic">{children}</em>,
                              }}
                            >
                              {aiFeedback}
                            </ReactMarkdown>
                          </div>
                        </div>
                      </div>
                    </CardContent>
                  </Card>
                ) : null}

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <Card className="bg-muted/50">
                    <CardContent className="pt-6">
                      <div className="text-center">
                        <div className="text-3xl font-bold text-primary mb-1">{calculateScore()}%</div>
                        <p className="text-sm text-muted-foreground">Overall Score</p>
                      </div>
                    </CardContent>
                  </Card>
                  <Card className="bg-muted/50">
                    <CardContent className="pt-6">
                      <div className="text-center">
                        <div className="text-3xl font-bold text-green-500 mb-1">
                          {
                            Object.values(answers).filter((_, i) => {
                              const q = currentQuiz[i] as QuizQuestionWithType
                              const qType = q.type ?? defaultQuestionType
                              if (qType === "multiple-choice") {
                                return answers[i] === (q as MultipleChoiceQuestion).correct
                              }
                              if (qType === "true-false") {
                                return answers[i] === ((q as TrueFalseQuestion).correct ? "true" : "false")
                              }
                              return (
                                String(answers[i]).toLowerCase() ===
                                (q as IdentificationQuestion).answer.toLowerCase()
                              )
                            }).length
                          }
                        </div>
                        <p className="text-sm text-muted-foreground">Correct Answers</p>
                      </div>
                    </CardContent>
                  </Card>
                  <Card className="bg-muted/50">
                    <CardContent className="pt-6">
                      <div className="text-center">
                        <div className="text-3xl font-bold text-red-500 mb-1">
                          {currentQuiz.length -
                            Object.values(answers).filter((_, i) => {
                              const q = currentQuiz[i] as QuizQuestionWithType
                              const qType = q.type ?? defaultQuestionType
                              if (qType === "multiple-choice") {
                                return answers[i] === (q as MultipleChoiceQuestion).correct
                              }
                              if (qType === "true-false") {
                                return answers[i] === ((q as TrueFalseQuestion).correct ? "true" : "false")
                              }
                              return (
                                String(answers[i]).toLowerCase() ===
                                (q as IdentificationQuestion).answer.toLowerCase()
                              )
                            }).length}
                        </div>
                        <p className="text-sm text-muted-foreground">Incorrect Answers</p>
                      </div>
                    </CardContent>
                  </Card>
                </div>

                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <Button
                    variant="outline"
                    onClick={handleBackToQuizzesFromFeedback}
                    className="w-full sm:w-auto"
                  >
                    <ArrowLeft className="mr-2 h-4 w-4" />
                    Back to Quizzes
                  </Button>

                  <div className="flex flex-col sm:flex-row gap-3">
                    {lastResultId && (
                      <Button
                        variant="outline"
                        onClick={() => router.push(`/quizzes/review/${lastResultId}`)}
                        className="w-full sm:w-auto"
                      >
                        <Eye className="mr-2 h-4 w-4" />
                        Review Answers
                      </Button>
                    )}
                    <Button
                      variant="outline"
                      onClick={handleRetakeSameQuestions}
                      className="w-full sm:w-auto"
                    >
                      <RotateCcw className="mr-2 h-4 w-4" />
                      Retake Quiz
                    </Button>
                  </div>
                </div>
              </CardContent>
            </Card>
          )}
        </div>
      )}

      <Dialog open={showProceedQuizModal} onOpenChange={setShowProceedQuizModal}>
        <DialogContent className="max-w-sm" aria-describedby="proceed-quiz-description">
          <DialogHeader>
            <DialogTitle>Quiz generated</DialogTitle>
            <DialogDescription id="proceed-quiz-description">
              Proceed with this quiz?
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowProceedQuizModal(false)}>
              Cancel
            </Button>
            <Button onClick={handleProceedWithGeneratedQuiz}>
              Start quiz
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={selectedRecentQuiz !== null} onOpenChange={(open) => !open && setSelectedRecentQuiz(null)}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Recent Quiz Details</DialogTitle>
            <DialogDescription>
              {selectedRecentQuiz
                ? notes.find((n) => String(n.id) === selectedRecentQuiz.noteId)?.title || "Untitled Note"
                : ""}
            </DialogDescription>
          </DialogHeader>
          {selectedRecentQuiz && (
            <div className="space-y-4">
              <div className="flex flex-wrap gap-2">
                {(selectedRecentQuiz.quizTypes || [selectedRecentQuiz.quizType]).map((type, index) => (
                  <Badge key={`${type}-${index}`} variant="secondary" className="text-xs bg-secondary hover:bg-secondary">
                    {type === "multiple-choice" ? "Multiple Choice" : type === "true-false" ? "True/False" : "Identification"}
                  </Badge>
                ))}
                <Badge variant="secondary" className="text-xs bg-secondary hover:bg-secondary">
                  {selectedRecentQuiz.numQuestions} {selectedRecentQuiz.numQuestions === 1 ? "question" : "questions"}
                </Badge>
                <Badge variant="secondary" className="text-xs bg-secondary hover:bg-secondary">
                  {selectedRecentQuiz.difficulty ? `${selectedRecentQuiz.difficulty[0].toUpperCase()}${selectedRecentQuiz.difficulty.slice(1)}` : "Medium"} Difficulty
                </Badge>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="rounded-lg border p-3">
                  <p className="text-xs text-muted-foreground">Grade</p>
                  <p className="text-lg font-semibold">
                    {selectedRecentQuiz.score != null ? `${selectedRecentQuiz.score}%` : "—"}
                  </p>
                </div>
                <div className="rounded-lg border p-3">
                  <p className="text-xs text-muted-foreground">Correct</p>
                  <p className="text-lg font-semibold">
                    {selectedRecentQuiz.correctAnswers ?? "—"}
                  </p>
                </div>
                <div className="rounded-lg border p-3">
                  <p className="text-xs text-muted-foreground">Incorrect</p>
                  <p className="text-lg font-semibold">
                    {selectedRecentQuiz.incorrectAnswers ?? "—"}
                  </p>
                </div>
              </div>
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setSelectedRecentQuiz(null)}>
              Close
            </Button>
            {selectedRecentQuiz?.resultId ? (
              <Button
                variant="outline"
                onClick={() => {
                  router.push(`/quizzes/review/${selectedRecentQuiz.resultId}`)
                  setSelectedRecentQuiz(null)
                }}
              >
                Review
              </Button>
            ) : null}
            <Button
              type="button"
              variant="outline"
              title="Generate a new quiz from this note"
              onClick={() => {
                const noteId = selectedRecentQuiz?.noteId
                setSelectedRecentQuiz(null)
                if (noteId) {
                  router.push(`/quizzes?noteId=${encodeURIComponent(noteId)}`)
                }
              }}
            >
              Generate new quiz
            </Button>
            <Button
              type="button"
              title="Redo the same quiz with the same questions"
              onClick={() => {
                if (selectedRecentQuiz?.id) {
                  loadQuizById(selectedRecentQuiz.id)
                }
              }}
            >
              Retake
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={selectedCreatedQuiz !== null} onOpenChange={(open) => !open && setSelectedCreatedQuiz(null)}>
        <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Edit Created Quiz</DialogTitle>
            <DialogDescription>
              {selectedCreatedQuiz?.source === "ai"
                ? "You can only change the display name."
                : "You can edit the quiz title and difficulty. Questions are included in the save."}
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-6 py-4">
            <div className="space-y-2">
              <Label>
                Quiz Title <span className="text-red-500">*</span>
              </Label>
              <Input
                value={editCreatedTitle}
                onChange={(e) => setEditCreatedTitle(e.target.value)}
                placeholder="Enter quiz title"
              />
            </div>

            {selectedCreatedQuiz?.source === "custom" && (
              <>
                <div className="space-y-2">
                  <Label>Difficulty</Label>
                  <Select
                    value={editCreatedDifficulty}
                    onValueChange={(v: "easy" | "medium" | "hard" | "n/a") => setEditCreatedDifficulty(v)}
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="easy">Easy</SelectItem>
                      <SelectItem value="medium">Medium</SelectItem>
                      <SelectItem value="hard">Hard</SelectItem>
                      <SelectItem value="n/a">N/A</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <Label>Questions ({editCreatedQuestions.length}) <span className="text-red-500">*</span></Label>
                    <div className="flex items-center gap-2">
                      {editCreatedQuestions.length >= MAX_CUSTOM_QUESTIONS && (
                        <span className="text-xs text-muted-foreground">Maximum {MAX_CUSTOM_QUESTIONS} questions</span>
                      )}
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={editCreatedQuestions.length >= MAX_CUSTOM_QUESTIONS}
                        onClick={() => {
                          setEditCreatedQuestions([
                            ...editCreatedQuestions,
                            {
                              id: `edit-${Date.now()}`,
                              type: "multiple-choice",
                              question: "",
                              options: ["", ""],
                              correctAnswer: 0,
                              explanation: "",
                            },
                          ])
                        }}
                      >
                        + Add Question
                      </Button>
                    </div>
                  </div>
                  <p className="text-xs text-muted-foreground">Add between {MIN_CUSTOM_QUESTIONS} and {MAX_CUSTOM_QUESTIONS} questions.</p>
                  {editCreatedQuestions.length === 0 ? (
                    <p className="text-sm text-muted-foreground">No questions. Add at least one to save.</p>
                  ) : (
                    <div className="space-y-4 max-h-[50vh] overflow-y-auto">
                      {editCreatedQuestions.map((question, qIndex) => (
                        <Card key={question.id}>
                          <CardContent className="pt-6">
                            <div className="space-y-2 mb-4">
                              <Label className="text-sm">Question {qIndex + 1} <span className="text-red-500">*</span></Label>
                              <Input
                                placeholder="Enter the question"
                                value={question.question}
                                onChange={(e) => {
                                  const updated = [...editCreatedQuestions]
                                  updated[qIndex] = { ...updated[qIndex], question: e.target.value }
                                  setEditCreatedQuestions(updated)
                                }}
                              />
                            </div>
                            <div className="space-y-2 mb-4">
                              <Label className="text-sm">Question Type <span className="text-red-500">*</span></Label>
                              <Select
                                value={question.type}
                                onValueChange={(value: "multiple-choice" | "true-false" | "identification") => {
                                  const updated = [...editCreatedQuestions]
                                  const base = updated[qIndex]
                                  if (value === "multiple-choice") {
                                    updated[qIndex] = { ...base, type: value, options: ["", ""], correctAnswer: 0 }
                                  } else if (value === "true-false") {
                                    updated[qIndex] = { ...base, type: value, options: ["True", "False"], correctAnswer: 0 }
                                  } else {
                                    updated[qIndex] = { ...base, type: value, options: [""], correctAnswer: 0 }
                                  }
                                  setEditCreatedQuestions(updated)
                                }}
                              >
                                <SelectTrigger>
                                  <SelectValue />
                                </SelectTrigger>
                                <SelectContent>
                                  <SelectItem value="multiple-choice">Multiple Choice</SelectItem>
                                  <SelectItem value="true-false">True/False</SelectItem>
                                  <SelectItem value="identification">Identification</SelectItem>
                                </SelectContent>
                              </Select>
                            </div>
                            {question.type === "multiple-choice" && (
                              <div className="space-y-2 mb-4">
                                <div className="flex items-center justify-between">
                                  <Label className="text-sm">Answer Options <span className="text-red-500">*</span></Label>
                                  <div className="flex items-center gap-2">
                                    <span className="text-xs text-muted-foreground">2–{MAX_MC_OPTIONS} options</span>
                                    <Button
                                      type="button"
                                      variant="outline"
                                      size="sm"
                                      disabled={question.options.length >= MAX_MC_OPTIONS}
                                      onClick={() => {
                                        const updated = [...editCreatedQuestions]
                                        updated[qIndex].options.push("")
                                        setEditCreatedQuestions(updated)
                                      }}
                                    >
                                      + Add Option
                                    </Button>
                                  </div>
                                </div>
                                <div className="space-y-2">
                                  {question.options.map((option, oIndex) => (
                                    <div key={oIndex} className="flex items-center gap-2">
                                      <input
                                        type="radio"
                                        id={`edit-option-${question.id}-${oIndex}`}
                                        name={`edit-options-${question.id}`}
                                        value={oIndex}
                                        checked={question.correctAnswer === oIndex}
                                        onChange={() => {
                                          const updated = [...editCreatedQuestions]
                                          updated[qIndex].correctAnswer = oIndex
                                          setEditCreatedQuestions(updated)
                                        }}
                                        className="w-4 h-4"
                                      />
                                      <Input
                                        placeholder={`Option ${String.fromCharCode(65 + oIndex)}`}
                                        className="flex-1"
                                        value={option}
                                        onChange={(e) => {
                                          const updated = [...editCreatedQuestions]
                                          updated[qIndex].options[oIndex] = e.target.value
                                          setEditCreatedQuestions(updated)
                                        }}
                                      />
                                      {question.options.length > 2 && (
                                        <Button
                                          type="button"
                                          variant="ghost"
                                          size="sm"
                                          onClick={() => {
                                            const updated = [...editCreatedQuestions]
                                            updated[qIndex].options.splice(oIndex, 1)
                                            if (updated[qIndex].correctAnswer >= updated[qIndex].options.length) {
                                              updated[qIndex].correctAnswer = Math.max(0, updated[qIndex].options.length - 1)
                                            }
                                            setEditCreatedQuestions(updated)
                                          }}
                                          className="text-red-500 hover:text-red-600"
                                        >
                                          ✕
                                        </Button>
                                      )}
                                    </div>
                                  ))}
                                </div>
                              </div>
                            )}
                            {question.type === "true-false" && (
                              <div className="space-y-2 mb-4">
                                <Label className="text-sm">Correct Answer <span className="text-red-500">*</span></Label>
                                <div className="flex items-center gap-6 text-sm">
                                  <label className="flex items-center gap-2">
                                    <input
                                      type="radio"
                                      name={`edit-tf-${question.id}`}
                                      checked={question.correctAnswer === 0}
                                      onChange={() => {
                                        const updated = [...editCreatedQuestions]
                                        updated[qIndex].correctAnswer = 0
                                        setEditCreatedQuestions(updated)
                                      }}
                                      className="w-4 h-4"
                                    />
                                    True
                                  </label>
                                  <label className="flex items-center gap-2">
                                    <input
                                      type="radio"
                                      name={`edit-tf-${question.id}`}
                                      checked={question.correctAnswer === 1}
                                      onChange={() => {
                                        const updated = [...editCreatedQuestions]
                                        updated[qIndex].correctAnswer = 1
                                        setEditCreatedQuestions(updated)
                                      }}
                                      className="w-4 h-4"
                                    />
                                    False
                                  </label>
                                </div>
                              </div>
                            )}
                            {question.type === "identification" && (
                              <div className="space-y-2 mb-4">
                                <Label className="text-sm">Correct Answer <span className="text-red-500">*</span></Label>
                                <Input
                                  placeholder="Enter the correct answer"
                                  value={question.options[0] ?? ""}
                                  onChange={(e) => {
                                    const updated = [...editCreatedQuestions]
                                    updated[qIndex] = { ...updated[qIndex], options: [e.target.value], correctAnswer: 0 }
                                    setEditCreatedQuestions(updated)
                                  }}
                                />
                              </div>
                            )}
                            <div className="space-y-2 mb-4">
                              <Label className="text-sm">Explanation (Optional)</Label>
                              <Input
                                placeholder="Explain why this is the correct answer"
                                value={question.explanation ?? ""}
                                onChange={(e) => {
                                  const updated = [...editCreatedQuestions]
                                  updated[qIndex] = { ...updated[qIndex], explanation: e.target.value }
                                  setEditCreatedQuestions(updated)
                                }}
                              />
                            </div>
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              className="mt-3 w-full text-red-500 hover:text-red-600"
                              onClick={() => {
                                setEditCreatedQuestions(editCreatedQuestions.filter((_, idx) => idx !== qIndex))
                              }}
                            >
                              Remove Question
                            </Button>
                          </CardContent>
                        </Card>
                      ))}
                    </div>
                  )}
                </div>
              </>
            )}
            {selectedCreatedQuiz?.source === "ai" && (
              <p className="text-sm text-muted-foreground">
                AI-generated quizzes can only be renamed. Difficulty and questions are fixed.
              </p>
            )}
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setSelectedCreatedQuiz(null)}>
              Cancel
            </Button>
            <Button onClick={saveCreatedQuizEdits} disabled={isSavingCreatedQuiz}>
              {isSavingCreatedQuiz ? "Saving..." : "Save Changes"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete Created Quiz Confirmation Dialog */}
      <Dialog open={showDeleteHistoryConfirm} onOpenChange={setShowDeleteHistoryConfirm}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Delete Quiz History?</DialogTitle>
            <DialogDescription>
              This will permanently delete this quiz from your history. This action cannot be undone.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowDeleteHistoryConfirm(false)}>
              Cancel
            </Button>
            <Button variant="destructive" onClick={handleDeleteHistoryQuiz}>
              Delete
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={showDeleteCreatedConfirm} onOpenChange={setShowDeleteCreatedConfirm}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Delete Quiz?</DialogTitle>
            <DialogDescription>
              This will permanently remove this quiz and its results. This action cannot be undone.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => {
              setShowDeleteCreatedConfirm(false)
              setDeletingCreatedQuizId(null)
              setDeletingCreatedQuizSource(null)
            }}>
              Cancel
            </Button>
            <Button variant="destructive" onClick={deleteCreatedQuiz}>
              Delete
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Create Custom Quiz Dialog */}
      <Dialog open={showCreateCustomQuiz} onOpenChange={setShowCreateCustomQuiz}>
        <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Create Custom Quiz</DialogTitle>
            <DialogDescription>
              Create a quiz by adding your own questions and answers. AI will validate the quiz content.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-6 py-4">
            {/* Quiz Title */}
            <div className="space-y-2">
              <Label htmlFor="quiz-title">Quiz Title</Label>
              <Input
                id="quiz-title"
                placeholder="e.g., Chapter 5: Cellular Biology"
                value={customQuizTitle}
                onChange={(e) => setCustomQuizTitle(e.target.value)}
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="quiz-category">Category</Label>
              <Input
                id="quiz-category"
                placeholder="e.g., Biology, Finals, History"
                value={customQuizCategory}
                onChange={(e) => setCustomQuizCategory(e.target.value)}
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="custom-quiz-difficulty">
                Difficulty
              </Label>
              <Select
                value={customQuizDifficulty}
                onValueChange={(value: "easy" | "medium" | "hard" | "n/a") => setCustomQuizDifficulty(value)}
              >
                <SelectTrigger id="custom-quiz-difficulty">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="easy">Easy</SelectItem>
                  <SelectItem value="medium">Medium</SelectItem>
                  <SelectItem value="hard">Hard</SelectItem>
                  <SelectItem value="n/a">N/A</SelectItem>
                </SelectContent>
              </Select>
            </div>

            {/* Note Selection */}
            <div className="space-y-2">
              <Label>Reference Note (Optional)</Label>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 p-3 border rounded-lg bg-muted/30">
                {(notes || [])
                  .filter((note) => !note.deleted && !note.archived && !note.isFolder)
                  .length === 0 ? (
                  <p className="text-sm text-muted-foreground col-span-full">No notes available</p>
                ) : (
                  (notes || [])
                    .filter((note) => !note.deleted && !note.archived && !note.isFolder)
                    .map((note) => (
                      <button
                        key={note.id}
                        onClick={() => setSelectedCustomQuizNote(selectedCustomQuizNote === String(note.id) ? null : String(note.id))}
                        className={`p-3 rounded-lg border-2 text-left transition-all ${selectedCustomQuizNote === String(note.id)
                          ? "border-primary bg-primary/10"
                          : "border-muted-foreground/20 hover:border-muted-foreground/40 hover:bg-muted/50"
                          }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex-1">
                            <p className="font-medium text-sm">{note.title}</p>
                            <p className="text-xs text-muted-foreground">{note.category}</p>
                          </div>
                          {selectedCustomQuizNote === String(note.id) && (
                            <CheckCircle2 className="h-4 w-4 text-primary flex-shrink-0 mt-1" />
                          )}
                        </div>
                      </button>
                    ))
                )}
              </div>
              <p className="text-xs text-muted-foreground">Click to select a note. AI will use it as reference to validate your quiz accuracy.</p>
            </div>

            {/* Questions Section (4–50) */}
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <Label>
                  Questions ({customQuizQuestions.length}) <span className="text-red-500">*</span>
                </Label>
                <div className="flex items-center gap-2">
                  {customQuizQuestions.length >= MAX_CUSTOM_QUESTIONS && (
                    <span className="text-xs text-muted-foreground">Maximum {MAX_CUSTOM_QUESTIONS} questions</span>
                  )}
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={customQuizQuestions.length >= MAX_CUSTOM_QUESTIONS}
                    onClick={() => {
                      const newQuestion = {
                        id: Date.now().toString(),
                        type: "multiple-choice" as const,
                        question: "",
                        options: ["", ""],
                        correctAnswer: 0,
                        explanation: "",
                      };
                      setCustomQuizQuestions([...customQuizQuestions, newQuestion]);
                    }}
                  >
                    + Add Question
                  </Button>
                </div>
              </div>
              <p className="text-xs text-muted-foreground">Add between {MIN_CUSTOM_QUESTIONS} and {MAX_CUSTOM_QUESTIONS} questions.</p>

              {customQuizQuestions.length === 0 ? (
                <div className="text-center py-8 border-2 border-dashed rounded-lg text-muted-foreground">
                  <p className="text-sm">No questions added yet. Click &quot;Add Question&quot; to get started.</p>
                </div>
              ) : (
                <div className="space-y-4">
                  {customQuizQuestions.map((question, qIndex) => (
                    <Card key={question.id}>
                      <CardContent className="pt-6">
                        {/* Question Text */}
                        <div className="space-y-2 mb-4">
                          <Label className="text-sm">Question {qIndex + 1}</Label>
                          <Input
                            placeholder="Enter the question"
                            value={question.question}
                            onChange={(e) => {
                              const updated = [...customQuizQuestions];
                              updated[qIndex].question = e.target.value;
                              setCustomQuizQuestions(updated);
                            }}
                          />
                        </div>

                        {/* Question Type */}
                        <div className="space-y-2 mb-4">
                          <Label className="text-sm">Question Type <span className="text-red-500">*</span></Label>
                          <Select
                            value={question.type}
                            onValueChange={(value: "multiple-choice" | "true-false" | "identification") => {
                              const updated = [...customQuizQuestions]
                              const base = updated[qIndex]
                              if (value === "multiple-choice") {
                                updated[qIndex] = { ...base, type: value, options: ["", ""], correctAnswer: 0 }
                              } else if (value === "true-false") {
                                updated[qIndex] = { ...base, type: value, options: ["True", "False"], correctAnswer: 0 }
                              } else {
                                updated[qIndex] = { ...base, type: value, options: [""], correctAnswer: 0 }
                              }
                              setCustomQuizQuestions(updated)
                            }}
                          >
                            <SelectTrigger>
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="multiple-choice">Multiple Choice</SelectItem>
                              <SelectItem value="true-false">True/False</SelectItem>
                              <SelectItem value="identification">Identification</SelectItem>
                            </SelectContent>
                          </Select>
                        </div>

                        {/* Answer Options */}
                        {question.type === "multiple-choice" && (
                          <div className="space-y-2 mb-4">
                            <div className="flex items-center justify-between">
                              <Label className="text-sm">
                                Answer Options <span className="text-red-500">*</span>
                              </Label>
                              <div className="flex items-center gap-2">
                                <span className="text-xs text-muted-foreground">2–{MAX_MC_OPTIONS} options</span>
                                <Button
                                  type="button"
                                  variant="outline"
                                  size="sm"
                                  disabled={question.options.length >= MAX_MC_OPTIONS}
                                  onClick={() => {
                                    const updated = [...customQuizQuestions];
                                    updated[qIndex].options.push("");
                                    setCustomQuizQuestions(updated);
                                  }}
                                >
                                  + Add Option
                                </Button>
                              </div>
                            </div>
                            <div className="space-y-2">
                              {question.options.map((option, oIndex) => (
                                <div key={oIndex} className="flex items-center gap-2">
                                  <RadioGroup
                                    value={question.correctAnswer.toString()}
                                    onValueChange={(val) => {
                                      const updated = [...customQuizQuestions];
                                      updated[qIndex].correctAnswer = parseInt(val);
                                      setCustomQuizQuestions(updated);
                                    }}
                                  >
                                    <input
                                      type="radio"
                                      id={`option-${question.id}-${oIndex}`}
                                      name={`options-${question.id}`}
                                      value={oIndex}
                                      checked={question.correctAnswer === oIndex}
                                      onChange={(e) => {
                                        const updated = [...customQuizQuestions];
                                        updated[qIndex].correctAnswer = parseInt(e.target.value);
                                        setCustomQuizQuestions(updated);
                                      }}
                                      className="w-4 h-4"
                                    />
                                  </RadioGroup>
                                  <Input
                                    placeholder={`Option ${String.fromCharCode(65 + oIndex)}`}
                                    className="flex-1"
                                    value={option}
                                    onChange={(e) => {
                                      const updated = [...customQuizQuestions];
                                      updated[qIndex].options[oIndex] = e.target.value;
                                      setCustomQuizQuestions(updated);
                                    }}
                                  />
                                  {question.options.length > 2 && (
                                    <Button
                                      type="button"
                                      variant="ghost"
                                      size="sm"
                                      onClick={() => {
                                        const updated = [...customQuizQuestions];
                                        updated[qIndex].options.splice(oIndex, 1);
                                        if (updated[qIndex].correctAnswer >= updated[qIndex].options.length) {
                                          updated[qIndex].correctAnswer = Math.max(0, updated[qIndex].options.length - 1);
                                        }
                                        setCustomQuizQuestions(updated);
                                      }}
                                      className="text-red-500 hover:text-red-600"
                                    >
                                      ✕
                                    </Button>
                                  )}
                                </div>
                              ))}
                            </div>
                          </div>
                        )}

                        {question.type === "true-false" && (
                          <div className="space-y-2 mb-4">
                            <Label className="text-sm">
                              Correct Answer <span className="text-red-500">*</span>
                            </Label>
                            <div className="flex items-center gap-6 text-sm">
                              <label className="flex items-center gap-2">
                                <input
                                  type="radio"
                                  name={`tf-${question.id}`}
                                  value={0}
                                  checked={question.correctAnswer === 0}
                                  onChange={() => {
                                    const updated = [...customQuizQuestions];
                                    updated[qIndex].correctAnswer = 0;
                                    setCustomQuizQuestions(updated);
                                  }}
                                  className="w-4 h-4"
                                />
                                True
                              </label>
                              <label className="flex items-center gap-2">
                                <input
                                  type="radio"
                                  name={`tf-${question.id}`}
                                  value={1}
                                  checked={question.correctAnswer === 1}
                                  onChange={() => {
                                    const updated = [...customQuizQuestions];
                                    updated[qIndex].correctAnswer = 1;
                                    setCustomQuizQuestions(updated);
                                  }}
                                  className="w-4 h-4"
                                />
                                False
                              </label>
                            </div>
                          </div>
                        )}

                        {question.type === "identification" && (
                          <div className="space-y-2 mb-4">
                            <Label className="text-sm">
                              Correct Answer <span className="text-red-500">*</span>
                            </Label>
                            <Input
                              placeholder="Enter the correct answer"
                              value={question.options[0] ?? ""}
                              onChange={(e) => {
                                const updated = [...customQuizQuestions];
                                updated[qIndex].options[0] = e.target.value;
                                setCustomQuizQuestions(updated);
                              }}
                            />
                          </div>
                        )}

                        {/* Explanation */}
                        <div className="space-y-2">
                          <Label className="text-sm">Explanation (Optional)</Label>
                          <Input
                            placeholder="Explain why this is the correct answer"
                            value={question.explanation}
                            onChange={(e) => {
                              const updated = [...customQuizQuestions];
                              updated[qIndex].explanation = e.target.value;
                              setCustomQuizQuestions(updated);
                            }}
                          />
                        </div>

                        {/* Remove Question Button */}
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          className="mt-3 w-full text-red-500 hover:text-red-600"
                          onClick={() => {
                            setCustomQuizQuestions(
                              customQuizQuestions.filter((_, idx) => idx !== qIndex)
                            );
                          }}
                        >
                          Remove Question
                        </Button>
                      </CardContent>
                    </Card>
                  ))}
                </div>
              )}
            </div>

            {/* Validation Result */}
            {quizValidationResult && !showSuggestionsDialog && (
              <Alert variant={quizValidationResult.isValid ? "default" : "destructive"}>
                <AlertCircle className="h-4 w-4" />
                <AlertTitle>{quizValidationResult.isValid ? "Quiz Valid" : "Validation Issues"}</AlertTitle>
                <AlertDescription className="mt-2 text-sm">
                  {quizValidationResult.feedback}
                </AlertDescription>
                {quizValidationResult.suggestions && quizValidationResult.suggestions.length > 0 && (
                  <div className="mt-3 space-y-1">
                    <p className="font-semibold text-sm">Suggestions:</p>
                    <ul className="list-disc list-inside space-y-1">
                      {quizValidationResult.suggestions.map((suggestion, idx) => (
                        <li key={idx} className="text-sm">
                          {suggestion}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </Alert>
            )}
          </div>

          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => {
                setShowCreateCustomQuiz(false);
                setCustomQuizTitle("");
                setSelectedCustomQuizNote(null);
                setCustomQuizQuestions([]);
                setQuizValidationResult(null);
              }}
            >
              Cancel
            </Button>
            <Button
              onClick={() => validateCustomQuiz()}
              disabled={isValidatingQuiz || !customQuizTitle || customQuizQuestions.length === 0}
              variant="secondary"
            >
              {isValidatingQuiz ? "Validating..." : "Validate Quiz"}
            </Button>
            <Button
              onClick={() => saveCustomQuiz()}
              disabled={!isCustomQuizStructurallyValid}
            >
              Create Quiz
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Suggestions Confirmation Dialog */}
      <Dialog open={showSuggestionsDialog} onOpenChange={setShowSuggestionsDialog}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>AI Suggestions for Your Quiz</DialogTitle>
            <DialogDescription>
              The AI recommends the following improvements to enhance accuracy and clarity.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3 py-4">
            <p className="text-sm font-medium">Recommended changes:</p>
            <ul className="space-y-2 pl-4">
              {quizValidationResult?.suggestions?.map((suggestion, idx) => (
                <li key={idx} className="text-sm text-muted-foreground list-disc">
                  {suggestion}
                </li>
              ))}
            </ul>
          </div>

          <DialogFooter className="flex gap-2">
            <Button
              variant="outline"
              onClick={rejectSuggestions}
            >
              No
            </Button>
            <Button
              onClick={applySuggestions}
            >
              Yes
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>


    </div>
  )
}

export default function QuizzesPage() {
  return (
    <Suspense fallback={<div className="flex items-center justify-center min-h-screen">Loading...</div>}>
      <QuizzesPageContent />
    </Suspense>
  )
}
