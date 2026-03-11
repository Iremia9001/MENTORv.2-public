"use client"

import { useState, useEffect } from "react"
import { useUser } from "@/contexts/user-context"
import { useToast } from "@/hooks/use-toast"
import { NOTE_CATEGORY_LABELS } from "@/lib/note-categories"
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Trash2, Plus, Edit2, Check, X } from "lucide-react"

interface ManageCategoriesDialogProps {
    open: boolean
    onOpenChange: (open: boolean) => void
}

export function ManageCategoriesDialog({ open, onOpenChange }: ManageCategoriesDialogProps) {
    const { profile, refreshProfile } = useUser()
    const { toast } = useToast()

    const defaultCategories = NOTE_CATEGORY_LABELS
    const [categories, setCategories] = useState<string[]>([])
    const [newCategory, setNewCategory] = useState("")
    const [editingIndex, setEditingIndex] = useState<number | null>(null)
    const [editValue, setEditValue] = useState("")
    const [isSaving, setIsSaving] = useState(false)

    // Initialize from context
    useEffect(() => {
        if (profile) {
            if (profile.customCategories && profile.customCategories.length > 0) {
                setCategories(profile.customCategories)
            } else {
                setCategories(defaultCategories)
            }
        }
    }, [profile, open, defaultCategories])

    const handleSave = async (updatedCategories: string[]) => {
        setIsSaving(true)
        try {
            const response = await fetch("/api/admin/profile", {
                method: "PATCH",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ customCategories: updatedCategories }),
            })

            if (!response.ok) {
                throw new Error("Failed to save categories")
            }

            await refreshProfile()
        } catch (error) {
            toast({
                title: "Error",
                description: "Failed to save categories.",
                variant: "destructive",
            })
            // Revert optimism if failed (optional, can just wait for refresh)
        } finally {
            setIsSaving(false)
        }
    }

    const addCategory = () => {
        const trimmed = newCategory.trim()
        if (!trimmed) return

        if (categories.length >= 20) {
            toast({
                title: "Limit reached",
                description: "You can only have up to 20 custom categories.",
                variant: "destructive",
            })
            return
        }

        if (categories.some(c => c.toLowerCase() === trimmed.toLowerCase())) {
            toast({
                title: "Duplicate",
                description: "This category already exists.",
                variant: "destructive"
            })
            return
        }

        const newCategories = [...categories, trimmed]
        setCategories(newCategories)
        setNewCategory("")
        handleSave(newCategories)
    }

    const startEdit = (index: number) => {
        setEditingIndex(index)
        setEditValue(categories[index])
    }

    const saveEdit = (index: number) => {
        const trimmed = editValue.trim()
        if (!trimmed) {
            cancelEdit()
            return
        }

        if (trimmed.toLowerCase() !== categories[index].toLowerCase() &&
            categories.some(c => c.toLowerCase() === trimmed.toLowerCase())) {
            toast({
                title: "Duplicate",
                description: "This category already exists.",
                variant: "destructive"
            })
            return
        }

        const newCategories = [...categories]
        newCategories[index] = trimmed
        setCategories(newCategories)
        setEditingIndex(null)
        setEditValue("")
        handleSave(newCategories)
    }

    const cancelEdit = () => {
        setEditingIndex(null)
        setEditValue("")
    }

    const deleteCategory = (index: number) => {
        const newCategories = categories.filter((_, i) => i !== index)
        setCategories(newCategories)
        handleSave(newCategories)
    }

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="sm:max-w-[425px]">
                <DialogHeader>
                    <DialogTitle>Manage Categories</DialogTitle>
                    <DialogDescription>
                        Customize the categories you use for your notes and quizzes.
                        ({categories.length}/20)
                    </DialogDescription>
                </DialogHeader>

                <div className="flex items-center space-x-2 mt-4">
                    <Input
                        placeholder="New category name..."
                        value={newCategory}
                        onChange={(e) => setNewCategory(e.target.value)}
                        onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                                e.preventDefault()
                                addCategory()
                            }
                        }}
                        disabled={isSaving || categories.length >= 20}
                    />
                    <Button
                        size="sm"
                        onClick={addCategory}
                        disabled={isSaving || !newCategory.trim() || categories.length >= 20}
                    >
                        <Plus className="h-4 w-4 mr-1" /> Add
                    </Button>
                </div>

                <div className="max-h-[200px] overflow-y-auto space-y-2 mt-4 pr-1">
                    {categories.map((category, index) => (
                        <div
                            key={index}
                            className="flex items-center justify-between p-2 border rounded-md"
                        >
                            {editingIndex === index ? (
                                <div className="flex items-center w-full space-x-2">
                                    <Input
                                        value={editValue}
                                        onChange={(e) => setEditValue(e.target.value)}
                                        className="h-8"
                                        autoFocus
                                        onKeyDown={(e) => {
                                            if (e.key === 'Enter') saveEdit(index)
                                            if (e.key === 'Escape') cancelEdit()
                                        }}
                                    />
                                    <Button size="icon" variant="ghost" className="h-8 w-8 text-green-600" onClick={() => saveEdit(index)}>
                                        <Check className="h-4 w-4" />
                                    </Button>
                                    <Button size="icon" variant="ghost" className="h-8 w-8 text-muted-foreground" onClick={cancelEdit}>
                                        <X className="h-4 w-4" />
                                    </Button>
                                </div>
                            ) : (
                                <>
                                    <span className="text-sm font-medium">{category}</span>
                                    <div className="flex items-center space-x-1">
                                        <Button
                                            size="icon"
                                            variant="ghost"
                                            className="h-8 w-8 text-muted-foreground hover:text-foreground"
                                            onClick={() => startEdit(index)}
                                            disabled={isSaving}
                                        >
                                            <Edit2 className="h-3.5 w-3.5" />
                                        </Button>
                                        <Button
                                            size="icon"
                                            variant="ghost"
                                            className="h-8 w-8 text-muted-foreground hover:text-destructive"
                                            onClick={() => deleteCategory(index)}
                                            disabled={isSaving}
                                        >
                                            <Trash2 className="h-3.5 w-3.5" />
                                        </Button>
                                    </div>
                                </>
                            )}
                        </div>
                    ))}
                    {categories.length === 0 && (
                        <div className="text-center py-4 text-sm text-muted-foreground">
                            No categories found. Add one above.
                        </div>
                    )}
                </div>

                <DialogFooter className="mt-4">
                    <Button onClick={() => onOpenChange(false)}>Done</Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    )
}
