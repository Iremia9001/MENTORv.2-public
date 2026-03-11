"use client"

import type React from "react"

import { createContext, useContext, useState } from "react"

interface QuizContextType {
  isQuizActive: boolean
  setIsQuizActive: (active: boolean) => void
}

const QuizContext = createContext<QuizContextType | undefined>(undefined)

export function QuizProvider({ children }: { children: React.ReactNode }) {
  const [isQuizActive, setIsQuizActive] = useState(false)

  return <QuizContext.Provider value={{ isQuizActive, setIsQuizActive }}>{children}</QuizContext.Provider>
}

export function useQuizContext() {
  const context = useContext(QuizContext)
  if (!context) {
    throw new Error("useQuizContext must be used within QuizProvider")
  }
  return context
}
