"use client"

import { useState } from "react"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Textarea } from "@/components/ui/textarea"
import { Button } from "@/components/ui/button"
import { Loader2, Trash2, Zap } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { callAI } from "@/lib/ai-client"
import { getAIResponse, clearCache } from "@/lib/ai-cache"

export default function AISummaryPage() {
  const [text, setText] = useState("")
  const [summary, setSummary] = useState<string[]>([])
  const [isLoading, setIsLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [fromCache, setFromCache] = useState(false)

  const handleSummary = async () => {
    if (!text.trim() || isLoading) return
    setIsLoading(true)
    setError(null)
    setSummary([])
    setFromCache(false)
    
    try {
      // Use caching system
      const result = await getAIResponse("summary", text, callAI)
      
      const bullets = result.response
        .split("\n")
        .map((line) => line.replace(/^[-*]\s*/, "").trim())
        .filter(Boolean)
      
      setSummary(bullets)
      setFromCache(result.fromCache)
      
      if (result.error) {
        setError(result.error)
      }
      
      console.log(result.fromCache ? "✅ Summary from cache" : "🆕 Fresh summary")
    } catch (err) {
      const message = err instanceof Error ? err.message : "Summary failed"
      setError(message)
    } finally {
      setIsLoading(false)
    }
  }

  const handleClear = () => {
    setText("")
    setSummary([])
    setError(null)
    setFromCache(false)
  }

  const handleClearCache = () => {
    clearCache("summary")
    console.log("🗑️ Summary cache cleared")
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold">AI Summary</h1>
          <p className="text-sm text-muted-foreground">Paste text and get bullet-point summaries.</p>
        </div>
        <Button 
          variant="outline" 
          size="sm" 
          onClick={handleClearCache}
          title="Clear summary cache"
        >
          <Trash2 className="h-4 w-4 mr-2" />
          Clear Cache
        </Button>
      </div>
      
      <Card>
        <CardHeader>
          <div className="flex items-center justify-between">
            <CardTitle className="text-lg">Summarize text</CardTitle>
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
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="Paste your notes or text here..."
            className="min-h-[180px]"
            disabled={isLoading}
          />
          <div className="flex gap-2">
            <Button onClick={handleSummary} disabled={isLoading || !text.trim()}>
              {isLoading ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : null}
              Generate Summary
            </Button>
            {(text || summary.length > 0) && (
              <Button variant="outline" onClick={handleClear} disabled={isLoading}>
                Clear
              </Button>
            )}
          </div>
          {error && (
            <div className="rounded-lg border border-destructive/50 bg-destructive/10 p-3">
              <p className="text-sm text-destructive">{error}</p>
            </div>
          )}
          {summary.length > 0 && (
            <div className="rounded-lg border p-4 bg-muted/40">
              <div className="flex items-center justify-between mb-3">
                <h3 className="font-semibold text-sm">Summary:</h3>
                {fromCache && (
                  <span className="text-xs text-muted-foreground">⚡ Instant (from cache)</span>
                )}
              </div>
              <ul className="list-disc list-inside space-y-1 text-sm">
                {summary.map((item, idx) => (
                  <li key={idx}>{item}</li>
                ))}
              </ul>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  )
}
