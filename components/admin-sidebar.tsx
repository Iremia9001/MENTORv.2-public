"use client"
import {
  LayoutDashboard,
  UserCheck,
  Users,
  History,
  Settings,
  LogOut,
  Shield,
} from "lucide-react"
import { usePathname } from "next/navigation"
import Link from "next/link"
import Image from "next/image"
import { useState } from "react"
import { safeSignOut } from "@/lib/auth/logout"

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
import { useToast } from "@/hooks/use-toast"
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

const navItems = [
  {
    title: "Dashboard",
    url: "/admin/dashboard",
    icon: LayoutDashboard,
  },
  {
    title: "Account Verification",
    url: "/admin/verification",
    icon: UserCheck,
  },
  {
    title: "Account Management",
    url: "/admin/accounts",
    icon: Users,
  },
  {
    title: "Activity Logs",
    url: "/admin/logs",
    icon: History,
  },
]

export function AdminSidebar() {
  const pathname = usePathname()
  const { toast } = useToast()
  const [isLoggingOut, setIsLoggingOut] = useState(false)
  const [isLogoutDialogOpen, setIsLogoutDialogOpen] = useState(false)
  const { state, isMobile } = useSidebar()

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
          href="/admin/dashboard"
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
          {navItems.map((item) => (
            <SidebarMenuItem key={item.url}>
              <SidebarMenuButton
                asChild
                isActive={pathname === item.url}
                tooltip={item.title}
                className="h-10"
              >
                <Link href={item.url}>
                  <item.icon className="h-5 w-5" />
                  <span>{item.title}</span>
                </Link>
              </SidebarMenuButton>
            </SidebarMenuItem>
          ))}
        </SidebarMenu>
      </SidebarContent>

      <SidebarFooter className="border-t border-sidebar-border p-4">
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton
              asChild
              isActive={pathname === "/admin/settings"}
              tooltip="Settings"
              className="h-10 mb-2"
            >
              <Link href="/admin/settings">
                <Settings className="h-5 w-5" />
                <span className="transition-opacity duration-200 group-data-[collapsible=icon]:opacity-0 group-data-[collapsible=icon]:w-0 group-data-[collapsible=icon]:overflow-hidden">
                  Settings
                </span>
              </Link>
            </SidebarMenuButton>
          </SidebarMenuItem>
          <SidebarMenuItem>
            <SidebarMenuButton
              onClick={() => setIsLogoutDialogOpen(true)}
              disabled={isLoggingOut}
              tooltip="Logout"
              className="h-10 text-destructive hover:text-destructive hover:bg-destructive/10 group-data-[collapsible=icon]:-ml-2"
            >
              <LogOut className="h-5 w-5" />
              <span className="transition-opacity duration-200 group-data-[collapsible=icon]:opacity-0 group-data-[collapsible=icon]:w-0 group-data-[collapsible=icon]:overflow-hidden">
                Logout
              </span>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarFooter>
      <SidebarRail />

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
