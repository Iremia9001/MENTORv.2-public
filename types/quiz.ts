export type MultipleChoiceQuestion = {
  question: string
  options: string[]
  correct: number
  explanation: string
}

export type TrueFalseQuestion = {
  question: string
  correct: boolean
  explanation?: string
}

export type IdentificationQuestion = {
  question: string
  answer: string
  explanation?: string
}

export type QuizQuestion = MultipleChoiceQuestion | TrueFalseQuestion | IdentificationQuestion

export type QuestionType = "multiple-choice" | "true-false" | "identification"

export type QuizType = QuestionType | "mixed"

export type QuizAnswers = Record<number, number | string>

