"use client"

import { useState } from "react"
import { useRouter } from "next/navigation"
import { useSession } from "next-auth/react"
import { TermsOfServiceContent } from "@/components/terms-of-service-content"
import { Check, LogOut } from "lucide-react"
import { signOut } from "next-auth/react"
import Image from "next/image"

export default function AcceptTermsPage() {
    const { data: session, update } = useSession()
    const router = useRouter()

    const [hasScrolledToBottom, setHasScrolledToBottom] = useState(false)
    const [accepted, setAccepted] = useState(false)
    const [isSubmitting, setIsSubmitting] = useState(false)
    const [error, setError] = useState("")

    const handleSubmit = async () => {
        if (!accepted) return

        setIsSubmitting(true)
        setError("")

        try {
            const response = await fetch("/api/auth/accept-terms", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
            })

            if (!response.ok) {
                throw new Error("Failed to accept terms")
            }

            // Update local session
            await update({ tosAccepted: true })

            // Redirect to appropriate dashboard based on user role
            if ((session?.user as any)?.role === "admin") {
                router.push("/admin/dashboard")
            } else {
                router.push("/dashboard")
            }
            router.refresh()
        } catch (err) {
            setError("An error occurred while saving your preference. Please try again.")
            setIsSubmitting(false)
        }
    }

    const handleDecline = async () => {
        // If the user declines, they cannot use the platform.
        // For a newly created Google Auth account, we probably want to delete it or just log them out.
        // Here we log them out and direct them to the homepage.
        await signOut({ callbackUrl: "/" })
    }

    return (
        <div className="min-h-screen w-screen flex flex-col items-center justify-center bg-slate-50 p-4 md:p-8 overflow-x-hidden">
            <div className="w-full max-w-3xl bg-card rounded-2xl shadow-xl border border-border overflow-hidden">
                <div className="bg-primary p-8 text-primary-foreground text-center flex flex-col items-center">
                    <div className="w-16 h-16 bg-white/20 backdrop-blur-sm rounded-2xl flex items-center justify-center mb-4 p-2 shadow-sm">
                        <Image src="/logo.png" alt="MENTOR Logo" width={48} height={48} className="object-contain" priority />
                    </div>
                    <h1 className="m-0 mb-2 text-2xl font-bold">
                        Welcome to MENTOR!
                    </h1>
                    <p className="m-0 opacity-90 text-sm md:text-base">
                        Please review and accept our Terms of Service to continue.
                    </p>
                </div>

                <div className="p-6 md:p-8 flex flex-col gap-6">
                    <div className="border border-border rounded-xl overflow-hidden bg-muted/10">
                        <TermsOfServiceContent
                            onScrollToBottom={() => setHasScrolledToBottom(true)}
                            height="400px"
                        />
                    </div>

                    <label
                        className={`flex items-start gap-4 p-4 rounded-xl border transition-all duration-200 ${hasScrolledToBottom
                            ? "cursor-pointer bg-primary/5 border-primary/20 hover:border-primary/40 hover:bg-primary/10"
                            : "cursor-not-allowed opacity-60 bg-muted/30 border-border"
                            }`}
                    >
                        <div
                            className={`w-6 h-6 rounded flex items-center justify-center flex-shrink-0 mt-0.5 transition-all duration-200 border-2 ${accepted
                                ? "bg-primary border-primary text-primary-foreground"
                                : "bg-background border-muted-foreground/30"
                                }`}
                        >
                            <input
                                type="checkbox"
                                checked={accepted}
                                onChange={(e) => setAccepted(e.target.checked)}
                                disabled={!hasScrolledToBottom}
                                className="opacity-0 absolute"
                            />
                            {accepted && <Check size={14} strokeWidth={3} />}
                        </div>
                        <div>
                            <p className="m-0 mb-1 font-semibold text-foreground">
                                I agree to the Terms of Service
                            </p>
                            <p className="m-0 text-sm text-muted-foreground leading-relaxed">
                                By checking this box, you acknowledge that you have read and agree to be bound by our terms and conditions.
                            </p>
                        </div>
                    </label>

                    {error && (
                        <div className="p-3 bg-destructive/10 text-destructive rounded-lg text-sm text-center font-medium">
                            {error}
                        </div>
                    )}

                    <div className="flex flex-col sm:flex-row gap-3 pt-2">
                        <button
                            onClick={handleDecline}
                            disabled={isSubmitting}
                            className="flex-1 px-6 py-4 bg-muted text-muted-foreground hover:bg-muted/80 hover:text-foreground font-semibold rounded-xl flex items-center justify-center gap-2 transition-all duration-200 disabled:opacity-50 disabled:cursor-not-allowed"
                        >
                            <LogOut size={18} />
                            Decline & Sign Out
                        </button>
                        <button
                            onClick={handleSubmit}
                            disabled={!accepted || isSubmitting}
                            className={`flex-[2] px-6 py-4 font-semibold rounded-xl flex items-center justify-center transition-all duration-300 ${accepted && !isSubmitting
                                ? "bg-primary text-primary-foreground hover:opacity-90 shadow-lg shadow-primary/25 hover:shadow-xl hover:shadow-primary/30 hover:-translate-y-0.5"
                                : "bg-muted text-muted-foreground cursor-not-allowed"
                                }`}
                        >
                            {isSubmitting ? "Saving..." : "Accept & Continue"}
                        </button>
                    </div>
                </div>
            </div>
        </div>
    )
}
