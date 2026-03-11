"use client"

import type React from "react"
import { useState, useRef, useCallback } from "react"
import { Upload, X } from "lucide-react"
import { verifyImage } from "@/lib/image-verification"
import { useToast } from "@/hooks/use-toast"
import { useRouter } from "next/navigation"

interface CompleteProfileModalProps {
  isOpen: boolean
  userEmail: string
  currentName?: string | null
  currentImage?: string | null
}

export default function CompleteProfileModal({
  isOpen,
  userEmail,
  currentName,
  currentImage,
}: CompleteProfileModalProps) {
  const { toast } = useToast()
  const router = useRouter()
  const [name, setName] = useState(currentName || "")
  const [uploadedImage, setUploadedImage] = useState<string | null>(currentImage || null)
  const [dragActive, setDragActive] = useState(false)
  const [isVerifyingImage, setIsVerifyingImage] = useState(false)
  const [isSaving, setIsSaving] = useState(false)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const nameInputRef = useRef<HTMLInputElement>(null)

  const handleImageUpload = async (imageData: string) => {
    setIsVerifyingImage(true)
    try {
      const verification = await verifyImage(imageData)

      if (!verification.isValid) {
        verification.errors.forEach((error) => {
          toast({
            title: "Invalid Image",
            description: error,
            variant: "destructive",
          })
        })
        setIsVerifyingImage(false)
        return false
      }

      setUploadedImage(imageData)
      setIsVerifyingImage(false)
      return true
    } catch (error) {
      console.error("Image verification error:", error)
      toast({
        title: "Error",
        description: "Failed to verify image. Please try again.",
        variant: "destructive",
      })
      setIsVerifyingImage(false)
      return false
    }
  }

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return

    if (!file.type.startsWith("image/")) {
      toast({
        title: "Invalid File",
        description: "Please upload an image file.",
        variant: "destructive",
      })
      return
    }

    const reader = new FileReader()
    reader.onload = async (event) => {
      const imageData = event.target?.result as string
      await handleImageUpload(imageData)
    }
    reader.readAsDataURL(file)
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

  const handleDrop = async (e: React.DragEvent) => {
    e.preventDefault()
    e.stopPropagation()
    setDragActive(false)

    const file = e.dataTransfer.files?.[0]
    if (!file) return

    if (!file.type.startsWith("image/")) {
      toast({
        title: "Invalid File",
        description: "Please upload an image file.",
        variant: "destructive",
      })
      return
    }

    const reader = new FileReader()
    reader.onload = async (event) => {
      const imageData = event.target?.result as string
      await handleImageUpload(imageData)
    }
    reader.readAsDataURL(file)
  }

  const handleSubmit = async () => {
    if (!name.trim()) {
      toast({
        title: "Name Required",
        description: "Please enter your name.",
        variant: "destructive",
      })
      nameInputRef.current?.focus()
      return
    }

    if (!uploadedImage) {
      toast({
        title: "Image Required",
        description: "Please upload your ID image.",
        variant: "destructive",
      })
      return
    }

    setIsSaving(true)

    try {
      // Update name and image
      const response = await fetch("/api/auth/update-profile", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          email: userEmail,
          name: name.trim(),
          image: uploadedImage,
        }),
      })

      if (!response.ok) {
        const errorData = await response.json().catch(() => ({ error: "Failed to update profile" }))
        throw new Error(errorData.error || "Failed to update profile")
      }

      toast({
        title: "Profile Updated",
        description: "Your profile has been updated. You will be redirected to login for ID verification.",
      })

      // Redirect to login page with message
      setTimeout(() => {
        router.push("/?message=Your ID has been uploaded and is pending verification. Please log in again.")
      }, 1500)
    } catch (error) {
      console.error("Error updating profile:", error)
      toast({
        title: "Error",
        description: error instanceof Error ? error.message : "Failed to update profile. Please try again.",
        variant: "destructive",
      })
      setIsSaving(false)
    }
  }

  if (!isOpen) return null

  return (
    <div
      style={{
        position: "fixed",
        inset: 0,
        backgroundColor: "rgba(0, 0, 0, 0.5)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        zIndex: 9999,
        padding: "20px",
      }}
    >
      <div
        style={{
          backgroundColor: "#fff",
          borderRadius: "16px",
          padding: "32px",
          maxWidth: "520px",
          width: "100%",
          maxHeight: "90vh",
          overflowY: "auto",
          boxShadow: "0 20px 25px -5px rgba(0, 0, 0, 0.1), 0 10px 10px -5px rgba(0, 0, 0, 0.04)",
        }}
      >
        <div style={{ marginBottom: "24px" }}>
          <h2
            style={{
              fontSize: "24px",
              fontWeight: "700",
              color: "#111317",
              margin: "0 0 8px 0",
            }}
          >
            Complete Your Profile
          </h2>
          <p style={{ fontSize: "14px", color: "#6b7280", margin: 0 }}>
            Please provide your name and upload your ID for verification.
          </p>
        </div>

        {/* Name Input */}
        <div style={{ marginBottom: "24px" }}>
          <label
            htmlFor="complete-profile-name"
            style={{
              display: "block",
              fontSize: "14px",
              fontWeight: "500",
              color: "#1a1a1a",
              marginBottom: "8px",
            }}
          >
            Full Name *
          </label>
          <input
            id="complete-profile-name"
            ref={nameInputRef}
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Enter your full name"
            required
            style={{
              width: "100%",
              padding: "12px 16px",
              fontSize: "15px",
              border: "1px solid rgba(15, 23, 42, 0.18)",
              borderRadius: "10px",
              background: "rgba(255, 255, 255, 0.98)",
              outline: "none",
              boxSizing: "border-box",
            }}
            onFocus={(e) => {
              e.currentTarget.style.borderColor = "rgba(15, 154, 136, 0.6)"
            }}
            onBlur={(e) => {
              e.currentTarget.style.borderColor = "rgba(15, 23, 42, 0.18)"
            }}
          />
        </div>

        {/* Image Upload */}
        <div style={{ marginBottom: "24px" }}>
          <label
            style={{
              display: "block",
              fontSize: "14px",
              fontWeight: "500",
              color: "#1a1a1a",
              marginBottom: "8px",
            }}
          >
            Upload ID Image *
          </label>
          <div
            onDragEnter={handleDrag}
            onDragLeave={handleDrag}
            onDragOver={handleDrag}
            onDrop={handleDrop}
            style={{
              border: `2px dashed ${dragActive ? "#0f9a88" : "#d0d0d0"}`,
              borderRadius: "12px",
              padding: "40px 20px",
              textAlign: "center",
              cursor: "pointer",
              transition: "all 0.3s ease",
              backgroundColor: dragActive ? "rgba(15, 154, 136, 0.05)" : "transparent",
            }}
            onClick={() => fileInputRef.current?.click()}
          >
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              onChange={handleFileChange}
              style={{ display: "none" }}
            />
            {uploadedImage ? (
              <div style={{ position: "relative", display: "inline-block" }}>
                <img
                  src={uploadedImage}
                  alt="Uploaded ID"
                  style={{
                    maxWidth: "100%",
                    maxHeight: "200px",
                    borderRadius: "8px",
                    marginBottom: "12px",
                  }}
                />
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation()
                    setUploadedImage(null)
                  }}
                  style={{
                    position: "absolute",
                    top: "-8px",
                    right: "-8px",
                    background: "#ef4444",
                    color: "#fff",
                    border: "none",
                    borderRadius: "50%",
                    width: "24px",
                    height: "24px",
                    cursor: "pointer",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                >
                  <X size={14} />
                </button>
              </div>
            ) : (
              <>
                <Upload size={40} style={{ color: "#9ca3af", marginBottom: "12px" }} />
                <p style={{ fontSize: "14px", color: "#6b7280", margin: "0 0 4px 0" }}>
                  Drag and drop your ID image here, or click to browse
                </p>
                <p style={{ fontSize: "12px", color: "#9ca3af", margin: 0 }}>
                  Supported formats: JPG, PNG, WEBP
                </p>
              </>
            )}
          </div>
          {isVerifyingImage && (
            <p style={{ fontSize: "12px", color: "#0f9a88", marginTop: "8px", textAlign: "center" }}>
              Verifying image...
            </p>
          )}
        </div>

        {/* Info Message */}
        <div
          style={{
            padding: "12px 16px",
            backgroundColor: "rgba(59, 130, 246, 0.1)",
            border: "1px solid rgba(59, 130, 246, 0.3)",
            borderRadius: "8px",
            marginBottom: "24px",
          }}
        >
          <p style={{ fontSize: "13px", color: "#1e40af", margin: 0 }}>
            After uploading your ID, you will be redirected to the login page. Your ID will be verified by an admin before you can access your account.
          </p>
        </div>

        {/* Submit Button */}
        <button
          type="button"
          onClick={handleSubmit}
          disabled={isSaving || isVerifyingImage || !name.trim() || !uploadedImage}
          style={{
            width: "100%",
            padding: "14px 32px",
            fontSize: "15px",
            fontWeight: "600",
            color: "#fff",
            background: isSaving || isVerifyingImage || !name.trim() || !uploadedImage
              ? "#94a3b8"
              : "#0f9a88",
            border: "none",
            borderRadius: "10px",
            cursor:
              isSaving || isVerifyingImage || !name.trim() || !uploadedImage
                ? "not-allowed"
                : "pointer",
            transition: "0.15s ease",
            opacity: isSaving || isVerifyingImage || !name.trim() || !uploadedImage ? 0.7 : 1,
          }}
        >
          {isSaving ? "Saving..." : "Save and Continue"}
        </button>
      </div>
    </div>
  )
}
