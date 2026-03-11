import { NextResponse } from "next/server"
import { auth } from "@/lib/auth/config"
import pdfParse from "pdf-parse"
import Groq from "groq-sdk"
import mammoth from "mammoth"

export const runtime = "nodejs"

const MAX_FILE_SIZE = 10 * 1024 * 1024 // 10MB
const PDF_TYPE = "application/pdf"
const DOCX_TYPE = "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
const IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"]
const ALLOWED_TYPES = [PDF_TYPE, DOCX_TYPE, ...IMAGE_TYPES]

export async function POST(request: Request) {
  try {
    const session = await auth()
    if (!session?.user?.id) {
      return NextResponse.json({ error: "Not authenticated" }, { status: 401 })
    }

    const formData = await request.formData()
    const file = formData.get("file")
    if (!file || !(file instanceof File)) {
      return NextResponse.json({ error: "File is required" }, { status: 400 })
    }

    if (!ALLOWED_TYPES.includes(file.type)) {
      return NextResponse.json(
        { error: "Unsupported file type. Use PDF, JPG, PNG, or WEBP." },
        { status: 400 },
      )
    }

    if (file.size > MAX_FILE_SIZE) {
      return NextResponse.json({ error: "File exceeds 10MB limit" }, { status: 400 })
    }

    const buffer = Buffer.from(await file.arrayBuffer())

    if (file.type === PDF_TYPE) {
      let parsed: { text?: string }
      try {
        parsed = await pdfParse(buffer)
      } catch (parseError) {
        if (process.env.NODE_ENV === "development") {
          console.error("OCR pdf-parse error:", parseError)
        }
        return NextResponse.json(
          { error: "PDF could not be read. Try a different file or use an image (e.g. JPG, PNG)." },
          { status: 422 },
        )
      }
      const text = (parsed.text || "").trim()
      if (!text) {
        return NextResponse.json(
          { error: "No text found in PDF. Try an image for handwritten notes." },
          { status: 422 },
        )
      }
      return NextResponse.json({ text })
    }

    if (file.type === DOCX_TYPE) {
      try {
        const { value: text } = await mammoth.extractRawText({ buffer })
        if (!text.trim()) {
          return NextResponse.json(
            { error: "No text found in Word document." },
            { status: 422 },
          )
        }
        return NextResponse.json({ text: text.trim() })
      } catch (docxError) {
        if (process.env.NODE_ENV === "development") {
          console.error("OCR mammoth error:", docxError)
        }
        return NextResponse.json(
          { error: "Word document could not be read." },
          { status: 422 },
        )
      }
    }

    // Image OCR via Groq Vision (works on Vercel — no filesystem needed)
    const apiKey = process.env.GROQ_API_KEY
    if (!apiKey) {
      return NextResponse.json(
        { error: "Image OCR is not configured. Please use a PDF file to extract text." },
        { status: 503 },
      )
    }

    try {
      const client = new Groq({ apiKey })
      const base64 = buffer.toString("base64")
      const dataUrl = `data:${file.type};base64,${base64}`

      const completion = await client.chat.completions.create({
        model: "meta-llama/llama-4-scout-17b-16e-instruct",
        messages: [
          {
            role: "user",
            content: [
              {
                type: "text",
                text: "Extract ALL visible text from this image exactly as written. Preserve line breaks, formatting, and structure. Output ONLY the extracted text with no commentary.",
              },
              { type: "image_url", image_url: { url: dataUrl } },
            ],
          },
        ],
        temperature: 0,
        max_tokens: 4096,
      })

      const text = (completion.choices[0]?.message?.content || "").trim()
      if (!text) {
        return NextResponse.json(
          { error: "No text was detected in the image." },
          { status: 422 },
        )
      }
      return NextResponse.json({ text })
    } catch (ocrError) {
      if (process.env.NODE_ENV === "development") {
        console.error("OCR vision error:", ocrError)
      }
      return NextResponse.json(
        { error: "Failed to read text from image. Try a clearer or higher-contrast image." },
        { status: 422 },
      )
    }
  } catch (error) {
    if (process.env.NODE_ENV === "development") {
      console.error("OCR error:", error)
    }
    return NextResponse.json(
      { error: "Failed to extract text. Please try again." },
      { status: 500 },
    )
  }
}
