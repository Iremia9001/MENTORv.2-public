/**
 * Performance Metrics Dashboard Component
 * Displays comprehensive user quiz performance statistics
 * Features:
 * - Overall statistics (total quizzes, average score, pass rate)
 * - Performance levels with visual indicators
 * - Time range filtering (day, week, month, all-time)
 * - Score distribution visualization
 */

"use client"

import { useEffect, useState } from "react"
import { useSession } from "next-auth/react"
import {
  LineChart,
  Line,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
} from "recharts"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { AlertCircle, CheckCircle, TrendingUp, Clock, Target } from "lucide-react"

interface Statistics {
  totalQuizzes: number
  averageScore: number
  highestScore: number
  lowestScore: number
  passRate: number
  averageAccuracy: number
  totalTimeSpent: number
}

interface PerformanceMetricsProps {
  quizId?: string
  title?: string
}

const PERFORMANCE_LEVELS = {
  excellent: { color: "#10b981", label: "Excellent", min: 90 },
  good: { color: "#3b82f6", label: "Good", min: 80 },
  fair: { color: "#f59e0b", label: "Fair", min: 70 },
  poor: { color: "#ef4444", label: "Poor", min: 0 },
}

export function PerformanceMetrics({ quizId, title = "Performance Metrics" }: PerformanceMetricsProps) {
  const { data: session } = useSession()
  const [statistics, setStatistics] = useState<Statistics | null>(null)
  const [timeRange, setTimeRange] = useState<"day" | "week" | "month" | "all">("all")
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    const fetchMetrics = async () => {
      try {
        setLoading(true)
        setError(null)

        const params = new URLSearchParams({
          timeRange,
          ...(quizId && { quizId }),
        })

        const response = await fetch(`/api/ai/performance-metrics?${params}`)

        if (!response.ok) {
          throw new Error("Failed to fetch metrics")
        }

        const data = await response.json()
        setStatistics(data.statistics || null)
      } catch (err) {
        console.error("Error fetching metrics:", err)
        setError("Failed to load performance metrics")
      } finally {
        setLoading(false)
      }
    }

    fetchMetrics()
  }, [quizId, timeRange])

  const getPerformanceLevel = (score: number) => {
    if (score >= PERFORMANCE_LEVELS.excellent.min) return PERFORMANCE_LEVELS.excellent
    if (score >= PERFORMANCE_LEVELS.good.min) return PERFORMANCE_LEVELS.good
    if (score >= PERFORMANCE_LEVELS.fair.min) return PERFORMANCE_LEVELS.fair
    return PERFORMANCE_LEVELS.poor
  }

  const formatTime = (minutes: number) => {
    if (minutes < 60) return `${Math.round(minutes)}m`
    const hours = Math.floor(minutes / 60)
    const mins = minutes % 60
    return `${hours}h ${mins}m`
  }

  const performanceLevel = statistics ? getPerformanceLevel(statistics.averageScore) : null
  const passData = statistics
    ? [
        { name: "Passed", value: Math.round(statistics.passRate * statistics.totalQuizzes) },
        { name: "Failed", value: Math.round((1 - statistics.passRate) * statistics.totalQuizzes) },
      ]
    : []

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h2 className="text-2xl font-bold">{title}</h2>
        <Select value={timeRange} onValueChange={(value: any) => setTimeRange(value)}>
          <SelectTrigger className="w-40">
            <SelectValue placeholder="Time range..." />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="day">Last 24 Hours</SelectItem>
            <SelectItem value="week">Last 7 Days</SelectItem>
            <SelectItem value="month">Last 30 Days</SelectItem>
            <SelectItem value="all">All Time</SelectItem>
          </SelectContent>
        </Select>
      </div>

      {error && (
        <div className="p-4 bg-red-50 text-red-700 rounded-lg flex items-center gap-2">
          <AlertCircle className="w-5 h-5" />
          {error}
        </div>
      )}

      {loading ? (
        <Card>
          <CardContent className="py-12 flex items-center justify-center">
            <div className="text-gray-500">Loading performance metrics...</div>
          </CardContent>
        </Card>
      ) : !statistics || statistics.totalQuizzes === 0 ? (
        <Card>
          <CardContent className="py-12 flex items-center justify-center">
            <div className="text-gray-500">No quiz attempts yet. Take a quiz to see your performance metrics.</div>
          </CardContent>
        </Card>
      ) : (
        <>
          {/* Overall Performance Cards */}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
            {/* Performance Level Card */}
            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="text-sm font-medium text-gray-600">Overall Performance</CardTitle>
              </CardHeader>
              <CardContent>
                <div className="flex items-center gap-3">
                  <div
                    className="w-12 h-12 rounded-lg flex items-center justify-center"
                    style={{ backgroundColor: performanceLevel?.color }}
                  >
                    <TrendingUp className="w-6 h-6 text-white" />
                  </div>
                  <div>
                    <p className="text-2xl font-bold">{statistics.averageScore.toFixed(1)}%</p>
                    <p className="text-xs text-gray-500">{performanceLevel?.label} Performance</p>
                  </div>
                </div>
              </CardContent>
            </Card>

            {/* Total Quizzes Card */}
            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="text-sm font-medium text-gray-600">Total Quizzes</CardTitle>
              </CardHeader>
              <CardContent>
                <p className="text-3xl font-bold">{statistics.totalQuizzes}</p>
                <p className="text-xs text-gray-500 mt-2">Quiz attempts completed</p>
              </CardContent>
            </Card>

            {/* Pass Rate Card */}
            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="text-sm font-medium text-gray-600">Pass Rate</CardTitle>
              </CardHeader>
              <CardContent>
                <div className="flex items-center gap-3">
                  {statistics.passRate >= 0.7 ? (
                    <CheckCircle className="w-6 h-6 text-green-500" />
                  ) : (
                    <AlertCircle className="w-6 h-6 text-orange-500" />
                  )}
                  <div>
                    <p className="text-2xl font-bold">{(statistics.passRate * 100).toFixed(1)}%</p>
                  </div>
                </div>
              </CardContent>
            </Card>

            {/* Average Accuracy Card */}
            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="text-sm font-medium text-gray-600">Accuracy</CardTitle>
              </CardHeader>
              <CardContent>
                <div className="flex items-center gap-3">
                  <Target className="w-6 h-6 text-blue-500" />
                  <div>
                    <p className="text-2xl font-bold">{statistics.averageAccuracy.toFixed(1)}%</p>
                  </div>
                </div>
              </CardContent>
            </Card>
          </div>

          {/* Score Range and Time Spent */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* Score Range */}
            <Card>
              <CardHeader>
                <CardTitle className="text-lg">Score Range</CardTitle>
                <CardDescription>Highest and lowest quiz scores</CardDescription>
              </CardHeader>
              <CardContent>
                <div className="space-y-4">
                  <div className="flex items-center justify-between p-3 bg-green-50 rounded-lg">
                    <span className="text-sm font-medium text-gray-600">Highest Score</span>
                    <span className="text-2xl font-bold text-green-600">{statistics.highestScore.toFixed(1)}%</span>
                  </div>
                  <div className="flex items-center justify-between p-3 bg-orange-50 rounded-lg">
                    <span className="text-sm font-medium text-gray-600">Lowest Score</span>
                    <span className="text-2xl font-bold text-orange-600">{statistics.lowestScore.toFixed(1)}%</span>
                  </div>
                  <div className="flex items-center justify-between p-3 bg-blue-50 rounded-lg">
                    <span className="text-sm font-medium text-gray-600">Score Range</span>
                    <span className="text-xl font-bold text-blue-600">
                      {(statistics.highestScore - statistics.lowestScore).toFixed(1)}%
                    </span>
                  </div>
                </div>
              </CardContent>
            </Card>

            {/* Time Spent */}
            <Card>
              <CardHeader>
                <CardTitle className="text-lg">Time Investment</CardTitle>
                <CardDescription>Total time spent on quizzes</CardDescription>
              </CardHeader>
              <CardContent>
                <div className="space-y-4">
                  <div className="flex items-center justify-between p-3 bg-purple-50 rounded-lg">
                    <span className="text-sm font-medium text-gray-600">Total Time</span>
                    <div className="flex items-center gap-2">
                      <Clock className="w-4 h-4 text-purple-600" />
                      <span className="text-2xl font-bold text-purple-600">
                        {formatTime(statistics.totalTimeSpent / 60)}
                      </span>
                    </div>
                  </div>
                  <div className="flex items-center justify-between p-3 bg-gray-50 rounded-lg">
                    <span className="text-sm font-medium text-gray-600">Average per Quiz</span>
                    <span className="text-lg font-semibold text-gray-600">
                      {formatTime((statistics.totalTimeSpent / 60) / Math.max(statistics.totalQuizzes, 1))}
                    </span>
                  </div>
                </div>
              </CardContent>
            </Card>
          </div>

          {/* Pass/Fail Distribution */}
          {statistics.totalQuizzes > 0 && (
            <Card>
              <CardHeader>
                <CardTitle className="text-lg">Pass/Fail Distribution</CardTitle>
                <CardDescription>Breakdown of your quiz results</CardDescription>
              </CardHeader>
              <CardContent>
                <ResponsiveContainer width="100%" height={300}>
                  <PieChart>
                    <Pie
                      data={passData}
                      cx="50%"
                      cy="50%"
                      labelLine={false}
                      label={({ name, value, percent }) => `${name}: ${value} (${(percent * 100).toFixed(0)}%)`}
                      outerRadius={100}
                      fill="#8884d8"
                      dataKey="value"
                    >
                      <Cell fill="#10b981" />
                      <Cell fill="#ef4444" />
                    </Pie>
                    <Tooltip formatter={(value) => `${value} quizzes`} />
                  </PieChart>
                </ResponsiveContainer>
              </CardContent>
            </Card>
          )}
        </>
      )}
    </div>
  )
}
