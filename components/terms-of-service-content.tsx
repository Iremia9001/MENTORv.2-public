"use client"

import React, { useRef, useEffect } from 'react'

interface TermsOfServiceContentProps {
    onScrollToBottom?: (hasReachedBottom: boolean) => void
    disabled?: boolean
    height?: string
}

export function TermsOfServiceContent({ onScrollToBottom, disabled = false, height = "300px" }: TermsOfServiceContentProps) {
    const contentRef = useRef<HTMLDivElement>(null)

    const handleScroll = () => {
        if (!contentRef.current || disabled) return

        const { scrollTop, scrollHeight, clientHeight } = contentRef.current
        // Add a small buffer (5px) to account for fractional pixel scrolling issues
        const hasReachedBottom = Math.ceil(scrollTop + clientHeight) >= scrollHeight - 5

        if (onScrollToBottom && hasReachedBottom) {
            onScrollToBottom(true)
        }
    }

    // Trigger initial check in case the content is so short it doesn't need scrolling
    useEffect(() => {
        if (contentRef.current) {
            const { scrollHeight, clientHeight } = contentRef.current
            if (scrollHeight <= clientHeight && onScrollToBottom && !disabled) {
                onScrollToBottom(true)
            }
        }
    }, [onScrollToBottom, disabled])

    return (
        <div
            ref={contentRef}
            onScroll={handleScroll}
            className={`overflow-y-auto border rounded-md p-4 text-sm bg-muted/30 ${disabled ? 'opacity-50 pointer-events-none' : ''}`}
            style={{ height }}
        >
            <div className="space-y-4">
                <div>
                    <h3 className="font-semibold text-lg mb-2">Terms of Service</h3>
                    <p className="text-muted-foreground text-xs">Last Updated: {new Date().toLocaleDateString()}</p>
                </div>

                <section>
                    <h4 className="font-medium text-foreground">1. Acceptance of Terms</h4>
                    <p className="text-muted-foreground mt-1">
                        By creating an account, accessing, or using MENTOR ("the Platform"), you agree to be bound by these Terms of Service. If you do not agree to these terms, you may not use the Platform.
                    </p>
                </section>

                <section>
                    <h4 className="font-medium text-foreground">2. Description of Service</h4>
                    <p className="text-muted-foreground mt-1">
                        MENTOR is an educational platform providing study materials, quizzes, and learning analytics. The Platform, including all its features and content, is provided for educational purposes only.
                    </p>
                </section>

                <section>
                    <h4 className="font-medium text-foreground">3. User Accounts and Security</h4>
                    <p className="text-muted-foreground mt-1">
                        To use the Platform, you must register for an account. You are strictly responsible for maintaining the confidentiality of your account credentials (password or Google OAuth access). You agree to immediately notify the administrators of any unauthorized use of your account.
                    </p>
                </section>

                <section>
                    <h4 className="font-medium text-foreground">4. Acceptable Use and Academic Integrity</h4>
                    <p className="text-muted-foreground mt-1">
                        You agree to use the Platform legally and ethically. You shall not:
                    </p>
                    <ul className="list-disc pl-5 mt-1 text-muted-foreground space-y-1">
                        <li>Engage in cheating, plagiarism, or any behavior that compromises academic integrity.</li>
                        <li>Use automated systems, bots, or scrapers to access or extract content from the Platform.</li>
                        <li>Attempt to bypass security measures, rate limits, or access controls.</li>
                        <li>Share accounts with other individuals.</li>
                    </ul>
                </section>

                <section>
                    <h4 className="font-medium text-foreground">5. Data Privacy</h4>
                    <p className="text-muted-foreground mt-1">
                        Your privacy is important to us. By using the Platform, you consent to the collection and use of your personal information (such as your name, email address, and IP address) and learning data (quiz attempts, scores, and activity logs) as necessary to provide and improve the service.
                    </p>
                </section>

                <section>
                    <h4 className="font-medium text-foreground">6. Intellectual Property</h4>
                    <p className="text-muted-foreground mt-1">
                        All quizzes, study notes, generate summaries, and platform designs are the intellectual property of MENTOR or its licensors. You may not distribute, modify, or reproduce the Platform's content without explicit permission, except for personal educational use.
                    </p>
                </section>

                <section>
                    <h4 className="font-medium text-foreground">7. Termination</h4>
                    <p className="text-muted-foreground mt-1">
                        We reserve the right to suspend or terminate your account at our sole discretion, without prior notice, if you violate any of these Terms of Service or engage in any conduct that disrupts the platform or other users' experience.
                    </p>
                </section>

                <section>
                    <h4 className="font-medium text-foreground">8. Limitation of Liability</h4>
                    <p className="text-muted-foreground mt-1">
                        The Platform is provided "as is" and "as available" without warranties of any kind. We do not guarantee uninterrupted access or that the content is completely error-free. In no event shall MENTOR be liable for any direct, indirect, incidental, or consequential damages resulting from the use of the Platform.
                    </p>
                </section>

                <div className="pt-4 pb-2 text-center text-xs text-muted-foreground italic">
                    --- End of Terms ---<br />
                    Please scroll down completely to accept.
                </div>
            </div>
        </div>
    )
}
