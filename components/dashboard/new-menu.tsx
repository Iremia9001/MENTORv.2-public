"use client"

import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import {
  FolderPlus,
  Upload,
  FolderUp,
  FileText,
  Sheet,
  Presentation,
  Video,
  FileCheck,
} from "lucide-react"
import { Button } from "@/components/ui/button"
import { Plus } from "lucide-react"

interface NewMenuProps {
  onNewFolder: () => void
  onFileUpload: () => void
  onCreateNote: () => void
  onNewSheet?: () => void
  onNewPresentation?: () => void
  onNewVideo?: () => void
  onNewForm?: () => void
}

export function NewMenu({
  onNewFolder,
  onFileUpload,
  onCreateNote,
  onNewSheet,
  onNewPresentation,
  onNewVideo,
  onNewForm,
}: NewMenuProps) {
  return (
    <TooltipProvider delayDuration={300}>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            size="icon"
            className="h-10 w-10 rounded-full bg-primary text-primary-foreground hover:bg-primary/90 shadow-lg hover:shadow-xl transition-all cursor-pointer"
            title="Create or Upload"
          >
            <Plus className="h-5 w-5" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" className="w-64 p-2 z-50" sideOffset={8} onCloseAutoFocus={(e) => e.preventDefault()}>
          <DropdownMenuItem onClick={onCreateNote} className="flex items-center gap-3 px-3 py-2 cursor-pointer hover:bg-accent focus:bg-accent data-[highlighted]:bg-accent [&_svg]:!text-foreground">
            <div className="flex items-center justify-center w-8 h-8 rounded bg-blue-100 dark:bg-blue-900/30">
              <FileText className="h-4 w-4 text-blue-600 dark:text-blue-400" />
            </div>
            <div className="flex-1">
              <div className="text-sm font-medium text-foreground">Create a Note</div>
            </div>
          </DropdownMenuItem>

          <DropdownMenuItem onClick={onNewFolder} className="flex items-center gap-3 px-3 py-2 cursor-pointer hover:bg-accent focus:bg-accent data-[highlighted]:bg-accent [&_svg]:!text-foreground">
            <div className="flex items-center justify-center w-8 h-8 rounded bg-blue-100 dark:bg-blue-900/30">
              <FolderPlus className="h-4 w-4 text-blue-600 dark:text-blue-400" />
            </div>
            <div className="flex-1">
              <div className="text-sm font-medium text-foreground">New folder</div>
            </div>
          </DropdownMenuItem>

          <Tooltip>
            <TooltipTrigger asChild>
              <DropdownMenuItem onClick={onFileUpload} className="flex items-center gap-3 px-3 py-2 cursor-pointer hover:bg-accent focus:bg-accent data-[highlighted]:bg-accent [&_svg]:!text-foreground">
                <div className="flex items-center justify-center w-8 h-8 rounded bg-blue-100 dark:bg-blue-900/30">
                  <Upload className="h-4 w-4 text-blue-600 dark:text-blue-400" />
                </div>
                <div className="flex-1">
                  <div className="text-sm font-medium text-foreground">File Upload</div>
                </div>
              </DropdownMenuItem>
            </TooltipTrigger>
            <TooltipContent side="right">
              <p className="text-xs">Allowed: .txt, .md, .doc, .docx, .pdf, .rtf, .odt, .xls, .xlsx, .ppt, .pptx, .csv</p>
            </TooltipContent>
          </Tooltip>

          {onNewSheet && (
            <DropdownMenuSub>
              <DropdownMenuSubTrigger className="flex items-center gap-3 px-3 py-2 cursor-pointer">
                <div className="flex items-center justify-center w-8 h-8 rounded bg-green-100 dark:bg-green-900/30">
                  <Sheet className="h-4 w-4 text-green-600 dark:text-green-400" />
                </div>
                <div className="flex-1">
                  <div className="text-sm font-medium">Sheet</div>
                </div>
              </DropdownMenuSubTrigger>
              <DropdownMenuSubContent side="right" align="start" sideOffset={-4} className="w-56 z-[60]">
                <DropdownMenuItem className="cursor-pointer">Blank sheet</DropdownMenuItem>
                <DropdownMenuItem className="cursor-pointer">From a template</DropdownMenuItem>
              </DropdownMenuSubContent>
            </DropdownMenuSub>
          )}

          {onNewPresentation && (
            <DropdownMenuSub>
              <DropdownMenuSubTrigger className="flex items-center gap-3 px-3 py-2 cursor-pointer">
                <div className="flex items-center justify-center w-8 h-8 rounded bg-yellow-100 dark:bg-yellow-900/30">
                  <Presentation className="h-4 w-4 text-yellow-600 dark:text-yellow-400" />
                </div>
                <div className="flex-1">
                  <div className="text-sm font-medium">Presentation</div>
                </div>
              </DropdownMenuSubTrigger>
              <DropdownMenuSubContent side="right" align="start" sideOffset={-4} className="w-56 z-[60]">
                <DropdownMenuItem className="cursor-pointer">Blank presentation</DropdownMenuItem>
                <DropdownMenuItem className="cursor-pointer">From a template</DropdownMenuItem>
              </DropdownMenuSubContent>
            </DropdownMenuSub>
          )}

          {onNewVideo && (
            <DropdownMenuSub>
              <DropdownMenuSubTrigger className="flex items-center gap-3 px-3 py-2 cursor-pointer">
                <div className="flex items-center justify-center w-8 h-8 rounded bg-purple-100 dark:bg-purple-900/30">
                  <Video className="h-4 w-4 text-purple-600 dark:text-purple-400" />
                </div>
                <div className="flex-1">
                  <div className="text-sm font-medium">Video</div>
                </div>
              </DropdownMenuSubTrigger>
              <DropdownMenuSubContent side="right" align="start" sideOffset={-4} className="w-56 z-[60]">
                <DropdownMenuItem className="cursor-pointer">New video</DropdownMenuItem>
                <DropdownMenuItem className="cursor-pointer">Upload video</DropdownMenuItem>
              </DropdownMenuSubContent>
            </DropdownMenuSub>
          )}

          {onNewForm && (
            <DropdownMenuSub>
              <DropdownMenuSubTrigger className="flex items-center gap-3 px-3 py-2 cursor-pointer">
                <div className="flex items-center justify-center w-8 h-8 rounded bg-purple-100 dark:bg-purple-900/30">
                  <FileCheck className="h-4 w-4 text-purple-600 dark:text-purple-400" />
                </div>
                <div className="flex-1">
                  <div className="text-sm font-medium">Form</div>
                </div>
              </DropdownMenuSubTrigger>
              <DropdownMenuSubContent side="right" align="start" sideOffset={-4} className="w-56 z-[60]">
                <DropdownMenuItem className="cursor-pointer">Blank form</DropdownMenuItem>
                <DropdownMenuItem className="cursor-pointer">From a template</DropdownMenuItem>
              </DropdownMenuSubContent>
            </DropdownMenuSub>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
    </TooltipProvider>
  )
}
