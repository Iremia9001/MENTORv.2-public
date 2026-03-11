"use client"

import { Card, CardContent } from "@/components/ui/card"
import { Sparkles, FileText, ImageIcon, Star } from "lucide-react"
import { useState } from "react"
import { useRouter } from "next/navigation"
import { FileSelectDialog } from "./file-select-dialog"
import type { Note } from "@/types/note"

interface AILearningCardsProps {
  notes: Note[]
}

export function AILearningCards({ notes }: AILearningCardsProps) {
  const router = useRouter()
  const [fileDialogOpen, setFileDialogOpen] = useState(false)
  const [dialogType, setDialogType] = useState<"summary" | "quiz" | "study">("summary")

  const handleCardClick = (type: "summary" | "quiz" | "study" | "progress") => {
    if (type === "progress") {
      router.push("/performance")
      return
    }

    setDialogType(type)
    setFileDialogOpen(true)
  }

  const handleFileSelect = (note: Note) => {
    switch (dialogType) {
      case "summary":
        // Navigate to summaries page with the selected note
        router.push(`/summaries?noteId=${note.id}`)
        break
      case "quiz":
        // Navigate to quizzes page with the selected note
        router.push(`/quizzes?noteId=${note.id}`)
        break
      case "study":
        // Navigate to chat page with the selected note as reference
        router.push(`/chat?noteId=${note.id}`)
        break
    }
  }

  const getDialogTitle = () => {
    switch (dialogType) {
      case "summary":
        return "Generate Summary"
      case "quiz":
        return "Create Quiz"
      case "study":
        return "Study with AI"
      default:
        return "Select File"
    }
  }

  const getDialogDescription = () => {
    switch (dialogType) {
      case "summary":
        return "Please choose a note to generate a summary"
      case "quiz":
        return "Please choose a note to create a quiz"
      case "study":
        return "Please choose a note to study with AI"
      default:
        return "Please choose a file or folder"
    }
  }

  const getActionLabel = () => {
    switch (dialogType) {
      case "summary":
        return "Generate Summary"
      case "quiz":
        return "Generate Quiz"
      case "study":
        return "Start Study"
      default:
        return "Generate"
    }
  }

  return (
    <>
      <div className="space-y-4">
        <div className="flex items-center gap-2 text-sm text-muted-foreground">
          <Sparkles className="h-4 w-4" />
          <span>AI-Powered Learning</span>
        </div>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Card
            className="hover:bg-accent/50 transition-colors cursor-pointer"
            onClick={() => handleCardClick("summary")}
          >
            <CardContent className="p-6">
              <div className="space-y-2">
                <div className="p-2 bg-primary/10 rounded-lg w-fit">
                  <Sparkles className="h-5 w-5 text-primary" />
                </div>
                <h3 className="font-semibold">Generate Summary</h3>
                <p className="text-sm text-muted-foreground">AI-powered note summaries</p>
              </div>
            </CardContent>
          </Card>
          <Card
            className="hover:bg-accent/50 transition-colors cursor-pointer"
            onClick={() => handleCardClick("quiz")}
          >
            <CardContent className="p-6">
              <div className="space-y-2">
                <div className="p-2 bg-accent/50 rounded-lg w-fit">
                  <FileText className="h-5 w-5 text-accent-foreground" />
                </div>
                <h3 className="font-semibold">Create Quiz</h3>
                <p className="text-sm text-muted-foreground">Test your knowledge</p>
              </div>
            </CardContent>
          </Card>
          <Card
            className="hover:bg-accent/50 transition-colors cursor-pointer"
            onClick={() => handleCardClick("study")}
          >
            <CardContent className="p-6">
              <div className="space-y-2">
                <div className="p-2 bg-green-500/10 rounded-lg w-fit">
                  <ImageIcon className="h-5 w-5 text-green-600" />
                </div>
                <h3 className="font-semibold">Study with AI</h3>
                <p className="text-sm text-muted-foreground">Interactive learning assistant</p>
              </div>
            </CardContent>
          </Card>
          <Card
            className="hover:bg-accent/50 transition-colors cursor-pointer"
            onClick={() => handleCardClick("progress")}
          >
            <CardContent className="p-6">
              <div className="space-y-2">
                <div className="p-2 bg-purple-500/10 rounded-lg w-fit">
                  <Star className="h-5 w-5 text-purple-600" />
                </div>
                <h3 className="font-semibold">Track Progress</h3>
                <p className="text-sm text-muted-foreground">Monitor your learning</p>
              </div>
            </CardContent>
          </Card>
        </div>
      </div>

      <FileSelectDialog
        open={fileDialogOpen}
        onOpenChange={setFileDialogOpen}
        notes={notes}
        onSelect={handleFileSelect}
        title={getDialogTitle()}
        description={getDialogDescription()}
        actionLabel={getActionLabel()}
      />
    </>
  )
}

