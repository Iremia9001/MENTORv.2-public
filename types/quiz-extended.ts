/**
 * Extended Quiz Types - Includes user-created quizzes, validation, and ranking
 */

import type { MultipleChoiceQuestion, TrueFalseQuestion, IdentificationQuestion, QuestionType } from "./quiz"

// User-created quiz question
export type UserCreatedQuestion = {
  id: string
  type: QuestionType
  question: string
  options?: string[] // For multiple choice
  correctAnswer: number | string | boolean // Index for MC, string for ID, boolean for T/F
  explanation?: string
  isValidated: boolean
  validationStatus?: "approved" | "flagged" | "needs-revision"
  validationNotes?: string
  source: "user" // To distinguish from AI-generated
  createdBy: string
  createdAt: Date
}

// User-created quiz metadata
export type UserCreatedQuiz = {
  id: string
  userId: string
  title: string
  description?: string
  noteId?: string
  topic?: string
  questions: UserCreatedQuestion[]
  difficulty: "easy" | "medium" | "hard"
  quizType: QuestionType | "mixed"
  totalQuestions: number
  validationStatus: "pending" | "validated" | "partially-validated"
  validationPercentage: number // 0-100: how many questions passed validation
  isPublic: boolean
  createdAt: Date
  updatedAt: Date
  totalAttempts: number
  averageScore: number
  source: "user-created"
}

// Quiz result with performance metrics
export type QuizResultWithMetrics = {
  id: string
  userId: string
  quizId: string
  noteId?: string
  score: number
  percentage: number
  totalQuestions: number
  correctAnswers: number
  incorrectAnswers: number
  difficulty?: string
  quizTypes?: string[]
  completionTimeSeconds?: number
  passStatus: "pass" | "fail"
  performanceLevel: "excellent" | "good" | "fair" | "poor"
  accuracy: number
  createdAt: Date
  updatedAt?: Date
}

// AI Validation response
export type AIValidationResult = {
  questionId: string
  isValid: boolean
  status: "approved" | "flagged" | "needs-revision"
  issues: string[]
  suggestions?: string[]
  correctedAnswer?: string | number | boolean
  confidence: number
}

export type QuizValidationReport = {
  quizId: string
  validatedAt: Date
  totalQuestions: number
  approvedCount: number
  flaggedCount: number
  revisionsNeeded: number
  validationPercentage: number
  overallStatus: "validated" | "partially-validated" | "needs-work"
  details: AIValidationResult[]
  feedback: string
}

// Quiz ranking entry
export type QuizRankingEntry = {
  rank: number
  userId: string
  userName: string
  userEmail: string
  score: number
  percentage: number
  accuracy: number
  completionTimeSeconds?: number
  attempts: number
  averageScore: number
  lastAttemptDate: Date
}

// Pass/Fail threshold
export type QuizPassThreshold = {
  minimumPercentage: number // e.g., 70 for 70%
  performanceLevels: {
    excellent: { min: number; max: number } // e.g., { min: 90, max: 100 }
    good: { min: number; max: number }
    fair: { min: number; max: number }
    poor: { min: number; max: number }
  }
}

// Default pass threshold configuration
export const DEFAULT_QUIZ_PASS_THRESHOLD: QuizPassThreshold = {
  minimumPercentage: 70,
  performanceLevels: {
    excellent: { min: 90, max: 100 },
    good: { min: 80, max: 89 },
    fair: { min: 70, max: 79 },
    poor: { min: 0, max: 69 },
  },
}
