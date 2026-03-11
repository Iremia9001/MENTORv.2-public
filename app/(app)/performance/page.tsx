"use client"

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Lock, TrendingUp, Award, Target, BookOpen, CheckCircle2, XCircle, Calendar, Lightbulb, BarChart3, RotateCcw, Eye, MessageSquare, Info } from "lucide-react"
import { useRouter } from "next/navigation"
import { useVerificationStatus } from "@/hooks/use-verification-status"
import { Badge } from "@/components/ui/badge"
import { Progress } from "@/components/ui/progress"
import { Skeleton } from "@/components/ui/skeleton"
import { useState, useEffect, useMemo } from "react"
import { useSession } from "next-auth/react"
import { useNotes } from "@/contexts/notes-context"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { MoreHorizontal } from "lucide-react"
import { ManageCategoriesDialog } from "@/components/manage-categories-dialog"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Legend,
} from "recharts"
import { ChartContainer, ChartTooltip, ChartTooltipContent } from "@/components/ui/chart"
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip"

type RecentSummary = {
  id: string
  noteId: string
  noteTitle: string
  noteCategory: string
  noteCategories: string[]
  summary: string
  style: string
  lengthLabel: string
  createdAt: string
}

type RecentQuiz = {
  id: string
  noteId: string
  noteTitle: string
  noteCategory: string
  noteCategories: string[]
  quizType: string
  quizTypes?: string[]
  numQuestions: number
  score?: number
  correctAnswers?: number
  incorrectAnswers?: number
  totalQuestions?: number
  difficulty?: string
  resultId?: string
  createdAt: string
}

type QuizResultItem = {
  id: string
  createdAt: string | null
  score: number
  noteId?: string
  correctAnswers?: number
  incorrectAnswers?: number
  totalQuestions?: number
}

type DateRangeKey = "1" | "7" | "30" | "custom"

export default function PerformancePage() {
  const router = useRouter()
  const { isVerified, isLoading } = useVerificationStatus()
  const { data: session } = useSession()
  const { notes } = useNotes()

  const [recentSummaries, setRecentSummaries] = useState<RecentSummary[]>([])
  const [recentQuizzes, setRecentQuizzes] = useState<RecentQuiz[]>([])
  const [isLoadingSummaries, setIsLoadingSummaries] = useState(true)
  const [isLoadingQuizzes, setIsLoadingQuizzes] = useState(true)
  const [quizStats, setQuizStats] = useState<any>(null)
  const [isLoadingStats, setIsLoadingStats] = useState(true)
  const [insights, setInsights] = useState<any>(null)
  const [isLoadingInsights, setIsLoadingInsights] = useState(true)
  const [quizResultsList, setQuizResultsList] = useState<QuizResultItem[]>([])
  const [isLoadingResults, setIsLoadingResults] = useState(true)
  const [dateRange, setDateRange] = useState<DateRangeKey>("30")
  const [customStart, setCustomStart] = useState<string>("")
  const [customEnd, setCustomEnd] = useState<string>("")
  const [isManageCategoriesOpen, setIsManageCategoriesOpen] = useState(false)
  const [selectedRecentQuiz, setSelectedRecentQuiz] = useState<RecentQuiz | null>(null)

  // Fetch all insights data in parallel so stats and bullets load fast (one effect, all requests start immediately)
  useEffect(() => {
    if (!session?.user?.id) {
      setIsLoadingSummaries(false)
      setIsLoadingQuizzes(false)
      setIsLoadingStats(false)
      setIsLoadingInsights(false)
      setIsLoadingResults(false)
      return
    }

    let cancelled = false

    const setIfNotCancelled = <T,>(setter: (v: T) => void, value: T) => {
      if (!cancelled) setter(value)
    }

    // Start all fast fetches immediately so stats and bullets (recommendations, mentor analysis) load first
    const statsPromise = fetch("/api/ai/quiz-stats")
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error("Failed to fetch quiz stats"))))
      .then((data) => setIfNotCancelled(setQuizStats, data))
      .catch((e) => {
        if (!cancelled) setQuizStats(null)
      })
      .finally(() => setIfNotCancelled(setIsLoadingStats, false))

    const resultsPromise = fetch("/api/ai/quiz-results")
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error("Failed to fetch quiz results"))))
      .then((data) => setIfNotCancelled(setQuizResultsList, data.results || []))
      .catch(() => setIfNotCancelled(setQuizResultsList, []))
      .finally(() => setIfNotCancelled(setIsLoadingResults, false))

    const summariesPromise = fetch("/api/summaries/recent")
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error("Failed to fetch summaries"))))
      .then((data) => setIfNotCancelled(setRecentSummaries, data.summaries || []))
      .catch(() => setIfNotCancelled(setRecentSummaries, []))
      .finally(() => setIfNotCancelled(setIsLoadingSummaries, false))

    const quizzesPromise = fetch("/api/ai/quizzes/recent")
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error("Failed to fetch quizzes"))))
      .then((data) => setIfNotCancelled(setRecentQuizzes, data.quizzes || []))
      .catch(() => setIfNotCancelled(setRecentQuizzes, []))
      .finally(() => setIfNotCancelled(setIsLoadingQuizzes, false))

    // AI insights can load after; stats/results drive the bullets so they show fast
    const insightsPromise = fetch("/api/ai/quiz-insights")
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error("Failed to fetch insights"))))
      .then((data) => setIfNotCancelled(setInsights, data))
      .catch(() => setIfNotCancelled(setInsights, null))
      .finally(() => setIfNotCancelled(setIsLoadingInsights, false))

    return () => {
      cancelled = true
    }
  }, [session?.user?.id])

  // Helper function to get note by id
  const getNoteById = (noteId: string) => {
    return notes?.find(note => String(note.id) === noteId)
  }

  // Helper function to format date
  const formatDate = (dateString: string) => {
    const date = new Date(dateString)
    const today = new Date()
    const yesterday = new Date(today)
    yesterday.setDate(yesterday.getDate() - 1)

    const dateOnly = new Date(date.toDateString())
    const todayOnly = new Date(today.toDateString())
    const yesterdayOnly = new Date(yesterday.toDateString())

    if (dateOnly.getTime() === todayOnly.getTime()) {
      return "Today"
    } else if (dateOnly.getTime() === yesterdayOnly.getTime()) {
      return "Yesterday"
    } else {
      const daysAgo = Math.floor((today.getTime() - date.getTime()) / (1000 * 60 * 60 * 24))
      if (daysAgo < 7) {
        return `${daysAgo} day${daysAgo === 1 ? '' : 's'} ago`
      } else {
        return date.toLocaleDateString()
      }
    }
  }

  // Helper function to get category color
  const getCategoryColor = (category?: string) => {
    const colors: Record<string, string> = {
      mathematics: "blue",
      "computer science": "green",
      chemistry: "purple",
      literature: "pink",
      history: "orange",
      physics: "indigo",
      biology: "emerald",
      economics: "amber",
    }
    return colors[category?.toLowerCase() || ""] || "gray"
  }

  // Date range bounds for trends graph
  const { startDate, endDate } = useMemo(() => {
    const end = new Date()
    end.setHours(23, 59, 59, 999)
    let start: Date
    if (dateRange === "custom" && customStart && customEnd) {
      start = new Date(customStart)
      start.setHours(0, 0, 0, 0)
      const endCustom = new Date(customEnd)
      endCustom.setHours(23, 59, 59, 999)
      return { startDate: start, endDate: endCustom }
    }
    if (dateRange === "1") {
      start = new Date(end)
      start.setHours(0, 0, 0, 0)
    } else if (dateRange === "7") {
      start = new Date(end)
      start.setDate(start.getDate() - 6)
      start.setHours(0, 0, 0, 0)
    } else {
      // "30" or "custom" without dates yet
      start = new Date(end)
      start.setDate(start.getDate() - 29)
      start.setHours(0, 0, 0, 0)
    }
    return { startDate: start, endDate: end }
  }, [dateRange, customStart, customEnd])

  // Build chart data: quiz scores and study activity per day
  const trendsChartData = useMemo(() => {
    if (dateRange === "1") {
      // Hourly breakdown for Today
      const hours: { hour: number; label: string; date: string; score: number; activity: number; quizCount: number }[] = []
      const hourMap = new Map<number, { scores: number[]; quizCount: number; noteActivity: number }>()

      for (let i = 0; i < 24; i++) {
        // Simple label for XAxis
        const label = i === 0 ? "12 AM" : i === 12 ? "12 PM" : i < 12 ? `${i} AM` : `${i - 12} PM`

        const year = startDate.getFullYear()
        const month = String(startDate.getMonth() + 1).padStart(2, '0')
        const day = String(startDate.getDate()).padStart(2, '0')
        const dateKey = `${year}-${month}-${day}`

        hourMap.set(i, { scores: [], quizCount: 0, noteActivity: 0 })
        hours.push({ hour: i, label, date: dateKey, score: 0, activity: 0, quizCount: 0 })
      }

      quizResultsList.forEach((r) => {
        if (!r.createdAt) return
        const d = new Date(r.createdAt)
        if (d >= startDate && d <= endDate) {
          const h = d.getHours()
          const entry = hourMap.get(h)
          if (entry) {
            entry.scores.push(r.score)
            entry.quizCount += 1
          }
        }
      })
      const activeNotes = (notes ?? []).filter((n) => !n.deleted)
      activeNotes.forEach((n) => {
        const ts = n.updatedAt || n.createdAt
        if (!ts) return
        const d = new Date(ts)
        if (d >= startDate && d <= endDate) {
          const h = d.getHours()
          const entry = hourMap.get(h)
          if (entry) entry.noteActivity += 1
        }
      })
      return hours.map((h) => {
        const entry = hourMap.get(h.hour)
        const quizCount = entry?.quizCount ?? 0
        const noteActivity = entry?.noteActivity ?? 0
        const avgScore =
          entry?.scores?.length
            ? Math.round(entry.scores.reduce((a, b) => a + b, 0) / entry.scores.length)
            : 0
        return {
          ...h,
          score: avgScore,
          activity: quizCount + noteActivity,
          quizCount,
        }
      })
    }

    const days: { date: string; label: string; score: number; activity: number; quizCount: number }[] = []
    const dayMap = new Map<string, { scores: number[]; quizCount: number; noteActivity: number }>()

    // Create a date range without timezone issues
    const currentDate = new Date(startDate)
    while (currentDate <= endDate) {
      const year = currentDate.getFullYear()
      const month = String(currentDate.getMonth() + 1).padStart(2, '0')
      const day = String(currentDate.getDate()).padStart(2, '0')
      const key = `${year}-${month}-${day}`

      const label = currentDate.getDate() === 1 || days.length === 0
        ? currentDate.toLocaleDateString("en-US", { month: "short", day: "numeric" })
        : currentDate.getDate().toString()

      dayMap.set(key, { scores: [], quizCount: 0, noteActivity: 0 })
      days.push({ date: key, label, score: 0, activity: 0, quizCount: 0 })

      currentDate.setDate(currentDate.getDate() + 1)
    }

    quizResultsList.forEach((r) => {
      if (!r.createdAt) return
      const key = r.createdAt.slice(0, 10)
      const entry = dayMap.get(key)
      if (entry) {
        entry.scores.push(r.score)
        entry.quizCount += 1
      }
    })
    const activeNotes = (notes ?? []).filter((n) => !n.deleted)
    activeNotes.forEach((n) => {
      const ts = n.updatedAt || n.createdAt
      if (!ts) return
      const key = ts.slice(0, 10)
      const entry = dayMap.get(key)
      if (entry) entry.noteActivity += 1
    })
    return days.map((day) => {
      const entry = dayMap.get(day.date)
      const quizCount = entry?.quizCount ?? 0
      const noteActivity = entry?.noteActivity ?? 0
      const avgScore =
        entry?.scores?.length
          ? Math.round(entry.scores.reduce((a, b) => a + b, 0) / entry.scores.length)
          : 0
      return {
        ...day,
        score: avgScore,
        activity: quizCount + noteActivity,
        quizCount,
      }
    })
  }, [startDate, endDate, quizResultsList, notes, dateRange])

  const chartConfig = useMemo(
    () => ({
      score: {
        label: "Quiz Score (%)",
        color: "hsl(var(--chart-1))",
        description: "Average quiz performance"
      },
      activity: {
        label: "Total Study Activities",
        color: "hsl(var(--chart-2))",
        description: "Quizzes taken + notes created/updated"
      },
    }),
    [],
  )

  // Note id → title map (exclude folders and deleted)
  const notesById = useMemo(() => {
    const map = new Map<number, string>()
      ; (notes ?? []).filter((n) => !n.deleted && n.type !== "folder").forEach((n) => {
        map.set(n.id, n.title || "Untitled")
      })
    return map
  }, [notes])

  // The filtered list of quiz results based on current dateRange
  const filteredQuizResults = useMemo(() => {
    return quizResultsList.filter((r) => {
      if (!r.createdAt) return false
      const d = new Date(r.createdAt)
      return d >= startDate && d <= endDate
    })
  }, [quizResultsList, startDate, endDate])

  // Filtered stats for the top cards based on current dateRange
  const filteredStats = useMemo(() => {
    const filtered = filteredQuizResults

    if (filtered.length === 0) {
      return {
        totalQuizzes: 0,
        averageScore: 0,
        totalQuestions: 0,
        correctAnswers: 0,
        incorrectAnswers: 0,
        masteryLevel: "No Data",
        categoryPerformance: []
      }
    }

    const totalQuizzes = filtered.length
    const totalScore = filtered.reduce((acc, r) => acc + (r.score || 0), 0)
    const averageScore = Math.round(totalScore / totalQuizzes)
    const totalQuestions = filtered.reduce((acc, r) => acc + (r.totalQuestions || 0), 0)
    const correctAnswers = filtered.reduce((acc, r) => acc + (r.correctAnswers || 0), 0)
    const incorrectAnswers = filtered.reduce((acc, r) => acc + (r.incorrectAnswers || 0), 0)

    // Calculate category performance based on filtered results
    const categoryMap = new Map<string, { totalScore: number; count: number }>()

    filtered.forEach((r) => {
      // Prioritize snapshotted categories from the result for historical accuracy
      let categories: string[] = (r as any).noteCategories || []

      // Fallback to current note categories if snapshot is missing
      if (categories.length === 0 || (categories.length === 1 && categories[0] === "Uncategorized")) {
        if (r.noteId) {
          const note = notes?.find(n => String(n.id) === String(r.noteId))
          if (note) {
            const noteCats = [note.category || "Uncategorized"]
            if (Array.isArray(note.categories)) {
              note.categories.forEach(cat => {
                if (cat && !noteCats.includes(cat)) noteCats.push(cat)
              })
            }
            categories = noteCats
          }
        }
      }

      // Final fallback
      if (categories.length === 0) categories = ["Uncategorized"]

      categories.forEach((cat) => {
        const current = categoryMap.get(cat) || { totalScore: 0, count: 0 }
        current.totalScore += r.score || 0
        current.count += 1
        categoryMap.set(cat, current)
      })
    })

    const colorMap: Record<string, string> = {
      mathematics: "bg-blue-500",
      "computer science": "bg-green-500",
      chemistry: "bg-purple-500",
      literature: "bg-pink-500",
      history: "bg-orange-500",
      physics: "bg-indigo-500",
      biology: "bg-emerald-500",
      economics: "bg-amber-500",
    }

    const categoryPerformance = Array.from(categoryMap.entries()).map(([category, stats]) => ({
      category,
      quizzes: stats.count,
      avgScore: Math.round(stats.totalScore / stats.count),
      color: colorMap[category.toLowerCase()] || "bg-gray-500",
    })).sort((a, b) => b.avgScore - a.avgScore)

    let masteryLevel = "Needs Work"
    if (averageScore >= 90) masteryLevel = "Excellent"
    else if (averageScore >= 80) masteryLevel = "Good"
    else if (averageScore >= 70) masteryLevel = "Fair"

    return {
      totalQuizzes,
      averageScore,
      totalQuestions,
      correctAnswers,
      incorrectAnswers,
      masteryLevel,
      categoryPerformance
    }
  }, [filteredQuizResults, notes])

  // Per-note quiz stats from quiz results (noteId → avg score, count) — now filtered
  const noteQuizStats = useMemo(() => {
    const byNote = new Map<number, { totalScore: number; count: number }>()
    filteredQuizResults.forEach((r) => {
      if (!r.noteId) return
      const nid = Number(r.noteId)
      if (!Number.isFinite(nid)) return
      const cur = byNote.get(nid) ?? { totalScore: 0, count: 0 }
      cur.totalScore += r.score
      cur.count += 1
      byNote.set(nid, cur)
    })
    return byNote
  }, [filteredQuizResults])

  // Mentor analysis: strongest, weakest, least studied — by note name
  const mentorAnalysis = useMemo(() => {
    const withQuizzes = Array.from(noteQuizStats.entries())
      .filter(([, s]) => s.count >= 1)
      .map(([noteId, s]) => ({
        noteId,
        title: notesById.get(noteId) ?? "Unknown note",
        avgScore: Math.round(s.totalScore / s.count),
        count: s.count,
      }))
      .filter((n) => n.title !== "Unknown note")
    const strongestNote = withQuizzes.length
      ? withQuizzes.reduce((a, b) => (a.avgScore >= b.avgScore ? a : b))
      : null
    const weakestNote = withQuizzes.length
      ? withQuizzes.reduce((a, b) => (a.avgScore <= b.avgScore ? a : b))
      : null
    const activeNotes = (notes ?? []).filter((n) => !n.deleted && n.type !== "folder")
    const quizCountByNote = new Map(noteQuizStats)
    const neverOrRarely = activeNotes
      .map((n) => ({
        noteId: n.id,
        title: n.title || "Untitled",
        quizCount: quizCountByNote.get(n.id)?.count ?? 0,
      }))
      .sort((a, b) => a.quizCount - b.quizCount)
    const leastStudiedNote = neverOrRarely[0] ?? null
    return {
      strongestNoteName: strongestNote?.title ?? null,
      weakestNoteName: weakestNote?.title ?? null,
      leastStudiedNoteName: leastStudiedNote?.title ?? null,
      strongestNote,
      weakestNote,
      leastStudiedNote,
    }
  }, [noteQuizStats, notesById, notes])

  const mentorMessage = useMemo(() => {
    const { strongestNoteName, weakestNoteName, leastStudiedNoteName } = mentorAnalysis
    const parts: string[] = []
    if (strongestNoteName && weakestNoteName) {
      parts.push(`You are improving in "${strongestNoteName}" but struggling with "${weakestNoteName}". Focus your study on "${weakestNoteName}" this week.`)
    }
    if (leastStudiedNoteName && leastStudiedNoteName !== weakestNoteName) {
      parts.push(`"${leastStudiedNoteName}" is your least studied—consider adding a quiz or reviewing it to build momentum.`)
    }
    if (parts.length === 0 && (quizStats?.totalQuizzes ?? 0) === 0) {
      return "Complete quizzes and add notes to get personalized mentor advice here."
    }
    return parts.join(" ") || "Keep going! More activity will unlock tailored advice."
  }, [mentorAnalysis, quizStats?.totalQuizzes])

  // Recommendations: note names to study next (lowest scores, no quizzes, inactive)
  const studyRecommendations = useMemo(() => {
    const noteTitles: string[] = []
    const seen = new Set<string>()
    const add = (title: string) => {
      if (title && !seen.has(title)) {
        seen.add(title)
        noteTitles.push(title)
      }
    }
    const withQuizzes = Array.from(noteQuizStats.entries()).map(([noteId, s]) => ({
      noteId,
      title: notesById.get(noteId) ?? "",
      avgScore: s.totalScore / s.count,
      count: s.count,
    })).filter((n) => n.title)
    const lowestScoring = [...withQuizzes].sort((a, b) => a.avgScore - b.avgScore)
    lowestScoring.slice(0, 3).forEach((n) => add(n.title))
    const activeNotes = (notes ?? []).filter((n) => !n.deleted && n.type !== "folder")
    const noQuizzes = activeNotes.filter((n) => !noteQuizStats.has(n.id)).map((n) => n.title || "Untitled")
    noQuizzes.slice(0, 3).forEach(add)
    return noteTitles.slice(0, 5)
  }, [noteQuizStats, notesById, notes])

  // Mock data for demonstration
  const MOCK_DATA = {
    overallStats: {
      totalQuizzes: 24,
      averageScore: 78,
      totalQuestions: 312,
      correctAnswers: 243,
      incorrectAnswers: 69,
      strongestCategory: "Mathematics",
      weakestCategory: "History",
    },
    recentQuizzes: [
      { id: 1, title: "Calculus Basics", category: "Mathematics", score: 92, date: "2026-02-09", difficulty: "medium", questions: 15, correct: 14 },
      { id: 2, title: "World War II", category: "History", score: 65, date: "2026-02-08", difficulty: "hard", questions: 25, correct: 16 },
      { id: 3, title: "Chemical Reactions", category: "Chemistry", score: 88, date: "2026-02-07", difficulty: "medium", questions: 15, correct: 13 },
      { id: 4, title: "Python Programming", category: "Computer Science", score: 95, date: "2026-02-06", difficulty: "easy", questions: 5, correct: 5 },
      { id: 5, title: "Shakespeare Plays", category: "Literature", score: 70, date: "2026-02-05", difficulty: "medium", questions: 15, correct: 11 },
      { id: 6, title: "Algebra Fundamentals", category: "Mathematics", score: 84, date: "2026-02-04", difficulty: "easy", questions: 5, correct: 4 },
    ],
    categoryPerformance: [
      { category: "Mathematics", quizzes: 8, avgScore: 88, color: "bg-blue-500" },
      { category: "Computer Science", quizzes: 6, avgScore: 92, color: "bg-green-500" },
      { category: "Chemistry", quizzes: 4, avgScore: 82, color: "bg-purple-500" },
      { category: "Literature", quizzes: 3, avgScore: 73, color: "bg-pink-500" },
      { category: "History", quizzes: 3, avgScore: 68, color: "bg-orange-500" },
    ],
  }


  // Show locked state if not verified (no automatic redirect)
  if (isLoading) {
    return (
      <div className="flex items-center justify-center min-h-screen w-full">
        <div className="text-center">
          <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary mx-auto mb-4"></div>
          <p className="text-sm text-muted-foreground">Loading...</p>
        </div>
      </div>
    )
  }

  if (isVerified === false) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[400px] space-y-4">
        <div className="flex items-center justify-center w-16 h-16 rounded-full bg-muted">
          <Lock className="h-8 w-8 text-muted-foreground" />
        </div>
        <div className="text-center space-y-2">
          <h2 className="text-2xl font-semibold">Account Not Verified</h2>
          <p className="text-muted-foreground max-w-md">
            Your account is not yet verified. Please verify your account to access this feature.
          </p>
        </div>
        <Button onClick={() => router.push("/dashboard")}>
          Go to Dashboard
        </Button>
      </div>
    )
  }

  // Use real data if available, otherwise use mock data
  const stats = quizStats || MOCK_DATA.overallStats
  const categoryPerformance = quizStats?.categoryPerformance || MOCK_DATA.categoryPerformance

  // Skeleton Components
  const StatCardSkeleton = () => (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
        <Skeleton className="h-4 w-24" />
        <Skeleton className="h-4 w-4 rounded" />
      </CardHeader>
      <CardContent className="space-y-2">
        <Skeleton className="h-8 w-16" />
        <Skeleton className="h-3 w-32" />
      </CardContent>
    </Card>
  )

  const SummarySkeleton = () => (
    <div className="flex items-start gap-3 p-3 rounded-lg border">
      <Skeleton className="h-10 w-10 rounded-lg flex-shrink-0" />
      <div className="flex-1 min-w-0 space-y-2">
        <Skeleton className="h-4 w-32" />
        <Skeleton className="h-3 w-40" />
      </div>
    </div>
  )

  const QuizSkeleton = () => (
    <div className="flex items-center justify-between p-3 rounded-lg border">
      <div className="flex items-start gap-3 flex-1 min-w-0">
        <Skeleton className="h-10 w-10 rounded-lg flex-shrink-0" />
        <div className="flex-1 min-w-0 space-y-2">
          <Skeleton className="h-4 w-32" />
          <Skeleton className="h-3 w-48" />
        </div>
      </div>
      <Skeleton className="h-8 w-12" />
    </div>
  )

  const CategoryRowSkeleton = () => (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <Skeleton className="h-3 w-3 rounded-full" />
          <Skeleton className="h-4 w-24" />
          <Skeleton className="h-6 w-16 rounded" />
        </div>
        <Skeleton className="h-4 w-8" />
      </div>
      <Skeleton className="h-2 w-full rounded" />
    </div>
  )

  return (
    <TooltipProvider delayDuration={300}>
      <div className="space-y-6 w-full overflow-x-hidden">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-balance">Your Insights</h2>
            <p className="text-sm sm:text-base text-muted-foreground mt-2">
              Monitor your progress and quiz results over time
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Select value={dateRange} onValueChange={(v) => setDateRange(v as DateRangeKey)}>
              <SelectTrigger className="w-[160px] h-9">
                <SelectValue placeholder="Date range" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="1">Today</SelectItem>
                <SelectItem value="7">Last 7 days</SelectItem>
                <SelectItem value="30">Last 30 days</SelectItem>
                <SelectItem value="custom">Custom range</SelectItem>
              </SelectContent>
            </Select>
            {dateRange === "custom" && (
              <div className="flex items-center gap-2 flex-wrap">
                <div className="flex items-center gap-1">
                  <Label htmlFor="custom-start" className="text-xs whitespace-nowrap">From</Label>
                  <Input
                    id="custom-start"
                    type="date"
                    value={customStart}
                    onChange={(e) => setCustomStart(e.target.value)}
                    min="2023-01-01"
                    max={new Date().toISOString().split('T')[0]}
                    className="h-9 w-[130px]"
                  />
                </div>
                <div className="flex items-center gap-1">
                  <Label htmlFor="custom-end" className="text-xs whitespace-nowrap">To</Label>
                  <Input
                    id="custom-end"
                    type="date"
                    value={customEnd}
                    onChange={(e) => setCustomEnd(e.target.value)}
                    min="2023-01-01"
                    max={new Date().toISOString().split('T')[0]}
                    className="h-9 w-[130px]"
                  />
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Overall Stats Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {isLoadingStats || isLoadingResults ? (
            <>
              <StatCardSkeleton />
              <StatCardSkeleton />
              <StatCardSkeleton />
              <StatCardSkeleton />
            </>
          ) : (
            <>
              <Card>
                <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                  <div className="flex items-center gap-2">
                    <CardTitle className="text-sm font-medium">Quiz attempts</CardTitle>
                    <Tooltip>
                      <TooltipTrigger asChild>
                        <Info className="h-3.5 w-3.5 text-muted-foreground cursor-help" />
                      </TooltipTrigger>
                      <TooltipContent>
                        <p>Total number of quizzes taken within the selected period. Including retakes.</p>
                      </TooltipContent>
                    </Tooltip>
                  </div>
                  <BookOpen className="h-4 w-4 text-muted-foreground" />
                </CardHeader>
                <CardContent>
                  <div className="text-2xl font-bold">{filteredStats.totalQuizzes}</div>
                  <p className="text-xs text-muted-foreground">
                    {filteredStats.totalQuestions} questions answered.
                  </p>
                </CardContent>
              </Card>

              <Card>
                <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                  <div className="flex items-center gap-2">
                    <CardTitle className="text-sm font-medium">Average Score</CardTitle>
                    <Tooltip>
                      <TooltipTrigger asChild>
                        <Info className="h-3.5 w-3.5 text-muted-foreground cursor-help" />
                      </TooltipTrigger>
                      <TooltipContent>
                        <p>Total sum of scores divided by the number of quiz attempts.</p>
                        <p className="font-mono mt-1 text-[10px] opacity-70">Formula: Σ(Scores) / Total Attempts</p>
                      </TooltipContent>
                    </Tooltip>
                  </div>
                  <TrendingUp className="h-4 w-4 text-muted-foreground" />
                </CardHeader>
                <CardContent>
                  <div className="text-2xl font-bold">{filteredStats.averageScore}%</div>
                  <Progress value={filteredStats.averageScore} className="mt-2" />
                </CardContent>
              </Card>

              <Card>
                <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                  <div className="flex items-center gap-2">
                    <CardTitle className="text-sm font-medium">Accuracy Rate</CardTitle>
                    <Tooltip>
                      <TooltipTrigger asChild>
                        <Info className="h-3.5 w-3.5 text-muted-foreground cursor-help" />
                      </TooltipTrigger>
                      <TooltipContent>
                        <p>Percentage of all questions answered correctly across all attempts.</p>
                        <p className="font-mono mt-1 text-[10px] opacity-70">Formula: (Total Correct / Total Questions) * 100</p>
                      </TooltipContent>
                    </Tooltip>
                  </div>
                  <CheckCircle2 className="h-4 w-4 text-green-500" />
                </CardHeader>
                <CardContent>
                  <div className="text-2xl font-bold text-green-600">
                    {filteredStats.totalQuestions > 0
                      ? `${Math.round((filteredStats.correctAnswers / filteredStats.totalQuestions) * 100)}%`
                      : '0%'}
                  </div>
                </CardContent>
              </Card>

              <Card>
                <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                  <div className="flex items-center gap-2">
                    <CardTitle className="text-sm font-medium">Mastery Level</CardTitle>
                    <Tooltip>
                      <TooltipTrigger asChild>
                        <Info className="h-3.5 w-3.5 text-muted-foreground cursor-help" />
                      </TooltipTrigger>
                      <TooltipContent className="w-48">
                        <p className="font-semibold mb-2">Mastery Thresholds:</p>
                        <ul className="space-y-1 text-[10px]">
                          <li className="flex justify-between"><span>Excellent</span> <span className="font-mono">90-100%</span></li>
                          <li className="flex justify-between"><span>Good</span> <span className="font-mono">80-89%</span></li>
                          <li className="flex justify-between"><span>Fair</span> <span className="font-mono">70-79%</span></li>
                          <li className="flex justify-between"><span>Needs Work</span> <span className="font-mono">&lt; 70%</span></li>
                        </ul>
                        <p className="mt-2 pt-2 border-t border-border/50 text-[10px] opacity-70 italic">Calculated based on your average quiz score.</p>
                      </TooltipContent>
                    </Tooltip>
                  </div>
                  <Award className="h-4 w-4 text-purple-500" />
                </CardHeader>
                <CardContent>
                  <div className="text-2xl font-bold text-purple-600">
                    {filteredStats.masteryLevel}
                  </div>
                </CardContent>
              </Card>
            </>
          )}
        </div>

        {/* Learning Trends Graph */}
        <Card>
          <CardHeader className="pb-3">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-center gap-2">
                <div className="p-2 rounded-lg bg-primary/10">
                  <BarChart3 className="h-4 w-4 text-primary" />
                </div>
                <div className="flex items-center gap-2">
                  <CardTitle className="text-base">Learning Trends</CardTitle>
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <Info className="h-3.5 w-3.5 text-muted-foreground cursor-help" />
                    </TooltipTrigger>
                    <TooltipContent>
                      <p>Track your quiz scores and total study activities (quizzes + notes) over time</p>
                    </TooltipContent>
                  </Tooltip>
                </div>
              </div>
            </div>
          </CardHeader>
          <CardContent>
            {isLoadingResults ? (
              <div className="h-[320px] flex items-center justify-center">
                <Skeleton className="h-[300px] w-full" />
              </div>
            ) : trendsChartData.length === 0 ? (
              <div className="h-[320px] flex flex-col items-center justify-center text-center text-muted-foreground">
                <BarChart3 className="h-10 w-10 mb-2 opacity-50" />
                <p className="text-sm font-medium">No learning data yet</p>
                <p className="text-xs mt-1">Take quizzes and study notes to track your progress here</p>
              </div>
            ) : (
              <ChartContainer config={chartConfig} className="h-[320px] w-full">
                <LineChart data={trendsChartData} margin={{ top: 8, right: 40, left: 8, bottom: 8 }}>
                  <CartesianGrid strokeDasharray="3 3" className="stroke-muted" vertical={false} />
                  <XAxis
                    dataKey="label"
                    tickLine={false}
                    axisLine={false}
                    tickMargin={8}
                    className="text-xs"
                    height={40}
                  />
                  <YAxis
                    yAxisId="left"
                    tickLine={false}
                    axisLine={false}
                    tickMargin={8}
                    className="text-xs"
                    tickFormatter={(v) => `${v}%`}
                    domain={[0, 100]}
                    label={{ value: 'Quiz Score (%)', angle: -90, position: 'insideLeft', style: { textAnchor: 'middle', fontSize: 12, fill: 'hsl(var(--chart-1))' } }}
                  />
                  <YAxis
                    yAxisId="right"
                    orientation="right"
                    tickLine={false}
                    axisLine={false}
                    tickMargin={8}
                    className="text-xs"
                    label={{ value: 'Total Study Activities', angle: 90, position: 'insideRight', style: { textAnchor: 'middle', fontSize: 12, fill: 'hsl(var(--chart-2))' } }}
                  />
                  <ChartTooltip
                    content={({ active, payload }) => {
                      if (!active || !payload || payload.length === 0) return null
                      const data = payload[0].payload

                      let formattedLabel = ""
                      if (dateRange === "1") {
                        // Hourly label (e.g. 10:00 AM - 10:59 AM)
                        formattedLabel = `${data.label} - ${data.hour === 23 ? "11:59 PM" : data.hour === 11 ? "11:59 AM" : data.hour < 11 ? `${data.hour + 1}:59 AM` : data.hour === 12 ? "1:59 PM" : `${data.hour - 12 + 1}:59 PM`}`
                      } else {
                        // Parse date correctly to avoid timezone issues and format as mm/dd/yyyy
                        const [year, month, day] = data.date.split('-').map(Number)
                        formattedLabel = `${String(month).padStart(2, '0')}/${String(day).padStart(2, '0')}/${year}`
                      }

                      return (
                        <div className="rounded-lg border bg-background p-2 shadow-md">
                          <div className="text-xs font-medium mb-1">{formattedLabel}</div>
                          <div className="space-y-1">
                            <div className="flex items-center gap-2 text-xs">
                              <div className="w-2 h-2 rounded-full" style={{ backgroundColor: 'hsl(var(--chart-1))' }} />
                              <span>Quiz Score (%): {data.score}</span>
                            </div>
                            <div className="flex items-center gap-2 text-xs">
                              <div className="w-2 h-2 rounded-full" style={{ backgroundColor: 'hsl(var(--chart-2))' }} />
                              <span>Activity Study Session: {data.activity}</span>
                            </div>
                          </div>
                        </div>
                      )
                    }}
                  />
                  <Legend
                    verticalAlign="top"
                    height={36}
                    iconType="line"
                    wrapperStyle={{ paddingBottom: '10px' }}
                  />
                  <Line
                    yAxisId="left"
                    type="monotone"
                    dataKey="score"
                    name="Quiz Score (%)"
                    stroke="var(--color-score)"
                    strokeWidth={2}
                    dot={{ r: 3, fill: "var(--color-score)", strokeWidth: 2, stroke: "hsl(var(--background))" }}
                    activeDot={{ r: 5, strokeWidth: 2 }}
                    connectNulls
                  />
                  <Line
                    yAxisId="right"
                    type="monotone"
                    dataKey="activity"
                    name="Total Study Activities"
                    stroke="var(--color-activity)"
                    strokeWidth={2}
                    dot={{ r: 3, fill: "var(--color-activity)", strokeWidth: 2, stroke: "hsl(var(--background))" }}
                    activeDot={{ r: 5, strokeWidth: 2 }}
                    connectNulls
                  />
                </LineChart>
              </ChartContainer>
            )}
          </CardContent>
        </Card>

        {/* Category Performance Breakdown */}
        <Card>
          <CardHeader className="pb-3 border-b border-border/10">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-center gap-2">
                <div className="p-2 rounded-lg bg-primary/10">
                  <TrendingUp className="h-4 w-4 text-primary" />
                </div>
                <div className="flex items-center gap-2">
                  <CardTitle className="text-base">Category Performance</CardTitle>
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <Info className="h-3.5 w-3.5 text-muted-foreground cursor-help" />
                    </TooltipTrigger>
                    <TooltipContent>
                      <p>Your mastery across different categories</p>
                    </TooltipContent>
                  </Tooltip>
                </div>
              </div>
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button variant="ghost" size="icon" className="h-8 w-8 ml-auto">
                    <MoreHorizontal className="h-4 w-4 text-muted-foreground" />
                    <span className="sr-only">Menu</span>
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  <DropdownMenuItem onClick={() => setIsManageCategoriesOpen(true)}>
                    Manage Categories
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
          </CardHeader>
          <CardContent className="pt-4">
            {isLoadingStats || isLoadingResults ? (
              <div className="space-y-6 flex flex-col">
                {[1, 2, 3, 4, 5].map((i) => <CategoryRowSkeleton key={i} />)}
              </div>
            ) : filteredStats.categoryPerformance && filteredStats.categoryPerformance.length > 0 ? (
              <div className="space-y-6 flex flex-col max-h-[350px] overflow-y-auto pr-2">
                {filteredStats.categoryPerformance.map((item: any, index: number) => (
                  <div key={index} className="flex flex-col space-y-2">
                    <div className="flex items-center justify-between text-sm">
                      <div className="flex items-center gap-2">
                        <div className={`w-3 h-3 rounded-full ${item.color}`} />
                        <span className="font-medium">{item.category}</span>
                      </div>
                      <div className="flex items-center gap-3">
                        <span className="text-muted-foreground">{item.quizzes} quizzes</span>
                        <span className="font-bold">{item.avgScore}%</span>
                      </div>
                    </div>
                    <div className="w-full bg-secondary h-2 rounded-full overflow-hidden">
                      <div
                        className={`${item.color} h-full rounded-full transition-all`}
                        style={{ width: `${item.avgScore}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="flex flex-col items-center justify-center py-6 text-center text-muted-foreground">
                <TrendingUp className="h-8 w-8 mb-2 opacity-30" />
                <p className="text-sm font-medium">No category data yet</p>
                <p className="text-xs mt-1">Take quizzes across different categories to see your performance breakdown</p>
              </div>
            )}
          </CardContent>
        </Card>

        {/* Mentor Analysis: strongest, weakest, least studied + mentor message */}
        <Card className="border-primary/20 bg-muted/30">
          <CardHeader className="pb-2">
            <div className="flex items-center gap-2">
              <div className="p-2 rounded-lg bg-primary/10">
                <Target className="h-4 w-4 text-primary" />
              </div>
              <div className="flex items-center gap-2">
                <CardTitle className="text-base">Mentor Analysis</CardTitle>
                <Tooltip>
                  <TooltipTrigger asChild>
                    <Info className="h-3.5 w-3.5 text-muted-foreground cursor-help" />
                  </TooltipTrigger>
                  <TooltipContent>
                    <p>Your strengths, focus areas, and study balance</p>
                  </TooltipContent>
                </Tooltip>
              </div>
            </div>
          </CardHeader>
          <CardContent className="space-y-4">
            <p className="text-sm text-foreground/90 leading-relaxed">
              {mentorMessage}
            </p>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <Card className="border-green-200 bg-green-50/50 dark:bg-green-950/20 dark:border-green-900">
                <CardHeader className="pb-2">
                  <div className="flex items-center gap-2 text-green-700 dark:text-green-400">
                    <div className="p-2 rounded-lg bg-green-500/10">
                      <Award className="h-4 w-4" />
                    </div>
                    <CardTitle className="text-sm">Strongest note</CardTitle>
                  </div>
                </CardHeader>
                <CardContent className="space-y-1">
                  {mentorAnalysis.strongestNoteName ? (
                    <>
                      <p className="font-semibold text-green-700 dark:text-green-400" title={mentorAnalysis.strongestNoteName}>
                        {mentorAnalysis.strongestNoteName}
                      </p>
                      {insights?.strengths && (
                        <p className="text-xs text-green-600/80 dark:text-green-400/80 whitespace-pre-wrap">{insights.strengths}</p>
                      )}
                    </>
                  ) : (
                    <p className="text-sm text-muted-foreground">Complete quizzes to see</p>
                  )}
                </CardContent>
              </Card>
              <Card className="border-orange-200 bg-orange-50/50 dark:bg-orange-950/20 dark:border-orange-900">
                <CardHeader className="pb-2">
                  <div className="flex items-center gap-2 text-orange-700 dark:text-orange-400">
                    <div className="p-2 rounded-lg bg-orange-500/10">
                      <Target className="h-4 w-4" />
                    </div>
                    <CardTitle className="text-sm">Weakest note</CardTitle>
                  </div>
                </CardHeader>
                <CardContent className="space-y-1">
                  {mentorAnalysis.weakestNoteName ? (
                    <>
                      <p className="font-semibold text-orange-700 dark:text-orange-400" title={mentorAnalysis.weakestNoteName}>
                        {mentorAnalysis.weakestNoteName}
                      </p>
                      {insights?.focusAreas && (
                        <p className="text-xs text-orange-600/80 dark:text-orange-400/80 whitespace-pre-wrap">{insights.focusAreas}</p>
                      )}
                    </>
                  ) : (
                    <p className="text-sm text-muted-foreground">Complete quizzes to see</p>
                  )}
                </CardContent>
              </Card>
              <Card className="border-amber-200 bg-amber-50/50 dark:bg-amber-950/20 dark:border-amber-900">
                <CardHeader className="pb-2">
                  <div className="flex items-center gap-2 text-amber-700 dark:text-amber-400">
                    <div className="p-2 rounded-lg bg-amber-500/10">
                      <BookOpen className="h-4 w-4" />
                    </div>
                    <CardTitle className="text-sm">Least studied</CardTitle>
                  </div>
                </CardHeader>
                <CardContent>
                  {mentorAnalysis.leastStudiedNoteName ? (
                    <p className="font-semibold text-amber-700 dark:text-amber-400" title={mentorAnalysis.leastStudiedNoteName}>
                      {mentorAnalysis.leastStudiedNoteName}
                    </p>
                  ) : (
                    <p className="text-sm text-muted-foreground">Add notes & quizzes to see</p>
                  )}
                </CardContent>
              </Card>
            </div>
          </CardContent>
        </Card>

        {/* What you should study next */}
        <Card>
          <CardHeader className="pb-3">
            <div className="flex items-center gap-2">
              <div className="p-2 rounded-lg bg-primary/10">
                <Lightbulb className="h-4 w-4 text-primary" />
              </div>
              <div className="flex items-center gap-2">
                <CardTitle className="text-base">What you should study next</CardTitle>
                <Tooltip>
                  <TooltipTrigger asChild>
                    <Info className="h-3.5 w-3.5 text-muted-foreground cursor-help" />
                  </TooltipTrigger>
                  <TooltipContent>
                    <p>Based on lowest quiz scores and notes you haven&apos;t quizzed yet</p>
                  </TooltipContent>
                </Tooltip>
              </div>
            </div>
          </CardHeader>
          <CardContent>
            {studyRecommendations.length === 0 ? (
              <p className="text-sm text-muted-foreground">Take quizzes and add notes to get personalized recommendations.</p>
            ) : (
              <ul className="space-y-2">
                {studyRecommendations.map((topic, i) => (
                  <li key={topic} className="flex items-center gap-2 text-sm">
                    <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-primary/10 text-xs font-medium text-primary">
                      {i + 1}
                    </span>
                    <span className="font-medium">{topic}</span>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>

        {/* Recent Activity Section */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Recent Summaries */}
          <Card>
            <CardHeader>
              <CardTitle className="text-base flex items-center gap-2">
                <BookOpen className="h-4 w-4 text-primary" />
                Recent Summaries
                <Tooltip>
                  <TooltipTrigger asChild>
                    <Info className="h-3.5 w-3.5 text-muted-foreground cursor-help" />
                  </TooltipTrigger>
                  <TooltipContent>
                    <p>Latest AI-generated summaries</p>
                  </TooltipContent>
                </Tooltip>
              </CardTitle>
            </CardHeader>
            <CardContent>
              {isLoadingSummaries ? (
                <div className="space-y-3">
                  <SummarySkeleton />
                  <SummarySkeleton />
                </div>
              ) : recentSummaries.length === 0 ? (
                <div className="flex flex-col items-center justify-center py-8 text-center">
                  <BookOpen className="h-8 w-8 text-muted-foreground/50 mb-2" />
                  <p className="text-sm text-muted-foreground">No summaries yet</p>
                  <p className="text-xs text-muted-foreground mt-1">Generate AI summaries from your notes</p>
                </div>
              ) : (
                <div className="space-y-3">
                  {recentSummaries.slice(0, 4).map((summary) => {
                    return (
                      <div
                        key={summary.id}
                        className="group flex items-center justify-between p-3 rounded-lg border border-transparent hover:border-border hover:bg-secondary/50 transition-all cursor-pointer"
                        onClick={() => {
                          router.push(`/summaries/output?summaryId=${summary.id}&noteTitle=${encodeURIComponent(summary.noteTitle)}`)
                        }}
                      >
                        <div className="flex items-center gap-3 overflow-hidden">
                          <div className="w-10 h-10 rounded-lg bg-blue-100 dark:bg-blue-900/30 flex items-center justify-center flex-shrink-0">
                            <BookOpen className="w-5 h-5 text-blue-600 dark:text-blue-400" />
                          </div>
                          <div className="overflow-hidden">
                            <h4 className="font-medium text-sm truncate group-hover:text-primary transition-colors">
                              {summary.noteTitle}
                            </h4>
                            <div className="flex items-center gap-2 mt-1">
                              <span className="text-xs text-muted-foreground">
                                {summary.noteCategory}
                              </span>
                              <span className="w-1 h-1 rounded-full bg-border" />
                              <span className="text-xs text-muted-foreground">
                                {new Date(summary.createdAt).toLocaleDateString()}
                              </span>
                            </div>
                          </div>
                        </div>
                        <div className="p-2 rounded-full hover:bg-background transition-colors opacity-0 group-hover:opacity-100">
                          <Eye className="w-4 h-4 text-muted-foreground" />
                        </div>
                      </div>
                    )
                  })}
                </div>
              )}
            </CardContent>
          </Card>

          {/* Recent Quizzes */}
          <Card>
            <CardHeader>
              <CardTitle className="text-base flex items-center gap-2">
                <Target className="h-4 w-4 text-primary" />
                Recent Quizzes
                <Tooltip>
                  <TooltipTrigger asChild>
                    <Info className="h-3.5 w-3.5 text-muted-foreground cursor-help" />
                  </TooltipTrigger>
                  <TooltipContent>
                    <p>Your latest quiz attempts</p>
                  </TooltipContent>
                </Tooltip>
              </CardTitle>
            </CardHeader>
            <CardContent>
              {isLoadingQuizzes ? (
                <div className="space-y-3">
                  <QuizSkeleton />
                  <QuizSkeleton />
                </div>
              ) : recentQuizzes.length === 0 ? (
                <div className="flex flex-col items-center justify-center py-8 text-center">
                  <Target className="h-8 w-8 text-muted-foreground/50 mb-2" />
                  <p className="text-sm text-muted-foreground">No quizzes yet</p>
                  <p className="text-xs text-muted-foreground mt-1">Take AI-generated quizzes to test your knowledge</p>
                </div>
              ) : (
                <div className="space-y-3">
                  {recentQuizzes.slice(0, 4).map((quiz) => {
                    return (
                      <div
                        key={quiz.id}
                        className="group flex items-center justify-between p-3 rounded-lg border border-transparent hover:border-border hover:bg-secondary/50 transition-all cursor-pointer"
                        onClick={() => setSelectedRecentQuiz(quiz)}
                      >
                        <div className="flex items-center gap-3 overflow-hidden">
                          <div className="w-10 h-10 rounded-lg bg-green-100 dark:bg-green-900/30 flex items-center justify-center flex-shrink-0">
                            <Award className="w-5 h-5 text-green-600 dark:text-green-400" />
                          </div>
                          <div className="overflow-hidden">
                            <h4 className="font-medium text-sm truncate group-hover:text-primary transition-colors">
                              {quiz.noteTitle}
                            </h4>
                            <div className="flex items-center gap-2 mt-1">
                              <span className="text-xs text-muted-foreground">
                                {quiz.noteCategory}
                              </span>
                              <span className="w-1 h-1 rounded-full bg-border" />
                              <span className="text-xs text-muted-foreground">
                                {new Date(quiz.createdAt).toLocaleDateString()}
                              </span>
                            </div>
                          </div>
                        </div>
                        <div className="flex items-center gap-3">
                          {quiz.score !== undefined && (
                            <span className={`text-sm font-bold ${quiz.score >= 80 ? 'text-green-500' : quiz.score >= 60 ? 'text-amber-500' : 'text-red-500'}`}>
                              {quiz.score}%
                            </span>
                          )}
                          <div className="p-2 rounded-full hover:bg-background transition-colors opacity-0 group-hover:opacity-100">
                            <MoreHorizontal className="w-4 h-4 text-muted-foreground" />
                          </div>
                        </div>
                      </div>
                    )
                  })}
                </div>
              )}
            </CardContent>
          </Card>
        </div>

        <ManageCategoriesDialog
          open={isManageCategoriesOpen}
          onOpenChange={setIsManageCategoriesOpen}
        />

        {/* Recent Quiz Details Dialog */}
        <Dialog open={selectedRecentQuiz !== null} onOpenChange={(open) => !open && setSelectedRecentQuiz(null)}>
          <DialogContent className="max-w-lg">
            <DialogHeader>
              <DialogTitle>Recent Quiz Details</DialogTitle>
              <DialogDescription>
                {selectedRecentQuiz?.noteTitle || "Untitled Note"}
              </DialogDescription>
            </DialogHeader>

            {selectedRecentQuiz && (
              <div className="space-y-6 py-4">
                <div className="grid grid-cols-2 gap-4">
                  <div className="p-4 rounded-xl bg-primary/5 border border-primary/10 flex flex-col items-center justify-center text-center">
                    <span className="text-xs text-muted-foreground uppercase tracking-wider font-semibold mb-1">Score</span>
                    <span className={`text-3xl font-bold ${(selectedRecentQuiz.score ?? 0) >= 80 ? 'text-green-600' :
                      (selectedRecentQuiz.score ?? 0) >= 60 ? 'text-amber-600' : 'text-red-600'
                      }`}>
                      {selectedRecentQuiz.score}%
                    </span>
                  </div>
                  <div className="p-4 rounded-xl bg-secondary/50 border border-border flex flex-col items-center justify-center text-center">
                    <span className="text-xs text-muted-foreground uppercase tracking-wider font-semibold mb-1">Items</span>
                    <span className="text-3xl font-bold text-foreground">
                      {selectedRecentQuiz.numQuestions}
                    </span>
                  </div>
                </div>

                <div className="space-y-3">
                  <div className="flex items-center justify-between p-3 rounded-lg bg-background border border-border">
                    <div className="flex items-center gap-3">
                      <div className="p-2 rounded-md bg-green-100 dark:bg-green-900/30">
                        <CheckCircle2 className="w-4 h-4 text-green-600 dark:text-green-400" />
                      </div>
                      <span className="text-sm font-medium">Correct Answers</span>
                    </div>
                    <span className="text-sm font-bold text-green-600 dark:text-green-400">
                      {selectedRecentQuiz.correctAnswers ?? '-'}
                    </span>
                  </div>
                  <div className="flex items-center justify-between p-3 rounded-lg bg-background border border-border">
                    <div className="flex items-center gap-3">
                      <div className="p-2 rounded-md bg-red-100 dark:bg-red-900/30">
                        <XCircle className="w-4 h-4 text-red-600 dark:text-red-400" />
                      </div>
                      <span className="text-sm font-medium">Incorrect Answers</span>
                    </div>
                    <span className="text-sm font-bold text-red-600 dark:text-red-400">
                      {selectedRecentQuiz.incorrectAnswers ?? '-'}
                    </span>
                  </div>
                </div>

                <div className="flex flex-wrap gap-2">
                  <Badge variant="outline" className="capitalize">
                    {selectedRecentQuiz.difficulty}
                  </Badge>
                  <Badge variant="outline" className="capitalize">
                    {selectedRecentQuiz.quizType.replace('-', ' ')}
                  </Badge>
                </div>
              </div>
            )}

            <DialogFooter className="flex-col sm:flex-row gap-2">
              <div className="flex flex-wrap gap-2 w-full justify-end">
                {selectedRecentQuiz?.resultId && (
                  <Button
                    variant="outline"
                    size="sm"
                    className="flex-1 sm:flex-none gap-2"
                    onClick={() => {
                      router.push(`/quizzes/review/${selectedRecentQuiz.resultId}`)
                      setSelectedRecentQuiz(null)
                    }}
                  >
                    <Eye className="w-4 h-4" />
                    Review
                  </Button>
                )}
                <Button
                  variant="outline"
                  size="sm"
                  className="flex-1 sm:flex-none gap-2"
                  onClick={() => {
                    router.push(`/quizzes?retakeQuizId=${selectedRecentQuiz?.id}`)
                    setSelectedRecentQuiz(null)
                  }}
                >
                  <RotateCcw className="w-4 h-4" />
                  Retake
                </Button>
                <Button
                  size="sm"
                  className="flex-1 sm:flex-none gap-2"
                  onClick={() => {
                    router.push(`/quizzes?noteId=${selectedRecentQuiz?.noteId}`)
                    setSelectedRecentQuiz(null)
                  }}
                >
                  <RotateCcw className="w-4 h-4" />
                  New Quiz
                </Button>
              </div>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </div>
    </TooltipProvider>
  )
}
