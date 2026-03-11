export type SummaryStyle = "bullet-points" | "paragraph" | "structured"

export interface GenerateSummaryParams {
  noteContent: string
  noteTitle: string
  length: string
  style: SummaryStyle
  userId: string
  noteId?: string
}

export interface GeneratedSummary {
  summary: string
}

export type QuestionType = "multiple-choice" | "true-false" | "identification"

export type QuizType = QuestionType | "mixed"

export interface GenerateQuizParams {
  noteContent: string
  noteTitle: string
  quizType: QuizType
  quizTypes?: QuestionType[]
  difficulty?: "easy" | "medium" | "hard"
  numQuestions?: number
  userId: string
  noteId?: string
}

export interface GeneratedQuizQuestion {
  question: string
  options?: string[]
  correctAnswer: string | number | boolean
  explanation?: string
}


