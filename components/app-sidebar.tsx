"use client"
import {
  LayoutDashboard,
  FileCheck,
  ClipboardList,
  TrendingUp,
  Search,
  Settings,
  LogOut,
  MessageSquare,
  MoreVertical,
  Archive,
  Trash2,
  Bell,
  HelpCircle,
  ExternalLink,
  AlertCircle,
  Star,
} from "lucide-react"
import { usePathname, useRouter, useSearchParams } from "next/navigation"
import Link from "next/link"
import Image from "next/image"
import React, { useState } from "react"
import { safeSignOut } from "@/lib/auth/logout"
import { useUser } from "@/contexts/user-context"

import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarRail,
  SidebarTrigger,
  useSidebar,
} from "@/components/ui/sidebar"
import { Button } from "@/components/ui/button"
import { Separator } from "@/components/ui/separator"
// import { useTheme } from "next-themes" // (unused)
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  DropdownMenuSub,
  DropdownMenuSubTrigger,
  DropdownMenuSubContent,
} from "@/components/ui/dropdown-menu"
import { useToast } from "@/hooks/use-toast"
import { useQuizContext } from "@/contexts/quiz-context"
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

const mainNavItems = [
  {
    title: "Home",
    url: "/dashboard",
    icon: LayoutDashboard,
  },
  {
    title: "PanAI",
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

export function AppSidebar() {
  type Notification = {
    id?: string;
    title: string;
    confirmationNumber: string;
    submittedAt: string;
  };

  // ...existing code...
  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [loadingNotifications, setLoadingNotifications] = useState(true);

  // Fetch feedback notifications from API
  React.useEffect(() => {
    let intervalId: NodeJS.Timeout;
    async function fetchFeedback() {
      setLoadingNotifications(true);
      try {
        const res = await fetch("/api/feedback-list");
        if (res.ok) {
          const data = await res.json();
          setNotifications(
            (data.feedback || []).map((f: any) => ({
              confirmationNumber: f.confirmationNumber,
              submittedAt: f.submittedAt,
              title: "Feedback Submitted",
            }))
          );
        } else {
          setNotifications([]);
        }
      } catch {
        setNotifications([]);
      } finally {
        setLoadingNotifications(false);
      }
    }
    fetchFeedback();
    intervalId = setInterval(fetchFeedback, 300000); // Poll every 5 minutes
    return () => {
      clearInterval(intervalId);
    };
  }, []);
  const pathname = usePathname()
  const router = useRouter()
  const searchParams = useSearchParams()
  const { toast } = useToast()
  const { isMobile, state } = useSidebar()
  const { isQuizActive } = useQuizContext()
  // const { profile } = useUser() // duplicate, remove
  const [isLoggingOut, setIsLoggingOut] = useState(false)
  const [isLogoutDialogOpen, setIsLogoutDialogOpen] = useState(false)
  const [isNavBlockedDialogOpen, setIsNavBlockedDialogOpen] = useState(false)
  const fromTrash = searchParams.get("fromTrash") === "1"

  const handleQuizBlockNav = () => {
    setIsNavBlockedDialogOpen(true)
  }

  const handleLogout = async () => {
    setIsLoggingOut(true)
    toast({
      title: "Signing you out...",
      description: "You will be redirected to the login page.",
    })
    try {
      await safeSignOut({ redirect: true, callbackUrl: "/" })
    } catch (error) {
      console.error("Logout error:", error)
      toast({
        title: "Error",
        description: error instanceof Error ? error.message : "Failed to log out. Please try again.",
        variant: "destructive",
      })
      setIsLoggingOut(false)
    }
  }

  // const handleSettingsClick = (setting: string) => {} // unused, remove

  const openFeedbackForm = async () => {
    const baseUrl = "https://feedback-mentor-sigma.vercel.app/"
    try {
      const res = await fetch("/api/feedback-link-token")
      if (!res.ok) {
        window.open(baseUrl, "_blank")
        return
      }
      const { key } = await res.json()
      if (key) {
        window.open(`${baseUrl}?key=${encodeURIComponent(key)}`, "_blank")
      } else {
        window.open(baseUrl, "_blank")
      }
    } catch {
      window.open(baseUrl, "_blank")
    }
  }


  if (isMobile) {
    return (
      <Sidebar className="border-r bg-sidebar w-[72px]">
        <SidebarHeader className="border-b border-sidebar-border p-3 flex items-center justify-center h-[72px]">
          <Link href="/dashboard">
            <Image src="/logo.png" alt="MENTOR Logo" width={40} height={40} className="rounded-lg" />
          </Link>
        </SidebarHeader>

        <SidebarContent className="p-2">
          <nav className="flex flex-col gap-1">
            {mainNavItems.map((item) => {
              const isActive = pathname === item.url && !(item.url === "/dashboard" && fromTrash)
              const isQuizzesPage = item.url === "/quizzes"
              const shouldBlock = isQuizActive && !isQuizzesPage && !isActive

              return (
                <TooltipProvider key={item.title}>
                  <Tooltip>
                    <TooltipTrigger asChild>
                      {shouldBlock ? (
                        <Button
                          variant="ghost"
                          className="w-full h-12 px-0 flex items-center justify-center text-sidebar-foreground opacity-60 cursor-not-allowed"
                          onClick={(e) => {
                            e.preventDefault()
                            handleQuizBlockNav()
                          }}
                        >
                          <item.icon className="h-5 w-5" />
                        </Button>
                      ) : (
                        <Link href={item.url}>
                          <Button
                            variant="ghost"
                            className={`w-full h-12 px-0 flex items-center justify-center ${isActive
                              ? "bg-sidebar-accent text-sidebar-accent-foreground"
                              : "text-sidebar-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground"
                              }`}
                          >
                            <item.icon className="h-5 w-5" />
                          </Button>
                        </Link>
                      )}
                    </TooltipTrigger>
                    <TooltipContent side="right">
                      {shouldBlock ? "Finish your quiz first" : item.title}
                    </TooltipContent>
                  </Tooltip>
                </TooltipProvider>
              )
            })}
          </nav>
          <div className="my-2 border-t border-sidebar-border"></div>
          <nav className="flex flex-col gap-1">
            {secondaryNavItems.map((item) => (
              <TooltipProvider key={item.title}>
                <Tooltip>
                  <TooltipTrigger asChild>
                    {isQuizActive ? (
                      <Button
                        variant="ghost"
                        className="w-full h-12 px-0 flex items-center justify-center text-sidebar-foreground opacity-60 cursor-not-allowed"
                        onClick={(e) => {
                          e.preventDefault()
                          handleQuizBlockNav()
                        }}
                      >
                        <item.icon className="h-5 w-5" />
                      </Button>
                    ) : (
                      <Link href={item.url}>
                        <Button
                          variant="ghost"
                          className={`w-full h-12 px-0 flex items-center justify-center ${item.url === "/trash" && (pathname === "/trash" || fromTrash)
                            ? "bg-sidebar-accent text-sidebar-accent-foreground"
                            : pathname === item.url && item.url !== "/trash"
                              ? "bg-sidebar-accent text-sidebar-accent-foreground"
                              : "text-sidebar-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground"
                            }`}
                        >
                          <item.icon className="h-5 w-5" />
                        </Button>
                      </Link>
                    )}
                  </TooltipTrigger>
                  <TooltipContent side="right">
                    <p>{isQuizActive ? "Finish your quiz first" : item.title}</p>
                  </TooltipContent>
                </Tooltip>
              </TooltipProvider>
            ))}
          </nav>
        </SidebarContent>

        <SidebarFooter className="border-t border-sidebar-border p-2 mt-auto">
          <div className="flex flex-col gap-1">
            <TooltipProvider>
              <Tooltip>
                <TooltipTrigger asChild>
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button
                        variant="ghost"
                        className="w-full h-12 px-0 flex items-center justify-center text-sidebar-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground"
                      >
                        <MoreVertical className="h-5 w-5" />
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent side="right" align="end">
                      <DropdownMenuLabel>Menu</DropdownMenuLabel>
                      <DropdownMenuSeparator />
                      <DropdownMenuSub>
                        <DropdownMenuSubTrigger>
                          <Bell className="h-4 w-4 mr-2" />
                          Notifications
                        </DropdownMenuSubTrigger>
                        <DropdownMenuSubContent className="w-72">
                          <DropdownMenuLabel className="flex items-start gap-2">
                            <AlertCircle className="h-4 w-4 mt-0.5 text-primary" />
                            <div className="flex-1">
                              <div className="font-semibold">Need Assistance?</div>
                              <div className="text-xs font-normal text-muted-foreground mt-1">
                                Having issues with verification, bugs, or other problems?
                              </div>
                            </div>
                          </DropdownMenuLabel>
                          <DropdownMenuSeparator />
                        </DropdownMenuSubContent>
                      </DropdownMenuSub>
                      <DropdownMenuSub>
                        <DropdownMenuSubTrigger>
                          <HelpCircle className="h-4 w-4 mr-2" />
                          Help & Support
                        </DropdownMenuSubTrigger>
                        <DropdownMenuSubContent className="w-72">
                          <DropdownMenuLabel className="flex items-start gap-2">
                            <AlertCircle className="h-4 w-4 mt-0.5 text-primary" />
                            <div className="flex-1">
                              <div className="font-semibold">Need Help?</div>
                              <div className="text-xs font-normal text-muted-foreground mt-1">
                                Report bugs, issues, or send feedback.
                              </div>
                            </div>
                          </DropdownMenuLabel>
                          <DropdownMenuSeparator />
                          <DropdownMenuItem onClick={openFeedbackForm}>
                            <ExternalLink className="h-4 w-4 mr-2" />
                            Open Feedback Form
                          </DropdownMenuItem>
                        </DropdownMenuSubContent>
                      </DropdownMenuSub>
                      <DropdownMenuItem onClick={() => router.push("/settings")}>
                        <Settings className="h-4 w-4 mr-2" />
                        Settings
                      </DropdownMenuItem>
                      <DropdownMenuSeparator />
                      <DropdownMenuItem onClick={() => setIsLogoutDialogOpen(true)} disabled={isLoggingOut} variant="destructive">
                        <LogOut className="h-4 w-4 mr-2" />
                        Logout
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                </TooltipTrigger>
                <TooltipContent side="right">
                  <p>Menu</p>
                </TooltipContent>
              </Tooltip>
            </TooltipProvider>
          </div>
        </SidebarFooter>
      </Sidebar>
    )
  }

  return (
    <Sidebar collapsible="icon">
      <SidebarHeader className="relative border-b border-sidebar-border p-4 md:p-6 group-data-[collapsible=icon]:p-2 group-data-[collapsible=icon]:pb-0 group-data-[collapsible=icon]:h-auto">
        {!isMobile && state === "expanded" && (
          <div className="absolute -right-5 top-3 z-20">
            <SidebarTrigger className="size-7 bg-background border border-border shadow-sm" />
          </div>
        )}
        {state === "collapsed" && (
          <div className="flex items-center justify-center">
            <SidebarTrigger className="size-7" />
          </div>
        )}
        <Link
          href="/dashboard"
          className="flex items-center gap-3 group-data-[collapsible=icon]:h-0 group-data-[collapsible=icon]:overflow-hidden"
        >
          <Image
            src="/logo.png"
            alt="MENTOR Logo"
            width={40}
            height={40}
            className="rounded-lg shrink-0 transition-opacity duration-200 group-data-[collapsible=icon]:opacity-0 group-data-[collapsible=icon]:w-0 group-data-[collapsible=icon]:h-0 group-data-[collapsible=icon]:overflow-hidden"
          />
          <span className="text-xl font-bold text-sidebar-foreground transition-opacity duration-200 group-data-[collapsible=icon]:opacity-0 group-data-[collapsible=icon]:w-0 group-data-[collapsible=icon]:overflow-hidden">
            MENTOR
          </span>
        </Link>
      </SidebarHeader>

      <SidebarContent>
        <SidebarMenu className="px-2 pt-4 group-data-[collapsible=icon]:pt-2">
          <div className="mb-2 px-2 group-data-[collapsible=icon]:hidden">
            <p className="text-xs font-medium text-muted-foreground">Navigation</p>
          </div>
          {mainNavItems.map((item) => {
            const isActive = pathname === item.url && !(item.url === "/dashboard" && fromTrash)
            const isQuizzesPage = item.url === "/quizzes"
            const shouldBlock = isQuizActive && !isQuizzesPage && !isActive

            return (
              <SidebarMenuItem key={item.url}>
                {shouldBlock ? (
                  <SidebarMenuButton
                    isActive={false}
                    tooltip="Finish your quiz first"
                    className="h-10 opacity-60 cursor-not-allowed"
                    onClick={(e) => {
                      e.preventDefault()
                      handleQuizBlockNav()
                    }}
                  >
                    <item.icon className="h-5 w-5" />
                    <span>{item.title}</span>
                  </SidebarMenuButton>
                ) : (
                  <SidebarMenuButton
                    asChild
                    isActive={isActive}
                    tooltip={item.title}
                    className="h-10"
                  >
                    <Link href={item.url}>
                      <item.icon className="h-5 w-5" />
                      <span>{item.title}</span>
                    </Link>
                  </SidebarMenuButton>
                )}
              </SidebarMenuItem>
            )
          })}

          <div className="my-2 group-data-[collapsible=icon]:hidden">
            <Separator />
          </div>

          <div className="mb-2 px-2 group-data-[collapsible=icon]:hidden">
            <p className="text-xs font-medium text-muted-foreground">Storage</p>
          </div>
          {secondaryNavItems.map((item) => (
            <SidebarMenuItem key={item.url}>
              {isQuizActive ? (
                <SidebarMenuButton
                  isActive={false}
                  tooltip="Finish your quiz first"
                  className="h-10 opacity-60 cursor-not-allowed"
                  onClick={(e) => {
                    e.preventDefault()
                    handleQuizBlockNav()
                  }}
                >
                  <item.icon className="h-5 w-5" />
                  <span>{item.title}</span>
                </SidebarMenuButton>
              ) : (
                <SidebarMenuButton
                  asChild
                  isActive={
                    item.url === "/trash"
                      ? pathname === "/trash" || fromTrash
                      : pathname === item.url
                  }
                  tooltip={item.title}
                  className="h-10"
                >
                  <Link href={item.url}>
                    <item.icon className="h-5 w-5" />
                    <span>{item.title}</span>
                  </Link>
                </SidebarMenuButton>
              )}
            </SidebarMenuItem>
          ))}
        </SidebarMenu>
      </SidebarContent>

      <SidebarFooter className="border-t border-sidebar-border p-4">
        <SidebarMenu>
          <SidebarMenuItem>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <SidebarMenuButton
                  tooltip="More"
                  className="h-10 group-data-[collapsible=icon]:-ml-2 hover:text-sidebar-accent-foreground hover:bg-sidebar-accent"
                >
                  <MoreVertical className="h-5 w-5 group-hover:text-sidebar-accent-foreground" />
                  <span className="transition-opacity duration-200 group-data-[collapsible=icon]:opacity-0 group-data-[collapsible=icon]:w-0 group-data-[collapsible=icon]:overflow-hidden">
                    More
                  </span>
                </SidebarMenuButton>
              </DropdownMenuTrigger>
              <DropdownMenuContent side="top" align="start" className="w-56">
                <DropdownMenuLabel>Menu</DropdownMenuLabel>
                <DropdownMenuSeparator />
                <DropdownMenuSub>
                  <DropdownMenuSubTrigger className="hover:text-sidebar-accent-foreground hover:bg-sidebar-accent relative">
                    <Bell className="h-4 w-4 mr-2 group-hover:text-sidebar-accent-foreground" />
                    {notifications.length > 0 && (
                      <span
                        style={{
                          position: "absolute",
                          top: 0,
                          right: 0,
                          width: 10,
                          height: 10,
                          background: "#e11d48",
                          borderRadius: "50%",
                          display: "inline-block",
                          border: "2px solid white",
                        }}
                      />
                    )}
                    <span>Notifications</span>
                  </DropdownMenuSubTrigger>
                  <DropdownMenuSubContent className="w-72">
                    <DropdownMenuLabel className="font-semibold">
                      Notifications
                    </DropdownMenuLabel>
                    <DropdownMenuSeparator />
                    {loadingNotifications ? (
                      <DropdownMenuItem disabled>Loading...</DropdownMenuItem>
                    ) : notifications.length === 0 ? (
                      <DropdownMenuItem disabled>No notifications</DropdownMenuItem>
                    ) : (
                      notifications.map((n, idx) => (
                        <DropdownMenuItem
                          key={idx}
                          className="flex flex-col items-start gap-1 hover:bg-sidebar-accent hover:text-white group">
                          <span className="text-xm text-black group-hover:text-white">Feedback Submitted</span>
                          <span className="text-xs text-black group-hover:text-white">Confirmation #: {n.confirmationNumber}</span>
                          <span className="text-xs">Submitted:{" "}{new Date(n.submittedAt).toLocaleString("en-PH", { timeZone: "Asia/Manila", })}</span>
                        </DropdownMenuItem>
                      ))
                    )}
                  </DropdownMenuSubContent>
                </DropdownMenuSub>
                <DropdownMenuSub>
                  <DropdownMenuSubTrigger className="hover:text-sidebar-accent-foreground hover:bg-sidebar-accent">
                    <HelpCircle className="h-4 w-4 mr-2 group-hover:text-sidebar-accent-foreground" />
                    <span>Help & Support</span>
                  </DropdownMenuSubTrigger>
                  <DropdownMenuSubContent className="w-72">
                    <DropdownMenuLabel className="flex items-start gap-2">
                      <AlertCircle className="h-4 w-4 mt-0.5 text-primary" />
                      <div className="flex-1">
                        <div className="font-semibold">Need Help?</div>
                        <div className="text-xs font-normal text-muted-foreground mt-1">
                          Report bugs, issues, or send feedback.
                        </div>
                      </div>
                    </DropdownMenuLabel>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem onClick={openFeedbackForm}>
                      <ExternalLink className="h-4 w-4 mr-2" />
                      Open Feedback Form
                    </DropdownMenuItem>
                  </DropdownMenuSubContent>
                </DropdownMenuSub>
                <DropdownMenuItem onClick={() => router.push("/settings")}>
                  <Settings className="h-4 w-4 mr-2" />
                  <span>Settings</span>
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem onClick={() => setTimeout(() => setIsLogoutDialogOpen(true), 0)} disabled={isLoggingOut} variant="destructive">
                  <LogOut className="h-4 w-4 mr-2" />
                  <span>Logout</span>
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarFooter>
      <SidebarRail />

      <AlertDialog open={isNavBlockedDialogOpen} onOpenChange={setIsNavBlockedDialogOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Quiz in Progress</AlertDialogTitle>
            <AlertDialogDescription>
              You are currently in an active quiz. Please finish or cancel your quiz before navigating to another page to avoid losing your progress.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogAction onClick={() => setIsNavBlockedDialogOpen(false)}>
              Stay Focused
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={isLogoutDialogOpen} onOpenChange={setIsLogoutDialogOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Are you sure you want to logout?</AlertDialogTitle>
            <AlertDialogDescription>
              You will be signed out of your account and redirected to the login page.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={isLoggingOut}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={(e) => {
                e.preventDefault()
                handleLogout()
              }}
              disabled={isLoggingOut}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              {isLoggingOut ? "Logging out..." : "Logout"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Sidebar>
  )
}
