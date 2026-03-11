"use client"

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { FileCheck, Download, Loader2, Copy, ArrowLeft, Sparkles, Edit2, Check, Bold, Italic, Underline as UnderlineIcon, List } from "lucide-react"
import { useState, useEffect, useRef, useMemo, Suspense, useCallback } from "react"
import { useSearchParams, useRouter } from "next/navigation"
import { useToast } from "@/hooks/use-toast"
import { Badge } from "@/components/ui/badge"
import { useNotes } from "@/contexts/notes-context"
import { useSession } from "next-auth/react"
import type { Note } from "@/types/note"
import { sanitizeHtml } from "@/lib/text-security"
import { generateJSON } from "@tiptap/html"
import StarterKit from "@tiptap/starter-kit"
import Underline from "@tiptap/extension-underline"
import TextStyle from "@tiptap/extension-text-style"
import { formatDate } from "@/lib/utils"
import { FontSizeExtension } from "@/components/notes/font-size-extension"
import {
  buildExportBodyFromContent,
  normalizeExportText,
  generatePdfDocument,
} from "@/lib/note-export"

function SummaryOutputContent() {
  const searchParams = useSearchParams()
  const router = useRouter()
  const { notes } = useNotes()
  const { data: session } = useSession()
  const { toast } = useToast()

  const [summary, setSummary] = useState("")
  const [isGenerating, setIsGenerating] = useState(true)
  const [isCachedSummary, setIsCachedSummary] = useState(false)
  const [isEditing, setIsEditing] = useState(false)
  const [isSaving, setIsSaving] = useState(false)
  const [isSummarySaved, setIsSummarySaved] = useState(false)
  const [toolbarPosition, setToolbarPosition] = useState<{ top: number; left: number } | null>(null)
  const [toolbarVisible, setToolbarVisible] = useState(false)
  const hasGeneratedRef = useRef(false)
  const editableRef = useRef<HTMLDivElement>(null)
  const toolbarRef = useRef<HTMLDivElement>(null)
  const { setNotes } = useNotes()

  const noteId = searchParams.get("noteId")
  const summaryId = searchParams.get("summaryId")

  const sanitizedSummary = useMemo(() => sanitizeHtml(summary), [summary])
  const noteTitle = searchParams.get("noteTitle") || "Untitled Note"
  const lengthLabel = searchParams.get("lengthLabel") || "medium"
  const style = searchParams.get("style") || "bullet-points"

  const buildSummaryTitle = (suffix?: string) => {
    const base = `Summary: ${noteTitle}`
    return suffix ? `${base} (${suffix})` : base
  }

  const convertSummaryToJson = (html: string) => {
    try {
      const json = generateJSON(html, [StarterKit, Underline, TextStyle, FontSizeExtension])
      return JSON.stringify(json)
    } catch {
      return ""
    }
  }

  const buildSummaryExportJson = () => {
    const sanitizedContent = sanitizedSummary
    return convertSummaryToJson(sanitizedContent)
  }

  useEffect(() => {
    const loadSummary = async () => {
      // Prevent duplicate API calls
      if (hasGeneratedRef.current) {
        return
      }
      hasGeneratedRef.current = true

      if (summaryId) {
        try {
          const response = await fetch(`/api/summaries/${summaryId}`)

          if (!response.ok) {
            throw new Error("Failed to fetch summary")
          }

          const data = (await response.json()) as { summary?: string }
          if (!data.summary) {
            throw new Error("Missing summary content")
          }

          setSummary(data.summary)
          setIsCachedSummary(true)
        } catch (error) {
          console.error("Failed to load stored summary:", error)
          toast({
            title: "Summary not found",
            description: "We couldn't load that summary. Redirecting back...",
            variant: "destructive",
          })
          router.push("/summaries")
        } finally {
          setIsGenerating(false)
        }
        return
      }

      if (!noteId) {
        toast({
          title: "Error",
          description: "No note selected. Redirecting back...",
          variant: "destructive",
        })
        router.push("/summaries")
        return
      }

      const fullNote = notes.find((n) => String(n.id) === noteId)
      if (!fullNote) {
        toast({
          title: "Error",
          description: "Selected note could not be found.",
          variant: "destructive",
        })
        router.push("/summaries")
        return
      }

      const noteContent = fullNote.content || ""

      try {
        const response = await fetch("/api/ai/summarize", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            noteContent: noteContent || `Title: ${noteTitle}\n\nCategory: ${fullNote.category}`,
            noteTitle: noteTitle,
            lengthLabel,
            style,
            userId: session?.user?.id,
            noteId: Number(noteId),
          }),
        })

        if (!response.ok) {
          let errorDetail = "The AI service is unavailable."
          try {
            const errorData = await response.json()
            if (errorData.error) errorDetail = errorData.error
          } catch {
            const errorText = await response.text()
            console.error("Failed to generate summary:", response.status, errorText)
          }

          toast({
            title: "Summary generation failed",
            description: `${errorDetail} Showing a basic summary instead.`,
            variant: "destructive",
          })

          const fallback = `Summary of "${noteTitle}" (${lengthLabel} length)\n\n- ${fullNote.category} note\n- Use this as a placeholder while AI is unavailable.`
          setSummary(fallback)
          setIsGenerating(false)
          return
        }

        const data = (await response.json()) as { summary?: string; cached?: boolean }
        if (!data.summary) {
          toast({
            title: "Summary generation failed",
            description: "The AI did not return any content. Please try again.",
            variant: "destructive",
          })
          router.push("/summaries")
          return
        }

        setSummary(data.summary)
        setIsCachedSummary(Boolean(data.cached))
      } catch (error) {
        console.error("Unexpected error while generating summary:", error)
        toast({
          title: "Summary generation failed",
          description: "An unexpected error occurred. Please try again.",
          variant: "destructive",
        })
        router.push("/summaries")
      } finally {
        setIsGenerating(false)
      }
    }

    loadSummary()
  }, [noteId, noteTitle, lengthLabel, style, notes, session?.user?.id, router, toast, summaryId])

  const handleSave = async () => {
    if (isSummarySaved) {
      toast({
        title: "Already saved",
        description: "This summary has already been saved.",
      })
      return
    }

    if (!summary.trim()) {
      toast({
        title: "Error",
        description: "Summary cannot be empty.",
        variant: "destructive",
      })
      return
    }

    const sanitizedContent = sanitizedSummary
    const contentJson = convertSummaryToJson(sanitizedContent)
    if (!contentJson) {
      toast({
        title: "Error",
        description: "Unable to prepare the summary for saving.",
        variant: "destructive",
      })
      return
    }

    setIsSaving(true)
    try {
      const saveSummary = async (title: string) => {
        const payload = {
          title,
          content: contentJson,
          category: "Study",
          type: "created" as const,
        }

        const response = await fetch("/api/notes", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify(payload),
        })

        return response
      }

      let response = await saveSummary(buildSummaryTitle())
      if (response.status === 409) {
        const timestampSuffix = new Date().toISOString().slice(0, 10)
        response = await saveSummary(buildSummaryTitle(timestampSuffix))
      }

      if (!response.ok) {
        const errorData = await response.json().catch(() => ({}))
        const message =
          typeof errorData.error === "string" ? errorData.error : "Failed to save summary"
        throw new Error(message)
      }

      const data = await response.json()
      const newNote = data.note as Note

      // Add to notes context so it appears on dashboard
      setNotes((prev) => [...prev, newNote])

      setIsSummarySaved(true)
      toast({
        title: "Success!",
        description: "Summary has been saved to your notes.",
      })
    } catch (error) {
      console.error("Error saving summary:", error)
      toast({
        title: "Error",
        description:
          error instanceof Error ? error.message : "Failed to save summary. Please try again.",
        variant: "destructive",
      })
    } finally {
      setIsSaving(false)
    }
  }

  const handleExport = async (format: "txt" | "pdf") => {
    const summaryJson = buildSummaryExportJson()
    if (!summaryJson) {
      toast({
        title: "Error",
        description: "Unable to prepare the summary for export.",
        variant: "destructive",
      })
      return
    }

    const exportTitle = normalizeExportText(buildSummaryTitle())
    const exportBody = normalizeExportText(buildExportBodyFromContent(summaryJson))
    const timestamp = new Date().toISOString().split("T")[0]

    if (format === "txt") {
      try {
        // Strip HTML tags from summary for text export
        const tempDiv = document.createElement('div')
        tempDiv.innerHTML = summary
        const textContent = tempDiv.textContent || tempDiv.innerText || ''
        const content = `${noteTitle}\n\n${textContent}`
        const element = document.createElement("a")
        element.setAttribute("href", "data:text/plain;charset=utf-8," + encodeURIComponent(content))
        element.setAttribute("download", `summary-${timestamp}.txt`)
        element.style.display = "none"
        document.body.appendChild(element)
        element.click()
        document.body.removeChild(element)

        toast({
          title: "Downloaded!",
          description: "Summary exported as TXT.",
        })
      } catch (error) {
        console.error("Error exporting summary:", error)
        toast({
          title: "Error",
          description: "Failed to export summary.",
          variant: "destructive",
        })
      }
      return
    }

    try {
      const pdfBlob = await generatePdfDocument(exportTitle, exportBody, "Summary", summaryJson)

      const url = window.URL.createObjectURL(pdfBlob)
      const a = document.createElement("a")
      a.href = url
      a.download = `summary-${timestamp}.pdf`
      document.body.appendChild(a)
      a.click()
      window.URL.revokeObjectURL(url)
      document.body.removeChild(a)

      toast({
        title: "Downloaded!",
        description: "Summary exported as PDF.",
      })
    } catch (error) {
      console.error("Error exporting summary:", error)
      toast({
        title: "Error",
        description: "Failed to export summary.",
        variant: "destructive",
      })
    }
  }

  const handleSaveEdits = async () => {
    if (editableRef.current && !editableRef.current.innerHTML.trim()) {
      toast({
        title: "Error",
        description: "Summary cannot be empty.",
        variant: "destructive",
      })
      return
    }

    if (editableRef.current) {
      const cleaned = sanitizeHtml(editableRef.current.innerHTML)
      setSummary(cleaned)
    }

    setIsEditing(false)
    setToolbarVisible(false)
    toast({
      title: "Changes saved",
      description: "Summary updated.",
    })
  }

  const applyFormatting = (command: string) => {
    document.execCommand(command, false, undefined)
    editableRef.current?.focus()
  }

  const handleSelectionChange = useCallback(() => {
    if (!isEditing) return

    const selection = window.getSelection()
    if (!selection || selection.toString().length === 0) {
      setToolbarVisible(false)
      return
    }

    const range = selection.getRangeAt(0)
    const rect = range.getBoundingClientRect()
    const scrollY = window.scrollY || window.pageYOffset
    const scrollX = window.scrollX || window.pageXOffset

    setToolbarPosition({
      top: rect.top + scrollY - 55,
      left: rect.left + scrollX + rect.width / 2,
    })
    setToolbarVisible(true)
  }, [isEditing])

  useEffect(() => {
    const currentEditable = editableRef.current
    if (isEditing && currentEditable) {
      currentEditable.innerHTML = sanitizedSummary
      currentEditable.focus()
      currentEditable.addEventListener("mouseup", handleSelectionChange)
      currentEditable.addEventListener("keyup", handleSelectionChange)

      return () => {
        currentEditable.removeEventListener("mouseup", handleSelectionChange)
        currentEditable.removeEventListener("keyup", handleSelectionChange)
      }
    }
  }, [isEditing, sanitizedSummary, handleSelectionChange])

  const handleCopy = () => {
    // Create a temporary element to extract text without HTML tags
    const tempDiv = document.createElement('div')
    tempDiv.innerHTML = summary
    const textContent = tempDiv.textContent || tempDiv.innerText || ''
    navigator.clipboard.writeText(textContent)
    toast({
      title: "Copied!",
      description: "Summary copied to clipboard.",
    })
  }

  const getStyleLabel = (style: string) => {
    switch (style) {
      case "bullet-points":
        return "Bullet Points"
      case "paragraph":
        return "Paragraph"
      case "structured":
        return "Structured"
      default:
        return style
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-4">
        <Button
          variant="ghost"
          size="icon"
          onClick={() => {
            const retTab = searchParams.get("retTab") || "history"
            const retPage = searchParams.get("retPage") || "1"
            router.push(`/summaries?tab=${retTab}&page=${retPage}`)
          }}
        >
          <ArrowLeft className="h-5 w-5" />
        </Button>
        <div>
          <h2 className="text-3xl font-bold tracking-tight">Summary Output</h2>
          <p className="text-muted-foreground mt-1">AI-generated summary of your notes</p>
        </div>
      </div>

      <Card>
        <CardHeader>
          <div className="flex items-start justify-between">
            <div className="space-y-1">
              <CardTitle className="text-2xl">{noteTitle}</CardTitle>
              <CardDescription className="flex items-center gap-2">
                <Badge variant="secondary">{getStyleLabel(style)}</Badge>
                <span>•</span>
                <span>{lengthLabel}</span>
                {isCachedSummary && <span className="text-xs text-muted-foreground">(from cache)</span>}
              </CardDescription>
            </div>
            {!isGenerating && (
              <Sparkles className="h-6 w-6 text-primary" />
            )}
          </div>
        </CardHeader>
        <CardContent>
          {isGenerating ? (
            <div className="flex flex-col items-center justify-center py-20 gap-4">
              <Loader2 className="h-12 w-12 animate-spin text-primary" />
              <div className="text-center space-y-2">
                <p className="text-lg font-medium">Generating your summary...</p>
                <p className="text-sm text-muted-foreground">Analyzing your notes with AI</p>
              </div>
            </div>
          ) : isEditing ? (
            <div className="space-y-4 relative">
              {/* Floating Toolbar */}
              {toolbarVisible && toolbarPosition && (
                <div
                  ref={toolbarRef}
                  className="fixed bg-background border border-border rounded-lg shadow-lg p-2 flex gap-1 z-50 flex-wrap justify-center max-w-xs"
                  style={{
                    top: `${Math.max(10, toolbarPosition.top)}px`,
                    left: `calc(${toolbarPosition.left}px - 150px)`,
                  }}
                >
                  <button
                    onClick={() => applyFormatting("bold")}
                    className="p-1.5 hover:bg-muted rounded text-sm"
                    title="Bold"
                  >
                    <Bold className="h-4 w-4" />
                  </button>
                  <button
                    onClick={() => applyFormatting("italic")}
                    className="p-1.5 hover:bg-muted rounded text-sm"
                    title="Italic"
                  >
                    <Italic className="h-4 w-4" />
                  </button>
                  <button
                    onClick={() => applyFormatting("underline")}
                    className="p-1.5 hover:bg-muted rounded text-sm"
                    title="Underline"
                  >
                    <UnderlineIcon className="h-4 w-4" />
                  </button>
                  <div className="border-l border-border" />
                  <button
                    onClick={() => applyFormatting("insertUnorderedList")}
                    className="p-1.5 hover:bg-muted rounded text-sm"
                    title="Bullet List"
                  >
                    <List className="h-4 w-4" />
                  </button>
                </div>
              )}

              {/* Visual HTML Editor - Constrained Container */}
              <div className="w-full border border-border rounded-lg overflow-hidden">
                <div
                  ref={editableRef}
                  contentEditable
                  suppressContentEditableWarning
                  className="min-h-[500px] max-h-[500px] w-full bg-background p-6 prose prose-sm dark:prose-invert max-w-none overflow-y-auto focus:outline-none"
                />
              </div>

              <div className="flex gap-2 flex-wrap items-center">
                <Button
                  onClick={handleSaveEdits}
                  className="gap-2 bg-green-600 hover:bg-green-700"
                  disabled={isSaving}
                >
                  <Check className="h-4 w-4" />
                  Save Changes
                </Button>
                <Button
                  variant="outline"
                  onClick={() => {
                    setIsEditing(false)
                    setToolbarVisible(false)
                  }}
                  className="gap-2"
                >
                  <Edit2 className="h-4 w-4" />
                  Cancel
                </Button>
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              {/* View Mode - Constrained Container */}
              <div className="w-full border border-border rounded-lg bg-muted/30 overflow-hidden">
                <div className="min-h-[500px] max-h-[500px] w-full p-6 prose prose-sm dark:prose-invert max-w-none overflow-y-auto">
                  <div dangerouslySetInnerHTML={{ __html: sanitizedSummary }} />
                </div>
              </div>

              <div className="flex gap-2 flex-wrap items-center">
                <Button variant="outline" onClick={handleCopy} className="gap-2">
                  <Copy className="h-4 w-4" />
                  Copy
                </Button>
                <Button
                  variant="outline"
                  onClick={() => setIsEditing(true)}
                  className="gap-2"
                  disabled={isSaving || isGenerating}
                >
                  <Edit2 className="h-4 w-4" />
                  Edit
                </Button>
                <Button
                  variant="outline"
                  onClick={handleSave}
                  className="gap-2"
                  disabled={isSaving || isSummarySaved}
                >
                  <FileCheck className="h-4 w-4" />
                  {isSummarySaved ? "Saved" : "Save as Note"}
                </Button>
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button variant="outline" className="gap-2">
                      <Download className="h-4 w-4" />
                      Export
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end">
                    <DropdownMenuLabel>Export As</DropdownMenuLabel>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem onClick={() => handleExport("txt")}>
                      Text (.txt)
                    </DropdownMenuItem>
                    <DropdownMenuItem onClick={() => handleExport("pdf")}>
                      PDF (.pdf)
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
                <Button onClick={() => router.push("/summaries")} className="ml-auto" disabled={isSaving}>
                  Generate Another
                </Button>
              </div>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  )
}

export default function SummaryOutputPage() {
  return (
    <Suspense fallback={
      <div className="flex flex-col items-center justify-center min-h-screen gap-4">
        <Loader2 className="h-12 w-12 animate-spin text-primary" />
        <p className="text-lg font-medium">Loading...</p>
      </div>
    }>
      <SummaryOutputContent />
    </Suspense>
  )
}
