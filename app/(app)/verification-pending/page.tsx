"use client"

import { useState } from "react"
import { useRouter } from "next/navigation"
import { useAuth } from "@/lib/auth/client"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { AlertCircle, Mail, ArrowLeft, Upload, AlertTriangle } from "lucide-react"
import { Button } from "@/components/ui/button"
import { useUser } from "@/contexts/user-context"
import StudentIDUploadModal from "@/components/modals/student-id-upload-modal"

export default function VerificationPendingPage() {
  const router = useRouter()
  const { isAuthenticated } = useAuth()
  const { profile, isVerified, refreshProfile } = useUser()
  const [showUploadModal, setShowUploadModal] = useState(false)

  // Redirect to login if not authenticated
  if (!isAuthenticated) {
    router.push("/")
    return null
  }

  const isRejected = profile?.verificationRejected

  return (
    <div className="space-y-6 w-full min-w-0 max-w-full">
      <Card>
        <CardHeader className="text-center">
          <div className={`mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-full ${isRejected ? "bg-red-100 dark:bg-red-900/20" : "bg-yellow-100 dark:bg-yellow-900/20"}`}>
            {isRejected ? (
              <AlertTriangle className="h-8 w-8 text-red-600 dark:text-red-400" />
            ) : (
              <Mail className="h-8 w-8 text-yellow-600 dark:text-yellow-400" />
            )}
          </div>
          <CardTitle className="text-2xl">
            {isRejected ? "Verification Rejected" : "Account Verification Pending"}
          </CardTitle>
          <CardDescription>
            {isRejected
              ? "There was an issue with your identification"
              : "Your account is waiting for admin verification"}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {isRejected ? (
            <Alert variant="destructive" className="border-red-500 bg-red-50 dark:bg-red-950/20 dark:border-red-900">
              <AlertCircle className="h-4 w-4 text-red-600 dark:text-red-400" />
              <AlertTitle className="text-red-900 dark:text-red-100">Rejection Reason</AlertTitle>
              <AlertDescription className="text-red-800 dark:text-red-200">
                {profile.verificationRejectionReason || "Your ID was rejected. Please re-upload a clearer image."}
              </AlertDescription>
            </Alert>
          ) : (
            <Alert variant="default" className="border-yellow-500 bg-yellow-50 dark:bg-yellow-950/20 dark:border-yellow-900">
              <AlertCircle className="h-4 w-4 text-yellow-600 dark:text-yellow-400" />
              <AlertTitle className="text-yellow-900 dark:text-yellow-100">Verification Required</AlertTitle>
              <AlertDescription className="text-yellow-800 dark:text-yellow-200">
                Your account is currently pending verification by an administrator. Some features may be limited until your account is verified.
              </AlertDescription>
            </Alert>
          )}

          <div className="space-y-2 text-sm text-muted-foreground">
            {isRejected ? (
              <>
                <p>• Review the rejection reason provided above</p>
                <p>• Click "Update Student ID" to upload a new image</p>
                <p>• Ensure all information on the ID is clearly visible</p>
                <p>• Admin will re-review once you resubmit</p>
              </>
            ) : (
              <>
                <p>• Your account is being reviewed by an administrator</p>
                <p>• You can access the dashboard, but some features may be limited</p>
                <p>• You will receive full access once verification is complete</p>
                <p>• Check the dashboard for verification status updates</p>
              </>
            )}
          </div>

          <div className="pt-4 border-t flex flex-col sm:flex-row gap-2">
            {isRejected && (
              <Button
                variant="default"
                className="flex-1"
                onClick={() => setShowUploadModal(true)}
              >
                <Upload className="h-4 w-4 mr-2" />
                Update Student ID
              </Button>
            )}
            <Button
              variant="outline"
              className={`flex-1 ${!isRejected ? "bg-primary text-primary-foreground hover:bg-primary/90" : ""}`}
              onClick={() => router.push("/dashboard")}
            >
              <ArrowLeft className="h-4 w-4 mr-2" />
              Go to Dashboard
            </Button>
          </div>
        </CardContent>
      </Card>

      <StudentIDUploadModal
        isOpen={showUploadModal}
        onClose={() => setShowUploadModal(false)}
        onSuccess={() => {
          setShowUploadModal(false)
          refreshProfile()
        }}
      />
    </div>
  )
}
