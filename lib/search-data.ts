export interface SearchItem {
  id: string
  title: string
  subtitle: string
  href: string
}

export interface GlobalSearchData {
  pages: SearchItem[]
  users: SearchItem[]
  logs: SearchItem[]
}

export const globalSearchData: GlobalSearchData = {
  pages: [
    {
      id: "dashboard",
      title: "Dashboard",
      subtitle: "Overview and statistics",
      href: "/admin/dashboard",
    },
    {
      id: "verification",
      title: "Account Verification",
      subtitle: "Review and verify user accounts",
      href: "/admin/verification",
    },
    {
      id: "accounts",
      title: "Account Management",
      subtitle: "Manage users and administrators",
      href: "/admin/accounts",
    },
    {
      id: "logs",
      title: "Activity Logs",
      subtitle: "View system activity and events",
      href: "/admin/logs",
    },
    {
      id: "settings",
      title: "Settings",
      subtitle: "Admin settings and preferences",
      href: "/admin/settings",
    },
  ],
  users: [
    {
      id: "user-1",
      title: "John Doe",
      subtitle: "john.doe@example.com - Active",
      href: "/admin/accounts?tab=users&search=john.doe",
    },
    {
      id: "user-2",
      title: "Jane Smith",
      subtitle: "jane.smith@example.com - Verified",
      href: "/admin/accounts?tab=users&search=jane.smith",
    },
    {
      id: "user-3",
      title: "Admin User",
      subtitle: "admin@example.com - Platform Admin",
      href: "/admin/accounts?tab=users&search=admin",
    },
  ],
  logs: [
    {
      id: "log-1",
      title: "User login",
      subtitle: "User logged in from IP 192.168.1.1 at 10:30 AM",
      href: "/admin/logs?filter=login",
    },
    {
      id: "log-2",
      title: "Account verification",
      subtitle: "New verification request submitted by user@example.com",
      href: "/admin/logs?filter=verification",
    },
    {
      id: "log-3",
      title: "File upload",
      subtitle: "Document uploaded to /admin/upload at 9:15 AM",
      href: "/admin/logs?filter=upload",
    },
    {
      id: "log-4",
      title: "Settings update",
      subtitle: "Admin settings modified by admin@example.com",
      href: "/admin/logs?filter=settings",
    },
  ],
}

