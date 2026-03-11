"use client"
import {
  LayoutDashboard,
  MessageSquare,
  FileCheck,
  ClipboardList,
  TrendingUp,
  Search,
  Settings,
  Moon,
  Sun,
  Star,
  Archive,
  Trash2,
} from "lucide-react"
import { usePathname } from "next/navigation"
import Link from "next/link"
import Image from "next/image"

import { Button } from "@/components/ui/button"
import { useTheme } from "next-themes"
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip"

const mainNavItems = [
  {
    title: "Home",
    url: "/dashboard",
    icon: LayoutDashboard,
  },
  {
    title: "AI Chat",
    url: "/chat",
    icon: MessageSquare,
  },
  {
    title: "Summaries",
    url: "/summaries",
    icon: FileCheck,
  },
  {
    title: "Quizzes",
    url: "/quizzes",
    icon: ClipboardList,
  },
  {
    title: "Your Insights",
    url: "/performance",
    icon: TrendingUp,
  },
  {
    title: "Search Resources",
    url: "/resources",
    icon: Search,
  },
]

const secondaryNavItems = [
  {
    title: "Favorites",
    url: "/favorites",
    icon: Star,
  },
  {
    title: "Archived",
    url: "/archived",
    icon: Archive,
  },
  {
    title: "Trash",
    url: "/trash",
    icon: Trash2,
  },
]

export function AppSidebarMobile() {
  const pathname = usePathname()
  const { theme, setTheme } = useTheme()

  return (
    <div className="fixed left-0 top-0 h-screen w-[72px] flex flex-col border-r bg-sidebar z-40">
      <div className="border-b border-sidebar-border p-3 flex items-center justify-center h-[72px]">
        <Link href="/dashboard">
          <Image src="/logo.png" alt="MENTOR Logo" width={40} height={40} className="rounded-lg" />
        </Link>
      </div>

      <div className="flex-1 p-2 overflow-y-auto">
        <nav className="flex flex-col gap-1">
          {mainNavItems.map((item) => (
            <TooltipProvider key={item.title}>
              <Tooltip>
                <TooltipTrigger asChild>
                  <Link href={item.url}>
                    <Button
                      variant="ghost"
                      className={`w-full h-12 px-0 flex items-center justify-center ${pathname === item.url
                          ? "bg-sidebar-accent text-sidebar-accent-foreground"
                          : "text-sidebar-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground"
                        }`}
                    >
                      <item.icon className="h-5 w-5" />
                    </Button>
                  </Link>
                </TooltipTrigger>
                <TooltipContent side="right">
                  <p>{item.title}</p>
                </TooltipContent>
              </Tooltip>
            </TooltipProvider>
          ))}
        </nav>
        <div className="my-2 border-t border-sidebar-border"></div>
        <nav className="flex flex-col gap-1">
          {secondaryNavItems.map((item) => (
            <TooltipProvider key={item.title}>
              <Tooltip>
                <TooltipTrigger asChild>
                  <Link href={item.url}>
                    <Button
                      variant="ghost"
                      className={`w-full h-12 px-0 flex items-center justify-center ${pathname === item.url
                          ? "bg-sidebar-accent text-sidebar-accent-foreground"
                          : "text-sidebar-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground"
                        }`}
                    >
                      <item.icon className="h-5 w-5" />
                    </Button>
                  </Link>
                </TooltipTrigger>
                <TooltipContent side="right">
                  <p>{item.title}</p>
                </TooltipContent>
              </Tooltip>
            </TooltipProvider>
          ))}
        </nav>
      </div>

      <div className="border-t border-sidebar-border p-2 mt-auto">
        <div className="flex flex-col gap-1">
          <TooltipProvider>
            <Tooltip>
              <TooltipTrigger asChild>
                <Link href="/settings">
                  <Button
                    variant="ghost"
                    className={`w-full h-12 px-0 flex items-center justify-center ${pathname === "/settings"
                        ? "bg-sidebar-accent text-sidebar-accent-foreground"
                        : "text-sidebar-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground"
                      }`}
                  >
                    <Settings className="h-5 w-5" />
                  </Button>
                </Link>
              </TooltipTrigger>
              <TooltipContent side="right">
                <p>Settings</p>
              </TooltipContent>
            </Tooltip>
          </TooltipProvider>

          <TooltipProvider>
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  variant="ghost"
                  onClick={() => setTheme(theme === "dark" ? "light" : "dark")}
                  className="w-full h-12 px-0 flex items-center justify-center text-sidebar-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground"
                >
                  {theme === "dark" ? <Sun className="h-5 w-5" /> : <Moon className="h-5 w-5" />}
                </Button>
              </TooltipTrigger>
              <TooltipContent side="right">
                <p>{theme === "dark" ? "Light Mode" : "Dark Mode"}</p>
              </TooltipContent>
            </Tooltip>
          </TooltipProvider>
        </div>
      </div>
    </div>
  )
}
