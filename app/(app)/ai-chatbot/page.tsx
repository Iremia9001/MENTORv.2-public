"use client"

import { useState, useRef, useEffect } from "react"
import { Card, CardContent } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { ScrollArea } from "@/components/ui/scroll-area"
import { Loader2, Sparkles, BarChart3, TrendingUp, Calendar, Award, X } from "lucide-react"
import { motion, AnimatePresence } from "framer-motion"
import { callAI } from "@/lib/ai-client"
import { getAIResponse } from "@/lib/ai-cache"
import { Badge } from "@/components/ui/badge"
import ReactMarkdown from "react-markdown"
import remarkGfm from "remark-gfm"
import remarkMath from "remark-math"
import rehypeKatex from "rehype-katex"
import "katex/dist/katex.min.css"
import { formatMathForKatex } from "@/lib/math-format"
import { useNotes } from "@/contexts/notes-context"
import { buildStudyDataContextFromNotes, shouldAttachStudyDataToQuestion } from "@/lib/study-insights"
import { useRouter } from "next/navigation"
import { sanitizeUserText } from "@/lib/text-security"

interface BubbleMessage {
  role: "user" | "assistant"
  content: string
  timestamp: Date
  fromCache?: boolean
}


export default function AIChatbotPage() {
  const { notes } = useNotes()
  const router = useRouter()
  const [isClosing, setIsClosing] = useState(false)
  const [messages, setMessages] = useState<BubbleMessage[]>([
    {
      role: "assistant",
      content: "Hi! I'm your study assistant. How can I help you today?",
      timestamp: new Date(),
    },
  ])
  const [input, setInput] = useState("")
  const [isLoading, setIsLoading] = useState(false)
  const endRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth" })
  }, [messages])

  // Auto-focus input when component mounts
  useEffect(() => {
    const timer = setTimeout(() => {
      inputRef.current?.focus()
    }, 100)
    return () => clearTimeout(timer)
  }, [])

  const handleClose = () => {
    setIsClosing(true)
    // Wait for animation to complete before navigation
    setTimeout(() => {
      router.back()
    }, 300)
  }


  const sendMessage = async () => {
    const sanitizedInput = sanitizeUserText(input)
    if (!sanitizedInput.trim() || isLoading) return
    
    const text = sanitizedInput.trim()
    const userMessage: BubbleMessage = { 
      role: "user", 
      content: text,
      timestamp: new Date()
    }
    
    setMessages((prev) => [...prev, userMessage])
    setInput("")
    setIsLoading(true)

    try {
      const useStudyData = shouldAttachStudyDataToQuestion(text)
      let studyContext = ""
      let inputForAI = text
      let allowStudyData = false

      if (useStudyData) {
        studyContext = buildStudyDataContextFromNotes(notes)
        if (studyContext) {
          inputForAI = `${studyContext}\n\nSTUDENT QUESTION:\n${text}`
          allowStudyData = true
        }
      }

      const result = await getAIResponse("chat", inputForAI, callAI, allowStudyData ? { allowStudyData: true } : undefined)
      
      const assistantMessage: BubbleMessage = {
        role: "assistant",
        content: result.response,
        timestamp: new Date(),
        fromCache: result.fromCache
      }
      
      setMessages((prev) => [...prev, assistantMessage])
      
      // Log cache status for debugging
      if (result.fromCache) {
        console.log("✅ Response from cache")
      } else {
        console.log("🆕 Fresh AI response")
      }
    } catch (err) {
      console.error("AI Error:", err)
      const fallback = "I'm having trouble connecting right now. Please try again in a moment!"
      
      setMessages((prev) => [...prev, { 
        role: "assistant", 
        content: fallback,
        timestamp: new Date(),
        fromCache: false
      }])
    } finally {
      setIsLoading(false)
    }
  }

  // Quick action suggestions
  const quickActions = [
    { icon: BarChart3, label: "Study plan", question: "Can you help me build a study plan for this week?" },
    { icon: TrendingUp, label: "Learn faster", question: "Give me tips to learn faster and retain more." },
    { icon: Calendar, label: "Time management", question: "How can I manage my study time better?" },
    { icon: Award, label: "Exam prep", question: "Give me an exam prep checklist." },
  ]

  const handleQuickAction = (question: string) => {
    setInput(question)
  }

  return (
    <motion.div
      className="space-y-4 h-[calc(100vh-6rem)] flex flex-col"
      initial={{ opacity: 1, scale: 1, y: 0 }}
      animate={isClosing ? { opacity: 0, scale: 0.95, y: 20 } : { opacity: 1, scale: 1, y: 0 }}
      transition={{ duration: 0.3, ease: "easeInOut" }}
    >
      <div className="flex items-center justify-between gap-3 shrink-0">
        <div className="flex items-center gap-3">
          <div className="h-10 w-10 rounded-full bg-green-500 text-white flex items-center justify-center">
            <Sparkles className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-2xl font-bold">Academic Assistant</h1>
            <p className="text-sm text-muted-foreground">Get help with study strategies and explanations</p>
          </div>
        </div>
        <motion.button
          onClick={handleClose}
          whileHover={{ scale: 1.1, backgroundColor: "rgb(239, 68, 68)" }}
          whileTap={{ scale: 0.95 }}
          className="p-2 rounded-lg hover:bg-red-500 transition-colors text-muted-foreground hover:text-white shrink-0"
        >
          <X className="h-5 w-5" />
        </motion.button>
      </div>

      <Card className="border flex-1 flex flex-col min-h-0">
        <CardContent className="p-0 flex flex-col h-full">
          <ScrollArea className="flex-1 p-4">
            <div className="space-y-4">
              <AnimatePresence initial={false}>
                {messages.map((m, idx) => (
                  <motion.div
                    key={idx}
                    initial={{ opacity: 0, y: 10, scale: 0.95 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, scale: 0.95 }}
                    transition={{ duration: 0.2 }}
                    className={`flex ${m.role === "user" ? "justify-end" : "justify-start"}`}
                  >
                    <div className="flex flex-col gap-1 max-w-[85%]">
                      <div
                        className={`rounded-2xl px-4 py-3 text-sm shadow-sm whitespace-pre-wrap ${
                          m.role === "user"
                            ? "bg-green-500 text-white rounded-br-sm"
                            : "bg-muted text-foreground rounded-bl-sm"
                        }`}
                      >
                        <ReactMarkdown
                          className="prose prose-sm prose-strong:font-semibold prose-em:italic dark:prose-invert max-w-none"
                          remarkPlugins={[remarkGfm, remarkMath]}
                          rehypePlugins={[rehypeKatex]}
                        >
                          {formatMathForKatex(m.content)}
                        </ReactMarkdown>
                      </div>
                      <div className={`flex items-center gap-1 px-2 ${m.role === "user" ? "justify-end" : "justify-start"}`}>
                        <span className="text-xs text-muted-foreground">
                          {m.timestamp.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                        </span>
                        {m.fromCache && m.role === "assistant" && (
                          <Badge variant="outline" className="text-[10px] h-4 px-1">
                            ⚡ Cached
                          </Badge>
                        )}
                      </div>
                    </div>
                  </motion.div>
                ))}
              </AnimatePresence>
              
              {isLoading && (
                <motion.div
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  className="flex justify-start"
                >
                  <div className="bg-muted rounded-2xl rounded-bl-sm px-4 py-3 flex items-center gap-2 text-sm">
                    <div className="flex gap-1">
                      <span className="w-2 h-2 rounded-full bg-muted-foreground animate-bounce" style={{ animationDelay: "0ms" }} />
                      <span className="w-2 h-2 rounded-full bg-muted-foreground animate-bounce" style={{ animationDelay: "150ms" }} />
                      <span className="w-2 h-2 rounded-full bg-muted-foreground animate-bounce" style={{ animationDelay: "300ms" }} />
                    </div>
                    <span className="text-muted-foreground">Analyzing...</span>
                  </div>
                </motion.div>
              )}
              
              <div ref={endRef} />
            </div>
          </ScrollArea>
          
          {/* Quick Actions */}
          {messages.length === 1 && (
            <div className="border-t p-3">
              <p className="text-xs text-muted-foreground mb-2 px-1">Quick actions:</p>
              <div className="grid grid-cols-2 gap-2">
                {quickActions.map((action, idx) => (
                  <Button
                    key={idx}
                    variant="outline"
                    size="sm"
                    onClick={() => handleQuickAction(action.question)}
                    className="justify-start h-auto py-2 text-left"
                  >
                    <action.icon className="h-4 w-4 mr-2 shrink-0" />
                    <span className="text-xs truncate">{action.label}</span>
                  </Button>
                ))}
              </div>
            </div>
          )}
          
          {/* Input Area */}
          <div className="border-t p-3 shrink-0">
            <div className="flex gap-2">
              <Input
                ref={inputRef}
                placeholder="Ask me anything about your studies..."
                value={input}
                onChange={(e) => setInput(sanitizeUserText(e.target.value))}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault()
                    sendMessage()
                  }
                }}
                disabled={isLoading}
                className="flex-1 focus-visible:ring-2 focus-visible:ring-green-500/50 focus-visible:border-green-500 transition-all"
              />
              <Button 
                onClick={sendMessage} 
                disabled={isLoading || !input.trim()}
                size="icon"
                className="bg-green-500 hover:bg-green-600 text-white shrink-0"
              >
                {isLoading ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Sparkles className="h-4 w-4" />
                )}
              </Button>
            </div>
          </div>
        </CardContent>
      </Card>
    </motion.div>
  )
}
