"use client"

import { useState, useEffect } from "react"
import { useSearchParams, useRouter } from "next/navigation"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Loader2, CheckCircle2, XCircle } from "lucide-react"
import { useToast } from "@/hooks/use-toast"

export default function AdminConfirmationPage() {
  const searchParams = useSearchParams()
  const router = useRouter()
  const { toast } = useToast()
  const [status, setStatus] = useState<"loading" | "success" | "error" | "confirming">("loading")
  const [message, setMessage] = useState("")
  const token = searchParams.get("token")
  const email = searchParams.get("email")

  useEffect(() => {
    if (!token || !email) {
      setStatus("error")
      setMessage("Invalid confirmation link. Missing token or email.")
      return
    }

    // Just show the confirmation page, don't auto-confirm
    setStatus("confirming")
  }, [token, email])

  const handleConfirm = async () => {
    if (!token || !email) return

    try {
      setStatus("loading")
      const response = await fetch("/api/admin/confirm", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ token, email }),
      })

      const data = await response.json()

      if (!response.ok) {
        throw new Error(data.error || "Failed to confirm admin access")
      }

      setStatus("success")
      setMessage(data.message || "Admin access confirmed successfully!")

      toast({
        title: "Admin Access Confirmed",
        description: "You now have administrator privileges. You can log in to access the admin dashboard.",
      })

      // Redirect to login after 3 seconds
      setTimeout(() => {
        router.push("/")
      }, 3000)
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : "An error occurred"
      setStatus("error")
      setMessage(errorMessage)

      toast({
        title: "Confirmation Failed",
        description: errorMessage,
        variant: "destructive",
      })
    }
  }

  const handleDecline = () => {
    router.push("/")
  }

  if (status === "loading") {
    return (
      <div className="flex items-center justify-center min-h-screen">
        <div className="text-center">
          <Loader2 className="h-8 w-8 animate-spin text-primary mx-auto mb-4" />
          <p className="text-muted-foreground">Loading...</p>
        </div>
      </div>
    )
  }

  if (status === "error") {
    return (
      <div className="flex items-center justify-center min-h-screen p-4">
        <Card className="w-full max-w-md">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-destructive">
              <XCircle className="h-5 w-5" />
              Error
            </CardTitle>
            <CardDescription>{message}</CardDescription>
          </CardHeader>
          <CardContent>
            <Button onClick={() => router.push("/")} className="w-full">
              Go to Home
            </Button>
          </CardContent>
        </Card>
      </div>
    )
  }

  if (status === "success") {
    return (
      <div className="flex items-center justify-center min-h-screen p-4">
        <Card className="w-full max-w-md">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-green-600">
              <CheckCircle2 className="h-5 w-5" />
              Admin Access Confirmed
            </CardTitle>
            <CardDescription>{message}</CardDescription>
          </CardHeader>
          <CardContent>
            <p className="text-sm text-muted-foreground mb-4">
              Redirecting to login page...
            </p>
            <Button onClick={() => router.push("/")} className="w-full">
              Go to Login
            </Button>
          </CardContent>
        </Card>
      </div>
    )
  }

  // Confirming state - show confirmation question
  return (
    <div className="flex items-center justify-center min-h-screen p-4">
      <Card className="w-full max-w-md">
        <CardHeader>
          <CardTitle>Confirm Administrator Access</CardTitle>
          <CardDescription>
            Are you sure you want to accept being an administrator in this application?
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="p-4 bg-muted rounded-lg">
            <p className="text-sm font-medium mb-2">Email:</p>
            <p className="text-sm text-muted-foreground">{email}</p>
          </div>
          <p className="text-sm text-muted-foreground">
            By accepting, you will gain administrator privileges including:
          </p>
          <ul className="text-sm text-muted-foreground list-disc list-inside space-y-1">
            <li>Access to the admin dashboard</li>
            <li>Ability to manage users and administrators</li>
            <li>Access to system logs and settings</li>
          </ul>
          <div className="flex gap-3 pt-4">
            <Button
              variant="outline"
              onClick={handleDecline}
              className="flex-1"
            >
              Decline
            </Button>
            <Button
              onClick={handleConfirm}
              className="flex-1"
            >
              Accept Admin Access
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  )
}

