"use client"

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Search, ExternalLink, BookOpen, Video, FileText, Loader2, AlertCircle, Sparkles, Brain, ShieldCheck, GraduationCap, Info, Bookmark, BookmarkCheck, Library, Search as IconsSearch, Trash2, Link as LinkIcon, MoreVertical } from "lucide-react"
import { useState, useCallback, useMemo, useEffect } from "react"
import { Badge } from "@/components/ui/badge"
import { useToast } from "@/hooks/use-toast"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { sanitizeSearchQuery, sanitizeUserText } from "@/lib/text-security"
import { Switch } from "@/components/ui/switch"
import { Label } from "@/components/ui/label"
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip"
import { cn, formatDate } from "@/lib/utils"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { ScrollArea } from "@/components/ui/scroll-area"
import type { Note } from "@/types/note"
import { SortAsc, Clock, Tags, Type } from "lucide-react"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog"

interface SearchResult {
  title: string
  url: string
  description: string
  type: string
  icon: string
  badge?: string
  analysis?: {
    academicCredibility: number
    prerequisites: string[]
    mentorVerdict: string
    readingLevel: string
  }
}

// Suggested resources pool
const suggestedResourcesPool: SearchResult[] = [
  {
    title: "MDN Web Docs - JavaScript Guide",
    url: "https://developer.mozilla.org/en-US/docs/Web/JavaScript/Guide",
    description: "Comprehensive JavaScript documentation and guides for developers of all skill levels.",
    type: "Documentation",
    icon: "FileText",
  },
  {
    title: "React Official Documentation",
    url: "https://react.dev",
    description: "Learn React with official documentation, tutorials, and interactive examples.",
    type: "Documentation",
    icon: "FileText",
  },
  {
    title: "freeCodeCamp - Learn to Code",
    url: "https://www.freecodecamp.org",
    description: "Free online coding bootcamp with thousands of programming tutorials and exercises.",
    type: "Tutorial",
    icon: "BookOpen",
  },
  {
    title: "Khan Academy - Computer Programming",
    url: "https://www.khanacademy.org/computing/computer-programming",
    description: "Learn computer programming with interactive lessons and practice exercises.",
    type: "Tutorial",
    icon: "BookOpen",
  },
  {
    title: "CS50 - Harvard's Introduction to Computer Science",
    url: "https://cs50.harvard.edu",
    description: "Harvard's introductory course to computer science and programming.",
    type: "Course",
    icon: "Video",
  },
  {
    title: "Coursera - Free Courses",
    url: "https://www.coursera.org",
    description: "Access free courses from top universities and companies worldwide.",
    type: "Course",
    icon: "Video",
  },
  {
    title: "Stack Overflow - Programming Q&A",
    url: "https://stackoverflow.com",
    description: "Find answers to programming questions from a community of developers.",
    type: "Article",
    icon: "FileText",
  },
  {
    title: "GitHub Learning Lab",
    url: "https://lab.github.com",
    description: "Learn Git and GitHub through interactive, hands-on courses.",
    type: "Tutorial",
    icon: "BookOpen",
  },
  {
    title: "W3Schools - Web Development Tutorials",
    url: "https://www.w3schools.com",
    description: "Learn web development with HTML, CSS, JavaScript, and more.",
    type: "Tutorial",
    icon: "BookOpen",
  },
  {
    title: "YouTube - Programming Tutorials",
    url: "https://www.youtube.com/results?search_query=programming+tutorial",
    description: "Watch video tutorials on programming, web development, and software engineering.",
    type: "Video",
    icon: "Video",
  },
  {
    title: "Codecademy - Interactive Coding",
    url: "https://www.codecademy.com",
    description: "Learn to code interactively with hands-on exercises and projects.",
    type: "Tutorial",
    icon: "BookOpen",
  },
  {
    title: "Dev.to - Programming Articles",
    url: "https://dev.to",
    description: "Read articles from the developer community on various programming topics.",
    type: "Article",
    icon: "FileText",
  },
  {
    title: "JavaScript.info - Modern JavaScript Tutorial",
    url: "https://javascript.info",
    description: "Learn JavaScript from scratch with modern, comprehensive tutorials.",
    type: "Tutorial",
    icon: "BookOpen",
  },
  {
    title: "CSS-Tricks - Web Design & Development",
    url: "https://css-tricks.com",
    description: "Articles and tutorials on CSS, HTML, JavaScript, and web design.",
    type: "Article",
    icon: "FileText",
  },
  {
    title: "LeetCode - Coding Interview Practice",
    url: "https://leetcode.com",
    description: "Practice coding problems and prepare for technical interviews.",
    type: "Tutorial",
    icon: "BookOpen",
  },
  {
    title: "Medium - Programming Articles",
    url: "https://medium.com/tag/programming",
    description: "Read programming articles, tutorials, and tech stories from developers.",
    type: "Article",
    icon: "FileText",
  },
  {
    title: "edX - Free Online Courses",
    url: "https://www.edx.org",
    description: "Take free online courses from universities like MIT, Harvard, and more.",
    type: "Course",
    icon: "Video",
  },
  {
    title: "Udemy - Programming Courses",
    url: "https://www.udemy.com/topic/programming",
    description: "Learn programming with comprehensive video courses and projects.",
    type: "Course",
    icon: "Video",
  },
  {
    title: "GeeksforGeeks - Computer Science Portal",
    url: "https://www.geeksforgeeks.org",
    description: "Learn algorithms, data structures, and programming concepts with examples.",
    type: "Tutorial",
    icon: "BookOpen",
  },
  {
    title: "TypeScript Handbook",
    url: "https://www.typescriptlang.org/docs/handbook/intro.html",
    description: "Official TypeScript documentation and handbook for learning TypeScript.",
    type: "Documentation",
    icon: "FileText",
  },
]

export default function ResourcesPage() {
  const [searchQuery, setSearchQuery] = useState("")
  const [searchResults, setSearchResults] = useState<SearchResult[]>([])
  const [isLoading, setIsLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [hasSearched, setHasSearched] = useState(false)
  const [isAcademic, setIsAcademic] = useState(true)
  const [activeTab, setActiveTab] = useState("search") // "search" or "library"
  const [libraryResources, setLibraryResources] = useState<SearchResult[]>([])
  const [userNotes, setUserNotes] = useState<Note[]>([])
  const [analyzingIndex, setAnalyzingIndex] = useState<number | null>(null)
  const [savingIndex, setSavingIndex] = useState<number | null>(null)
  const [savedUrls, setSavedUrls] = useState<Set<string>>(new Set())
  const [warning, setWarning] = useState<string | null>(null)

  // Note Linker State
  const [isLinkModalOpen, setIsLinkModalOpen] = useState(false)
  const [resourceToLink, setResourceToLink] = useState<SearchResult | null>(null)
  const [noteSearch, setNoteSearch] = useState("")
  const [noteSort, setNoteSort] = useState<{ key: "title" | "date", direction: "asc" | "desc" }>({
    key: "date",
    direction: "desc"
  })
  const [isUnsaveDialogOpen, setIsUnsaveDialogOpen] = useState(false)
  const [urlToUnsave, setUrlToUnsave] = useState<string | null>(null)

  const { toast } = useToast()

  const suggestedResources = useMemo(() => {
    const shuffled = [...suggestedResourcesPool].sort(() => Math.random() - 0.5)
    return shuffled.slice(0, 8)
  }, [])

  const fetchLibrary = useCallback(async () => {
    setIsLoading(true)
    try {
      const response = await fetch("/api/resources/save")
      const data = await response.json()
      if (data.resources) {
        setLibraryResources(data.resources)
        setSavedUrls(new Set(data.resources.map((r: any) => r.url)))
      }
    } catch (err) {
      console.error("Failed to fetch library", err)
    } finally {
      setIsLoading(false)
    }
  }, [])

  const fetchNotes = useCallback(async () => {
    try {
      const response = await fetch("/api/notes")
      const data = await response.json()
      if (data.notes) {
        setUserNotes(data.notes.filter((n: Note) => !n.isFolder))
      }
    } catch (err) {
      console.error("Failed to fetch notes", err)
    }
  }, [])

  useEffect(() => {
    fetchLibrary()
    fetchNotes()
  }, [fetchLibrary, fetchNotes])

  const sortedNotes = useMemo(() => {
    let filtered = userNotes.filter(n =>
      n.title.toLowerCase().includes(noteSearch.toLowerCase()) ||
      n.category?.toLowerCase().includes(noteSearch.toLowerCase())
    )

    return [...filtered].sort((a, b) => {
      let comparison = 0
      if (noteSort.key === "title") {
        comparison = a.title.localeCompare(b.title)
      } else {
        // Default: date (timestamp)
        comparison = new Date(a.timestamp || 0).getTime() - new Date(b.timestamp || 0).getTime()
      }
      return noteSort.direction === "asc" ? comparison : -comparison
    })
  }, [userNotes, noteSearch, noteSort])

  const performSearch = useCallback(async (query: string) => {
    const sanitizedQuery = sanitizeSearchQuery(query)

    if (!sanitizedQuery) {
      setSearchResults([])
      setHasSearched(false)
      return
    }

    setIsLoading(true)
    setError(null)
    setWarning(null)
    setHasSearched(true)

    try {
      const response = await fetch(`/api/search?q=${encodeURIComponent(sanitizedQuery)}&mode=${isAcademic ? "academic" : "default"}`)
      const data = await response.json()

      if (!response.ok) {
        throw new Error(data.error || "Failed to search")
      }

      setSearchResults(data.results || [])
      if (data.warning) setWarning(data.warning)
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : "An error occurred while searching"
      setError(errorMessage)
      setSearchResults([])
      if (!errorMessage.includes("inappropriate content")) {
        toast({
          title: "Search Error",
          description: errorMessage,
          variant: "destructive",
        })
      }
    } finally {
      setIsLoading(false)
    }
  }, [toast, isAcademic])

  const handleAnalyze = async (resource: SearchResult, source: 'search' | 'library', index: number) => {
    if (resource.analysis || analyzingIndex !== null) return

    setAnalyzingIndex(index)
    try {
      const response = await fetch("/api/resources/analyze", {
        method: "POST",
        body: JSON.stringify({
          title: resource.title,
          description: resource.description,
          url: resource.url
        })
      })

      if (response.ok) {
        const analysis = await response.json()
        if (source === 'search') {
          const newResults = [...searchResults]
          newResults[index] = { ...newResults[index], analysis }
          setSearchResults(newResults)
        } else {
          const newLib = [...libraryResources]
          newLib[index] = { ...newLib[index], analysis }
          setLibraryResources(newLib)
        }
      }
    } catch (err) {
      console.error("Analysis failed", err)
    } finally {
      setAnalyzingIndex(null)
    }
  }

  const handleUnsave = async (url: string) => {
    try {
      const response = await fetch("/api/resources/save", {
        method: "DELETE",
        body: JSON.stringify({ url })
      })

      if (response.ok) {
        setSavedUrls(prev => {
          const next = new Set(prev)
          next.delete(url)
          return next
        })
        setLibraryResources(prev => prev.filter(r => r.url !== url))

        // Update local notes state to remove the link from all notes
        setUserNotes((prev: Note[]) =>
          prev.map((n: Note) => ({
            ...n,
            references: (n.references || []).filter((ref: any) => ref.url !== url)
          }))
        )

        toast({
          title: "Removed from Library",
          description: "Resource removed and unlinked from all notes.",
        })
      }
    } catch (err) {
      console.error("Unsave failed", err)
    }
  }

  const handleUnsaveClick = (url: string) => {
    const linkedNotes = userNotes.filter(n => (n.references || []).some((ref: any) => ref.url === url))

    if (linkedNotes.length > 0) {
      setUrlToUnsave(url)
      setIsUnsaveDialogOpen(true)
    } else {
      handleUnsave(url)
    }
  }

  const confirmUnsave = () => {
    if (urlToUnsave) {
      handleUnsave(urlToUnsave)
      setIsUnsaveDialogOpen(false)
      setUrlToUnsave(null)
    }
  }

  const handleSaveToggle = async (index: number) => {
    const resource = searchResults[index]
    const isSaved = savedUrls.has(resource.url)

    if (isSaved) {
      handleUnsaveClick(resource.url)
      return
    }

    if (savingIndex !== null) return

    setSavingIndex(index)
    try {
      const response = await fetch("/api/resources/save", {
        method: "POST",
        body: JSON.stringify({ resource })
      })

      if (response.ok) {
        setSavedUrls(prev => new Set([...prev, resource.url]))
        setLibraryResources(prev => [resource, ...prev])
        toast({
          title: "Saved to Library",
          description: "This resource is now bookmarked for your future study sessions.",
        })
      }
    } catch (err) {
      console.error("Save failed", err)
    } finally {
      setSavingIndex(null)
    }
  }

  const handleLinkToNote = async (noteId: number, resource: SearchResult) => {
    try {
      const response = await fetch("/api/resources/link", {
        method: "POST",
        body: JSON.stringify({
          noteId,
          resource: {
            title: resource.title,
            url: resource.url,
            type: resource.type,
            icon: resource.type === "Video" ? "Video" : "FileText",
          },
        }),
      })

      if (response.ok) {
        toast({
          title: "Link Successful",
          description: `Resource attached to your note.`,
        })

        // Instantly update the local notes state to reflect the link
        setUserNotes((prev: Note[]) =>
          prev.map((n: Note) =>
            n.id === noteId
              ? {
                ...n,
                references: [...(n.references || []), { title: resource.title, url: resource.url, type: resource.type, icon: resource.type === "Video" ? "Video" : "FileText" }],
              }
              : n,
          ),
        )
      }
    } catch (error) {
      console.error("Linking failed", error)
    }
  }

  const handleUnlinkNote = async (noteId: number, url: string) => {
    try {
      const response = await fetch("/api/resources/unlink", {
        method: "POST",
        body: JSON.stringify({ noteId, url })
      })

      if (response.ok) {
        toast({
          title: "Link Removed",
          description: "Resource unlinked from note.",
        })

        // Update local state
        setUserNotes((prev: Note[]) =>
          prev.map((n: Note) =>
            n.id === noteId
              ? {
                ...n,
                references: (n.references || []).filter((ref: any) => ref.url !== url),
              }
              : n,
          ),
        )
      }
    } catch (error) {
      console.error("Unlinking failed", error)
    }
  }

  const openLinkModal = (resource: SearchResult) => {
    setResourceToLink(resource)
    setIsLinkModalOpen(true)
  }

  const toggleSort = (key: "title" | "date") => {
    setNoteSort(prev => ({
      key,
      direction: prev.key === key && prev.direction === "desc" ? "asc" : "desc"
    }))
  }

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault()
    if (searchQuery.trim()) {
      performSearch(searchQuery)
    }
  }

  // Render a single resource card
  const renderResourceCard = (resource: SearchResult, index: number, isLibrary: boolean = false) => (
    <Card key={`${isLibrary ? 'lib' : 'search'}-${index}`} className="group border border-primary/5 bg-background/50 backdrop-blur-md overflow-hidden hover:border-primary/20 hover:shadow-xl transition-all rounded-2xl">
      <div className="flex flex-col md:flex-row">
        <div className="flex-1 p-6 space-y-4">
          <div className="flex items-start justify-between gap-4">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant="secondary" className="bg-primary/5 text-primary border-primary/10 font-bold uppercase tracking-tight h-5">
                  {resource.type}
                </Badge>
                {resource.badge && (
                  <Badge variant="outline" className="border-amber-500/50 text-amber-600 bg-amber-500/5">
                    {resource.badge}
                  </Badge>
                )}
                {resource.analysis?.readingLevel && (
                  <Badge variant="outline" className="text-[10px] border-primary/30 text-muted-foreground">
                    {resource.analysis.readingLevel}
                  </Badge>
                )}
              </div>
              <a
                href={resource.url}
                target="_blank"
                rel="noopener noreferrer"
                className="text-xl font-black text-foreground hover:text-primary transition-colors leading-tight inline-block"
              >
                {resource.title}
              </a>
            </div>
            <div className="flex gap-1 shrink-0">
              {isLibrary ? (
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-8 w-8 rounded-full hover:bg-destructive/10 text-muted-foreground hover:text-destructive"
                  onClick={() => handleUnsaveClick(resource.url)}
                >
                  <Trash2 className="h-4 w-4" />
                </Button>
              ) : (
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-8 w-8 rounded-full hover:bg-primary/10"
                  onClick={() => handleSaveToggle(index)}
                  disabled={savingIndex === index}
                >
                  {savingIndex === index ? (
                    <Loader2 className="h-4 w-4 animate-spin text-primary" />
                  ) : savedUrls.has(resource.url) ? (
                    <BookmarkCheck className="h-4 w-4 text-primary" />
                  ) : (
                    <Bookmark className="h-4 w-4 text-muted-foreground group-hover:text-primary transition-colors" />
                  )}
                </Button>
              )}

              <Button
                variant="ghost"
                size="icon"
                className="h-8 w-8 rounded-full hover:bg-primary/10"
                onClick={() => handleAnalyze(resource, isLibrary ? 'library' : 'search', index)}
                disabled={analyzingIndex === index || !!resource.analysis}
              >
                {analyzingIndex === index ? (
                  <Loader2 className="h-4 w-4 animate-spin text-primary" />
                ) : resource.analysis ? (
                  <ShieldCheck className="h-4 w-4 text-emerald-500" />
                ) : (
                  <Sparkles className="h-4 w-4 text-muted-foreground group-hover:text-primary transition-colors" />
                )}
              </Button>

              <Button
                variant="ghost"
                size="icon"
                className="h-8 w-8 rounded-full hover:bg-primary/10"
                onClick={() => openLinkModal(resource)}
              >
                <LinkIcon className="h-4 w-4 text-muted-foreground group-hover:text-primary transition-colors" />
              </Button>
            </div>
          </div>

          {resource.analysis ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 p-4 rounded-xl bg-muted/30 border border-primary/5">
              <div className="space-y-2">
                <div className="flex items-center gap-1.5 text-[10px] font-bold text-muted-foreground uppercase tracking-widest">
                  <Brain className="h-3 w-3 text-primary" />
                  Source Credibility
                </div>
                <div className="flex items-center gap-3">
                  <div className="flex-1 h-2 bg-muted rounded-full overflow-hidden">
                    <div
                      className={cn(
                        "h-full transition-all duration-1000",
                        resource.analysis.academicCredibility > 80 ? "bg-emerald-500" :
                          resource.analysis.academicCredibility > 50 ? "bg-amber-500" : "bg-red-500"
                      )}
                      style={{ width: `${resource.analysis.academicCredibility}%` }}
                    />
                  </div>
                  <span className="text-xs font-black w-8">{resource.analysis.academicCredibility}%</span>
                </div>
              </div>
              <div className="space-y-1.5">
                <div className="text-[10px] font-bold text-muted-foreground uppercase tracking-widest">Mentor's Verdict</div>
                <p className="text-xs leading-relaxed italic text-foreground font-medium">"{resource.analysis.mentorVerdict}"</p>
              </div>
              {resource.analysis.prerequisites.length > 0 && (
                <div className="col-span-1 sm:col-span-2 space-y-2 border-t border-primary/5 pt-3">
                  <div className="text-[10px] font-bold text-muted-foreground uppercase tracking-widest">Prerequisite Knowledge</div>
                  <div className="flex flex-wrap gap-1.5">
                    {resource.analysis.prerequisites.map((p, pi) => (
                      <Badge key={pi} variant="secondary" className="text-[9px] h-5 bg-background border-primary/10 text-primary font-medium">{p}</Badge>
                    ))}
                  </div>
                </div>
              )}
            </div>
          ) : (
            <p className="text-sm text-muted-foreground leading-relaxed line-clamp-2 italic">
              {resource.description}
            </p>
          )}

          <div className="flex items-center justify-between pt-2">
            <div className="flex items-center gap-2">
              <div className="w-6 h-6 rounded-full bg-primary/10 flex items-center justify-center">
                <IconsSearch className="h-3 w-3 text-primary" />
              </div>
              <span className="text-[11px] font-medium text-muted-foreground truncate max-w-[150px] md:max-w-none">
                {new URL(resource.url).hostname}
              </span>
            </div>
            <Button variant="link" size="sm" asChild className="p-0 h-auto text-primary font-bold hover:no-underline underline-offset-4 hover:underline">
              <a href={resource.url} target="_blank" rel="noopener noreferrer" className="flex items-center gap-1.5">
                Full Resource
                <ExternalLink className="h-3.5 w-3.5" />
              </a>
            </Button>
          </div>
        </div>
      </div>
    </Card>
  )

  return (
    <div className="max-w-6xl mx-auto space-y-10 pb-20">
      <div className="fixed inset-0 pointer-events-none opacity-20 -z-10">
        <div className="absolute top-1/4 left-1/4 w-96 h-96 bg-primary/20 rounded-full blur-[120px] animate-pulse" />
        <div className="absolute bottom-1/4 right-1/4 w-96 h-96 bg-secondary/20 rounded-full blur-[120px] animate-pulse delay-700" />
      </div>

      <div className="relative overflow-hidden rounded-[2.5rem] bg-gradient-to-br from-primary/15 via-background to-secondary/15 border border-primary/10 p-10 md:p-16 shadow-2xl">
        <div className="absolute top-0 right-0 w-80 h-80 bg-primary/10 rounded-full blur-[100px] -mr-40 -mt-40" />
        <div className="absolute bottom-0 left-0 w-80 h-80 bg-secondary/10 rounded-full blur-[100px] -ml-40 -mb-40" />

        <div className="relative z-10 text-center space-y-6 max-w-3xl mx-auto">
          <h1 className="text-5xl md:text-7xl font-black tracking-tighter text-foreground leading-[0.9] pb-2">
            Scholarly <span className="text-transparent bg-clip-text bg-gradient-to-r from-primary via-primary to-primary italic pr-4">Discovery</span>
          </h1>
          <p className="text-muted-foreground text-xl md:text-2xl font-light italic leading-relaxed">
            Search peer-reviewed repositories, journals, and technical documentation with AI-driven source validation.
          </p>
        </div>

        <div className="relative z-10 mt-12 max-w-2xl mx-auto">
          <form onSubmit={handleSearch} className="relative group perspective-1000">
            <div className="absolute -inset-2 bg-gradient-to-r from-primary/30 to-secondary/30 rounded-[2rem] blur-xl opacity-0 group-hover:opacity-100 transition duration-700" />
            <div className="relative flex items-center bg-card/80 backdrop-blur-xl border-2 border-primary/10 rounded-3xl shadow-2xl overflow-hidden focus-within:border-primary/50 transition-all duration-300">
              <div className="pl-6 text-primary">
                <IconsSearch className="h-6 w-6 opacity-70" />
              </div>
              <Input
                placeholder={isAcademic ? "Search scholarly papers, journals, university repos..." : "Search for resources, tutorials, articles..."}
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="flex-1 border-0 focus-visible:ring-0 text-xl font-medium h-16 bg-transparent placeholder:text-muted-foreground/50"
              />
              <Button type="submit" size="lg" className="h-16 px-10 rounded-none font-black text-lg transition-all active:scale-95" disabled={isLoading}>
                {isLoading ? <Loader2 className="h-6 w-6 animate-spin" /> : "DISCOVER"}
              </Button>
            </div>
          </form>

          <div className="mt-6 flex flex-wrap items-center justify-center gap-8">
            <div className="flex items-center space-x-3 bg-background/50 backdrop-blur-sm px-5 py-2.5 rounded-2xl border border-primary/10">
              <Switch
                id="academic-mode"
                checked={isAcademic}
                onCheckedChange={setIsAcademic}
                className="data-[state=checked]:bg-primary"
              />
              <Label htmlFor="academic-mode" className="text-sm font-bold cursor-pointer flex items-center gap-2 group">
                <IconsSearch className={cn("h-4 w-4 transition-all group-hover:scale-110", isAcademic ? "text-primary" : "text-muted-foreground")} />
                Scholarly Sources
                <TooltipProvider>
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <Info className="h-3.5 w-3.5 text-muted-foreground hover:text-primary transition-colors cursor-help" />
                    </TooltipTrigger>
                    <TooltipContent className="max-w-[280px] p-4 bg-popover text-popover-foreground backdrop-blur-md border-primary/20 shadow-2xl rounded-2xl">
                      <p className="text-xs font-medium leading-relaxed">
                        Filters strictly for <span className="text-primary font-bold">.edu</span>, <span className="text-primary font-bold">scholarly journals</span>, and peer-reviewed repositories. Excludes forums (Reddit/Quora) for higher source quality.
                      </p>
                    </TooltipContent>
                  </Tooltip>
                </TooltipProvider>
              </Label>
            </div>
          </div>
        </div>
      </div>

      <Tabs value={activeTab} onValueChange={setActiveTab} className="w-full">
        <div className="flex justify-center mb-10">
          <TabsList className="bg-muted/30 p-1.5 border border-primary/10 rounded-2xl h-14 shadow-xl backdrop-blur-sm">
            <TabsTrigger value="search" className="rounded-xl px-10 py-3 data-[state=active]:bg-background data-[state=active]:text-primary data-[state=active]:shadow-lg transition-all duration-300 font-bold gap-3 text-base">
              <IconsSearch className="h-4 w-4" />
              Discover
            </TabsTrigger>
            <TabsTrigger value="library" className="rounded-xl px-10 py-3 data-[state=active]:bg-background data-[state=active]:text-primary data-[state=active]:shadow-lg transition-all duration-300 font-bold gap-3 text-base group">
              <Library className="h-4 w-4" />
              My Library
              {libraryResources.length > 0 && (
                <Badge className="ml-1 h-5 min-w-[20px] px-1.5 bg-primary group-data-[state=active]:bg-primary text-[10px] font-black">
                  {libraryResources.length}
                </Badge>
              )}
            </TabsTrigger>
          </TabsList>
        </div>

        <TabsContent value="search" className="space-y-10 mt-0 animate-in fade-in slide-in-from-bottom-4 duration-700">
          {error && (
            <Alert variant="destructive" className="rounded-[2rem] border-2 border-destructive/20 bg-destructive/5 backdrop-blur-xl p-6">
              <AlertCircle className="h-6 w-6" />
              <AlertTitle className="font-black text-lg mb-1">Search Error</AlertTitle>
              <AlertDescription className="text-base font-medium opacity-90">{error}</AlertDescription>
            </Alert>
          )}

          {warning && (
            <Alert className="rounded-[2rem] border-2 border-primary/20 bg-primary/5 backdrop-blur-xl p-6 animate-pulse-slow">
              <Brain className="h-6 w-6 text-primary" />
              <AlertTitle className="font-black text-lg text-primary mb-1">Educational Pivot</AlertTitle>
              <AlertDescription className="text-base font-medium italic opacity-90">{warning}</AlertDescription>
            </Alert>
          )}

          {isLoading && (
            <div className="flex flex-col items-center justify-center py-20 animate-in zoom-in-50">
              <div className="relative mb-6">
                <div className="absolute inset-0 bg-primary/20 rounded-full blur-2xl animate-pulse" />
                <Loader2 className="h-16 w-16 animate-spin text-primary relative" />
              </div>
              <p className="text-2xl font-black tracking-tight text-foreground">Scouring the Internet</p>
              <p className="text-muted-foreground font-medium mt-1 italic">Finding the highest quality academic sources...</p>
            </div>
          )}

          {!hasSearched && !isLoading && !error && (
            <div className="space-y-8 animate-in fade-in duration-1000">
              <div className="flex items-center justify-between px-4">
                <h3 className="text-2xl font-black flex items-center gap-3 tracking-tight">
                  <Sparkles className="h-6 w-6 text-primary" />
                  Picks for your Focus
                </h3>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
                {suggestedResources.map((resource, i) => (
                  <Card
                    key={`suggested-${i}`}
                    className="group relative border border-primary/5 bg-background/40 backdrop-blur-md hover:border-primary/20 hover:shadow-2xl transition-all duration-500 cursor-pointer rounded-[2rem] overflow-hidden p-1"
                    onClick={() => performSearch(resource.title)}
                  >
                    <div className="h-32 bg-muted/20 flex items-center justify-center group-hover:bg-primary/5 transition-all duration-500 rounded-[1.8rem]">
                      <GraduationCap className="h-12 w-12 text-muted-foreground group-hover:text-primary transition-all duration-500 group-hover:scale-110 opacity-30 group-hover:opacity-100" />
                    </div>
                    <CardHeader className="p-5 pt-4">
                      <Badge variant="secondary" className="w-fit mb-3 text-[9px] h-5 font-black tracking-widest uppercase">
                        {resource.type}
                      </Badge>
                      <CardTitle className="text-sm font-bold line-clamp-2 leading-relaxed group-hover:text-primary transition-colors">
                        {resource.title}
                      </CardTitle>
                    </CardHeader>
                  </Card>
                ))}
              </div>
            </div>
          )}

          {searchResults.length > 0 && !isLoading && (
            <div className="grid gap-6">
              {searchResults.map((resource, i) => renderResourceCard(resource, i))}
            </div>
          )}

          {hasSearched && searchResults.length === 0 && !isLoading && !error && (
            <Card className="border-dashed h-64 flex flex-col items-center justify-center rounded-[3rem] bg-muted/10 opacity-60">
              <div className="p-4 bg-muted/50 rounded-full mb-4">
                <Search className="h-10 w-10 text-muted-foreground opacity-30" />
              </div>
              <h3 className="text-lg font-bold">No academic results matched</h3>
              <p className="text-muted-foreground text-sm">Try broadening your search terms or turning off Academic Mode.</p>
            </Card>
          )}
        </TabsContent>

        <TabsContent value="library" className="space-y-8 mt-0 animate-in fade-in slide-in-from-bottom-4 duration-700">
          <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-4 px-4">
            <div>
              <h3 className="text-2xl font-black tracking-tight">Saved Findings</h3>
              <p className="text-muted-foreground text-sm font-medium">Archived research and academic references.</p>
            </div>
            {libraryResources.length > 0 && (
              <p className="text-xs font-bold text-muted-foreground bg-muted/50 px-3 py-1.5 rounded-lg border border-primary/5 uppercase tracking-widest">
                {libraryResources.length} References Stored
              </p>
            )}
          </div>

          {libraryResources.length === 0 && !isLoading ? (
            <Card className="border-dashed h-80 flex flex-col items-center justify-center rounded-[3rem] bg-muted/10">
              <div className="p-6 bg-muted/50 rounded-full mb-6">
                <Library className="h-12 w-12 text-muted-foreground opacity-30" />
              </div>
              <h3 className="text-xl font-bold mb-2">Your Library is Empty</h3>
              <p className="text-muted-foreground text-sm max-w-sm text-center px-8">
                Items you save from your research session will appear here for long-term reference.
              </p>
              <Button variant="outline" className="mt-8 rounded-xl font-bold border-primary/20 hover:bg-primary/5 hover:text-primary" onClick={() => setActiveTab('search')}>
                Start Discovering
              </Button>
            </Card>
          ) : (
            <div className="grid gap-6">
              {libraryResources.map((resource, i) => renderResourceCard(resource, i, true))}
            </div>
          )}
        </TabsContent>
      </Tabs>
      <Dialog open={isLinkModalOpen} onOpenChange={setIsLinkModalOpen}>
        <DialogContent className="max-w-3xl p-0 overflow-hidden rounded-[2.5rem] border-primary/10 shadow-2xl flex flex-col h-[85vh]">
          <DialogHeader className="p-8 pb-4 bg-primary/5 border-b border-primary/10 shrink-0">
            <div className="flex items-center gap-3 mb-2">
              <div className="w-10 h-10 rounded-full bg-background flex items-center justify-center shadow-sm">
                <LinkIcon className="h-5 w-5 text-primary" />
              </div>
              <div>
                <DialogTitle className="text-2xl font-black tracking-tighter">Link to Research Note</DialogTitle>
                <DialogDescription className="text-xs font-bold text-muted-foreground uppercase tracking-widest">Connect research to your study notes</DialogDescription>
              </div>
            </div>
          </DialogHeader>

          <div className="flex-1 flex flex-col min-h-0 bg-background overflow-hidden">
            {/* Search & Sort - Fixed Section */}
            <div className="p-6 pb-2 space-y-6 shrink-0 border-b border-primary/5">
              <div className="relative w-full">
                <IconsSearch className="absolute left-4 top-1/2 -translate-y-1/2 h-5 w-5 text-muted-foreground" />
                <input
                  placeholder="Search your notes by title or category..."
                  className="w-full pl-12 h-14 rounded-2xl bg-muted/30 border border-primary/5 focus:outline-none focus:ring-2 focus:ring-primary/20 text-base"
                  value={noteSearch}
                  onChange={(e) => setNoteSearch(e.target.value)}
                />
              </div>
              <div className="flex items-center gap-2 bg-muted/30 p-1.5 rounded-2xl border border-primary/5 w-fit">
                <Button
                  variant={noteSort.key === 'date' ? 'secondary' : 'ghost'}
                  size="sm"
                  className="h-10 px-4 rounded-xl text-[10px] font-black uppercase tracking-wider gap-2"
                  onClick={() => toggleSort('date')}
                >
                  <Clock className="h-4 w-4" />
                  Modified
                  <span className="opacity-50 min-w-[12px]">{noteSort.key === 'date' ? (noteSort.direction === 'asc' ? '↑' : '↓') : ''}</span>
                </Button>
                <Button
                  variant={noteSort.key === 'title' ? 'secondary' : 'ghost'}
                  size="sm"
                  className="h-10 px-4 rounded-xl text-[10px] font-black uppercase tracking-wider gap-2"
                  onClick={() => toggleSort('title')}
                >
                  <SortAsc className="h-4 w-4" />
                  Title
                  <span className="opacity-50 min-w-[12px]">{noteSort.key === 'title' ? (noteSort.direction === 'asc' ? '↑' : '↓') : ''}</span>
                </Button>
              </div>
            </div>

            <div
              id="link-modal-scroll-container"
              className="flex-1 overflow-y-scroll overflow-x-hidden p-6 scroll-smooth"
              style={{
                scrollbarWidth: 'auto',
                scrollbarColor: '#D1D5DB #F9FAFB'
              }}
            >
              <div className="space-y-3 pb-32">
                {sortedNotes.length === 0 ? (
                  <div className="flex flex-col items-center justify-center h-64 opacity-40">
                    <FileText className="h-12 w-12 mb-4" />
                    <p className="font-bold">No notes found matching your search</p>
                  </div>
                ) : (
                  sortedNotes.map(note => {
                    const isAlreadyLinked = note.references?.some((ref: any) => ref.url === resourceToLink?.url)
                    return (
                      <div
                        key={note.id}
                        className={cn(
                          "group p-4 rounded-2xl border transition-all flex items-center justify-between gap-4 w-full",
                          isAlreadyLinked
                            ? "bg-destructive/5 border-destructive/20 opacity-95 shadow-sm"
                            : "bg-muted/20 border-primary/5 hover:border-primary/20 hover:bg-primary/5 cursor-pointer"
                        )}
                        onClick={() => {
                          if (isAlreadyLinked) {
                            resourceToLink && handleUnlinkNote(note.id, resourceToLink.url)
                            return
                          }
                          resourceToLink && handleLinkToNote(note.id, resourceToLink)
                        }}
                      >
                        <div className="flex items-center gap-4 min-w-0 flex-1">
                          <div className={cn(
                            "w-10 h-10 rounded-xl border flex items-center justify-center shrink-0 transition-colors",
                            isAlreadyLinked
                              ? "bg-destructive/10 border-destructive/20"
                              : "bg-background border-primary/10 group-hover:bg-primary/10 group-hover:border-primary/20"
                          )}>
                            <FileText className={cn("h-5 w-5", isAlreadyLinked ? "text-destructive" : "text-muted-foreground group-hover:text-primary")} />
                          </div>
                          <div className="min-w-0 flex-1 flex flex-col justify-center">
                            <h4 className={cn("font-bold text-base transition-colors break-words whitespace-normal leading-snug mb-1", isAlreadyLinked ? "text-destructive" : "group-hover:text-primary")}>
                              {note.title}
                            </h4>
                            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground font-medium w-full">
                              <span className="flex items-center gap-1 shrink-0">
                                <Tags className="h-3 w-3" />
                                {note.category}
                              </span>
                              <span className="flex items-center gap-1 shrink-0">
                                <Clock className="h-3 w-3" />
                                {formatDate(note.timestamp)}
                              </span>
                            </div>
                          </div>
                        </div>
                        <div className="shrink-0 flex items-center">
                          {isAlreadyLinked ? (
                            <Badge variant="outline" className="bg-destructive/10 text-destructive border-destructive/20 font-black text-[10px] px-2 py-0.5 rounded-lg group-hover:bg-destructive group-hover:text-white transition-all cursor-pointer">
                              REMOVE
                            </Badge>
                          ) : (
                            <Button variant="secondary" size="sm" className="rounded-xl font-bold text-xs bg-primary/20 text-primary hover:bg-primary/30 transition-all whitespace-nowrap px-4 border border-primary/10">
                              LINK
                            </Button>
                          )}
                        </div>
                      </div>
                    )
                  })
                )}
              </div>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* Forced Global Scrollbar Style */}
      <style jsx global>{`
        #link-modal-scroll-container::-webkit-scrollbar {
          width: 8px !important;
          height: 8px !important;
          display: block !important;
        }
        #link-modal-scroll-container::-webkit-scrollbar-track {
          background: #F9FAFB !important;
          border-radius: 10px !important;
        }
        #link-modal-scroll-container::-webkit-scrollbar-thumb {
          background: #D1D5DB !important;
          border-radius: 10px !important;
          border: 2px solid #F9FAFB !important;
        }
        #link-modal-scroll-container::-webkit-scrollbar-thumb:hover {
          background: #9CA3AF !important;
        }
      `}</style>
      <AlertDialog open={isUnsaveDialogOpen} onOpenChange={setIsUnsaveDialogOpen}>
        <AlertDialogContent className="rounded-[2.5rem] border-primary/10 shadow-2xl max-w-md">
          <AlertDialogHeader>
            <div className="flex items-center gap-3 mb-2">
              <div className="w-10 h-10 rounded-full bg-destructive/10 flex items-center justify-center">
                <AlertCircle className="h-5 w-5 text-destructive" />
              </div>
              <AlertDialogTitle className="text-xl font-black tracking-tight">Unlink Resource?</AlertDialogTitle>
            </div>
            <AlertDialogDescription className="text-sm font-medium text-muted-foreground leading-relaxed">
              This resource is currently linked to one or more of your notes. Unsaving it will <strong>permanently unlink</strong> it from all associated notes.
              <br /><br />
              Are you sure you want to remove it from your library?
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter className="gap-2 sm:gap-0">
            <AlertDialogCancel className="rounded-xl font-bold uppercase tracking-widest text-[10px] h-11">Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={confirmUnsave}
              className="rounded-xl font-bold uppercase tracking-widest text-[10px] h-11 bg-destructive hover:bg-destructive/90 text-white"
            >
              Unsave & Unlink
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div >
  )
}
