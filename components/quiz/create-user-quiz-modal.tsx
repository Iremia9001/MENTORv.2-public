/**
 * User Quiz Creation Component
 * Allows users to create custom quizzes with AI validation
 * Features:
 * - Multi-question form builder
 * - Support for multiple-choice, true-false, and identification questions
 * - Real-time validation with AI
 * - Save and publish options
 */

"use client"

import { useState } from "react"
import { useToast } from "@/hooks/use-toast"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Card, CardContent } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { AlertCircle, CheckCircle, Trash2, Plus, Loader2 } from "lucide-react"

export interface Question {
  id: string
  type: "multiple-choice" | "true-false" | "identification"
  question: string
  options?: string[]
  correctAnswer: number | boolean | string
  validationStatus?: "pending" | "approved" | "flagged" | "needs-revision"
  validationNotes?: string
}

interface CreateQuizModalProps {
  isOpen: boolean
  onClose: () => void
  onQuizCreated?: (quizId: string) => void
  linkedNoteId?: string
}

export function CreateUserQuizModal({
  isOpen,
  onClose,
  onQuizCreated,
  linkedNoteId,
}: CreateQuizModalProps) {
  const { toast } = useToast()

  // Form state
  const [title, setTitle] = useState("")
  const [description, setDescription] = useState("")
  const [difficulty, setDifficulty] = useState<"easy" | "medium" | "hard">("medium")
  const [isPublic, setIsPublic] = useState(false)
  const [questions, setQuestions] = useState<Question[]>([])

  // UI state
  const [currentQuestion, setCurrentQuestion] = useState<Question>({
    id: Math.random().toString(),
    type: "multiple-choice",
    question: "",
    options: ["", "", "", ""],
    correctAnswer: 0,
  })
  const [validationResults, setValidationResults] = useState<Record<string, { status?: string; issues?: string }>>({})
  const [isValidating, setIsValidating] = useState(false)
  const [isSubmitting, setIsSubmitting] = useState(false)

  // Reset form
  const resetForm = () => {
    setTitle("")
    setDescription("")
    setDifficulty("medium")
    setIsPublic(false)
    setQuestions([])
    setCurrentQuestion({
      id: Math.random().toString(),
      type: "multiple-choice",
      question: "",
      options: ["", "", "", ""],
      correctAnswer: 0,
    })
    setValidationResults({})
  }

  // Handle modal close
  const handleClose = () => {
    resetForm()
    onClose()
  }

  // Add current question to list
  const addQuestion = () => {
    if (!currentQuestion.question.trim()) {
      toast({
        title: "Error",
        description: "Question text cannot be empty",
        variant: "destructive",
      })
      return
    }

    if (!currentQuestion.correctAnswer) {
      toast({
        title: "Error",
        description: "Please select the correct answer",
        variant: "destructive",
      })
      return
    }

    if (currentQuestion.type === "multiple-choice" && currentQuestion.options?.some((o) => !o.trim())) {
      toast({
        title: "Error",
        description: "All options must be filled in",
        variant: "destructive",
      })
      return
    }

    setQuestions([...questions, { ...currentQuestion, id: Math.random().toString() }])
    setCurrentQuestion({
      id: Math.random().toString(),
      type: "multiple-choice",
      question: "",
      options: ["", "", "", ""],
      correctAnswer: 0,
    })

    toast({
      title: "Success",
      description: "Question added",
    })
  }

  // Remove question
  const removeQuestion = (id: string) => {
    setQuestions(questions.filter((q) => q.id !== id))
  }

  // Validate questions with AI
  const validateQuiz = async () => {
    if (questions.length === 0) {
      toast({
        title: "Error",
        description: "Please add at least one question",
        variant: "destructive",
      })
      return
    }

    try {
      setIsValidating(true)

      const response = await fetch("/api/ai/quiz-validate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          quizTitle: title,
          questions: questions.map((q) => ({
            type: q.type,
            question: q.question,
            options: q.options,
            correctAnswer: q.correctAnswer,
          })),
          linkedNoteId: linkedNoteId || null,
        }),
      })

      if (!response.ok) {
        const error = await response.json()
        throw new Error(error.error || "Validation failed")
      }

      const data = await response.json()
      setValidationResults(data.report || {})

      toast({
        title: "Validation Complete",
        description: `${data.report?.approvedCount || 0} questions approved`,
      })
    } catch (error) {
      toast({
        title: "Validation Error",
        description: error instanceof Error ? error.message : "Failed to validate quiz",
        variant: "destructive",
      })
    } finally {
      setIsValidating(false)
    }
  }

  // Save quiz
  const submitQuiz = async () => {
    if (!title.trim()) {
      toast({
        title: "Error",
        description: "Quiz title is required",
        variant: "destructive",
      })
      return
    }

    if (questions.length === 0) {
      toast({
        title: "Error",
        description: "Please add at least one question",
        variant: "destructive",
      })
      return
    }

    try {
      setIsSubmitting(true)

      const response = await fetch("/api/ai/user-quizzes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title,
          description,
          noteId: linkedNoteId,
          difficulty,
          quizType: questions.length === 1 ? questions[0].type : "mixed",
          questions: questions.map((q) => ({
            type: q.type,
            question: q.question,
            options: q.options,
            correctAnswer: q.correctAnswer,
            explanation: "",
          })),
          isPublic,
        }),
      })

      if (!response.ok) {
        const error = await response.json()
        throw new Error(error.error || "Failed to create quiz")
      }

      const data = await response.json()

      toast({
        title: "Success",
        description: "Quiz created successfully!",
      })

      if (onQuizCreated) {
        onQuizCreated(data.quizId)
      }

      handleClose()
    } catch (error) {
      toast({
        title: "Error",
        description: error instanceof Error ? error.message : "Failed to create quiz",
        variant: "destructive",
      })
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && handleClose()}>
      <DialogContent className="max-w-4xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Create Custom Quiz</DialogTitle>
          <DialogDescription>
            Create your own quiz questions and have them AI-validated
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-6">
          {/* Quiz Details */}
          <div className="space-y-4">
            <div>
              <Label htmlFor="quiz-title">Quiz Title *</Label>
              <Input
                id="quiz-title"
                placeholder="e.g., Biology Chapter 5 Quiz"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
              />
            </div>

            <div>
              <Label htmlFor="quiz-desc">Description *</Label>
              <Textarea
                id="quiz-desc"
                placeholder="Optional description of your quiz"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                rows={3}
              />
            </div>

            <div>
              <Label htmlFor="quiz-difficulty">Difficulty *</Label>
              <Select value={difficulty} onValueChange={(value: "easy" | "medium" | "hard") => setDifficulty(value)}>
                <SelectTrigger id="quiz-difficulty">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="easy">Easy</SelectItem>
                  <SelectItem value="medium">Medium</SelectItem>
                  <SelectItem value="hard">Hard</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="flex items-center gap-2">
              <Label htmlFor="quiz-public">Make Public *</Label>
              <input
                id="quiz-public"
                type="checkbox"
                checked={isPublic}
                onChange={(e) => setIsPublic(e.target.checked)}
                className="h-4 w-4"
              />
            </div>
          </div>

          {/* Current Question Builder */}
          <div className="border rounded-lg p-4 bg-gray-50 space-y-4">
            <h3 className="font-semibold">Add Question</h3>

            <div>
              <Label>Question Type *</Label>
              <Select
                value={currentQuestion.type}
                onValueChange={(value: "multiple-choice" | "true-false" | "identification") =>
                  setCurrentQuestion({ 
                    ...currentQuestion, 
                    type: value, 
                    options: value === "multiple-choice" ? ["", "", "", ""] : undefined,
                    correctAnswer: value === "multiple-choice" ? 0 : value === "true-false" ? true : ""
                  })
                }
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

            <div>
              <Label>Question *</Label>
              <Textarea
                placeholder="Enter your question"
                value={currentQuestion.question}
                onChange={(e) => setCurrentQuestion({ ...currentQuestion, question: e.target.value })}
                rows={2}
              />
            </div>

            {/* Options based on type */}
            {currentQuestion.type === "multiple-choice" && (
              <div className="space-y-2">
                <Label>Options *</Label>
                {currentQuestion.options?.map((option, idx) => (
                  <div key={idx} className="flex gap-2">
                    <Input
                      placeholder={`Option ${idx + 1}`}
                      value={option}
                      onChange={(e) => {
                        const newOptions = [...(currentQuestion.options || [])]
                        newOptions[idx] = e.target.value
                        setCurrentQuestion({ ...currentQuestion, options: newOptions })
                      }}
                    />
                    <input
                      type="radio"
                      name="correct-answer"
                      value={idx}
                      checked={currentQuestion.correctAnswer === idx}
                      onChange={() => setCurrentQuestion({ ...currentQuestion, correctAnswer: idx })}
                      className="w-4 h-4"
                    />
                  </div>
                ))}
              </div>
            )}

            {currentQuestion.type === "true-false" && (
              <div className="space-y-2">
                <Label>Correct Answer *</Label>
                <div className="flex gap-4">
                  <label className="flex items-center gap-2">
                    <input
                      type="radio"
                      name="tf-answer"
                      value="true"
                      checked={currentQuestion.correctAnswer === true}
                      onChange={() => setCurrentQuestion({ ...currentQuestion, correctAnswer: true })}
                    />
                    True
                  </label>
                  <label className="flex items-center gap-2">
                    <input
                      type="radio"
                      name="tf-answer"
                      value="false"
                      checked={currentQuestion.correctAnswer === false}
                      onChange={() => setCurrentQuestion({ ...currentQuestion, correctAnswer: false })}
                    />
                    False
                  </label>
                </div>
              </div>
            )}

            {currentQuestion.type === "identification" && (
              <div>
                <Label>Correct Answer (Text) *</Label>
                <Input
                  placeholder="Enter the correct answer"
                  value={typeof currentQuestion.correctAnswer === "string" ? currentQuestion.correctAnswer : ""}
                  onChange={(e) => setCurrentQuestion({ ...currentQuestion, correctAnswer: e.target.value })}
                />
              </div>
            )}

            <Button onClick={addQuestion} className="w-full">
              <Plus className="w-4 h-4 mr-2" />
              Add Question
            </Button>
          </div>

          {/* Questions List */}
          {questions.length > 0 && (
            <div className="space-y-3">
              <h3 className="font-semibold">
                Questions Added ({questions.length})
              </h3>
              {questions.map((q, idx) => {
                const validation = validationResults[idx]
                return (
                  <Card key={q.id}>
                    <CardContent className="pt-4">
                      <div className="flex items-start justify-between gap-4">
                        <div className="flex-1">
                          <div className="flex items-center gap-2 mb-2">
                            <Badge variant="outline">{q.type}</Badge>
                            {validation?.status && (
                              <Badge
                                variant={
                                  validation.status === "approved"
                                    ? "default"
                                    : validation.status === "flagged"
                                      ? "destructive"
                                      : "secondary"
                                }
                              >
                                {validation.status === "approved" && (
                                  <CheckCircle className="w-3 h-3 mr-1" />
                                )}
                                {validation.status === "flagged" && (
                                  <AlertCircle className="w-3 h-3 mr-1" />
                                )}
                                {validation.status}
                              </Badge>
                            )}
                          </div>
                          <p className="text-sm font-medium">{q.question}</p>
                          {validation?.issues && (
                            <p className="text-xs text-red-600 mt-2">{validation.issues}</p>
                          )}
                        </div>
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => removeQuestion(q.id)}
                        >
                          <Trash2 className="w-4 h-4" />
                        </Button>
                      </div>
                    </CardContent>
                  </Card>
                )
              })}
            </div>
          )}

          {/* Actions */}
          <div className="flex gap-3 justify-end">
            <Button variant="outline" onClick={handleClose}>
              Cancel
            </Button>
            {questions.length > 0 && (
              <Button variant="secondary" onClick={validateQuiz} disabled={isValidating}>
                {isValidating && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}
                {isValidating ? "Validating..." : "Validate with AI"}
              </Button>
            )}
            <Button onClick={submitQuiz} disabled={isSubmitting || questions.length === 0}>
              {isSubmitting && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}
              {isSubmitting ? "Creating..." : "Create Quiz"}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  )
}
