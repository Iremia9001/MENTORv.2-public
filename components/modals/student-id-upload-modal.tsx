"use client"

import type React from "react"
import { useState, useRef, useEffect } from "react"
import Image from "next/image"
import { Upload, X, AlertCircle, Check, Clock } from "lucide-react"
import { verifyStudentIDImage } from "@/lib/image-verification"
import { useToast } from "@/hooks/use-toast"
import { Checkbox } from "@/components/ui/checkbox"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"
import { Label } from "@/components/ui/label"

interface StudentIDUploadModalProps {
  isOpen: boolean
  onClose: () => void
  onSuccess?: () => void
}

export default function StudentIDUploadModal({ isOpen, onClose, onSuccess }: StudentIDUploadModalProps) {
  const { toast } = useToast()
  const [uploadedImage, setUploadedImage] = useState<string | null>(null)
  const [showModal, setShowModal] = useState(false)
  const [dragActive, setDragActive] = useState(false)
  const [isLoading, setIsLoading] = useState(true)
  const [isVerifyingImage, setIsVerifyingImage] = useState(false)
  const [isSavingImage, setIsSavingImage] = useState(false)
  const [dontShowAgain, setDontShowAgain] = useState(false)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const modalFileInputRef = useRef<HTMLInputElement>(null)

  const saveStudentID = async (imageData: string) => {
    if (!imageData) return

    setIsSavingImage(true)
    try {
      const response = await fetch("/api/auth/update-student-id", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          image: imageData,
        }),
      })

      const data = await response.json()

      if (!response.ok) {
        console.error("Failed to save student ID:", data.error)
        toast({
          title: "Image Upload Warning",
          description: data.error || "Image uploaded but couldn't be saved to your account. You can update it later in settings.",
          variant: "destructive",
        })
      }
    } catch (error) {
      console.error("Error saving student ID:", error)
      toast({
        title: "Image Upload Warning",
        description: "Image uploaded but couldn't be saved to your account. You can update it later in settings.",
        variant: "destructive",
      })
    } finally {
      setIsSavingImage(false)
    }
  }

  const handleImageUpload = async (file: File) => {
    if (file && file.type.startsWith("image/")) {
      setIsVerifyingImage(true)
      const reader = new FileReader()
      reader.onload = async (e) => {
        const imageData = e.target?.result as string

        try {
          // Verify student ID image quality and content
          const verification = await verifyStudentIDImage(imageData)

          if (!verification.isValid) {
            // Show errors for invalid images
            verification.errors.forEach((error) => {
              toast({
                title: "Invalid Image",
                description: error,
                variant: "destructive",
              })
            })
            setIsVerifyingImage(false)
            return
          }

          // Image is valid, proceed with upload
          setUploadedImage(imageData)
          setIsLoading(true)

          // Save student ID to account
          await saveStudentID(imageData)

          setTimeout(() => {
            setIsLoading(false)
          }, 2000)
          setShowModal(true)
          setIsVerifyingImage(false)
        } catch (error) {
          console.error("Error verifying image:", error)
          toast({
            title: "Image Verification Error",
            description: "Failed to verify image. Please try again.",
            variant: "destructive",
          })
          setIsVerifyingImage(false)
        }
      }
      reader.readAsDataURL(file)
    } else {
      toast({
        title: "Invalid File",
        description: "Please upload a valid image file (JPG, PNG, or JPEG).",
        variant: "destructive",
      })
    }
  }

  const handleDrag = (e: React.DragEvent) => {
    e.preventDefault()
    e.stopPropagation()
    if (e.type === "dragenter" || e.type === "dragover") {
      setDragActive(true)
    } else if (e.type === "dragleave") {
      setDragActive(false)
    }
  }

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault()
    e.stopPropagation()
    setDragActive(false)
    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      handleImageUpload(e.dataTransfer.files[0])
    }
  }

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      handleImageUpload(e.target.files[0])
    }
  }

  const handleModalFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      const file = e.target.files[0]
      if (file && file.type.startsWith("image/")) {
        setIsVerifyingImage(true)
        const reader = new FileReader()
        reader.onload = async (event) => {
          const imageData = event.target?.result as string

          try {
            // Verify student ID image quality and content
            const verification = await verifyStudentIDImage(imageData)

            if (!verification.isValid) {
              // Show errors for invalid images
              verification.errors.forEach((error) => {
                toast({
                  title: "Invalid Image",
                  description: error,
                  variant: "destructive",
                })
              })
              setIsVerifyingImage(false)
              return
            }

            // Image is valid, proceed
            setUploadedImage(imageData)
            setIsLoading(true)

            // Save student ID to account
            await saveStudentID(imageData)

            setTimeout(() => {
              setIsLoading(false)
            }, 2000)
            setIsVerifyingImage(false)
          } catch (error) {
            console.error("Error verifying image:", error)
            toast({
              title: "Image Verification Error",
              description: "Failed to verify image. Please try again.",
              variant: "destructive",
            })
            setIsVerifyingImage(false)
          }
        }
        reader.readAsDataURL(file)
      } else {
        toast({
          title: "Invalid File",
          description: "Please upload a valid image file (JPG, PNG, or JPEG).",
          variant: "destructive",
        })
      }
    }
  }

  const handleReupload = () => {
    const fileInput = modalFileInputRef.current
    if (fileInput) {
      ; (fileInput as HTMLInputElement).click()
    }
  }

  const handleGotIt = () => {
    setShowModal(false)
    setUploadedImage(null)
    setIsLoading(true)
    onSuccess?.()
    handleClose()
  }

  const handleClose = () => {
    setUploadedImage(null)
    setShowModal(false)
    setDragActive(false)
    setIsLoading(true)
    setIsVerifyingImage(false)
    setIsSavingImage(false)
    if (fileInputRef.current) {
      fileInputRef.current.value = ""
    }
    if (modalFileInputRef.current) {
      modalFileInputRef.current.value = ""
    }
    onClose()
  }

  const handleDismissPermanently = () => {
    if (dontShowAgain) {
      localStorage.setItem("mentor_dismissed_id_prompt", "true")
    }
    handleClose()
  }

  // Reset state when modal closes
  useEffect(() => {
    if (!isOpen) {
      setUploadedImage(null)
      setShowModal(false)
      setDragActive(false)
      setIsLoading(true)
      setIsVerifyingImage(false)
      setIsSavingImage(false)
    }
  }, [isOpen])

  return (
    <>
      <Dialog open={isOpen && !showModal} onOpenChange={handleClose}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>Upload Student ID</DialogTitle>
            <DialogDescription>
              Please upload a clear image of your student ID to complete your verification. Your account will be verified by an admin after upload.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4">
            <div
              onDragEnter={handleDrag}
              onDragLeave={handleDrag}
              onDragOver={handleDrag}
              onDrop={handleDrop}
              style={{
                border: `2px dashed ${dragActive ? "#0f9a88" : "#d0d0d0"}`,
                borderRadius: "12px",
                padding: "56px 28px",
                textAlign: "center",
                background: dragActive ? "#eefdfb" : "#fafafa",
                cursor: "pointer",
                transition: "0.3s ease",
                margin: "0 auto",
                maxWidth: "620px",
              }}
            >
              <div style={{ color: "#bbb", marginBottom: "16px", display: "flex", justifyContent: "center" }}>
                <Upload size={40} />
              </div>
              <p style={{ fontSize: "16px", color: "#1a1a1a", margin: "0 0 4px 0" }}>
                Drop your image here, or{" "}
                <label
                  htmlFor="student-id-upload-input"
                  style={{
                    color: "#0f9a88",
                    fontWeight: "600",
                    cursor: "pointer",
                    textDecoration: "none",
                  }}
                  onMouseEnter={(e) => (e.currentTarget.style.textDecoration = "underline")}
                  onMouseLeave={(e) => (e.currentTarget.style.textDecoration = "none")}
                >
                  browse
                </label>
              </p>
              <p style={{ fontSize: "12px", color: "#999", margin: 0 }}>Supports: jpg, png, jpeg</p>
              <input
                ref={fileInputRef}
                id="student-id-upload-input"
                type="file"
                accept="image/jpg,image/png,image/jpeg"
                onChange={handleFileChange}
                style={{ display: "none" }}
              />
            </div>

            <div className="bg-blue-50 dark:bg-blue-950/20 border border-blue-200 dark:border-blue-900 rounded-lg p-4">
              <div className="flex gap-3">
                <AlertCircle className="h-5 w-5 text-blue-600 dark:text-blue-400 flex-shrink-0 mt-0.5" />
                <div className="space-y-1 text-sm text-blue-900 dark:text-blue-100">
                  <p className="font-medium">Requirements:</p>
                  <ul className="list-disc list-inside space-y-1 text-blue-800 dark:text-blue-200">
                    <li>Image must be clear and not blurred</li>
                    <li>Must be a valid student ID document</li>
                    <li>All text and details should be clearly visible</li>
                    <li>Image will be reviewed by an admin for verification</li>
                  </ul>
                </div>
              </div>
            </div>
          </div>

          <DialogFooter className="flex flex-col sm:flex-row items-center justify-between gap-4 border-t pt-4">
            <div className="flex items-center space-x-2">
              <Checkbox
                id="dont-show-again"
                checked={dontShowAgain}
                onCheckedChange={(checked) => setDontShowAgain(checked === true)}
              />
              <Label
                htmlFor="dont-show-again"
                className="text-sm font-medium leading-none peer-disabled:cursor-not-allowed peer-disabled:opacity-70 cursor-pointer"
              >
                Don't show this again
              </Label>
            </div>
            <Button variant="ghost" onClick={handleDismissPermanently}>
              Close
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Image Upload Status Modal */}
      {showModal && uploadedImage && (
        <div
          onClick={handleGotIt}
          style={{
            position: "fixed",
            inset: "0",
            background: "rgba(0, 0, 0, 0.5)",
            display: "flex",
            justifyContent: "center",
            alignItems: "center",
            zIndex: 10000,
            padding: "20px",
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              background: "white",
              padding: "32px",
              borderRadius: "16px",
              maxWidth: "440px",
              width: "100%",
              maxHeight: "90vh",
              overflowY: "auto",
              boxShadow: "0 20px 60px rgba(0, 0, 0, 0.15)",
            }}
          >
            <h2
              style={{
                fontSize: "20px",
                fontWeight: "600",
                textAlign: "center",
                margin: "0 0 24px 0",
                color: "#1a1a1a",
              }}
            >
              Image Upload Status
            </h2>
            <hr style={{ border: "none", borderTop: "1px solid var(--color-border)", marginBottom: "24px" }} />

            {isLoading ? (
              <div
                style={{
                  display: "flex",
                  flexDirection: "column",
                  alignItems: "center",
                  justifyContent: "center",
                  gap: "20px",
                  padding: "60px 20px",
                  textAlign: "center",
                }}
              >
                <div
                  style={{
                    width: "50px",
                    height: "50px",
                    border: "4px solid #e0e0e0",
                    borderTop: "4px solid #14b8a6",
                    borderRadius: "50%",
                    animation: "spin 1s linear infinite",
                    margin: "0 auto",
                  }}
                />
                <p style={{ fontSize: "16px", fontWeight: "500", color: "#1a1a1a", margin: 0 }}>
                  Processing your image...
                </p>
              </div>
            ) : (
              <>
                <div style={{ marginBottom: "28px" }}>
                  <h3
                    style={{
                      fontSize: "14px",
                      fontWeight: "600",
                      color: "#1a1a1a",
                      margin: "0 0 12px 0",
                      textAlign: "left",
                    }}
                  >
                    Uploaded Image
                  </h3>
                  <div
                    style={{
                      position: "relative",
                      borderRadius: "12px",
                      overflow: "hidden",
                      boxShadow: "0 2px 8px rgba(0, 0, 0, 0.08)",
                      background: "#000",
                    }}
                  >
                    <Image
                      src={uploadedImage}
                      alt="Uploaded"
                      width={400}
                      height={240}
                      style={{
                        width: "100%",
                        height: "240px",
                        objectFit: "cover",
                        display: "block",
                      }}
                    />
                    <button
                      type="button"
                      onClick={handleReupload}
                      style={{
                        position: "absolute",
                        top: "12px",
                        right: "12px",
                        background: "white",
                        border: "none",
                        borderRadius: "8px",
                        padding: "8px 14px",
                        fontSize: "13px",
                        fontWeight: "600",
                        color: "#1a1a1a",
                        cursor: "pointer",
                        display: "flex",
                        alignItems: "center",
                        gap: "6px",
                        boxShadow: "0 2px 8px rgba(0, 0, 0, 0.15)",
                        transition: "all 0.2s ease",
                      }}
                      onMouseEnter={(e) => {
                        e.currentTarget.style.background = "#f5f5f5"
                        e.currentTarget.style.transform = "translateY(-1px)"
                        e.currentTarget.style.boxShadow = "0 4px 12px rgba(0, 0, 0, 0.2)"
                      }}
                      onMouseLeave={(e) => {
                        e.currentTarget.style.background = "white"
                        e.currentTarget.style.transform = "translateY(0)"
                        e.currentTarget.style.boxShadow = "0 2px 8px rgba(0, 0, 0, 0.15)"
                      }}
                    >
                      <Upload size={18} />
                      Re-upload
                    </button>
                    <input
                      ref={modalFileInputRef}
                      id="student-id-modal-file-input"
                      type="file"
                      accept="image/jpg,image/png,image/jpeg"
                      onChange={handleModalFileChange}
                      style={{ display: "none" }}
                    />
                  </div>
                </div>

                <div style={{ marginBottom: "24px" }}>
                  <h3
                    style={{
                      fontSize: "14px",
                      fontWeight: "600",
                      color: "#1a1a1a",
                      margin: "0 0 16px 0",
                      textAlign: "left",
                    }}
                  >
                    Processing Steps
                  </h3>
                  <div style={{ display: "flex", flexDirection: "column", gap: 0 }}>
                    <div style={{ display: "flex", alignItems: "flex-start", gap: "12px", marginBottom: "20px" }}>
                      <Check size={24} color="#22c55e" style={{ flexShrink: 0, marginTop: "2px" }} />
                      <div style={{ flex: 1, textAlign: "left" }}>
                        <p style={{ fontSize: "14px", fontWeight: "600", color: "#1a1a1a", margin: "0 0 4px 0" }}>
                          Image Uploaded
                        </p>
                        <p style={{ fontSize: "13px", color: "#6b7280", margin: 0, lineHeight: "1.4" }}>
                          Successfully uploaded
                        </p>
                      </div>
                    </div>
                    <div style={{ display: "flex", alignItems: "flex-start", gap: "12px", marginBottom: "20px" }}>
                      <Check size={24} color="#22c55e" style={{ flexShrink: 0, marginTop: "2px" }} />
                      <div style={{ flex: 1, textAlign: "left" }}>
                        <p style={{ fontSize: "14px", fontWeight: "600", color: "#1a1a1a", margin: "0 0 4px 0" }}>
                          Quality Check
                        </p>
                        <p style={{ fontSize: "13px", color: "#6b7280", margin: 0, lineHeight: "1.4" }}>
                          Validating image quality
                        </p>
                      </div>
                    </div>
                    <div style={{ display: "flex", alignItems: "flex-start", gap: "12px", marginBottom: 0 }}>
                      <Clock size={24} color="#3b82f6" style={{ flexShrink: 0, marginTop: "2px" }} />
                      <div style={{ flex: 1, textAlign: "left" }}>
                        <p style={{ fontSize: "14px", fontWeight: "600", color: "#1a1a1a", margin: "0 0 4px 0" }}>
                          ID Verification
                        </p>
                        <p style={{ fontSize: "13px", color: "#6b7280", margin: 0, lineHeight: "1.4" }}>
                          Currently processing
                        </p>
                      </div>
                    </div>
                  </div>
                </div>

                <div
                  style={{
                    background: "#f0f9ff",
                    border: "1px solid #bae6fd",
                    borderRadius: "8px",
                    padding: "16px",
                    marginBottom: "24px",
                  }}
                >
                  <p style={{ fontSize: "13px", color: "#0369a1", margin: 0, lineHeight: "1.5" }}>
                    Your student ID has been uploaded successfully. It will be reviewed by an admin for verification. Your account will be verified once the review is complete.
                  </p>
                </div>

                <button
                  type="button"
                  onClick={handleGotIt}
                  style={{
                    width: "100%",
                    padding: "14px 32px",
                    fontSize: "15px",
                    fontWeight: "600",
                    color: "#fff",
                    background: "#0f9a88",
                    border: "none",
                    borderRadius: "10px",
                    cursor: "pointer",
                    boxShadow: "0 8px 18px rgba(15, 154, 136, 0.2)",
                    transition: "0.15s ease",
                  }}
                  onMouseEnter={(e) => {
                    e.currentTarget.style.background = "#0d8b79"
                  }}
                  onMouseLeave={(e) => {
                    e.currentTarget.style.background = "#0f9a88"
                  }}
                >
                  Got it
                </button>
              </>
            )}
          </div>
        </div>
      )}
    </>
  )
}
