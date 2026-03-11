"use client"

import { useState } from "react"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Textarea } from "@/components/ui/textarea"
import { callAI, type AIMode } from "@/lib/ai-client"
import { Loader2 } from "lucide-react"

export default function AIPage() {
  const [mode, setMode] = useState<AIMode>("chat")
  const [input, setInput] = useState("")
  const [output, setOutput] = useState("")
  const [isLoading, setIsLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const handleRun = async () => {
    if (!input.trim() || isLoading) return
    setError(null)
    setIsLoading(true)
    setOutput("")
    try {
      const text = await callAI(mode, input)
      setOutput(text)
    } catch (err) {
      const message = err instanceof Error ? err.message : "AI request failed"
      setError(message)
    } finally {
      setIsLoading(false)
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2">
        <div className="h-9 w-9 rounded-full bg-primary text-primary-foreground flex items-center justify-center">
          <span className="text-sm font-semibold">AI</span>
        </div>
        <div>
          <h1 className="text-2xl font-bold">AI Workspace</h1>
          <p className="text-sm text-muted-foreground">Free-form chat, summaries, and quizzes from one place.</p>
        </div>
      </div>

      <Card>
        <CardHeader className="space-y-2">
          <CardTitle className="text-lg">Ask or generate</CardTitle>
          <div className="flex flex-wrap gap-2">
            <label className={`px-3 py-1 rounded-full border text-sm cursor-pointer ${mode === "chat" ? "bg-primary text-primary-foreground" : "bg-muted"}`}>
              <input
                type="radio"
                name="ai-mode"
                value="chat"
                checked={mode === "chat"}
                onChange={() => setMode("chat")}
                className="hidden"
              />
              Chat
            </label>
            <label className={`px-3 py-1 rounded-full border text-sm cursor-pointer ${mode === "summary" ? "bg-primary text-primary-foreground" : "bg-muted"}`}>
              <input
                type="radio"
                name="ai-mode"
                value="summary"
                checked={mode === "summary"}
                onChange={() => setMode("summary")}
                className="hidden"
              />
              Summary
            </label>
            <label className={`px-3 py-1 rounded-full border text-sm cursor-pointer ${mode === "quiz" ? "bg-primary text-primary-foreground" : "bg-muted"}`}>
              <input
                type="radio"
                name="ai-mode"
                value="quiz"
                checked={mode === "quiz"}
                onChange={() => setMode("quiz")}
                className="hidden"
              />
              Quiz
            </label>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          <Textarea
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder={mode === "chat" ? "Ask a study question..." : mode === "summary" ? "Paste text to summarize..." : "Enter a topic or text for quiz generation..."}
            className="min-h-[160px]"
          />
          <div className="flex gap-2">
            <Button onClick={handleRun} disabled={isLoading}>
              {isLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : "Send to AI"}
            </Button>
            <Button variant="ghost" onClick={() => { setInput(""); setOutput(""); setError(null) }} disabled={isLoading}>
              Clear
            </Button>
          </div>
          {error && <p className="text-sm text-destructive">{error}</p>}
          {output && (
            <div className="rounded-lg border p-3 whitespace-pre-wrap text-sm bg-muted/40">
              {output}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  )
}
