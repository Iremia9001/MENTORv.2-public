"use client"

import { Card, CardContent } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Textarea } from "@/components/ui/textarea"
import { Send, Sparkles, Loader2, FileText, Pencil, X, Star, MessageSquare, Trash2, MoreVertical, Copy, CheckCheck, FilePlus } from "lucide-react"
import { useState, useRef, useEffect, Suspense, useMemo, useCallback } from "react"
import { useSearchParams } from "next/navigation"
import { motion, AnimatePresence } from "framer-motion"
import { Avatar, AvatarFallback } from "@/components/ui/avatar"
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { ScrollArea } from "@/components/ui/scroll-area"
import { Badge } from "@/components/ui/badge"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import Image from "next/image"
import ReactMarkdown from "react-markdown"
import remarkGfm from "remark-gfm"
import remarkMath from "remark-math"
import rehypeKatex from "rehype-katex"
import "katex/dist/katex.min.css"
import { formatDate, extractPlainTextFromContent } from "@/lib/utils"
import { useTheme } from "next-themes"
import { cn } from "@/lib/utils"
import type { Message, ChatSession } from "@/types/chat"
import { useNotes } from "@/contexts/notes-context"
import { useVerificationStatus } from "@/hooks/use-verification-status"
import { useToast } from "@/hooks/use-toast"
import { useSession } from "next-auth/react"
import { callAI, callAIChatWithNoteDetection } from "@/lib/ai-client"
import { formatMathForKatex } from "@/lib/math-format"
import { sanitizeSearchQuery, sanitizeUserText, isSafeUrl } from "@/lib/text-security"

// Generate topic-specific suggested questions using AI based on note content and category
async function generateTopicSpecificQuestions(
  noteTopics: string[],
  noteContents: string[],
  modelId?: string,
): Promise<string[]> {
  try {
    const topicsStr = noteTopics.join(", ")
    const contentsPreview = noteContents.slice(0, 2).join("\n\n").substring(0, 500)

    const prompt = `Based on these study topics: ${topicsStr}
    
And this note content: ${contentsPreview}

Generate exactly 4 specific, relevant study questions that would help a student understand this material better. 
Format the response as a simple list with one question per line (just the questions, no numbering or bullet points).`

    const response = await callAI("chat", prompt, { modelId })

    // Parse the response into individual questions
    const questions = response
      .split('\n')
      .map((q: string) => q.trim())
      .filter((q: string) => q.length > 5 && q.length < 200)
      .slice(0, 4)

    // If we got some questions, return them
    if (questions.length > 0) {
      return questions
    }

    // Fallback if parsing fails
    return [
      "What are the key concepts in this material?",
      "How can I apply this knowledge?",
      "What are the main takeaways?",
      "Can you explain this in simpler terms?",
    ]
  } catch (error) {
    console.error("Error generating questions with AI:", error)
    // Fallback questions if AI fails
    return [
      "What are the key concepts in this material?",
      "How can I apply this knowledge?",
      "What are the main takeaways?",
      "Can you explain this in simpler terms?",
    ]
  }
}

// Extract user message without reference notes section
function extractUserMessage(content: string): string {
  const referenceIndex = content.indexOf("\n\n[Reference Notes]")
  if (referenceIndex > -1) {
    return content.substring(0, referenceIndex).trim()
  }
  return content
}

function ChatPageContent() {
  const TypingDots = () => (
    <div className="flex items-center gap-1 text-muted-foreground">
      <span className="w-1.5 h-1.5 rounded-full bg-muted-foreground animate-bounce" style={{ animationDelay: "0ms" }} />
      <span className="w-1.5 h-1.5 rounded-full bg-muted-foreground animate-bounce" style={{ animationDelay: "120ms" }} />
      <span className="w-1.5 h-1.5 rounded-full bg-muted-foreground animate-bounce" style={{ animationDelay: "240ms" }} />
    </div>
  )
  const searchParams = useSearchParams()
  const { theme } = useTheme()
  const { notes, refreshNotes } = useNotes()
  const { isVerified } = useVerificationStatus()
  const { toast } = useToast()
  const { data: session } = useSession()
  const [mounted, setMounted] = useState(false)
  const [isDark, setIsDark] = useState(false)
  const [messageCount, setMessageCount] = useState(0)
  const [availableModels, setAvailableModels] = useState<string[]>([])
  const [selectedModel, setSelectedModel] = useState("auto")
  const [isDualMode, setIsDualMode] = useState(false)
  const [isLoadingModels, setIsLoadingModels] = useState(false)

  // Renaming state
  const [editingChatId, setEditingChatId] = useState<string | null>(null)
  const [editingTitle, setEditingTitle] = useState("")
  const renameMountTimeRef = useRef<number>(0)

  // Load message count from localStorage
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

  useEffect(() => {
    let isActive = true

    const loadModels = async () => {
      setIsLoadingModels(true)
      try {
        const response = await fetch("/api/ai/models")
        if (!response.ok) {
          throw new Error("Failed to load models")
        }
        const data = (await response.json()) as { models?: string[] }
        const models = (data.models || []).filter(Boolean).sort()
        if (isActive) {
          setAvailableModels(models)
          setSelectedModel((prev) =>
            prev !== "auto" && !models.includes(prev) ? "auto" : prev,
          )
        }
      } catch (error) {
        console.error("Failed to load Groq models:", error)
        if (isActive) {
          setAvailableModels([])
          setSelectedModel("auto")
          toast({
            title: "Model list unavailable",
            description: "Using Auto selection for now.",
          })
        }
      } finally {
        if (isActive) {
          setIsLoadingModels(false)
        }
      }
    }

    loadModels()
    return () => {
      isActive = false
    }
  }, [toast])

  // Maximum messages for unverified users: 10 per day
  const MAX_MESSAGES_UNVERIFIED = 10
  const [chatSessions, setChatSessions] = useState<ChatSession[]>([])
  const [isLoadingSessions, setIsLoadingSessions] = useState(true)
  const [currentChatId, setCurrentChatId] = useState<string | null>(null)
  const [input, setInput] = useState("")
  const [isLoading, setIsLoading] = useState(false)
  const [isCreatingChat, setIsCreatingChat] = useState(false)
  const messagesContainerRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLTextAreaElement>(null)
  const MAX_INPUT_CHARS = 2000

  // Dynamic greeting messages (similar to ChatGPT)
  const greetingMessages = [
    "What's on the agenda today?",
    "What can I help you learn?",
    "Ready to study?",
    "Let's dive into your studies!",
    "What would you like to explore?",
    "How can I assist your learning?",
    "What topic interests you?",
    "Let's make learning fun!",
    "What's your next challenge?",
    "Ready to master something new?",
  ]
  const [currentGreeting, setCurrentGreeting] = useState("")

  // Set random greeting on mount
  useEffect(() => {
    if (greetingMessages.length > 0) {
      const randomIndex = Math.floor(Math.random() * greetingMessages.length)
      setCurrentGreeting(greetingMessages[randomIndex])
    }
  }, [])

  // Auto-focus input when component mounts or chat changes
  useEffect(() => {
    const timer = setTimeout(() => {
      inputRef.current?.focus()
    }, 50)
    return () => clearTimeout(timer)
  }, [currentChatId])

  // Load chat sessions from database
  useEffect(() => {
    const loadChatSessions = async () => {
      try {
        const response = await fetch("/api/chat-sessions")
        if (response.ok) {
          const data = await response.json()
          const sessions = data.chatSessions.map((session: any) => ({
            ...session,
            createdAt: new Date(session.createdAt),
          }))

          if (sessions.length > 0) {
            setChatSessions(sessions)
            setCurrentChatId(sessions[0].id)
          } else {
            // Create initial session if none exist
            const newSession = {
              title: "New Chat",
              messages: [
                {
                  role: "assistant" as const,
                  content: "Hello! I'm PanAI, your AI study assistant. I can help you understand concepts, prepare for interviews, and answer questions about your notes. How can I help you today?",
                },
              ],
            }

            const createResponse = await fetch("/api/chat-sessions", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify(newSession),
            })

            if (createResponse.ok) {
              const { chatSession } = await createResponse.json()
              const session = {
                ...chatSession,
                createdAt: new Date(chatSession.createdAt),
              }
              setChatSessions([session])
              setCurrentChatId(session.id)
            }
          }
        }
      } catch (error) {
        console.error("Error loading chat sessions:", error)
      } finally {
        setIsLoadingSessions(false)
      }
    }

    loadChatSessions()
  }, [])

  const [notesPopoverOpen, setNotesPopoverOpen] = useState(false)
  const [selectedNotes, setSelectedNotes] = useState<number[]>([])
  // PanAI create documentation note flow (main chat page only) – inline in chat, ChatGPT-style
  const [pendingNoteRequest, setPendingNoteRequest] = useState<string | null>(null)
  const [isCreatingNote, setIsCreatingNote] = useState(false)
  const [copiedIndex, setCopiedIndex] = useState<number | null>(null)
  const [isExporting, setIsExporting] = useState<number | null>(null)

  // Handle note selection from dashboard
  useEffect(() => {
    const noteId = searchParams.get("noteId")
    if (noteId) {
      const noteIdNum = parseInt(noteId, 10)
      if (!isNaN(noteIdNum)) {
        setSelectedNotes((prev) => {
          if (!prev.includes(noteIdNum)) {
            return [...prev, noteIdNum]
          }
          return prev
        })
      }
    }
  }, [searchParams])

  const currentChat = chatSessions.find((chat) => chat.id === currentChatId)
  const messages = currentChat?.messages || []
  const [isInitialLoad, setIsInitialLoad] = useState(true)
  const [shouldScroll, setShouldScroll] = useState(false)
  const prevMessageCountRef = useRef(messages.length)

  // Theme detection
  useEffect(() => {
    setMounted(true)
    const updateTheme = () => {
      const hasDarkClass = document.documentElement.classList.contains("dark")
      setIsDark(hasDarkClass)
    }
    updateTheme()

    const observer = new MutationObserver(() => {
      updateTheme()
    })
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["class"],
    })

    const mediaQuery = window.matchMedia("(prefers-color-scheme: dark)")
    const handleSystemThemeChange = () => {
      setTimeout(updateTheme, 0)
    }
    mediaQuery.addEventListener("change", handleSystemThemeChange)

    return () => {
      observer.disconnect()
      mediaQuery.removeEventListener("change", handleSystemThemeChange)
    }
  }, [theme])

  useEffect(() => {
    if (!mounted) return
    const updateTheme = () => {
      const hasDarkClass = document.documentElement.classList.contains("dark")
      setIsDark(hasDarkClass)
    }
    const timeoutId = setTimeout(updateTheme, 10)
    return () => clearTimeout(timeoutId)
  }, [theme, mounted])

  useEffect(() => {
    if (typeof document === "undefined") return
    document.body.classList.add("no-page-scroll")
    return () => {
      document.body.classList.remove("no-page-scroll")
    }
  }, [])

  // Only scroll when new messages are added, not on initial load or chat switch
  useEffect(() => {
    if (isInitialLoad) {
      setIsInitialLoad(false)
      prevMessageCountRef.current = messages.length
      return
    }

    // Only scroll the chat container, not the whole page
    const messageCountIncreased = messages.length > prevMessageCountRef.current
    if ((shouldScroll || messageCountIncreased) && messagesContainerRef.current) {
      const el = messagesContainerRef.current
      el.scrollTo({ top: el.scrollHeight, behavior: "smooth" })
      setShouldScroll(false)
    }

    prevMessageCountRef.current = messages.length
  }, [messages, isInitialLoad, shouldScroll])

  const handleSend = async () => {
    const sanitizedInput = sanitizeUserText(input)
    if (!sanitizedInput.trim() || isLoading || !currentChatId) return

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

    const userMessage = sanitizedInput.trim()
    setInput("")

    // Build context from selected notes (archived/deleted notes allowed with warning)
    const selectedNotesData = (notes || []).filter((note) =>
      selectedNotes.includes(note.id)
    )
    const notesContext = selectedNotesData.length > 0
      ? `\n\n[Reference Notes]\n${selectedNotesData.map((n) => `Title: ${n.title}\nContent:\n${extractPlainTextFromContent(n.content)}`).join("\n\n---\n\n")}`
      : ""

    // Add user message with referenced note IDs
    const userMessageObj = {
      role: "user" as const,
      content: userMessage + notesContext,
      referencedNoteIds: selectedNotes.length > 0 ? selectedNotes : undefined
    }
    const updatedMessagesWithUser = [...(currentChat?.messages || []), userMessageObj]

    setChatSessions((prev) =>
      prev.map((chat) =>
        chat.id === currentChatId
          ? { ...chat, messages: updatedMessagesWithUser }
          : chat,
      ),
    )
    setShouldScroll(true)

    // Save user message to database immediately
    if (currentChatId) {
      fetch(`/api/chat-sessions/${currentChatId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          messages: updatedMessagesWithUser,
        }),
      }).catch((err) => console.error("Failed to save user message:", err))
    }

    setIsLoading(true)

    try {
      const modelOverride = selectedModel === "auto" ? undefined : selectedModel
      const messagesForApi = updatedMessagesWithUser.map((m) => ({ role: m.role, content: m.content }))
      const chatResult = await callAIChatWithNoteDetection(messagesForApi, {
        modelId: modelOverride,
        dualMode: isDualMode
      })
      const reply = chatResult.isDual && chatResult.replies ? chatResult.replies[0] : (chatResult.reply || "")

      if (chatResult.noteCreationDetected && chatResult.userRequest) {
        setPendingNoteRequest(chatResult.userRequest)
      }

      // Generate intelligent chat title from first user message
      let newTitle = currentChat?.title || "New Chat"
      if (currentChat?.messages.length === 1 && currentChat?.title === "New Chat") {
        // This is the first user message and title wasn't manually renamed, generate a meaningful title
        const words = userMessage.split(' ').filter(w => w.length > 3) // Filter out short words
        if (words.length > 0) {
          // Capitalize first letter of each significant word and take first 3-4 words
          newTitle = words
            .slice(0, Math.min(4, words.length))
            .map(word => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase())
            .join(' ')

          // If title is too long, truncate it
          if (newTitle.length > 40) {
            newTitle = newTitle.slice(0, 37) + "..."
          }
        } else {
          // Fallback to truncated message
          newTitle = userMessage.slice(0, 30).trim() + (userMessage.length > 30 ? "..." : "")
        }
      }

      const assistantMessage: Message = {
        role: "assistant" as const,
        content: reply,
        dualContents: chatResult.isDual ? chatResult.replies : undefined,
        selectedContentIndex: chatResult.isDual ? 0 : undefined
      }

      const updatedMessages = [
        ...updatedMessagesWithUser,
        assistantMessage,
      ]

      setChatSessions((prev) =>
        prev.map((chat) =>
          chat.id === currentChatId
            ? {
              ...chat,
              messages: updatedMessages,
              title: newTitle,
            }
            : chat,
        ),
      )
      setShouldScroll(true)

      // Save to database
      if (currentChatId) {
        fetch(`/api/chat-sessions/${currentChatId}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            title: newTitle,
            messages: updatedMessages,
          }),
        }).catch((err) => console.error("Failed to save chat session:", err))
      }

      if (isVerified === false) {
        const newCount = messageCount + 1
        setMessageCount(newCount)
        if (typeof window !== "undefined") {
          localStorage.setItem("chatMessageCount", newCount.toString())
        }
        if (newCount >= MAX_MESSAGES_UNVERIFIED - 2) {
          toast({
            title: "Message Limit Warning",
            description: `You have ${MAX_MESSAGES_UNVERIFIED - newCount} message(s) remaining today. Verify your account for unlimited access.`,
            variant: "default",
          })
        }
      }
    } catch (error) {
      console.error("Unexpected error during AI chat:", error)
      const fallback = error instanceof Error ? error.message : "The AI could not respond right now."

      // Generate title even on error
      let errorTitle = currentChat?.title || "New Chat"
      if (currentChat?.messages.length === 1 && currentChat?.title === "New Chat") {
        const words = userMessage.split(' ').filter(w => w.length > 3)
        if (words.length > 0) {
          errorTitle = words
            .slice(0, Math.min(4, words.length))
            .map(word => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase())
            .join(' ')
          if (errorTitle.length > 40) {
            errorTitle = errorTitle.slice(0, 37) + "..."
          }
        } else {
          errorTitle = userMessage.slice(0, 30).trim() + (userMessage.length > 30 ? "..." : "")
        }
      }

      const errorMessages = [
        ...updatedMessagesWithUser,
        {
          role: "assistant" as const,
          content: fallback,
        },
      ]

      setChatSessions((prev) =>
        prev.map((chat) =>
          chat.id === currentChatId
            ? {
              ...chat,
              messages: errorMessages,
              title: errorTitle,
            }
            : chat,
        ),
      )

      // Save to database
      if (currentChatId) {
        fetch(`/api/chat-sessions/${currentChatId}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            title: errorTitle,
            messages: errorMessages,
          }),
        }).catch((err) => console.error("Failed to save chat session:", err))
      }
    } finally {
      setIsLoading(false)
    }
  }

  const handleConfirmCreateNote = useCallback(async () => {
    if (!pendingNoteRequest) return
    setIsCreatingNote(true)
    try {
      const res = await fetch("/api/ai/create-note", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userRequest: pendingNoteRequest, confirmed: true }),
      })
      const data = (await res.json()) as { error?: string; notes?: unknown[] }
      if (!res.ok) {
        toast({
          title: "Could not create note",
          description: data.error || "Something went wrong.",
          variant: "destructive",
        })
        return
      }
      await refreshNotes()
      const count = Array.isArray(data.notes) ? data.notes.length : 1
      toast({
        title: "Documentation note created",
        description: count > 1
          ? `${count} notes were added to your Dashboard.`
          : "The note was added to your Dashboard.",
      })
      const followUp: Message = {
        role: "assistant",
        content: "I've added the documentation note to your Dashboard.",
      }
      setChatSessions((prev) =>
        prev.map((chat) =>
          chat.id === currentChatId
            ? { ...chat, messages: [...chat.messages, followUp] }
            : chat
        )
      )
      if (currentChatId) {
        const updated = [...(currentChat?.messages ?? []), followUp]
        fetch(`/api/chat-sessions/${currentChatId}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ messages: updated }),
        }).catch((err) => console.error("Failed to save follow-up message:", err))
      }
      setPendingNoteRequest(null)
    } catch (err) {
      console.error("Create note error:", err)
      toast({
        title: "Could not create note",
        description: "Something went wrong. Please try again.",
        variant: "destructive",
      })
    } finally {
      setIsCreatingNote(false)
    }
  }, [pendingNoteRequest, refreshNotes, toast, currentChatId, currentChat])

  const handleSelectResponse = useCallback(async (messageIndex: number, selectedIndex: number) => {
    if (!currentChatId) return

    const sessionToUpdate = chatSessions.find(s => s.id === currentChatId)
    if (!sessionToUpdate) return

    const updatedMessages = [...sessionToUpdate.messages]
    const msg = { ...updatedMessages[messageIndex] }

    if (msg.role === 'assistant' && msg.dualContents) {
      msg.content = msg.dualContents[selectedIndex]
      msg.selectedContentIndex = selectedIndex
      updatedMessages[messageIndex] = msg

      // Optimistic update
      setChatSessions(prev => prev.map(s => s.id === currentChatId ? { ...s, messages: updatedMessages } : s))

      try {
        await fetch(`/api/chat-sessions/${currentChatId}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ messages: updatedMessages }),
        })

        toast({
          title: "Response selected",
          description: `You've chosen response ${selectedIndex + 1}.`,
        })
      } catch (error) {
        console.error("Failed to save response selection:", error)
      }
    }
  }, [currentChatId, chatSessions, toast])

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
      // Parse markdown into proper TipTap JSON nodes
      const lines = content.split('\n')
      const tiptapNodes: any[] = []

      for (const line of lines) {
        const trimmed = line.trim()
        if (!trimmed) continue

        // Headings
        const h3Match = trimmed.match(/^### (.+)/)
        if (h3Match) {
          tiptapNodes.push({ type: "heading", attrs: { level: 3 }, content: parseInlineMarks(h3Match[1]) })
          continue
        }
        const h2Match = trimmed.match(/^## (.+)/)
        if (h2Match) {
          tiptapNodes.push({ type: "heading", attrs: { level: 2 }, content: parseInlineMarks(h2Match[1]) })
          continue
        }
        const h1Match = trimmed.match(/^# (.+)/)
        if (h1Match) {
          tiptapNodes.push({ type: "heading", attrs: { level: 1 }, content: parseInlineMarks(h1Match[1]) })
          continue
        }

        // Unordered list item
        const ulMatch = trimmed.match(/^[\-\*] (.+)/)
        if (ulMatch) {
          tiptapNodes.push({
            type: "bulletList",
            content: [{ type: "listItem", content: [{ type: "paragraph", content: parseInlineMarks(ulMatch[1]) }] }]
          })
          continue
        }

        // Ordered list item
        const olMatch = trimmed.match(/^\d+\.\s+(.+)/)
        if (olMatch) {
          tiptapNodes.push({
            type: "orderedList",
            content: [{ type: "listItem", content: [{ type: "paragraph", content: parseInlineMarks(olMatch[1]) }] }]
          })
          continue
        }

        // Regular paragraph with inline formatting
        tiptapNodes.push({ type: "paragraph", content: parseInlineMarks(trimmed) })
      }

      const noteContent = JSON.stringify({
        type: "doc",
        content: tiptapNodes.length > 0 ? tiptapNodes : [{ type: "paragraph", content: [{ type: "text", text: content }] }]
      })

      const targetChat = chatSessions.find(c => c.id === currentChatId)
      const exportTitle = targetChat ? targetChat.title : "Chat Export"

      const payload = {
        title: exportTitle,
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

      if (!response.ok) throw new Error("Failed to create note")

      await refreshNotes()

      toast({
        title: "Note Created",
        description: "Message successfully exported to a new note.",
      })
    } catch (error) {
      toast({
        title: "Export Failed",
        description: "Failed to export message to note. Please try again.",
        variant: "destructive"
      })
    } finally {
      setIsExporting(null)
    }
  }

  /** Parse inline bold/italic markdown into TipTap text nodes with marks */
  function parseInlineMarks(text: string): any[] {
    const segments: any[] = []
    // Match **bold**, *italic*, or plain text
    const regex = /\*\*(.+?)\*\*|\*(.+?)\*|([^*]+)/g
    let match
    while ((match = regex.exec(text)) !== null) {
      if (match[1]) {
        // Bold
        segments.push({ type: "text", text: match[1], marks: [{ type: "bold" }] })
      } else if (match[2]) {
        // Italic
        segments.push({ type: "text", text: match[2], marks: [{ type: "italic" }] })
      } else if (match[3]) {
        // Plain text
        segments.push({ type: "text", text: match[3] })
      }
    }
    return segments.length > 0 ? segments : [{ type: "text", text }]
  }

  const toggleNoteSelection = (noteId: number) => {
    setSelectedNotes((prev) =>
      prev.includes(noteId) ? prev.filter((id) => id !== noteId) : [...prev, noteId],
    )
  }

  const availableNotes = useMemo(() => notes || [], [notes])

  // Check if any selected notes are archived or deleted
  const hasArchivedOrTrashedNotes = useMemo(() => {
    return selectedNotes.some(id => {
      const note = (notes || []).find(n => n.id === id)
      return note && (note.archived || note.deleted)
    })
  }, [selectedNotes, notes])

  // Generate topic-specific suggested questions based on selected notes
  const [contextualSuggestedQuestions, setContextualSuggestedQuestions] = useState<string[]>([
    "What are the key concepts in this material?",
    "How can I apply this knowledge?",
    "What are the main takeaways?",
    "Can you explain this in simpler terms?",
  ])

  // Handle auto-focus for rename input after DropdownMenu unmounts
  useEffect(() => {
    if (editingChatId) {
      // Small timeout to ensure DOM has updated and DropdownMenu has fully closed/released focus
      const timer = setTimeout(() => {
        const inputElement = document.getElementById(`rename-input-${editingChatId}`) as HTMLInputElement
        if (inputElement) {
          inputElement.focus()
          inputElement.select()
        }
      }, 50)
      return () => clearTimeout(timer)
    }
  }, [editingChatId])

  useEffect(() => {
    const generateQuestions = async () => {
      if (selectedNotes.length === 0) {
        setContextualSuggestedQuestions([
          "What are the key concepts in this material?",
          "How can I apply this knowledge?",
          "What are the main takeaways?",
          "Can you explain this in simpler terms?",
        ])
        return
      }

      const selectedNotesData = (notes || []).filter((note) =>
        selectedNotes.includes(note.id)
      )

      const topics = selectedNotesData.map(n => n.category || n.title)
      const contents = selectedNotesData.map(n => n.content || n.title)

      const modelOverride = selectedModel === "auto" ? undefined : selectedModel
      const questions = await generateTopicSpecificQuestions(topics, contents, modelOverride)
      setContextualSuggestedQuestions(questions)
    }

    generateQuestions()
  }, [selectedNotes, notes, selectedModel])

  const handleSuggestedQuestion = (question: string) => {
    setInput(question.slice(0, MAX_INPUT_CHARS))
  }

  const createNewChat = async () => {
    // Change greeting when creating a new chat
    if (greetingMessages.length > 0) {
      const randomIndex = Math.floor(Math.random() * greetingMessages.length)
      setCurrentGreeting(greetingMessages[randomIndex])
    }

    // Check if the current chat is already a new/empty chat
    if (currentChat && messages.length === 1 && messages[0].role === "assistant") {
      // Current chat is already new, just return without creating another
      return
    }

    // Check if there's already an existing empty "New Chat" elsewhere in the chat sessions
    const existingNewChat = chatSessions.find(
      (chat) => chat.messages.length === 1 && chat.messages[0]?.role === "assistant"
    )

    if (existingNewChat) {
      // Navigate to the existing new chat instead of creating a duplicate
      setCurrentChatId(existingNewChat.id)
      return
    }

    // Prevent duplicate chat creation on rapid clicks
    if (isCreatingChat) {
      return
    }

    setIsCreatingChat(true)

    try {
      const newChatData = {
        title: "New Chat",
        messages: [
          {
            role: "assistant" as const,
            content:
              "Hello! I'm PanAI, your AI study assistant. I can help you understand concepts, prepare for interviews, and answer questions about your notes. How can I help you today?",
          },
        ],
      }

      const response = await fetch("/api/chat-sessions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(newChatData),
      })

      if (response.ok) {
        const { chatSession } = await response.json()
        const newChat = {
          ...chatSession,
          createdAt: new Date(chatSession.createdAt),
        }
        setChatSessions((prev) => [newChat, ...prev])
        setCurrentChatId(newChat.id)
      }
    } catch (error) {
      console.error("Error creating new chat:", error)
      toast({
        title: "Error",
        description: "Failed to create new chat. Please try again.",
        variant: "destructive",
      })
    } finally {
      setIsCreatingChat(false)
    }
  }

  const handleDeleteChat = useCallback(async (chatId: string) => {
    try {
      // Prevent deletion if this is the only chat remaining
      if (chatSessions.length === 1) {
        toast({
          title: "Cannot delete",
          description: "You must have at least one chat. Create a new chat before deleting this one.",
          variant: "destructive",
        })
        return
      }

      const response = await fetch(`/api/chat-sessions/${chatId}`, {
        method: "DELETE",
      })

      if (response.ok) {
        let shouldCreateNewChat = false

        // Optimistically update the UI first
        setChatSessions((prev) => {
          const filtered = prev.filter((chat) => chat.id !== chatId)

          // If we're deleting the current chat
          if (chatId === currentChatId) {
            if (filtered.length > 0) {
              // Switch to the first available chat
              setCurrentChatId(filtered[0].id)
            } else {
              // No chats left, we'll create a new one after state update
              setCurrentChatId(null)
              shouldCreateNewChat = true
            }
          }

          // If we deleted the last remaining chat
          if (filtered.length === 0) {
            shouldCreateNewChat = true
          }

          return filtered
        })

        if (shouldCreateNewChat) {
          await createNewChat()
        }

        toast({
          title: "Chat deleted",
          description: "The chat has been deleted successfully.",
        })
      } else {
        const errorData = await response.json().catch(() => ({}))
        throw new Error(errorData.error || "Failed to delete chat")
      }
    } catch (error) {
      console.error("Error deleting chat:", error)
      toast({
        title: "Error",
        description: error instanceof Error ? error.message : "Failed to delete chat. Please try again.",
        variant: "destructive",
      })
    }
  }, [currentChatId, chatSessions.length, toast, createNewChat])

  const handleRenameChat = async (chatId: string, newTitle: string, isFromBlur = false) => {
    // If from blur, ignore if it's within the first 250ms of mounting to prevent dropdown-conflict-blur
    if (isFromBlur && Date.now() - renameMountTimeRef.current < 250) {
      return
    }

    if (!newTitle.trim() || newTitle === chatSessions.find(c => c.id === chatId)?.title) {
      setEditingChatId(null)
      return
    }

    try {
      // Optimistic upate
      setChatSessions(prev => prev.map(chat => chat.id === chatId ? { ...chat, title: newTitle } : chat))
      setEditingChatId(null)

      const response = await fetch(`/api/chat-sessions/${chatId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title: newTitle }),
      })

      if (!response.ok) {
        throw new Error("Failed to rename chat")
      }
      toast({
        title: "Chat renamed",
        description: "The chat has been renamed successfully.",
      })
    } catch (error) {
      console.error("Error renaming chat:", error)
      toast({
        title: "Error",
        description: "Failed to rename chat. Please try again.",
        variant: "destructive",
      })
      // Revert on error
      const actualChat = await fetch(`/api/chat-sessions/${chatId}`).then(res => res.json())
      if (actualChat?.chatSession) {
        setChatSessions(prev => prev.map(chat => chat.id === chatId ? { ...chat, title: actualChat.chatSession.title } : chat))
      }
    }
  }

  const handleCopyChatToText = async (chatId: string) => {
    try {
      // Find the chat messages from our history state or refetch if needed
      // Since messages are loaded when currentChatId matches, we can use the messages state if it's the active chat
      let chatMessages: Message[] = []

      if (chatId === currentChatId) {
        chatMessages = messages
      } else {
        // If it's a different chat, fetch its messages
        const response = await fetch(`/api/chat-sessions/${chatId}`)
        if (!response.ok) throw new Error("Failed to fetch chat")
        const data = await response.json()
        if (data.chatSession?.messages) {
          // ensure the right order and parsing
          chatMessages = data.chatSession.messages.map((m: any) => ({
            role: m.role,
            content: m.content || "",
            createdAt: m.createdAt ? new Date(m.createdAt) : new Date()
          }))
        }
      }

      if (chatMessages.length === 0) {
        toast({
          title: "Nothing to copy",
          description: "This chat is empty.",
          variant: "destructive",
        })
        return
      }

      const userName = session?.user?.name || "User"
      const formattedText = chatMessages.map(msg =>
        `${msg.role === 'user' ? userName : 'PanAI'}: ${msg.content}`
      ).join('\n\n')

      await navigator.clipboard.writeText(formattedText)

      toast({
        title: "Chat Copied",
        description: "The entire conversation has been copied to your clipboard.",
      })
    } catch (error) {
      console.error("Failed to copy chat", error)
      toast({
        title: "Copy Failed",
        description: "Failed to copy the conversation.",
        variant: "destructive"
      })
    }
  }

  const ChatHistoryFullSidebar = useMemo(() => (
    <>
      <Button
        onClick={createNewChat}
        className="w-full mb-4 bg-primary text-primary-foreground hover:bg-primary/90"
        size="sm"
      >
        New Chat
      </Button>
      <div className="flex-1 overflow-y-auto space-y-2">
        <h3 className="text-xs font-semibold text-muted-foreground mb-2 px-2">Chat History</h3>
        <AnimatePresence>
          {chatSessions.map((chat) => (
            <motion.div
              key={chat.id}
              initial={{ opacity: 0, x: -20 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -20 }}
              transition={{ duration: 0.2 }}
              className={`group flex items-center gap-2 p-2 rounded-lg cursor-pointer transition-colors ${chat.id === currentChatId ? "bg-primary/10 border border-primary" : "hover:bg-accent"
                }`}
              onClick={() => {
                setCurrentChatId(chat.id)
              }}
            >
              <MessageSquare className="h-4 w-4 shrink-0 text-muted-foreground" />
              <div className="flex-1 min-w-0">
                {editingChatId === chat.id ? (
                  <input
                    id={`rename-input-${chat.id}`}
                    type="text"
                    value={editingTitle}
                    onChange={(e) => setEditingTitle(e.target.value)}
                    onBlur={() => handleRenameChat(chat.id, editingTitle, true)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") handleRenameChat(chat.id, editingTitle)
                      if (e.key === "Escape") setEditingChatId(null)
                    }}
                    className="w-full bg-background border rounded px-1 text-sm font-medium text-foreground outline-none focus:ring-1 focus:ring-primary"
                    autoFocus
                    maxLength={30}
                    onFocus={(e) => e.target.select()}
                    onClick={(e) => e.stopPropagation()}
                  />
                ) : (
                  <p className="text-sm font-medium truncate">{chat.title}</p>
                )}
                <p className="text-xs text-muted-foreground">{formatDate(chat.createdAt)}</p>
              </div>
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-6 w-6 opacity-0 group-hover:opacity-100 transition-opacity"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <MoreVertical className="h-3 w-3" />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  <DropdownMenuItem
                    onSelect={(e) => {
                      // Don't prevent default so the menu closes normally.
                      // Wait a tick for the menu to close and return focus to the trigger,
                      // THEN we set the edit state, which mounts our input and focus-steals it back successfully.
                      setTimeout(() => {
                        renameMountTimeRef.current = Date.now()
                        setEditingChatId(chat.id)
                        setEditingTitle(chat.title)
                      }, 100)
                    }}
                  >
                    <Pencil className="h-4 w-4 mr-2" />
                    Rename
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    onClick={(e) => {
                      e.stopPropagation()
                      handleCopyChatToText(chat.id)
                    }}
                  >
                    <Copy className="h-4 w-4 mr-2" />
                    Copy as Text
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    onClick={(e) => {
                      e.stopPropagation()
                      handleDeleteChat(chat.id)
                    }}
                    className="text-destructive"
                  >
                    <Trash2 className="h-4 w-4 mr-2" />
                    Delete
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </motion.div>
          ))}
        </AnimatePresence>
      </div>
    </>
  ), [chatSessions, currentChatId, createNewChat, handleDeleteChat, setCurrentChatId, editingChatId, editingTitle, handleRenameChat, messages, session, toast])

  // Check if we should show the empty state (no real chat history yet)
  const hasNoChatHistory = messages.length === 1 && messages[0].role === "assistant"

  // Show loading state while fetching sessions
  if (isLoadingSessions) {
    return (
      <div className="flex flex-1 min-h-0 items-center justify-center overflow-hidden">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    )
  }

  return (
    <div className="flex flex-col flex-1 min-h-0 bg-background overflow-hidden w-full">
      <div className="border-b border-border bg-background py-2 px-4 w-full">
        <div className="max-w-4xl mx-auto">
          <div className="flex items-center justify-between gap-3 min-w-0">
            <div className="min-w-0">
              <h1 className="text-3xl sm:text-4xl font-bold tracking-tight">PanAI Assistant</h1>
              <p className="text-sm sm:text-base text-muted-foreground mt-2">
                Get instant help with your studies and interviews
              </p>
            </div>
            <div className="flex items-center gap-4 shrink-0">
              <div className="flex items-center gap-2">
                <span className="text-xs text-muted-foreground hidden sm:inline">Dual Response</span>
                <Button
                  variant={isDualMode ? "default" : "outline"}
                  size="sm"
                  className="h-9 px-3 gap-2"
                  onClick={() => setIsDualMode(!isDualMode)}
                >
                  <Sparkles className={cn("h-4 w-4", isDualMode && "fill-current")} />
                  <span className="hidden sm:inline">{isDualMode ? "Enabled" : "Disabled"}</span>
                </Button>
              </div>
              <div className="flex items-center gap-2">
                <span className="text-xs text-muted-foreground hidden sm:inline">Model</span>
                <Select value={selectedModel} onValueChange={setSelectedModel}>
                  <SelectTrigger className="w-[180px] h-9" disabled={isLoadingModels}>
                    <SelectValue placeholder={isLoadingModels ? "Loading models..." : "Auto (recommended)"} />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="auto">Auto (recommended)</SelectItem>
                    {availableModels.map((model) => (
                      <SelectItem key={model} value={model}>
                        {model}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Empty State - ChatGPT-like interface */}
      {hasNoChatHistory ? (
        <div className="flex flex-1 min-h-0 w-full overflow-x-hidden">
          <div className="w-60 border-r border-border bg-muted/30 flex-col hidden lg:flex shrink-0">
            <div className="flex-1 overflow-y-auto overflow-x-hidden px-4 pb-6 pt-4">
              {ChatHistoryFullSidebar}
            </div>
          </div>

          <div className="flex-1 flex flex-col min-w-0 overflow-x-hidden">
            <div className="flex-1 flex flex-col items-center justify-center w-full max-w-3xl mx-auto px-4 -mt-12">
              <div className="text-center mb-6">
                <h1 className="text-3xl md:text-4xl font-semibold mb-2">{currentGreeting}</h1>
                <p className="text-muted-foreground">Start a conversation by typing a message below</p>
              </div>

              <div className="w-full max-w-2xl">
                <div className="border border-border rounded-xl bg-card shadow-sm px-4 py-2 flex items-center gap-3 transition-all focus-within:ring-2 focus-within:ring-primary/50 focus-within:ring-offset-2 focus-within:border-primary">
                  <Textarea
                    ref={inputRef}
                    placeholder="Ask anything"
                    value={input}
                    onChange={(e) => setInput(sanitizeUserText(e.target.value).slice(0, MAX_INPUT_CHARS))}
                    maxLength={MAX_INPUT_CHARS}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" && !e.shiftKey) {
                        e.preventDefault()
                        handleSend()
                      }
                    }}
                    disabled={isVerified === false && messageCount >= MAX_MESSAGES_UNVERIFIED}
                    className="min-h-[44px] resize-none border-0 text-base bg-transparent py-2.5 px-0 focus-visible:ring-0 focus-visible:ring-offset-0 outline-none"
                  />
                  <div className="flex items-center gap-1 shrink-0">
                    <Popover open={notesPopoverOpen} onOpenChange={setNotesPopoverOpen}>
                      <PopoverTrigger asChild>
                        <Button
                          variant="ghost"
                          size="icon"
                          className={cn(
                            "h-8 w-8 rounded-full",
                            selectedNotes.length > 0 && "bg-primary/10 text-primary"
                          )}
                          title="Select notes as reference"
                        >
                          <FileText className="h-5 w-5" />
                        </Button>
                      </PopoverTrigger>
                      <PopoverContent className="w-80 p-0" align="end">
                        <div className="p-4 border-b">
                          <h4 className="font-semibold text-sm mb-1">Select Notes as Reference</h4>
                          <p className="text-xs text-muted-foreground">
                            Choose notes to help PanAI answer your questions
                          </p>
                        </div>
                        <ScrollArea className="h-[300px]">
                          <div className="p-2 space-y-1">
                            {availableNotes.length === 0 ? (
                              <div className="text-center py-8 text-sm text-muted-foreground">
                                No notes available
                              </div>
                            ) : (
                              availableNotes.map((note) => {
                                const isSelected = selectedNotes.includes(note.id)
                                const isArchivedOrTrashed = note.archived || note.deleted
                                return (
                                  <button
                                    key={note.id}
                                    onClick={() => toggleNoteSelection(note.id)}
                                    className={cn(
                                      "w-full text-left p-3 rounded-lg transition-colors border group",
                                      isArchivedOrTrashed && "border-red-500/50 bg-red-500/5",
                                      isSelected && !isArchivedOrTrashed && "bg-primary/10 border-primary hover:bg-primary/15",
                                      isSelected && isArchivedOrTrashed && "bg-red-500/10 border-red-500 hover:bg-red-500/15",
                                      !isSelected && !isArchivedOrTrashed && "hover:bg-accent/50 border-transparent",
                                      !isSelected && isArchivedOrTrashed && "hover:bg-red-500/10"
                                    )}
                                  >
                                    <div className="flex items-start justify-between gap-2">
                                      <div className="flex-1 min-w-0">
                                        <div className="flex items-center gap-2 mb-1">
                                          <p className={cn(
                                            "font-medium text-sm truncate",
                                            isArchivedOrTrashed ? "text-red-500" : "text-foreground"
                                          )}>
                                            {note.title}
                                          </p>
                                          {note.starred && (
                                            <Star className="h-3 w-3 fill-yellow-500 text-yellow-500 shrink-0" />
                                          )}
                                          {isArchivedOrTrashed && (
                                            <Badge variant="destructive" className="text-[10px] px-1 py-0 h-4">
                                              {note.archived ? "Archived" : "Deleted"}
                                            </Badge>
                                          )}
                                        </div>
                                        <div className="flex items-center gap-2 text-xs">
                                          <Badge
                                            variant={isSelected ? "secondary" : "outline"}
                                            className={cn(
                                              "text-xs px-1.5 py-0 font-normal",
                                              isSelected
                                                ? "bg-background border-border text-foreground/80"
                                                : "bg-background/50 border-border/50 text-foreground/70 group-hover:bg-background group-hover:border-border group-hover:text-foreground/80"
                                            )}
                                          >
                                            {note.category}
                                          </Badge>
                                          <span
                                            className={cn(
                                              isSelected
                                                ? "text-foreground/70"
                                                : "text-muted-foreground group-hover:text-foreground/70"
                                            )}
                                          >
                                            {note.timestamp}
                                          </span>
                                        </div>
                                      </div>
                                      {isSelected && (
                                        <div
                                          onClick={(e) => {
                                            e.stopPropagation()
                                            toggleNoteSelection(note.id)
                                          }}
                                          onKeyDown={(e) => {
                                            if (e.key === 'Enter' || e.key === ' ') {
                                              e.stopPropagation()
                                              toggleNoteSelection(note.id)
                                            }
                                          }}
                                          role="button"
                                          tabIndex={0}
                                          title="Remove note from references"
                                          className="h-5 w-5 rounded-full bg-primary flex items-center justify-center shrink-0 cursor-pointer hover:opacity-80 transition-opacity"
                                        >
                                          <X className="h-3 w-3 text-primary-foreground" />
                                        </div>
                                      )}
                                    </div>
                                  </button>
                                )
                              })
                            )}
                          </div>
                        </ScrollArea>
                      </PopoverContent>
                    </Popover>
                    <Button
                      onClick={handleSend}
                      disabled={!input.trim() || isLoading || (isVerified === false && messageCount >= MAX_MESSAGES_UNVERIFIED)}
                      size="icon"
                      className="h-8 w-8 rounded-full bg-primary text-primary-foreground hover:bg-primary/90"
                    >
                      <Send className="h-4 w-4" />
                    </Button>
                  </div>
                </div>
                {selectedNotes.length > 0 && (
                  <div className="space-y-2 mt-3">
                    {hasArchivedOrTrashedNotes && (
                      <div className="flex items-center gap-2 text-xs text-red-500 bg-red-500/10 border border-red-500/20 rounded-md px-3 py-2">
                        <span className="font-medium">⚠️ Warning:</span>
                        <span>You are using notes that have been archived or deleted</span>
                      </div>
                    )}
                  </div>
                )}
                {isVerified === false && (
                  <div className="text-sm text-center text-muted-foreground mt-3">
                    {messageCount < MAX_MESSAGES_UNVERIFIED
                      ? `${MAX_MESSAGES_UNVERIFIED - messageCount} message(s) remaining today`
                      : "Daily limit reached. Verify your account for unlimited access."
                    }
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      ) : (
        <div className="flex flex-1 min-h-0 w-full overflow-x-hidden">
          <div className="w-60 border-r border-border bg-muted/30 flex-col hidden lg:flex shrink-0">
            <div className="flex-1 overflow-y-auto overflow-x-hidden px-4 pb-6 pt-4">
              {ChatHistoryFullSidebar}
            </div>
          </div>

          <div className="flex-1 flex flex-col min-w-0 overflow-x-hidden">
            <div ref={messagesContainerRef} className="flex-1 overflow-y-auto overflow-x-hidden p-4 space-y-4">
              <AnimatePresence initial={false}>
                {messages.map((message, i) => (
                  <motion.div
                    key={`${currentChatId}-${i}`}
                    initial={{ opacity: 0, y: 20 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -20 }}
                    transition={{ duration: 0.3, ease: "easeOut" }}
                    className={`flex gap-2 sm:gap-3 items-end ${message.role === "user" ? "justify-end" : "justify-start"}`}
                  >
                    {message.role === "assistant" && (
                      <Avatar className="h-10 w-10 sm:h-12 sm:w-12 bg-primary shrink-0">
                        <AvatarFallback className="bg-primary text-primary-foreground p-1.5">
                          <Image
                            src={isDark ? "/graduation-cap.png" : "/panai-logo-white.png"}
                            alt="PanAI"
                            width={32}
                            height={32}
                            className="h-7 w-7 sm:h-8 sm:w-8"
                          />
                        </AvatarFallback>
                      </Avatar>
                    )}

                    {/* Content column: references + message */}
                    <div className="flex flex-col gap-2 max-w-[85%] sm:max-w-[80%]">
                      {/* Display referenced notes at the top for user messages */}
                      {message.role === "user" && message.referencedNoteIds && message.referencedNoteIds.length > 0 && (
                        <div className="flex flex-col gap-2 items-end">
                          {message.referencedNoteIds.map((noteId) => {
                            const referencedNote = notes.find((n) => n.id === noteId)
                            if (!referencedNote) return null
                            return (
                              <div
                                key={noteId}
                                className="rounded-lg border border-border bg-card/50 px-3 py-2 flex items-center gap-2 hover:bg-card transition-colors cursor-default max-w-sm"
                              >
                                <FileText className="h-4 w-4 text-muted-foreground shrink-0" />
                                <div className="min-w-0 flex-1">
                                  <p className="text-xs font-medium truncate text-foreground">{referencedNote.title}</p>
                                  <p className="text-xs text-muted-foreground">Document</p>
                                </div>
                              </div>
                            )
                          })}
                        </div>
                      )}

                      {/* Message bubble */}
                      <div
                        className={cn(
                          "rounded-lg px-3 py-2 sm:px-4 break-words w-fit shadow-sm",
                          message.role === "user"
                            ? "bg-primary text-primary-foreground ml-auto"
                            : "bg-muted mr-auto"
                        )}
                      >
                        <div className="text-sm leading-relaxed prose prose-sm prose-strong:font-semibold prose-em:italic dark:prose-invert max-w-none">
                          <ReactMarkdown
                            remarkPlugins={[remarkGfm, remarkMath]}
                            rehypePlugins={[rehypeKatex]}
                            components={{
                              p({ children }) {
                                return <p className="mb-3 last:mb-0">{children}</p>
                              },
                              ul({ children }) {
                                return <ul className="mb-3 ml-4 list-disc space-y-1">{children}</ul>
                              },
                              ol({ children }) {
                                return <ol className="mb-3 ml-4 list-decimal space-y-1">{children}</ol>
                              },
                              li({ children }) {
                                return <li className="leading-relaxed">{children}</li>
                              },
                              h1({ children }) {
                                return <h1 className="text-lg font-bold mb-2 mt-4 first:mt-0">{children}</h1>
                              },
                              h2({ children }) {
                                return <h2 className="text-base font-bold mb-2 mt-3 first:mt-0">{children}</h2>
                              },
                              h3({ children }) {
                                return <h3 className="text-sm font-semibold mb-2 mt-3 first:mt-0">{children}</h3>
                              },
                              blockquote({ children }) {
                                return <blockquote className="border-l-4 border-primary/30 pl-3 my-3 italic text-muted-foreground">{children}</blockquote>
                              },
                              hr() {
                                return <hr className="my-4 border-border" />
                              },
                              code({ className, children, ...props }: any) {
                                const match = /language-(\w+)/.exec(className || "")
                                const isInline = !className
                                return !isInline && match ? (
                                  <pre className="bg-black/5 dark:bg-white/5 rounded-md p-3 overflow-x-auto my-3">
                                    <code className={className} {...props}>
                                      {children}
                                    </code>
                                  </pre>
                                ) : (
                                  <code className="bg-black/10 dark:bg-white/10 px-1 py-0.5 rounded text-xs" {...props}>
                                    {children}
                                  </code>
                                )
                              },
                              table({ children }) {
                                return (
                                  <div className="overflow-x-auto my-3">
                                    <table className="border-collapse border border-border w-full">{children}</table>
                                  </div>
                                )
                              },
                              th({ children }) {
                                return <th className="border border-border px-3 py-2 bg-muted font-semibold">{children}</th>
                              },
                              td({ children }) {
                                return <td className="border border-border px-3 py-2">{children}</td>
                              },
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
                                      message.role === "user"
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
                            {formatMathForKatex(
                              message.role === "user" && message.referencedNoteIds
                                ? extractUserMessage(message.content)
                                : message.content
                            )}
                          </ReactMarkdown>

                          {message.role === "assistant" && message.dualContents && (
                            <div className="flex flex-wrap gap-2 mt-4 pt-3 border-t border-border/50">
                              <span className="text-[10px] uppercase tracking-wider text-muted-foreground w-full mb-1">Select best response:</span>
                              {message.dualContents.map((_, idx) => (
                                <Button
                                  key={idx}
                                  variant={message.selectedContentIndex === idx ? "default" : "outline"}
                                  size="sm"
                                  onClick={() => handleSelectResponse(i, idx)}
                                  className="h-8 text-xs px-3 rounded-full transition-all"
                                >
                                  Response {idx + 1}
                                  {message.selectedContentIndex === idx && <CheckCheck className="ml-2 h-3 w-3" />}
                                </Button>
                              ))}
                            </div>
                          )}
                        </div>

                        <div className={`flex items-center gap-1 mt-2 opacity-50 hover:opacity-100 transition-opacity ${message.role === "user" ? "justify-end text-primary-foreground" : "justify-start text-muted-foreground"} -mx-1`}>
                          <Button
                            variant="ghost"
                            size="icon"
                            className={`h-6 w-6 ${message.role === "user" ? "hover:text-primary-foreground hover:bg-white/20" : "hover:text-foreground hover:bg-black/5 dark:hover:bg-white/10"}`}
                            onClick={() => handleCopyMessage(message.content, i)}
                            title="Copy message"
                          >
                            {copiedIndex === i ? <CheckCheck className="h-3 w-3 text-green-500" /> : <Copy className="h-3 w-3" />}
                          </Button>
                          {message.role === "assistant" && (
                            <Button
                              variant="ghost"
                              size="icon"
                              className="h-6 w-6 text-muted-foreground hover:text-foreground"
                              onClick={() => handleExportNote(message.content, i)}
                              disabled={isExporting === i}
                              title="Export as Note"
                            >
                              {isExporting === i ? <Loader2 className="h-3 w-3 animate-spin" /> : <FilePlus className="h-3 w-3" />}
                            </Button>
                          )}
                        </div>

                        {/* Inline create-note confirmation (ChatGPT-style), only on last assistant message */}
                        {message.role === "assistant" &&
                          i === messages.length - 1 &&
                          pendingNoteRequest && (
                            <div className="mt-4 p-3 rounded-lg bg-white border border-gray-300 flex flex-col gap-3">
                              <div className="flex items-start gap-2">
                                <FileText className="h-4 w-4 mt-0.5 text-black flex-shrink-0" />
                                <span className="text-sm font-medium text-black">Create a note from this content?</span>
                              </div>
                              <div className="flex gap-2">
                                <Button
                                  size="sm"
                                  className="h-8 text-xs text-white bg-blue-600 hover:bg-blue-700"
                                  disabled={isCreatingNote}
                                  onClick={handleConfirmCreateNote}
                                >
                                  {isCreatingNote ? "Creating…" : "Create Note"}
                                </Button>
                                <Button
                                  size="sm"
                                  variant="outline"
                                  className="h-8 text-xs text-gray-700 border border-gray-300 bg-white hover:bg-gray-100 hover:text-gray-700 transition-colors duration-150"
                                  onClick={() => setPendingNoteRequest(null)}
                                >
                                  Cancel
                                </Button>
                              </div>
                            </div>
                          )}
                      </div>
                    </div>

                    {message.role === "user" && (
                      <Avatar className="h-8 w-8 sm:h-10 sm:w-10 bg-secondary shrink-0">
                        <AvatarFallback className="bg-secondary text-secondary-foreground">
                          {session?.user?.name
                            ? session.user.name
                              .split(" ")
                              .map((n) => n[0])
                              .join("")
                              .toUpperCase()
                              .slice(0, 2)
                            : session?.user?.email
                              ? session.user.email
                                .split("@")[0]
                                .slice(0, 2)
                                .toUpperCase()
                              : "U"}
                        </AvatarFallback>
                      </Avatar>
                    )}
                  </motion.div>
                ))}
              </AnimatePresence>
              {isLoading && (
                <motion.div
                  initial={{ opacity: 0, y: 20 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.3 }}
                  className="flex gap-3 justify-start"
                >
                  <Avatar className="h-10 w-10 sm:h-12 sm:w-12 bg-primary">
                    <AvatarFallback className="bg-primary text-primary-foreground p-1.5">
                      <Image
                        src={isDark ? "/graduation-cap.png" : "/panai-logo-white.png"}
                        alt="PanAI"
                        width={32}
                        height={32}
                        className="h-7 w-7 sm:h-8 sm:w-8"
                      />
                    </AvatarFallback>
                  </Avatar>
                  <div className="rounded-lg px-4 py-2 bg-muted">
                    <TypingDots />
                  </div>
                </motion.div>
              )}
              <div />
            </div>
            <div className="border-t border-border p-4 bg-background">
              {selectedNotes.length > 0 && (
                <div className="space-y-2 mb-2 pb-2 border-b">
                  {hasArchivedOrTrashedNotes && (
                    <div className="flex items-center gap-2 text-xs text-red-500 bg-red-500/10 border border-red-500/20 rounded-md px-3 py-2">
                      <span className="font-medium">⚠️ Warning:</span>
                      <span>You are using notes that have been archived or deleted</span>
                    </div>
                  )}
                  <div className="flex flex-wrap gap-2">
                    <span className="text-xs text-muted-foreground self-center">References:</span>
                    {selectedNotes.map((noteId) => {
                      const note = (notes || []).find((n) => n.id === noteId)
                      if (!note) return null
                      const isArchivedOrTrashed = note.archived || note.deleted
                      return (
                        <Badge key={noteId} variant={isArchivedOrTrashed ? "destructive" : "secondary"} className="text-xs">
                          {note.title}
                          <button
                            type="button"
                            onClick={() => toggleNoteSelection(noteId)}
                            className="ml-1.5 hover:bg-destructive/20 rounded-full p-0.5"
                            title="Remove note from references"
                          >
                            <X className="h-3 w-3" />
                          </button>
                        </Badge>
                      )
                    })}
                  </div>
                </div>
              )}
              {isVerified === false && (
                <div className="text-sm text-muted-foreground mb-2">
                  {messageCount < MAX_MESSAGES_UNVERIFIED
                    ? `${MAX_MESSAGES_UNVERIFIED - messageCount} message(s) remaining today`
                    : "Daily limit reached. Verify your account for unlimited access."
                  }
                </div>
              )}
              <div className="flex gap-2">
                <Textarea
                  ref={inputRef}
                  placeholder="Ask me anything about your studies..."
                  value={input}
                  onChange={(e) => setInput(sanitizeUserText(e.target.value).slice(0, MAX_INPUT_CHARS))}
                  maxLength={MAX_INPUT_CHARS}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && !e.shiftKey) {
                      e.preventDefault()
                      handleSend()
                    }
                  }}
                  disabled={isVerified === false && messageCount >= MAX_MESSAGES_UNVERIFIED}
                  className="min-h-[44px] resize-none rounded-xl bg-muted/50 border-border text-sm sm:text-base px-4 py-3.5 focus-visible:ring-2 focus-visible:ring-primary/50 focus-visible:border-primary transition-all"
                />
                <div className="flex flex-col gap-2 shrink-0">
                  <Popover open={notesPopoverOpen} onOpenChange={setNotesPopoverOpen}>
                    <PopoverTrigger asChild>
                      <Button
                        variant="outline"
                        size="icon"
                        className={cn(
                          "h-10 w-10",
                          selectedNotes.length > 0 && "bg-primary/10 border-primary"
                        )}
                        title="Select notes as reference"
                      >
                        <FileText className="h-4 w-4" />
                      </Button>
                    </PopoverTrigger>
                    <PopoverContent className="w-80 p-0" align="end">
                      <div className="p-4 border-b">
                        <h4 className="font-semibold text-sm mb-1">Select Notes as Reference</h4>
                        <p className="text-xs text-muted-foreground">
                          Choose notes to help PanAI answer your questions
                        </p>
                      </div>
                      <ScrollArea className="h-[300px]">
                        <div className="p-2 space-y-1">
                          {availableNotes.length === 0 ? (
                            <div className="text-center py-8 text-sm text-muted-foreground">
                              No notes available
                            </div>
                          ) : (
                            availableNotes.map((note) => {
                              const isSelected = selectedNotes.includes(note.id)
                              const isArchivedOrTrashed = note.archived || note.deleted
                              return (
                                <button
                                  key={note.id}
                                  onClick={() => toggleNoteSelection(note.id)}
                                  className={cn(
                                    "w-full text-left p-3 rounded-lg transition-colors border group",
                                    isArchivedOrTrashed && "border-red-500/50 bg-red-500/5",
                                    isSelected && !isArchivedOrTrashed && "bg-primary/10 border-primary hover:bg-primary/15",
                                    isSelected && isArchivedOrTrashed && "bg-red-500/10 border-red-500 hover:bg-red-500/15",
                                    !isSelected && !isArchivedOrTrashed && "hover:bg-accent/50 border-transparent",
                                    !isSelected && isArchivedOrTrashed && "hover:bg-red-500/10"
                                  )}
                                >
                                  <div className="flex items-start justify-between gap-2">
                                    <div className="flex-1 min-w-0">
                                      <div className="flex items-center gap-2 mb-1">
                                        <p className={cn(
                                          "font-medium text-sm truncate",
                                          isArchivedOrTrashed ? "text-red-500" : "text-foreground"
                                        )}>
                                          {note.title}
                                        </p>
                                        {note.starred && (
                                          <Star className="h-3 w-3 fill-yellow-500 text-yellow-500 shrink-0" />
                                        )}
                                        {isArchivedOrTrashed && (
                                          <Badge variant="destructive" className="text-[10px] px-1 py-0 h-4">
                                            {note.archived ? "Archived" : "Deleted"}
                                          </Badge>
                                        )}
                                      </div>
                                      <div className="flex items-center gap-2 text-xs">
                                        <Badge
                                          variant={isSelected ? "secondary" : "outline"}
                                          className={cn(
                                            "text-xs px-1.5 py-0 font-normal",
                                            isSelected
                                              ? "bg-background border-border text-foreground/80"
                                              : "bg-background/50 border-border/50 text-foreground/70 group-hover:bg-background group-hover:border-border group-hover:text-foreground/80"
                                          )}
                                        >
                                          {note.category}
                                        </Badge>
                                        <span
                                          className={cn(
                                            isSelected
                                              ? "text-foreground/70"
                                              : "text-muted-foreground group-hover:text-foreground/70"
                                          )}
                                        >
                                          {note.timestamp}
                                        </span>
                                      </div>
                                    </div>
                                    {isSelected && (
                                      <div
                                        onClick={(e) => {
                                          e.stopPropagation()
                                          toggleNoteSelection(note.id)
                                        }}
                                        onKeyDown={(e) => {
                                          if (e.key === 'Enter' || e.key === ' ') {
                                            e.stopPropagation()
                                            toggleNoteSelection(note.id)
                                          }
                                        }}
                                        role="button"
                                        tabIndex={0}
                                        title="Remove note from references"
                                        className="h-5 w-5 rounded-full bg-primary flex items-center justify-center shrink-0 cursor-pointer hover:opacity-80 transition-opacity"
                                      >
                                        <X className="h-3 w-3 text-primary-foreground" />
                                      </div>
                                    )}
                                  </div>
                                </button>
                              )
                            })
                          )}
                        </div>
                      </ScrollArea>
                    </PopoverContent>
                  </Popover>
                  <Button
                    onClick={handleSend}
                    disabled={!input.trim() || isLoading || (isVerified === false && messageCount >= MAX_MESSAGES_UNVERIFIED)}
                    size="icon"
                    className="h-10 w-10 rounded-full bg-primary text-primary-foreground"
                  >
                    <Send className="h-4 w-4" />
                  </Button>
                </div>
              </div>
            </div>
          </div>

          <div className="w-80 border-l border-border bg-muted/30 p-4 overflow-y-auto overflow-x-hidden hidden xl:block shrink-0">
            <div className="mb-8">
              <div className="flex items-center gap-2 mb-4">
                <Sparkles className="h-5 w-5 text-primary" />
                <h3 className="font-semibold">Suggested Questions</h3>
              </div>
              <div className="space-y-3">
                {contextualSuggestedQuestions.map((question, i) => (
                  <button
                    key={i}
                    className="w-full p-3 text-left text-sm bg-background border border-border rounded-lg hover:bg-accent/50 transition"
                    onClick={() => handleSuggestedQuestion(question)}
                  >
                    {question}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <h3 className="font-semibold mb-4">Tips</h3>
              <ul className="space-y-3 text-sm text-muted-foreground">
                <li className="flex gap-2">
                  <span className="text-primary flex-shrink-0">•</span>
                  <span>Ask specific questions for better answers</span>
                </li>
                <li className="flex gap-2">
                  <span className="text-primary flex-shrink-0">•</span>
                  <span>Reference your uploaded notes</span>
                </li>
                <li className="flex gap-2">
                  <span className="text-primary flex-shrink-0">•</span>
                  <span>Request examples and explanations</span>
                </li>
                <li className="flex gap-2">
                  <span className="text-primary flex-shrink-0">•</span>
                  <span>Use follow-up questions to dive deeper</span>
                </li>
              </ul>
            </div>
          </div>
        </div>
      )}

      {/* Fixed bottom-right indicator for selected files - shown only when there's chat history */}
      {!hasNoChatHistory && selectedNotes.length > 0 && (
        <div className="fixed bottom-4 right-4 z-50 max-w-sm">
          <Card className="shadow-lg border-primary/20 bg-card">
            <CardContent className="p-3 flex items-center gap-3">
              <div className="p-2 rounded-md bg-primary/10">
                <FileText className="h-4 w-4 text-primary" />
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-xs font-medium text-foreground">
                  Using this file as a reference
                </p>
                {selectedNotes.length > 0 && (
                  <p className="text-xs text-muted-foreground truncate">
                    {(() => {
                      const note = (notes || []).find((n) => n.id === selectedNotes[0])
                      return note?.title || "Selected file"
                    })()}
                  </p>
                )}
              </div>
              <Button
                variant="ghost"
                size="icon"
                className="h-6 w-6 shrink-0"
                onClick={() => setSelectedNotes([])}
                title="Clear reference"
              >
                <X className="h-3 w-3" />
              </Button>
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  )
}

export default function ChatPage() {
  return (
    <Suspense fallback={<div className="flex items-center justify-center min-h-screen">Loading...</div>}>
      <ChatPageContent />
    </Suspense>
  )
}
