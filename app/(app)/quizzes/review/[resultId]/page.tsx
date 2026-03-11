"use client"

import { useState, useEffect } from "react"
import { useParams, useRouter, useSearchParams } from "next/navigation"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { Loader2, RotateCcw, ArrowLeft, CheckCircle2, XCircle, Clock } from "lucide-react"
import { cn, isIdentificationCorrect } from "@/lib/utils"
import ReactMarkdown from "react-markdown"
import remarkGfm from "remark-gfm"
import remarkMath from "remark-math"
import rehypeKatex from "rehype-katex"
import "katex/dist/katex.min.css"
import { formatMathForKatex } from "@/lib/math-format"
import type {
  MultipleChoiceQuestion,
  TrueFalseQuestion,
  IdentificationQuestion,
  QuestionType,
} from "@/types/quiz"
import { formatCompletionTime } from "@/lib/quiz-service"
import { useUser } from "@/contexts/user-context"

type QuizQuestionWithType = (MultipleChoiceQuestion | TrueFalseQuestion | IdentificationQuestion) & {
  type: QuestionType
}

type QuizResult = {
  id: string
  quizId: string
  noteId?: number
  score: number
  correctAnswers: number
  incorrectAnswers: number
  totalQuestions: number
  difficulty?: string
  quizTypes?: string[]
  userAnswers: Record<number, number | string>
  questions: QuizQuestionWithType[]
  completionTimeSeconds?: number
  createdAt: string
}

export default function QuizReviewPage() {
  const { profile: user } = useUser()
  const params = useParams()
  const router = useRouter()
  const searchParams = useSearchParams()
  const resultId = params?.resultId as string
  const returnTab = searchParams.get("returnTab")
  const returnExpand = searchParams.get("returnExpand")

  const getBackToQuizzesUrl = () => {
    if (returnTab === "history" && returnExpand) {
      return `/quizzes?tab=history&expand=${encodeURIComponent(returnExpand)}`
    }
    return "/quizzes"
  }

  const [result, setResult] = useState<QuizResult | null>(null)
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [isRetaking, setIsRetaking] = useState(false)

  useEffect(() => {
    if (!resultId) {
      setError("Result ID is required")
      setIsLoading(false)
      return
    }

    const fetchResult = async () => {
      try {
        const response = await fetch(`/api/ai/quiz-results?resultId=${resultId}`)
        if (!response.ok) {
          throw new Error("Failed to fetch quiz result")
        }
        const data = await response.json()
        setResult(data.result)
      } catch (err) {
        setError(err instanceof Error ? err.message : "Failed to load quiz result")
      } finally {
        setIsLoading(false)
      }
    }

    fetchResult()
  }, [resultId])

  const handleRetake = async () => {
    if (!result?.quizId) return

    setIsRetaking(true)
    try {
      // Navigate to quizzes page with quizId to retake
      router.push(`/quizzes?retakeQuizId=${result.quizId}`)
    } catch (err) {
      console.error("Error retaking quiz:", err)
    } finally {
      setIsRetaking(false)
    }
  }

  const isAnswerCorrect = (questionIndex: number): boolean => {
    if (!result) return false
    const q = result.questions[questionIndex]
    const userAnswer = result.userAnswers[questionIndex]

    if (!q || userAnswer === undefined) return false

    if (q.type === "multiple-choice") {
      return userAnswer === (q as MultipleChoiceQuestion).correct
    }
    if (q.type === "true-false") {
      return String(userAnswer) === ((q as TrueFalseQuestion).correct ? "true" : "false")
    }
    return isIdentificationCorrect(
      String(userAnswer),
      (q as IdentificationQuestion).answer,
      user?.quizSimilarityThreshold,
      user?.quizLenienceThreshold
    )
  }

  const getPerformanceColor = (score: number) => {
    if (score >= 90) return "text-green-600"
    if (score >= 70) return "text-blue-600"
    if (score >= 50) return "text-yellow-600"
    return "text-red-600"
  }

  if (isLoading) {
    return (
      <div className="container max-w-5xl mx-auto px-4 py-12">
        <div className="flex items-center justify-center min-h-[40vh]">
          <div className="text-center">
            <Loader2 className="h-8 w-8 animate-spin mx-auto mb-4 text-primary" />
            <p className="text-muted-foreground">Loading quiz review...</p>
          </div>
        </div>
      </div>
    )
  }

  if (error || !result) {
    return (
      <div className="container max-w-5xl mx-auto px-4 py-12">
        <Card>
          <CardHeader>
            <CardTitle>Error</CardTitle>
            <CardDescription>{error || "Quiz result not found"}</CardDescription>
          </CardHeader>
          <CardContent>
            <Button onClick={() => router.push(getBackToQuizzesUrl())} variant="outline">
              <ArrowLeft className="mr-2 h-4 w-4" />
              Back to Quizzes
            </Button>
          </CardContent>
        </Card>
      </div>
    )
  }

  // Handle old quiz results that don't have per-question data
  const hasQuestionData = result.questions && result.questions.length > 0 && result.userAnswers

  return (
    <div className="container max-w-5xl mx-auto px-4 py-12">
      <div className="space-y-6">
        {/* Header */}
        <div className="flex items-start justify-between">
          <div>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => router.push(getBackToQuizzesUrl())}
              className="mb-4"
            >
              <ArrowLeft className="mr-2 h-4 w-4" />
              Back to Quizzes
            </Button>
            <h1 className="text-3xl font-bold tracking-tight">Quiz Review</h1>
            <p className="text-muted-foreground mt-2">
              Review your answers and learn from your mistakes
            </p>
          </div>
        </div>

        {/* Summary Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
          <Card>
            <CardContent className="pt-6">
              <div className="text-center">
                <div className={cn("text-3xl font-bold mb-1", getPerformanceColor(result.score))}>
                  {result.score}%
                </div>
                <p className="text-sm text-muted-foreground">Score</p>
              </div>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="pt-6">
              <div className="text-center">
                <div className="text-3xl font-bold text-green-600 mb-1">
                  {result.correctAnswers}
                </div>
                <p className="text-sm text-muted-foreground">Correct</p>
              </div>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="pt-6">
              <div className="text-center">
                <div className="text-3xl font-bold text-red-600 mb-1">
                  {result.incorrectAnswers}
                </div>
                <p className="text-sm text-muted-foreground">Incorrect</p>
              </div>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="pt-6">
              <div className="text-center">
                <div className="text-3xl font-bold mb-1 flex items-center justify-center gap-1">
                  <Clock className="h-5 w-5" />
                  {result.completionTimeSeconds
                    ? formatCompletionTime(result.completionTimeSeconds)
                    : "—"}
                </div>
                <p className="text-sm text-muted-foreground">Time</p>
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Quiz Metadata */}
        <div className="flex flex-wrap gap-2">
          {result.quizTypes?.map((type, index) => (
            <Badge key={`${type}-${index}`} variant="secondary">
              {type === "multiple-choice"
                ? "Multiple Choice"
                : type === "true-false"
                  ? "True/False"
                  : "Identification"}
            </Badge>
          ))}
          {result.difficulty && (
            <Badge variant="secondary">
              {result.difficulty[0].toUpperCase() + result.difficulty.slice(1)} Difficulty
            </Badge>
          )}
          <Badge variant="secondary">
            {result.totalQuestions} {result.totalQuestions === 1 ? "Question" : "Questions"}
          </Badge>
        </div>

        {/* Questions Review */}
        {hasQuestionData ? (
          <div className="space-y-6">
            {result.questions.map((question, index) => {
              const isCorrect = isAnswerCorrect(index)
              const userAnswer = result.userAnswers[index]

              return (
                <Card
                  key={index}
                  className="border-2 border-border bg-card"
                >
                  <CardHeader>
                    <div className="flex items-start justify-between">
                      <CardTitle className="text-lg">
                        Question {index + 1} of {result.totalQuestions}
                      </CardTitle>
                      {isCorrect ? (
                        <Badge variant="outline" className="bg-green-100 text-green-800 border-green-300">
                          <CheckCircle2 className="mr-1 h-3 w-3" />
                          Correct
                        </Badge>
                      ) : (
                        <Badge variant="outline" className="bg-red-100 text-red-800 border-red-300">
                          <XCircle className="mr-1 h-3 w-3" />
                          Incorrect
                        </Badge>
                      )}
                    </div>
                    <CardDescription className="text-base mt-2">
                      <ReactMarkdown
                        remarkPlugins={[remarkGfm, remarkMath]}
                        rehypePlugins={[rehypeKatex]}
                        components={{
                          p: ({ children }) => <span>{children}</span>,
                        }}
                      >
                        {formatMathForKatex(question.question)}
                      </ReactMarkdown>
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    {question.type === "multiple-choice" && (
                      <div className="space-y-2">
                        {(question as MultipleChoiceQuestion).options.map((option, optIndex) => {
                          const isCorrectOption = optIndex === (question as MultipleChoiceQuestion).correct
                          const isUserSelected = userAnswer === optIndex
                          const letter = String.fromCharCode(65 + optIndex)

                          return (
                            <div
                              key={optIndex}
                              className={cn(
                                "rounded-lg border p-3",
                                isCorrectOption
                                  ? "border-green-500 bg-green-100"
                                  : isUserSelected && !isCorrectOption
                                    ? "border-red-500 bg-red-100"
                                    : "border-border",
                              )}
                            >
                              <div className="flex items-center gap-2">
                                <span className="font-medium">{letter}.</span>
                                <ReactMarkdown
                                  remarkPlugins={[remarkGfm, remarkMath]}
                                  rehypePlugins={[rehypeKatex]}
                                  components={{
                                    p: ({ children }) => <span>{children}</span>,
                                  }}
                                >
                                  {formatMathForKatex(option)}
                                </ReactMarkdown>
                                {isCorrectOption && (
                                  <Badge variant="outline" className="ml-auto bg-green-100 text-green-800">
                                    Correct Answer
                                  </Badge>
                                )}
                                {isUserSelected && !isCorrectOption && (
                                  <Badge variant="outline" className="ml-auto bg-red-100 text-red-800">
                                    Your Answer
                                  </Badge>
                                )}
                              </div>
                            </div>
                          )
                        })}
                      </div>
                    )}

                    {question.type === "true-false" && (
                      <div className="space-y-2">
                        {["True", "False"].map((option, optIndex) => {
                          const correctValue = (question as TrueFalseQuestion).correct
                          // True is index 0, False is index 1.
                          // The question is correct if optIndex matches the intended correct answer (0 for true, 1 for false).
                          const isCorrectOption =
                            (optIndex === 0 && correctValue) || (optIndex === 1 && !correctValue)

                          // The user's answer is stored as "true" or "false" (string) for T/F questions based on submission logic.
                          const isUserSelected =
                            String(userAnswer) === (optIndex === 0 ? "true" : "false")

                          return (
                            <div
                              key={optIndex}
                              className={cn(
                                "rounded-lg border p-3",
                                isCorrectOption
                                  ? "border-green-500 bg-green-100"
                                  : isUserSelected && !isCorrectOption
                                    ? "border-red-500 bg-red-100"
                                    : "border-border",
                              )}
                            >
                              <div className="flex items-center gap-2">
                                <span className="font-medium">{option}</span>
                                {isCorrectOption && (
                                  <Badge variant="outline" className="ml-auto bg-green-100 text-green-800">
                                    Correct Answer
                                  </Badge>
                                )}
                                {isUserSelected && !isCorrectOption && (
                                  <Badge variant="outline" className="ml-auto bg-red-100 text-red-800">
                                    Your Answer
                                  </Badge>
                                )}
                              </div>
                            </div>
                          )
                        })}
                      </div>
                    )}

                    {question.type === "identification" && (
                      <div className="space-y-2">
                        <div className={cn(
                          "rounded-lg border p-3",
                          isCorrect ? "border-green-500 bg-green-100" : "border-red-500 bg-red-100"
                        )}>
                          <p className="text-sm text-muted-foreground mb-1">Your Answer:</p>
                          <p className="font-medium">{String(userAnswer || "—")}</p>
                        </div>
                        {!isCorrect && (
                          <div className="rounded-lg border p-3 border-green-500 bg-green-100 mt-2">
                            <p className="text-sm text-muted-foreground mb-1">Correct Answer:</p>
                            <p className="font-medium">
                              {(question as IdentificationQuestion).answer}
                            </p>
                          </div>
                        )}
                      </div>
                    )}

                    {(question as MultipleChoiceQuestion).explanation && (
                      <div className="mt-4 rounded-lg border border-blue-200 bg-blue-50 p-4">
                        <p className="text-sm font-medium text-blue-900 mb-2">Explanation:</p>
                        <ReactMarkdown
                          remarkPlugins={[remarkGfm, remarkMath]}
                          rehypePlugins={[rehypeKatex]}
                          className="text-sm text-blue-800 prose prose-sm dark:prose-invert max-w-none"
                        >
                          {formatMathForKatex((question as MultipleChoiceQuestion).explanation || "")}
                        </ReactMarkdown>
                      </div>
                    )}
                  </CardContent>
                </Card>
              )
            })}
          </div>
        ) : (
          <Card>
            <CardContent className="pt-6">
              <div className="text-center space-y-4">
                <p className="text-muted-foreground">
                  This quiz result was created before detailed review was available.
                  Only summary information is available for this attempt.
                </p>
                <p className="text-sm text-muted-foreground">
                  Score: {result.score}% | Correct: {result.correctAnswers} | Incorrect: {result.incorrectAnswers}
                </p>
              </div>
            </CardContent>
          </Card>
        )}

        {/* Actions */}
        <div className="flex flex-col sm:flex-row gap-3 pt-4">
          <Button onClick={() => router.push(getBackToQuizzesUrl())} variant="outline" className="w-full sm:w-auto">
            <ArrowLeft className="mr-2 h-4 w-4" />
            Back to Quizzes
          </Button>
          <Button
            onClick={handleRetake}
            disabled={isRetaking}
            className="w-full sm:w-auto"
          >
            {isRetaking ? (
              <>
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                Loading...
              </>
            ) : (
              <>
                <RotateCcw className="mr-2 h-4 w-4" />
                Retake Quiz
              </>
            )}
          </Button>
        </div>
      </div>
    </div>
  )
}
