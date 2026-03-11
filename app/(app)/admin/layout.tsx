import { redirect } from "next/navigation"
import { auth } from "@/lib/auth/config"
import AdminLayoutClient from "@/components/admin-layout-client"

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const session = await auth()

  if (!session?.user?.id) {
    redirect("/")
  }

  const role = (session.user as any)?.role || "user"
  const otpVerified = (session.user as any)?.otpVerified

  if (role !== "admin") {
    redirect("/dashboard")
  }

  if (role === "admin" && otpVerified !== true) {
    redirect("/admin/verify-otp")
  }

  return <AdminLayoutClient>{children}</AdminLayoutClient>
}
