"use client"

import * as React from "react"
import { ChevronRight, MoreHorizontal } from "lucide-react"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import { cn } from "@/lib/utils"
import type { Note } from "@/types/note"

const MAX_VISIBLE_SEGMENTS = 3
const SEGMENT_MAX_WIDTH = "max-w-[140px]"

export interface FolderBreadcrumbProps {
  folderPath: Note[]
  rootLabel: string
  rootIcon: React.ReactNode
  onRootClick: () => void
  onFolderClick: (folderId: number) => void
  rootButtonClassName?: string
  /** Optional props for the root button (e.g. onDragOver, onDrop) */
  rootButtonProps?: React.ButtonHTMLAttributes<HTMLButtonElement>
  className?: string
}

/**
 * Breadcrumb for nested folders. Truncates long paths with a "…" dropdown to navigate.
 * Keeps layout from breaking and allows jumping to any parent.
 */
export function FolderBreadcrumb({
  folderPath,
  rootLabel,
  rootIcon,
  onRootClick,
  onFolderClick,
  rootButtonClassName,
  rootButtonProps,
  className,
}: FolderBreadcrumbProps) {
  const useDropdown = folderPath.length > MAX_VISIBLE_SEGMENTS
  const visibleStart =
    useDropdown ? folderPath.slice(0, folderPath.length - MAX_VISIBLE_SEGMENTS + 1) : []
  const visibleEnd = useDropdown
    ? folderPath.slice(-(MAX_VISIBLE_SEGMENTS - 1))
    : folderPath

  return (
    <nav
      aria-label="breadcrumb"
      className={cn("flex items-center gap-2 text-sm min-w-0 overflow-hidden flex-nowrap", className)}
    >
      <Button
        variant="ghost"
        size="sm"
        onClick={onRootClick}
        className={cn(
          "h-8 px-2 text-muted-foreground hover:text-foreground hover:bg-accent transition-colors shrink-0",
          rootButtonClassName,
        )}
        {...rootButtonProps}
      >
        {rootIcon}
        <span className="ml-1">{rootLabel}</span>
      </Button>

      {folderPath.length === 0 && null}

      {folderPath.length > 0 && !useDropdown && (
        <>
          {folderPath.map((folder) => (
            <React.Fragment key={folder.id}>
              <ChevronRight className="h-4 w-4 text-muted-foreground shrink-0" aria-hidden />
              <Tooltip>
                <TooltipTrigger asChild>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => onFolderClick(folder.id)}
                    className={cn(
                      "h-8 px-2 text-muted-foreground hover:text-foreground hover:bg-accent transition-colors truncate min-w-0",
                      SEGMENT_MAX_WIDTH,
                    )}
                  >
                    <span className="truncate block">{folder.title}</span>
                  </Button>
                </TooltipTrigger>
                {folder.title.length > 18 && (
                  <TooltipContent side="bottom" className="max-w-[280px] break-words">
                    {folder.title}
                  </TooltipContent>
                )}
              </Tooltip>
            </React.Fragment>
          ))}
        </>
      )}

      {folderPath.length > 0 && useDropdown && (
        <>
          <ChevronRight className="h-4 w-4 text-muted-foreground shrink-0" aria-hidden />
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                variant="ghost"
                size="sm"
                className="h-8 px-2 text-muted-foreground hover:text-foreground hover:bg-accent shrink-0"
                aria-label={`${folderPath.length} folders; open to navigate`}
              >
                <MoreHorizontal className="h-4 w-4" />
                <span className="ml-1 hidden sm:inline">
                  {visibleStart.length} folder{visibleStart.length !== 1 ? "s" : ""}
                </span>
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start" className="max-h-[min(60vh,400px)] overflow-y-auto">
              {visibleStart.map((folder) => (
                <DropdownMenuItem
                  key={folder.id}
                  onClick={() => onFolderClick(folder.id)}
                  className="max-w-[280px]"
                >
                  <span className="truncate block">{folder.title}</span>
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
          {visibleEnd.map((folder) => (
            <React.Fragment key={folder.id}>
              <ChevronRight className="h-4 w-4 text-muted-foreground shrink-0" aria-hidden />
              <Tooltip>
                <TooltipTrigger asChild>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => onFolderClick(folder.id)}
                    className={cn(
                      "h-8 px-2 text-muted-foreground hover:text-foreground hover:bg-accent transition-colors truncate min-w-0",
                      SEGMENT_MAX_WIDTH,
                    )}
                  >
                    <span className="truncate block">{folder.title}</span>
                  </Button>
                </TooltipTrigger>
                {folder.title.length > 18 && (
                  <TooltipContent side="bottom" className="max-w-[280px] break-words">
                    {folder.title}
                  </TooltipContent>
                )}
              </Tooltip>
            </React.Fragment>
          ))}
        </>
      )}
    </nav>
  )
}
