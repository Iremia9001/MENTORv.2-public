/**
 * Quiz Rankings Leaderboard Component
 * Displays ranked leaderboard for a specific quiz
 * Features:
 * - Sortable rankings (score, accuracy, speed)
 * - Current user highlighting
 * - Pagination
 * - User's rank display
 */

"use client"

import { useEffect, useState } from "react"
import { useSession } from "next-auth/react"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { Medal, Clock, Target } from "lucide-react"

interface RankingEntry {
  rank: number
  userId: string
  userName: string
  userEmail: string
  score: number
  percentage: number
  accuracy: number
  completionTimeSeconds?: number
}

interface QuizRankingProps {
  quizId: string
  title?: string
  showUserRanking?: boolean
}

export function QuizRanking({ quizId, title = "Quiz Rankings", showUserRanking = true }: QuizRankingProps) {
  const { data: session } = useSession()
  const [rankings, setRankings] = useState<RankingEntry[]>([])
  const [userRanking, setUserRanking] = useState<RankingEntry | null>(null)
  const [sortBy, setSortBy] = useState<"score" | "accuracy" | "speed">("score")
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    const fetchRankings = async () => {
      try {
        setLoading(true)
        setError(null)

        const response = await fetch(
          `/api/ai/quiz-rankings?quizId=${encodeURIComponent(quizId)}&sortBy=${sortBy}`
        )

        if (!response.ok) {
          throw new Error("Failed to fetch rankings")
        }

        const data = await response.json()
        setRankings(data.rankings || [])
        if (showUserRanking) {
          setUserRanking(data.userRanking || null)
        }
      } catch (err) {
        console.error("Error fetching rankings:", err)
        setError("Failed to load rankings")
      } finally {
        setLoading(false)
      }
    }

    fetchRankings()
  }, [quizId, sortBy, showUserRanking])

  const formatTime = (seconds?: number) => {
    if (!seconds) return "—"
    const mins = Math.floor(seconds / 60)
    const secs = seconds % 60
    return `${mins}m ${secs}s`
  }

  const getMedalIcon = (rank: number) => {
    switch (rank) {
      case 1:
        return <Medal className="w-5 h-5 text-yellow-500" />
      case 2:
        return <Medal className="w-5 h-5 text-gray-400" />
      case 3:
        return <Medal className="w-5 h-5 text-orange-600" />
      default:
        return <span className="text-sm font-semibold text-gray-500">{rank}</span>
    }
  }

  const getSortIcon = () => {
    switch (sortBy) {
      case "accuracy":
        return <Target className="w-4 h-4" />
      case "speed":
        return <Clock className="w-4 h-4" />
      default:
        return null
    }
  }

  return (
    <Card className="w-full">
      <CardHeader>
        <div className="flex items-center justify-between">
          <div>
            <CardTitle>{title}</CardTitle>
            <CardDescription>
              {rankings.length > 0
                ? `${rankings.length} participant${rankings.length !== 1 ? "s" : ""}`
                : "No quiz attempts yet"}
            </CardDescription>
          </div>
          <Select value={sortBy} onValueChange={(value: any) => setSortBy(value)}>
            <SelectTrigger className="w-32">
              <SelectValue placeholder="Sort by..." />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="score">Highest Score</SelectItem>
              <SelectItem value="accuracy">Best Accuracy</SelectItem>
              <SelectItem value="speed">Fastest</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </CardHeader>
      <CardContent>
        {error && (
          <div className="text-red-500 text-sm mb-4 p-3 bg-red-50 rounded-md">{error}</div>
        )}

        {loading ? (
          <div className="flex items-center justify-center py-8">
            <div className="text-gray-500">Loading rankings...</div>
          </div>
        ) : rankings.length === 0 ? (
          <div className="flex items-center justify-center py-8">
            <div className="text-gray-500">No quiz attempts yet</div>
          </div>
        ) : (
          <>
            {/* User's Ranking Highlight */}
            {showUserRanking && userRanking && session?.user?.id !== rankings[0]?.userId && (
              <div className="mb-6 p-4 bg-blue-50 border border-blue-200 rounded-lg">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-sm text-gray-600">Your Rank</p>
                    <p className="text-2xl font-bold text-blue-600">#{userRanking.rank}</p>
                  </div>
                  <div className="text-right">
                    <p className="text-sm text-gray-600">Score: {userRanking.score}%</p>
                    <p className="text-sm text-gray-600">Accuracy: {userRanking.accuracy.toFixed(1)}%</p>
                  </div>
                </div>
              </div>
            )}

            {/* Rankings Table */}
            <div className="border rounded-lg overflow-hidden">
              <Table>
                <TableHeader className="bg-gray-50">
                  <TableRow>
                    <TableHead className="w-12">Rank</TableHead>
                    <TableHead>User</TableHead>
                    <TableHead className="text-right">Score</TableHead>
                    <TableHead className="text-right">Accuracy</TableHead>
                    <TableHead className="text-right">Time</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {rankings.map((entry) => {
                    const isCurrentUser = session?.user?.id === entry.userId
                    return (
                      <TableRow
                        key={`${entry.userId}-${entry.rank}`}
                        className={isCurrentUser ? "bg-blue-50" : "hover:bg-gray-50"}
                      >
                        <TableCell className="font-semibold">
                          <div className="flex items-center justify-center">
                            {getMedalIcon(entry.rank)}
                          </div>
                        </TableCell>
                        <TableCell>
                          <div>
                            <p className="font-medium">
                              {entry.userName}
                              {isCurrentUser && <Badge className="ml-2 text-xs">You</Badge>}
                            </p>
                            <p className="text-xs text-gray-500">{entry.userEmail}</p>
                          </div>
                        </TableCell>
                        <TableCell className="text-right">
                          <div className="flex items-center justify-end gap-1">
                            <span className="font-semibold">{entry.score}%</span>
                          </div>
                        </TableCell>
                        <TableCell className="text-right">
                          <div className="flex items-center justify-end gap-1">
                            <Target className="w-4 h-4 text-green-500" />
                            <span>{entry.accuracy.toFixed(1)}%</span>
                          </div>
                        </TableCell>
                        <TableCell className="text-right">
                          <div className="flex items-center justify-end gap-1">
                            <Clock className="w-4 h-4 text-blue-500" />
                            <span>{formatTime(entry.completionTimeSeconds)}</span>
                          </div>
                        </TableCell>
                      </TableRow>
                    )
                  })}
                </TableBody>
              </Table>
            </div>

            {/* Sort Info */}
            <div className="mt-4 flex items-center gap-2 text-xs text-gray-500">
              {getSortIcon()}
              <span>Sorted by {sortBy === "score" ? "highest score" : sortBy === "accuracy" ? "best accuracy" : "fastest time"}</span>
            </div>
          </>
        )}
      </CardContent>
    </Card>
  )
}
