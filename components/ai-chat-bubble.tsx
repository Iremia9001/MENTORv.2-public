"use client"

import { Maximize2, PanelRight, X, Send, Lightbulb, Copy, CheckCheck, FilePlus, Loader2 } from "lucide-react"
import { useState, useEffect, useRef } from "react"
import { useTheme } from "next-themes"
import { Button } from "@/components/ui/button"
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip"
import { Input } from "@/components/ui/input"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { ScrollArea } from "@/components/ui/scroll-area"
import Link from "next/link"
import { cn } from "@/lib/utils"
import { usePathname } from "next/navigation"
import Image from "next/image"
import ReactMarkdown from "react-markdown"
import remarkGfm from "remark-gfm"
import remarkMath from "remark-math"
import rehypeKatex from "rehype-katex"
import "katex/dist/katex.min.css"
import { useQuizContext } from "@/contexts/quiz-context"
import { useNotes } from "@/contexts/notes-context"
import { useVerificationStatus } from "@/hooks/use-verification-status"
import { useToast } from "@/hooks/use-toast"
import { callAI } from "@/lib/ai-client"
import { formatMathForKatex } from "@/lib/math-format"
import { buildStudyDataContextFromNotes, shouldAttachStudyDataToQuestion } from "@/lib/study-insights"
import { isSafeUrl } from "@/lib/text-security"

export function AIChatBubble() {
  const TypingDots = () => (
    <div className="flex items-center gap-1 text-muted-foreground">
      <span className="w-1.5 h-1.5 rounded-full bg-muted-foreground animate-bounce typing-dot-delay-0" />
      <span className="w-1.5 h-1.5 rounded-full bg-muted-foreground animate-bounce typing-dot-delay-120" />
      <span className="w-1.5 h-1.5 rounded-full bg-muted-foreground animate-bounce typing-dot-delay-240" />
    </div>
  )
  const pathname = usePathname()
  const { theme } = useTheme()
  const { isQuizActive } = useQuizContext()
  const { notes } = useNotes()
  const { isVerified } = useVerificationStatus()
  const { toast } = useToast()
  const [isOpen, setIsOpen] = useState(false)
  const [position, setPosition] = useState<"bubble" | "sidebar">("bubble")
  const [message, setMessage] = useState("")
  const [isMobile, setIsMobile] = useState(false)
  const [mounted, setMounted] = useState(false)
  const [isDark, setIsDark] = useState(false)
  const [messageCount, setMessageCount] = useState(0)
  const [isSending, setIsSending] = useState(false)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const MAX_INPUT_CHARS = 2000
  const bubbleEndRef = useRef<HTMLDivElement>(null)
  const sidebarEndRef = useRef<HTMLDivElement>(null)
  const bubbleInputRef = useRef<HTMLInputElement>(null)
  const sidebarInputRef = useRef<HTMLInputElement>(null)

  const [messages, setMessages] = useState([
    { role: "assistant", content: "Hi! I'm PanAI, your AI study assistant. How can I help you today?" },
  ])
  const [copiedIndex, setCopiedIndex] = useState<number | null>(null)
  const [isExporting, setIsExporting] = useState<number | null>(null)

  // Load message count from localStorage (shared with main chat page)
  useEffect(() => {
    if (typeof window !== "undefined") {
      const savedCount = localStorage.getItem("chatMessageCount")
      const savedDate = localStorage.getItem("chatMessageDate")
      const today = new Date().toDateString()

      if (savedDate === today && savedCount) {
        setMessageCount(Number.parseInt(savedCount, 10))
      } else {
        setMessageCount(0)
        localStorage.setItem("chatMessageDate", today)
      }
    }
  }, [])

  // Maximum messages for unverified users: 10 per day (shared with main chat page)
  const MAX_MESSAGES_UNVERIFIED = 10

  // Mobile detection
  useEffect(() => {
    const checkMobile = () => {
      setIsMobile(window.innerWidth < 768)
    }
    checkMobile()
    window.addEventListener("resize", checkMobile)
    return () => window.removeEventListener("resize", checkMobile)
  }, [])

  // Theme detection - watches DOM class changes for real-time updates
  useEffect(() => {
    setMounted(true)

    const updateTheme = () => {
      // Check if dark class is present on document element (most reliable source of truth)
      const hasDarkClass = document.documentElement.classList.contains("dark")
      setIsDark(hasDarkClass)
    }

    // Initial check
    updateTheme()

    // Watch for theme changes via DOM class changes (catches all theme changes)
    const observer = new MutationObserver(() => {
      updateTheme()
    })

    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["class"],
    })

    // Also listen to system preference changes when theme is "system"
    const mediaQuery = window.matchMedia("(prefers-color-scheme: dark)")
    const handleSystemThemeChange = () => {
      // Small delay to let DOM update first
      setTimeout(updateTheme, 0)
    }
    mediaQuery.addEventListener("change", handleSystemThemeChange)

    return () => {
      observer.disconnect()
      mediaQuery.removeEventListener("change", handleSystemThemeChange)
    }
  }, [theme])

  // Also update immediately when theme prop changes (backup to MutationObserver)
  useEffect(() => {
    if (!mounted) return

    const updateTheme = () => {
      const hasDarkClass = document.documentElement.classList.contains("dark")
      setIsDark(hasDarkClass)
    }

    // Small delay to ensure DOM has updated
    const timeoutId = setTimeout(updateTheme, 10)

    return () => clearTimeout(timeoutId)
  }, [theme, mounted])

  // Auto-scroll to bottom when messages change in bubble view
  useEffect(() => {
    if (position === "bubble" && bubbleEndRef.current) {
      bubbleEndRef.current.scrollIntoView({ behavior: "smooth" })
    }
  }, [messages, position])

  // Auto-scroll to bottom when messages change in sidebar view
  useEffect(() => {
    if (position === "sidebar" && sidebarEndRef.current) {
      sidebarEndRef.current.scrollIntoView({ behavior: "smooth" })
    }
  }, [messages, position])

  // Auto-focus input when opening or switching between bubble/sidebar
  useEffect(() => {
    if (isOpen) {
      const timer = setTimeout(() => {
        if (position === "bubble" && bubbleInputRef.current) {
          bubbleInputRef.current?.focus()
        } else if (position === "sidebar" && sidebarInputRef.current) {
          sidebarInputRef.current?.focus()
        }
      }, 50)
      return () => clearTimeout(timer)
    }
  }, [isOpen, position])

  const handleSend = async () => {
    if (!message.trim() || isSending) return
    setErrorMessage(null)

    // Check message limit for unverified users
    if (isVerified === false) {
      if (messageCount >= MAX_MESSAGES_UNVERIFIED) {
        toast({
          title: "Message Limit Reached",
          description: `You have reached the daily limit of ${MAX_MESSAGES_UNVERIFIED} messages. Please verify your account for unlimited access.`,
          variant: "destructive",
        })
        return
      }
    }

    const userMessage = message.trim()
    setMessages([...messages, { role: "user", content: userMessage }])
    setMessage("")

    // Increment message count for unverified users
    if (isVerified === false) {
      const newCount = messageCount + 1
      setMessageCount(newCount)
      if (typeof window !== "undefined") {
        localStorage.setItem("chatMessageCount", newCount.toString())
      }

      // Show warning if approaching limit
      if (newCount >= MAX_MESSAGES_UNVERIFIED - 2) {
        toast({
          title: "Message Limit Warning",
          description: `You have ${MAX_MESSAGES_UNVERIFIED - newCount} message(s) remaining today. Verify your account for unlimited access.`,
          variant: "default",
        })
      }
    }

    setIsSending(true)

    try {
      const useStudyData = shouldAttachStudyDataToQuestion(userMessage)
      let aiInput = userMessage
      let allowStudyData = false

      if (useStudyData) {
        const studyContext = buildStudyDataContextFromNotes(notes)
        if (studyContext) {
          aiInput = `${studyContext}\n\nSTUDENT QUESTION:\n${userMessage}`
          allowStudyData = true
        }
      }

      const reply = await callAI("chat", aiInput, allowStudyData ? { allowStudyData: true } : undefined)
      setMessages((prev) => [...prev, { role: "assistant", content: reply }])
    } catch (error) {
      const fallback = error instanceof Error ? error.message : "I couldn't reach the AI right now."
      setErrorMessage(fallback)
      setMessages((prev) => [
        ...prev,
        {
          role: "assistant",
          content: "I'm having trouble responding right now. Please try again in a moment.",
        },
      ])
    } finally {
      setIsSending(false)
    }
  }

  const handleCopyMessage = async (content: string, index: number) => {
    try {
      // Convert markdown to HTML line-by-line for proper heading & list support
      const lines = content.split('\n')
      const htmlParts: string[] = []
      for (const line of lines) {
        let processed = line
        // Headings
        if (/^### (.+)/.test(processed)) {
          processed = processed.replace(/^### (.+)/, '<h3>$1</h3>')
          htmlParts.push(processed)
          continue
        }
        if (/^## (.+)/.test(processed)) {
          processed = processed.replace(/^## (.+)/, '<h2>$1</h2>')
          htmlParts.push(processed)
          continue
        }
        if (/^# (.+)/.test(processed)) {
          processed = processed.replace(/^# (.+)/, '<h1>$1</h1>')
          htmlParts.push(processed)
          continue
        }
        // Inline formatting
        processed = processed
          .replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>')
          .replace(/\*(.*?)\*/g, '<em>$1</em>')
          .replace(/`([^`]+)`/g, '<code>$1</code>')
        if (processed.trim() === '') {
          continue
        } else {
          htmlParts.push(`<p>${processed}</p>`)
        }
      }

      const wrappedHtml = htmlParts.join('')

      const blobHtml = new Blob([wrappedHtml], { type: 'text/html' })
      const blobText = new Blob([content], { type: 'text/plain' })

      const data = [new ClipboardItem({
        'text/html': blobHtml,
        'text/plain': blobText
      })]

      await navigator.clipboard.write(data)
      setCopiedIndex(index)
      setTimeout(() => setCopiedIndex(null), 2000)
    } catch (err) {
      console.error('Failed to copy text', err)
      // Fallback
      navigator.clipboard.writeText(content)
      setCopiedIndex(index)
      setTimeout(() => setCopiedIndex(null), 2000)
    }
  }

  const handleExportNote = async (content: string, index: number) => {
    if (isVerified === false) {
      toast({
        title: "Account Not Verified",
        description: "Verify your account to export chat messages to notes.",
        variant: "destructive"
      })
      return
    }

    setIsExporting(index)
    try {
      // Basic JSON structure for TipTap
      const paragraphs = content.split('\n').filter(p => p.trim()).map(text => ({
        type: "paragraph",
        content: [{ type: "text", text }]
      }))

      const noteContent = JSON.stringify({
        type: "doc",
        content: paragraphs
      })

      const payload = {
        title: "Chat Export", // Note creation page logic handles auto-incrementing like Chat Export (2) if duplicate exists inside same folder
        content: noteContent,
        category: "Personal",
        categories: ["Personal"],
        type: "created",
        isAutoExport: true,
      }

      const response = await fetch("/api/notes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      })

      if (!response.ok) {
        throw new Error("Failed to create note")
      }

      toast({
        title: "Note Created",
        description: "Message successfully exported to a new note.",
      })
    } catch (error) {
      console.error("Export error:", error)
      toast({
        title: "Export Failed",
        description: "Failed to export message to note. Please try again.",
        variant: "destructive"
      })
    } finally {
      setIsExporting(null)
    }
  }

  // -----------------------------------------
  // THEME-BASED ICON LOGIC
  // -----------------------------------------
  const bubbleIconSrc = isDark
    ? "/graduation-cap.png"          // Dark Mode: bubble button = graduation-cap
    : "/panai-logo-white.png"        // Light Mode: bubble button = panai-logo-white

  const headerIconSrc = isDark
    ? "/panai-logo-white.png"        // Dark Mode: chat header = panai-logo-white
    : "/graduation-cap.png"          // Light Mode: chat header = graduation-cap
  // -----------------------------------------

  if (pathname === "/chat" || isQuizActive) return null

  return (
    <>
      {/* Floating Bubble Button */}
      {!isOpen && (
        <div className="fixed bottom-4 right-4 md:bottom-6 md:right-6 z-50">
          <Button
            size="icon"
            className="h-12 w-12 md:h-14 md:w-14 rounded-full shadow-lg hover:shadow-xl transition-all duration-300 bg-accent hover:bg-accent/90 text-accent-foreground group relative overflow-hidden"
            onClick={() => setIsOpen(true)}
            title="Open PanAI"
          >
            <span className="absolute inset-0 rounded-full bg-accent animate-ping opacity-20" />

            <Image
              src={bubbleIconSrc}
              alt="PanAI Icon"
              width={36}
              height={36}
              className="h-9 w-9 md:h-10 md:w-10 transition-transform duration-300 group-hover:scale-110"
            />

            <Lightbulb className="absolute -top-0.5 -right-0.5 md:-top-1 md:-right-1 h-3 w-3 md:h-4 md:w-4 text-orange-500 fill-orange-500" />
          </Button>
        </div>
      )}

      {/* Bubble Chat Window */}
      {isOpen && position === "bubble" && (
        <Card className="fixed bottom-4 right-4 md:bottom-6 md:right-6 z-50 w-[90vw] sm:w-[380px] shadow-2xl">
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-3 border-b">
            <CardTitle className="text-base font-semibold flex items-center gap-2">
              <Image src={headerIconSrc} alt="PanAI" width={32} height={32} className="h-8 w-8" />
              PanAI
            </CardTitle>

            <div className="flex items-center gap-1">
              <TooltipProvider delayDuration={400}>
                {!isMobile && (
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-8 w-8"
                        onClick={() => setPosition("sidebar")}
                      >
                        <PanelRight className="h-4 w-4" />
                      </Button>
                    </TooltipTrigger>
                    <TooltipContent side="bottom">Sidebar View</TooltipContent>
                  </Tooltip>
                )}

                <Tooltip>
                  <TooltipTrigger asChild>
                    <Button variant="ghost" size="icon" className="h-8 w-8" asChild>
                      <Link href="/chat">
                        <Maximize2 className="h-4 w-4" />
                      </Link>
                    </Button>
                  </TooltipTrigger>
                  <TooltipContent side="bottom">Full Chat Page</TooltipContent>
                </Tooltip>

                <Tooltip>
                  <TooltipTrigger asChild>
                    <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => setIsOpen(false)}>
                      <X className="h-4 w-4" />
                    </Button>
                  </TooltipTrigger>
                  <TooltipContent side="bottom">Close Assistant</TooltipContent>
                </Tooltip>
              </TooltipProvider>
            </div>
          </CardHeader>

          <CardContent className="p-0">
            <ScrollArea className="h-[50vh] sm:h-[400px] p-4">
              <div className="space-y-4">
                {messages.map((msg, idx) => (
                  <div
                    key={idx}
                    className="flex flex-col w-full group"
                  >
                    <div
                      className={cn(
                        "rounded-lg px-4 pt-2 pb-8 max-w-[80%] break-words shadow-sm relative leading-relaxed overflow-visible",
                        msg.role === "user"
                          ? "bg-primary text-primary-foreground ml-auto mr-1"
                          : "bg-muted mr-auto ml-1",
                      )}
                    >
                      <div className="text-sm">
                        <ReactMarkdown
                          className="prose prose-sm prose-strong:font-semibold prose-em:italic dark:prose-invert max-w-none overflow-x-hidden"
                          remarkPlugins={[remarkGfm, remarkMath]}
                          rehypePlugins={[rehypeKatex]}
                          components={{
                            a({ children, href }) {
                              const safeHref = typeof href === "string" && isSafeUrl(href, { allowMailto: true })
                                ? href
                                : null
                              if (!safeHref) {
                                return <span className="text-muted-foreground">{children}</span>
                              }
                              return (
                                <a
                                  href={safeHref}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className={cn(
                                    "underline font-medium transition-colors",
                                    (msg as any).role === "user"
                                      ? "text-blue-100 hover:text-white"
                                      : "text-blue-600 dark:text-blue-400 hover:text-blue-800 dark:hover:text-blue-300"
                                  )}
                                >
                                  {children}
                                </a>
                              )
                            },
                          }}
                        >
                          {formatMathForKatex(msg.content)}
                        </ReactMarkdown>
                      </div>

                      <Button
                        variant="ghost"
                        size="icon"
                        className={cn(
                          "h-7 w-7 rounded-full absolute bottom-1.5 transition-opacity opacity-0 group-hover:opacity-100",
                          msg.role === "user"
                            ? "right-1.5 hover:bg-white/20 text-primary-foreground/70 hover:text-primary-foreground"
                            : "left-1.5 hover:bg-black/5 dark:hover:bg-white/10 text-muted-foreground hover:text-foreground"
                        )}
                        onClick={() => handleCopyMessage(msg.content, idx)}
                        title="Copy message"
                      >
                        {copiedIndex === idx ? <CheckCheck className="h-3.5 w-3.5 text-green-500" /> : <Copy className="h-3.5 w-3.5" />}
                      </Button>
                    </div>
                  </div>
                ))}
                {isSending && (
                  <div className="flex justify-start">
                    <div className="rounded-lg px-4 py-2 bg-muted inline-flex items-center">
                      <TypingDots />
                    </div>
                  </div>
                )}
                <div ref={bubbleEndRef} className="h-4" />
              </div>
            </ScrollArea>

            <div className="p-4 border-t">
              {isVerified === false && (
                <div className="text-xs text-muted-foreground mb-2">
                  {messageCount < MAX_MESSAGES_UNVERIFIED
                    ? `${MAX_MESSAGES_UNVERIFIED - messageCount} message(s) remaining today`
                    : "Daily limit reached. Verify your account for unlimited access."
                  }
                </div>
              )}
              <div className="flex gap-2">
                <Input
                  ref={bubbleInputRef}
                  placeholder="Ask me anything..."
                  value={message}
                  onChange={(e) => setMessage(e.target.value.slice(0, MAX_INPUT_CHARS))}
                  maxLength={MAX_INPUT_CHARS}
                  onKeyDown={(e) => e.key === "Enter" && handleSend()}
                  disabled={(isVerified === false && messageCount >= MAX_MESSAGES_UNVERIFIED) || isSending}
                  className="focus-visible:ring-2 focus-visible:ring-primary/50 focus-visible:border-primary transition-all"
                />
                <Button
                  size="icon"
                  onClick={handleSend}
                  disabled={(isVerified === false && messageCount >= MAX_MESSAGES_UNVERIFIED) || isSending}
                >
                  <Send className="h-4 w-4" />
                </Button>
              </div>
              {errorMessage && (
                <p className="text-xs text-destructive mt-2">{errorMessage}</p>
              )}
            </div>
          </CardContent>
        </Card>
      )}

      {/* Sidebar Chat Window */}
      {isOpen && position === "sidebar" && !isMobile && (
        <div className="fixed top-0 right-0 bottom-0 z-50 w-[400px] bg-background border-l shadow-2xl flex flex-col h-screen overflow-hidden">
          <div className="flex flex-col h-full min-h-0">
            <div className="flex items-center justify-between p-4 border-b">
              <h2 className="text-lg font-semibold flex items-center gap-2">
                <Image src={headerIconSrc} alt="PanAI" width={36} height={36} className="h-9 w-9" />
                PanAI Assistant
              </h2>

              <div className="flex items-center gap-1">
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-8 w-8"
                  onClick={() => setPosition("bubble")}
                  title="Minimize to Bubble"
                >
                  <PanelRight className="h-4 w-4" />
                </Button>

                <Button variant="ghost" size="icon" className="h-8 w-8" asChild title="Full Chat Page">
                  <Link href="/chat">
                    <Maximize2 className="h-4 w-4" />
                  </Link>
                </Button>

                <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => setIsOpen(false)} title="Close Assistant">
                  <X className="h-4 w-4" />
                </Button>
              </div>
            </div>

            <div className="flex-1 min-h-0">
              <ScrollArea className="h-full w-full">
                <div className="p-4">
                  <div className="space-y-4">
                    {messages.map((msg, idx) => (
                      <div
                        key={idx}
                        className="flex flex-col w-full group"
                      >
                        <div
                          className={cn(
                            "rounded-lg px-4 pt-2 pb-8 max-w-[80%] break-words shadow-sm relative leading-relaxed overflow-visible",
                            msg.role === "user"
                              ? "bg-primary text-primary-foreground ml-auto mr-1"
                              : "bg-muted mr-auto ml-1",
                          )}
                        >
                          <div className="text-sm">
                            <ReactMarkdown
                              className="prose prose-sm prose-strong:font-semibold prose-em:italic dark:prose-invert max-w-none overflow-x-hidden"
                              remarkPlugins={[remarkGfm, remarkMath]}
                              rehypePlugins={[rehypeKatex]}
                              components={{
                                a({ children, href }) {
                                  const safeHref = typeof href === "string" && isSafeUrl(href, { allowMailto: true })
                                    ? href
                                    : null
                                  if (!safeHref) {
                                    return <span className="text-muted-foreground">{children}</span>
                                  }
                                  return (
                                    <a
                                      href={safeHref}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className={cn(
                                        "underline font-medium transition-colors",
                                        (msg as any).role === "user"
                                          ? "text-blue-100 hover:text-white"
                                          : "text-blue-600 dark:text-blue-400 hover:text-blue-800 dark:hover:text-blue-300"
                                      )}
                                    >
                                      {children}
                                    </a>
                                  )
                                },
                              }}
                            >
                              {formatMathForKatex(msg.content)}
                            </ReactMarkdown>
                          </div>

                          <Button
                            variant="ghost"
                            size="icon"
                            className={cn(
                              "h-7 w-7 rounded-full absolute bottom-1.5 transition-opacity opacity-0 group-hover:opacity-100",
                              msg.role === "user"
                                ? "right-1.5 hover:bg-white/20 text-primary-foreground/70 hover:text-primary-foreground"
                                : "left-1.5 hover:bg-black/5 dark:hover:bg-white/10 text-muted-foreground hover:text-foreground"
                            )}
                            onClick={() => handleCopyMessage(msg.content, idx)}
                            title="Copy message"
                          >
                            {copiedIndex === idx ? <CheckCheck className="h-3.5 w-3.5 text-green-500" /> : <Copy className="h-3.5 w-3.5" />}
                          </Button>
                        </div>
                      </div>
                    ))}
                    {isSending && (
                      <div className="flex justify-start">
                        <div className="rounded-lg px-4 py-2 bg-muted inline-flex items-center">
                          <TypingDots />
                        </div>
                      </div>
                    )}
                    <div ref={sidebarEndRef} className="h-24" />
                  </div>
                </div>
              </ScrollArea>
            </div>

            <div className="p-4 border-t">
              {isVerified === false && (
                <div className="text-xs text-muted-foreground mb-2">
                  {messageCount < MAX_MESSAGES_UNVERIFIED
                    ? `${MAX_MESSAGES_UNVERIFIED - messageCount} message(s) remaining today`
                    : "Daily limit reached. Verify your account for unlimited access."
                  }
                </div>
              )}
              <div className="flex gap-2">
                <Input
                  ref={sidebarInputRef}
                  placeholder="Ask me anything..."
                  value={message}
                  onChange={(e) => setMessage(e.target.value.slice(0, MAX_INPUT_CHARS))}
                  maxLength={MAX_INPUT_CHARS}
                  onKeyDown={(e) => e.key === "Enter" && handleSend()}
                  disabled={(isVerified === false && messageCount >= MAX_MESSAGES_UNVERIFIED) || isSending}
                  className="focus-visible:ring-2 focus-visible:ring-primary/50 focus-visible:border-primary transition-all"
                />
                <Button
                  size="icon"
                  onClick={handleSend}
                  disabled={(isVerified === false && messageCount >= MAX_MESSAGES_UNVERIFIED) || isSending}
                >
                  <Send className="h-4 w-4" />
                </Button>
              </div>
              {errorMessage && (
                <p className="text-xs text-destructive mt-2">{errorMessage}</p>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  )
}
