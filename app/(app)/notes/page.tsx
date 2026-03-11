"use client"

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { FileText, Search, Edit, Trash2, Calendar, MoreVertical, Star, Archive, Copy, Download } from "lucide-react"
import { useState, useEffect } from "react"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Badge } from "@/components/ui/badge"
import { useRouter } from "next/navigation"
import { cn, formatDate } from "@/lib/utils"
import { sanitizeSearchQuery } from "@/lib/text-security"
import { Note } from "@/types/note"
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuTrigger,
  ContextMenuSeparator,
} from "@/components/ui/context-menu"
import { toast } from "@/hooks/use-toast"

export default function NotesPage() {
  const router = useRouter()
  const [notes, setNotes] = useState<Note[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [searchQuery, setSearchQuery] = useState("")
  const [filterTopic, setFilterTopic] = useState("all")
  const [timePeriod, setTimePeriod] = useState("all")

  useEffect(() => {
    const fetchNotes = async () => {
      try {
        const response = await fetch("/api/notes")
        if (response.ok) {
          const data = await response.json()
          // Only show non-deleted, non-archived notes if that's the intention
          setNotes(data.notes.filter((n: Note) => !n.deleted && !n.archived))
        }
      } catch (error) {
        console.error("Failed to fetch notes:", error)
      } finally {
        setIsLoading(false)
      }
    }
    fetchNotes()
  }, [])

  const getTimeFilteredNotes = () => {
    const now = new Date()
    const oneWeekAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000)
    const oneMonthAgo = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000)
    const oneYearAgo = new Date(now.getTime() - 365 * 24 * 60 * 60 * 1000)

    return notes.filter((note) => {
      const noteDate = new Date(note.updatedAt || note.createdAt || Date.now())

      switch (timePeriod) {
        case "week":
          return noteDate >= oneWeekAgo
        case "month":
          return noteDate >= oneMonthAgo
        case "year":
          return noteDate >= oneYearAgo
        case "all":
        default:
          return true
      }
    })
  }

  const filteredNotes = getTimeFilteredNotes().filter((note) => {
    const matchesSearch =
      note.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
      (note.content && note.content.toLowerCase().includes(searchQuery.toLowerCase()))
    const matchesTopic = filterTopic === "all" || note.category === filterTopic
    return matchesSearch && matchesTopic
  })

  // Get unique categories for filter
  const allCategories = Array.from(new Set(notes.map(n => n.category))).filter(Boolean)

  const handleNoteAction = async (noteId: number, action: string) => {
    // Basic implementations for the context menu
    try {
      if (action === "star") {
        const note = notes.find(n => n.id === noteId)
        await fetch(`/api/notes/${noteId}`, {
          method: "PATCH",
          body: JSON.stringify({ starred: !note?.starred })
        })
        setNotes(prev => prev.map(n => n.id === noteId ? { ...n, starred: !n.starred } : n))
      } else if (action === "delete") {
        await fetch(`/api/notes/${noteId}`, { method: "DELETE" })
        setNotes(prev => prev.filter(n => n.id !== noteId))
        toast({ title: "Note Deleted", description: "Note moved to trash." })
      }
    } catch (err) {
      console.error(`Action ${action} failed`, err)
    }
  }

  return (
    <div className="space-y-6 w-full overflow-x-hidden">
      <div>
        <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-balance">Saved Notes</h2>
        <p className="text-sm sm:text-base text-muted-foreground mt-2">Manage and organize your study materials</p>
      </div>

      <Card>
        <CardHeader>
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <CardTitle className="text-lg sm:text-xl">All Notes</CardTitle>
              <CardDescription className="text-sm">{filteredNotes.length} notes found</CardDescription>
            </div>
            <div className="flex flex-col gap-2 sm:flex-row">
              <div className="relative w-full sm:w-auto">
                <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  placeholder="Search notes..."
                  className="pl-9 w-full sm:w-[200px]"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(sanitizeSearchQuery(e.target.value))}
                />
              </div>
              <Select value={timePeriod} onValueChange={setTimePeriod}>
                <SelectTrigger className="w-full sm:w-[150px]">
                  <SelectValue placeholder="Time period" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Time</SelectItem>
                  <SelectItem value="week">This Week</SelectItem>
                  <SelectItem value="month">This Month</SelectItem>
                  <SelectItem value="year">This Year</SelectItem>
                </SelectContent>
              </Select>
              <Select value={filterTopic} onValueChange={setFilterTopic}>
                <SelectTrigger className="w-full sm:w-[150px]">
                  <SelectValue placeholder="Filter by category" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Categories</SelectItem>
                  {allCategories.map(cat => (
                    <SelectItem key={cat} value={cat}>{cat}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
        </CardHeader>
        <CardContent>
          <div className="space-y-3">
            {isLoading ? (
              <div className="flex flex-col items-center justify-center py-20 text-muted-foreground opacity-50">
                <FileText className="h-10 w-10 mb-2 animate-pulse" />
                <p>Loading your notes...</p>
              </div>
            ) : filteredNotes.length === 0 ? (
              <div className="text-center py-20 text-muted-foreground bg-muted/20 rounded-xl border border-dashed border-primary/10">
                <FileText className="h-12 w-12 mx-auto mb-4 opacity-20" />
                <p className="font-medium">No notes found matching your criteria.</p>
              </div>
            ) : (
              filteredNotes.map((note) => (
                <ContextMenu key={note.id}>
                  <ContextMenuTrigger>
                    <Card
                      className="hover:bg-accent transition-all cursor-pointer border-primary/5 hover:border-primary/20 group relative overflow-hidden"
                      onClick={() => router.push(`/create-notes?noteId=${note.id}`)}
                    >
                      <CardContent className="p-3 sm:p-4">
                        <div className="flex flex-col xs:flex-row items-start justify-between gap-3 xs:gap-4">
                          <div className="flex items-start gap-4 flex-1 min-w-0 w-full">
                            <div className="p-2.5 bg-primary/5 group-hover:bg-primary/10 rounded-xl mt-1 shrink-0 transition-colors">
                              <FileText className="h-5 w-5 text-primary/70" />
                            </div>
                            <div className="flex-1 min-w-0">
                              <h3 className="font-bold text-sm sm:text-base mb-1 truncate text-foreground/90 group-hover:text-primary transition-colors">{note.title}</h3>
                              <p className="text-xs sm:text-sm text-muted-foreground line-clamp-1 mb-2 opacity-70">
                                {note.content ? note.content.substring(0, 150) : "No content yet..."}
                              </p>
                              <div className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground/60 font-medium">
                                <Badge variant="secondary" className="font-bold text-[10px] tracking-tighter uppercase px-2 py-0 h-4 bg-muted/50">
                                  {note.category}
                                </Badge>
                                <div className="flex items-center gap-1.5 grayscale opacity-70">
                                  <Calendar className="h-3.5 w-3.5" />
                                  {formatDate(note.updatedAt || note.createdAt || note.timestamp)}
                                </div>
                                {note.starred && (
                                  <div className="flex items-center gap-1 text-yellow-500">
                                    <Star className="h-3 w-3 fill-current" />
                                    <span>Starred</span>
                                  </div>
                                )}
                              </div>
                            </div>
                          </div>
                          <div className="flex gap-1 self-end xs:self-start shrink-0 opacity-0 group-hover:opacity-100 transition-opacity">
                            <Button
                              variant="ghost"
                              size="icon"
                              className="h-8 w-8 rounded-lg"
                              onClick={(e) => {
                                e.stopPropagation()
                                router.push(`/create-notes?noteId=${note.id}`)
                              }}
                            >
                              <Edit className="h-4 w-4" />
                            </Button>
                            <Button
                              variant="ghost"
                              size="icon"
                              className="h-8 w-8 rounded-lg text-destructive hover:text-white hover:bg-destructive transition-all"
                              onClick={(e) => {
                                e.stopPropagation()
                                handleNoteAction(note.id, "delete")
                              }}
                            >
                              <Trash2 className="h-4 w-4" />
                            </Button>
                          </div>
                        </div>
                      </CardContent>
                    </Card>
                  </ContextMenuTrigger>
                  <ContextMenuContent className="w-56">
                    <ContextMenuItem onClick={() => router.push(`/create-notes?noteId=${note.id}`)}>
                      <Edit className="mr-2 h-4 w-4" /> Open Editor
                    </ContextMenuItem>
                    <ContextMenuItem onClick={() => handleNoteAction(note.id, "star")}>
                      <Star className={cn("mr-2 h-4 w-4", note.starred && "fill-yellow-500 text-yellow-500")} />
                      {note.starred ? "Unstar" : "Star"}
                    </ContextMenuItem>
                    <ContextMenuSeparator />
                    <ContextMenuItem disabled>
                      <Copy className="mr-2 h-4 w-4" /> Duplicate
                    </ContextMenuItem>
                    <ContextMenuItem disabled>
                      <Download className="mr-2 h-4 w-4" /> Export
                    </ContextMenuItem>
                    <ContextMenuSeparator />
                    <ContextMenuItem
                      className="text-destructive focus:bg-destructive focus:text-white"
                      onClick={() => handleNoteAction(note.id, "delete")}
                    >
                      <Trash2 className="mr-2 h-4 w-4" /> Delete
                    </ContextMenuItem>
                  </ContextMenuContent>
                </ContextMenu>
              ))
            )}
          </div>
        </CardContent>
      </Card>
    </div>
  )
}
