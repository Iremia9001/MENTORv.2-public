"use client"

import React, { createContext, useContext, useState, useEffect, useCallback } from "react"
import type { Note } from "@/types/note"

interface NotesContextType {
  notes: Note[]
  setNotes: React.Dispatch<React.SetStateAction<Note[]>>
  handleStar: (noteId: number) => void
  handleArchive: (noteId: number) => void
  handleUnarchive: (noteId: number) => void
  handleDelete: (noteId: number) => void
  handleRestore: (noteId: number, options?: { parentFolderId?: number | null }) => void
  handlePermanentDelete: (noteId: number) => void
  refreshNotes: () => Promise<void>
  isLoading: boolean
}

const NotesContext = createContext<NotesContextType | undefined>(undefined)

const normalizeTitle = (value: string) => value.trim().toLowerCase()

const stripCounterSuffix = (value: string) => {
  const match = value.trim().match(/^(.*?)(?:\s\((\d+)\))?$/)
  if (!match) return value.trim()
  return match[1].trim() || value.trim()
}

async function fetchNotesFromApi(): Promise<Note[]> {
  try {
    const res = await fetch("/api/notes", {
      method: "GET",
      headers: {
        "Content-Type": "application/json",
      },
    })

    if (!res.ok) {
      console.error("Failed to load notes from API:", res.status, await res.text())
      return []
    }

    const data = (await res.json()) as { notes?: Note[] }
    if (!data.notes || !Array.isArray(data.notes)) {
      return []
    }

    // Ensure required flags exist
    return data.notes.map((note) => ({
      ...note,
      deleted: note.deleted ?? false,
      archived: note.archived ?? false,
      starred: note.starred ?? false,
    }))
  } catch (error) {
    console.error("Error fetching notes from API:", error)
    return []
  }
}

async function updateNoteOnApi(noteId: number, payload: Partial<Note>): Promise<boolean> {
  try {
    const response = await fetch(`/api/notes/${noteId}`, {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify(payload),
    })

    if (!response.ok) {
      const errorText = await response.text()
      console.error(`Error updating note ${noteId}: ${response.status} ${errorText}`)
      return false
    }

    return true
  } catch (error) {
    console.error("Error updating note on API:", error)
    return false
  }
}

async function deleteNoteOnApi(noteId: number): Promise<boolean> {
  try {
    const response = await fetch(`/api/notes/${noteId}`, {
      method: "DELETE",
    })

    if (!response.ok) {
      const errorText = await response.text()
      console.error(`Error deleting note ${noteId}: ${response.status} ${errorText}`)
      return false
    }

    return true
  } catch (error) {
    console.error("Error deleting note on API:", error)
    return false
  }
}

export function NotesProvider({ children }: { children: React.ReactNode }) {
  const [notes, setNotesState] = useState<Note[]>([])
  const [isLoading, setIsLoading] = useState<boolean>(true)

  useEffect(() => {
    let isMounted = true

    fetchNotesFromApi().then((loadedNotes) => {
      if (isMounted) {
        setNotesState(loadedNotes)
        setIsLoading(false)
      }
    })

    return () => {
      isMounted = false
    }
  }, [])

  useEffect(() => {
    if (isLoading) return

    const runCleanup = async () => {
      try {
        const response = await fetch("/api/notes/cleanup-trash", { method: "POST" })
        if (!response.ok) return

        const data = (await response.json()) as { deletedNoteIds?: number[] }
        if (!data.deletedNoteIds || data.deletedNoteIds.length === 0) return

        setNotesState((prev) => prev.filter((note) => !data.deletedNoteIds?.includes(note.id)))
      } catch (error) {
        console.error("Error cleaning up trash:", error)
      }
    }

    runCleanup()
  }, [isLoading])

  const setNotes = useCallback((value: React.SetStateAction<Note[]>) => {
    setNotesState((prev) => {
      const newNotes = typeof value === "function" ? value(prev) : value
      return newNotes
    })
  }, [])

  const handleStar = useCallback((noteId: number) => {
    // Get the current starred state to potentially revert
    const note = notes.find(n => n.id === noteId)
    const wasStarred = note?.starred ?? false
    const newStarred = !wasStarred
    
    // Optimistically update local state
    setNotesState((prevNotes) =>
      prevNotes.map((note) =>
        note.id === noteId
          ? {
              ...note,
              starred: newStarred,
              starredDate: newStarred ? new Date().toISOString() : undefined,
            }
          : note,
      ),
    )

    // Send API request and revert if it fails
    void (async () => {
      const success = await updateNoteOnApi(noteId, {
        starred: newStarred,
        starredDate: newStarred ? new Date().toISOString() : undefined,
      })
      if (!success) {
        // Revert the optimistic update if API call failed
        setNotesState((prevNotes) =>
          prevNotes.map((note) =>
            note.id === noteId
              ? {
                  ...note,
                  starred: wasStarred,
                  starredDate: wasStarred ? note.starredDate : undefined,
                }
              : note,
          ),
        )
      }
    })()
  }, [notes])

  const handleArchive = useCallback((noteId: number) => {
    // Optimistically update local state
    setNotesState((prevNotes) =>
      prevNotes.map((note) => (note.id === noteId ? { ...note, archived: true } : note)),
    )

    // Send API request and revert if it fails
    void (async () => {
      const success = await updateNoteOnApi(noteId, { archived: true })
      if (!success) {
        // Revert the optimistic update if API call failed
        setNotesState((prevNotes) =>
          prevNotes.map((note) => (note.id === noteId ? { ...note, archived: false } : note)),
        )
      }
    })()
  }, [])

  const handleUnarchive = useCallback((noteId: number) => {
    // Optimistically update local state
    setNotesState((prevNotes) =>
      prevNotes.map((note) => (note.id === noteId ? { ...note, archived: false } : note)),
    )

    // Send API request and revert if it fails
    void (async () => {
      const success = await updateNoteOnApi(noteId, { archived: false })
      if (!success) {
        // Revert the optimistic update if API call failed
        setNotesState((prevNotes) =>
          prevNotes.map((note) => (note.id === noteId ? { ...note, archived: true } : note)),
        )
      }
    })()
  }, [])

  const handleDelete = useCallback((noteId: number) => {
    const deletedAt = new Date().toISOString()
    
    // Optimistically update local state
    setNotesState((prevNotes) =>
      prevNotes.map((note) =>
        note.id === noteId ? { ...note, deleted: true, deletedAt } : note,
      ),
    )

    // Send API request and revert if it fails
    void (async () => {
      const success = await updateNoteOnApi(noteId, { deleted: true, deletedAt })
      if (!success) {
        // Revert the optimistic update if API call failed
        setNotesState((prevNotes) =>
          prevNotes.map((note) =>
            note.id === noteId ? { ...note, deleted: false, deletedAt: undefined } : note,
          ),
        )
      }
    })()
  }, [])

  const handleRestore = useCallback((noteId: number, options?: { parentFolderId?: number | null }) => {
    let resolvedTitle: string | null = null
    let resolvedParentId: number | null | undefined = options?.parentFolderId

    setNotesState((prevNotes) => {
      const target = prevNotes.find((note) => note.id === noteId)
      if (!target) return prevNotes

      const parentFolderId =
        typeof resolvedParentId === "number" || resolvedParentId === null
          ? resolvedParentId
          : (target.parentFolderId ?? null)

      const siblings = prevNotes.filter((note) =>
        note.id !== noteId &&
        note.parentFolderId === parentFolderId &&
        Boolean(note.isFolder) === Boolean(target.isFolder) &&
        !note.deleted,
      )

      const existingTitles = new Set(siblings.map((note) => normalizeTitle(note.title)))
      const baseTitle = stripCounterSuffix(target.title) || target.title
      let nextTitle = target.title

      if (existingTitles.has(normalizeTitle(nextTitle))) {
        let counter = 2
        while (existingTitles.has(normalizeTitle(`${baseTitle} (${counter})`))) {
          counter += 1
        }
        nextTitle = `${baseTitle} (${counter})`
      }

      resolvedTitle = nextTitle
      resolvedParentId = parentFolderId

      return prevNotes.map((note) =>
        note.id === noteId
          ? {
              ...note,
              deleted: false,
              deletedAt: undefined,
              parentFolderId,
              title: nextTitle,
            }
          : note,
      )
    })

    if (resolvedTitle === null) return

    const payload: Partial<Note> = {
      deleted: false,
      deletedAt: undefined,
      title: resolvedTitle,
    }

    if (typeof resolvedParentId === "number" || resolvedParentId === null) {
      payload.parentFolderId = resolvedParentId
    }

    void updateNoteOnApi(noteId, payload)
  }, [])

  const handlePermanentDelete = useCallback((noteId: number) => {
    // Store the deleted note in case we need to restore it
    const deletedNote = notes.find((n) => n.id === noteId)
    
    // Optimistically remove from local state
    setNotesState((prevNotes) => prevNotes.filter((note) => note.id !== noteId))

    // Send API request and restore if it fails
    void (async () => {
      const success = await deleteNoteOnApi(noteId)
      if (!success && deletedNote) {
        // Restore the note to the state if API call failed
        setNotesState((prevNotes) => [...prevNotes, deletedNote])
      }
    })()
  }, [notes])

  const refreshNotes = useCallback(async () => {
    try {
      const loadedNotes = await fetchNotesFromApi()
      setNotesState(loadedNotes)
    } catch (error) {
      console.error("Error refreshing notes:", error)
    }
  }, [])

  const value: NotesContextType = {
    notes,
    setNotes,
    handleStar,
    handleArchive,
    handleUnarchive,
    handleDelete,
    handleRestore,
    handlePermanentDelete,
    refreshNotes,
    isLoading,
  }

  return <NotesContext.Provider value={value}>{children}</NotesContext.Provider>
}

export function useNotes() {
  const context = useContext(NotesContext)
  if (context === undefined) {
    throw new Error("useNotes must be used within a NotesProvider")
  }
  return context
}

