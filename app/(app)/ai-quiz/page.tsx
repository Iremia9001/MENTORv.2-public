"use client"

import { useState } from "react"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Textarea } from "@/components/ui/textarea"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Loader2, Sparkles, Trash2, Zap } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { callAI } from "@/lib/ai-client"
import { getAIResponse, clearCache } from "@/lib/ai-cache"

type QuizItem = {
  question: string
  options: string[]
  correctAnswer?: string
  explanation?: string
}

export default function AIQuizPage() {
  const [topic, setTopic] = useState("")
  const [questions, setQuestions] = useState<QuizItem[]>([])
  const [isLoading, setIsLoading] = useState(false)
  const [error, setError] = useState("")
  const [fromCache, setFromCache] = useState(false)

  const handleGenerate = async () => {
    if (!topic.trim()) return
    setIsLoading(true)
    setError("")
    setQuestions([])
    setFromCache(false)

    try {
      // Use caching system
      const result = await getAIResponse("quiz", topic, callAI)
      
      // Parse the text response into structured questions
      const parsed = parseQuizText(result.response)
      setQuestions(parsed)
      setFromCache(result.fromCache)
      
      if (result.error) {
        setError(result.error)
      }
      
      console.log(result.fromCache ? "✅ Quiz from cache" : "🆕 Fresh quiz")
    } catch (err: any) {
      setError(err?.message || "Something went wrong")
    } finally {
      setIsLoading(false)
    }
  }

  const parseQuizText = (text: string): QuizItem[] => {
    const questions: QuizItem[] = []
    const blocks = text.split(/Q\d+\)/).filter(Boolean)
    
    for (const block of blocks) {
      const lines = block.trim().split('\n').filter(Boolean)
      if (lines.length === 0) continue
      
      const question = lines[0].trim()
      const options: string[] = []
      let correctAnswer = ""
      
      for (let i = 1; i < lines.length; i++) {
        const line = lines[i].trim()
        if (line.match(/^[A-D]\)/)) {
          options.push(line.substring(2).trim())
        } else if (line.toLowerCase().startsWith('answer:')) {
          correctAnswer = line.split(':')[1].trim()
        }
      }
      
      if (question && options.length > 0) {
        questions.push({ question, options, correctAnswer })
      }
    }
    
    return questions
  }

  const handleClear = () => {
    setTopic("")
    setQuestions([])
    setError("")
    setFromCache(false)
  }

  const handleClearCache = () => {
    clearCache("quiz")
    console.log("🗑️ Quiz cache cleared")
  }

  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-6 p-4 sm:p-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">AI Quiz Generator</h1>
          <p className="text-muted-foreground text-sm">Enter a topic or paste text to get 5 multiple-choice questions.</p>
        </div>
        <Button 
          variant="outline" 
          size="sm" 
          onClick={handleClearCache}
          title="Clear quiz cache"
        >
          <Trash2 className="h-4 w-4 mr-2" />
          Clear Cache
        </Button>
      </div>

      <Card>
        <CardHeader>
          <div className="flex items-center justify-between">
            <div>
              <CardTitle>Topic or Text</CardTitle>
              <CardDescription>PanAI will generate questions and answers.</CardDescription>
            </div>
            {fromCache && (
              <Badge variant="secondary" className="text-xs">
                <Zap className="h-3 w-3 mr-1" />
                Cached Result
              </Badge>
            )}
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          <Textarea
            value={topic}
            onChange={(e) => setTopic(e.target.value)}
            placeholder="e.g., Photosynthesis process, or paste a paragraph from your notes"
            className="min-h-[140px]"
            disabled={isLoading}
          />

          <div className="flex flex-wrap gap-3">
            <Button onClick={handleGenerate} disabled={isLoading || !topic.trim()}>
              {isLoading ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  Generating...
                </>
              ) : (
                <>
                  <Sparkles className="mr-2 h-4 w-4" />
                  Generate Quiz
                </>
              )}
            </Button>
            <Button
              type="button"
              variant="ghost"
              onClick={handleClear}
              disabled={isLoading}
            >
              Clear
            </Button>
          </div>

          {error && (
            <Alert variant="destructive">
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          )}

          {questions.length > 0 && (
            <div className="space-y-4">
              {fromCache && (
                <Alert>
                  <Zap className="h-4 w-4" />
                  <AlertDescription>
                    ⚡ This quiz was loaded instantly from cache!
                  </AlertDescription>
                </Alert>
              )}
              {questions.map((q, idx) => (
                <Card key={idx} className="border-border/60">
                  <CardHeader className="space-y-2">
                    <CardTitle className="text-base">{`Q${idx + 1}. ${q.question}`}</CardTitle>
                    {q.explanation && <CardDescription>{q.explanation}</CardDescription>}
                  </CardHeader>
                  <CardContent className="space-y-2">
                    {q.options?.map((opt, optIdx) => {
                      const letter = String.fromCharCode(65 + optIdx)
                      const isAnswer = q.correctAnswer && q.correctAnswer.toUpperCase().startsWith(letter)
                      return (
                        <div
                          key={optIdx}
                          className={`rounded-md border px-3 py-2 text-sm ${isAnswer ? "border-primary bg-primary/5" : "border-border"}`}
                        >
                          <span className="font-medium mr-2">{letter}.</span>
                          {opt}
                          {isAnswer && <span className="ml-2 text-primary font-semibold">(Answer)</span>}
                        </div>
                      )
                    })}
                  </CardContent>
                </Card>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  )
}
