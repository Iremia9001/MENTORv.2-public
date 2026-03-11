import { decodeHtmlEntities, formatDate } from "@/lib/utils"
import { jsPDF } from "jspdf"

export type ExportSegment = {
  text: string
  marks: string[]
  linkHref?: string
  fontSize?: number
}

export type ExportBlock = {
  lines: ExportSegment[][]
  indentLeft: number
  firstIndent: number
  indentRight: number
  lineSpacing: number
  paragraphSpacing: number
  textAlign: "left" | "center" | "right" | "justify" | null
  blockType: "paragraph" | "heading" | "listItem" | "codeBlock"
  headingLevel?: number
}

const BULLET_PREFIX = "• "

const formatTextWithMarks = (text: string, marks: string[], linkHref?: string, fontSize?: number) => {
  let value = text
  if (marks.includes("code")) {
    value = `\`${value}\``
  }
  if (marks.includes("bold")) {
    value = `**${value}**`
  }
  if (marks.includes("italic")) {
    value = `*${value}*`
  }
  if (marks.includes("underline")) {
    value = `<u>${value}</u>`
  }
  if (marks.includes("strike")) {
    value = `~~${value}~~`
  }
  if (linkHref) {
    value = `[${value}](${linkHref})`
  }
  if (fontSize && fontSize !== 12) {
    value = `[size:${fontSize}pt]${value}[/size]`
  }
  return value
}

const splitSegmentsByLine = (segments: ExportSegment[]) => {
  const lines: ExportSegment[][] = [[]]
  segments.forEach((segment) => {
    const parts = segment.text.split("\n")
    parts.forEach((part, index) => {
      if (part) {
        lines[lines.length - 1].push({
          text: part,
          marks: segment.marks,
          linkHref: segment.linkHref,
          fontSize: segment.fontSize,
        })
      }
      if (index < parts.length - 1) {
        lines.push([])
      }
    })
  })
  return lines
}

const collectSegments = (node: any, baseMarks: string[] = [], linkHref?: string): ExportSegment[] => {
  if (!node) return []
  if (node.type === "text") {
    const marks = Array.isArray(node.marks)
      ? node.marks.map((mark: any) => mark.type?.name || mark.type).filter(Boolean)
      : []
    const linkMark = Array.isArray(node.marks)
      ? node.marks.find((mark: any) => (mark.type?.name || mark.type) === "link")
      : null
    const textStyleMark = Array.isArray(node.marks)
      ? node.marks.find((mark: any) => (mark.type?.name || mark.type) === "textStyle")
      : null
    const href = linkMark?.attrs?.href ?? linkHref
    const fontSize = Number(textStyleMark?.attrs?.fontSize)
    let textSegments = [{
      text: decodeHtmlEntities(node.text || ""),
      marks: [...baseMarks, ...marks.filter((mark: string) => mark !== "textStyle")],
      linkHref: href,
      fontSize: Number.isFinite(fontSize) && fontSize > 0 ? fontSize : undefined,
    }]

    // Parse inline markdown for bold and italic
    const parseInline = (segments: ExportSegment[]): ExportSegment[] => {
      let result: ExportSegment[] = []
      let changed = false

      for (const seg of segments) {
        // If already bold/italic by TipTap, skip raw parsing for those
        if (seg.marks.includes("bold") && seg.marks.includes("italic")) {
          result.push(seg)
          continue
        }

        // Bold: **text**
        const boldMatch = !seg.marks.includes("bold") ? seg.text.match(/\*\*(.*?)\*\*/) : null
        if (boldMatch && boldMatch.index !== undefined) {
          changed = true
          const index = boldMatch.index
          const matchLen = boldMatch[0].length
          if (index > 0) result.push({ ...seg, text: seg.text.substring(0, index) })
          result.push({ ...seg, text: boldMatch[1], marks: Array.from(new Set([...seg.marks, "bold"])) })
          if (index + matchLen < seg.text.length) result.push({ ...seg, text: seg.text.substring(index + matchLen) })
          continue
        }

        // Italic: *text* or _text_
        const italicMatch = !seg.marks.includes("italic") ? seg.text.match(/(?:\*|_)(.*?)(?:\*|_)/) : null
        if (italicMatch && italicMatch.index !== undefined && italicMatch[0] !== "**" && italicMatch[0] !== "__") {
          const prevChar = italicMatch.index > 0 ? seg.text[italicMatch.index - 1] : " "
          const isFormatting = /\s/.test(prevChar) || prevChar === undefined

          if (isFormatting) {
            changed = true
            const index = italicMatch.index
            const matchLen = italicMatch[0].length
            if (index > 0) result.push({ ...seg, text: seg.text.substring(0, index) })
            result.push({ ...seg, text: italicMatch[1], marks: Array.from(new Set([...seg.marks, "italic"])) })
            if (index + matchLen < seg.text.length) result.push({ ...seg, text: seg.text.substring(index + matchLen) })
            continue
          }
        }

        result.push(seg)
      }
      return changed ? parseInline(result) : result
    }

    return parseInline(textSegments)
  }
  if (node.type === "hardBreak") {
    return [{ text: "\n", marks: baseMarks, linkHref }]
  }
  if (node.content && Array.isArray(node.content)) {
    return node.content.flatMap((child: any) => collectSegments(child, baseMarks, linkHref))
  }
  return []
}

export const buildExportBlocksFromContent = (jsonContent: string): ExportBlock[] => {
  if (!jsonContent || jsonContent.trim() === "") return []

  try {
    const parsed = JSON.parse(jsonContent)
    if (parsed && typeof parsed === "object" && parsed.type === "doc" && parsed.content) {
      const blocks: ExportBlock[] = []

      const pushBlock = (
        node: any,
        prefix = "",
        blockType: ExportBlock["blockType"] = "paragraph",
        headingLevel?: number,
        listDepth: number = 0,
      ) => {
        const attrs = node?.attrs || {}
        const codeMarks = blockType === "codeBlock" ? ["code"] : []
        const segments = collectSegments(node, codeMarks)
        const lines = splitSegmentsByLine(segments)
        if (prefix) {
          if (lines.length === 0) {
            lines.push([{ text: prefix, marks: [] }])
          } else {
            lines[0] = [{ text: prefix, marks: [] }, ...lines[0]]
          }
        }

        const blockIndentLeft = Number(attrs.indent) || 0
        const calculatedIndent = blockIndentLeft + (listDepth > 0 ? listDepth * 20 : 0)

        blocks.push({
          lines,
          indentLeft: calculatedIndent,
          firstIndent: Number(attrs.firstLineIndent) || 0,
          indentRight: Number(attrs.indentRight) || 0,
          lineSpacing: Number(attrs.lineSpacing) || 0,
          paragraphSpacing: Number(attrs.spacing) || (blockType === "listItem" ? 0 : 4),
          textAlign: attrs.textAlign ?? null,
          blockType,
          headingLevel,
        })
      }

      const parseRawMarkdownText = (node: any, listDepth: number) => {
        // If it's a paragraph, check if the text contents inside match markdown headers or lists
        if (node.type === "paragraph" && node.content && node.content.length === 1 && node.content[0].type === "text") {
          const text = node.content[0].text || ""

          // Check headings
          const headingMatch = text.match(/^(#{1,6})\s+(.*)$/)
          if (headingMatch) {
            pushBlock({ type: "heading", content: [{ type: "text", text: headingMatch[2] }] }, "", "heading", headingMatch[1].length, listDepth)
            return true
          }

          // Check unordered lists
          const ulMatch = text.match(/^[-*+]\s+(.*)$/)
          if (ulMatch) {
            pushBlock({ type: "paragraph", content: [{ type: "text", text: ulMatch[1] }] }, BULLET_PREFIX, "listItem", undefined, listDepth)
            return true
          }

          // Check ordered lists
          const olMatch = text.match(/^(\d+)\.\s+(.*)$/)
          if (olMatch) {
            pushBlock({ type: "paragraph", content: [{ type: "text", text: olMatch[2] }] }, `${olMatch[1]}. `, "listItem", undefined, listDepth)
            return true
          }
        }
        return false
      }

      const traverseNode = (node: any, listDepth: number = 0, prefix: string = "") => {
        if (!node) return

        if (node.type === "bulletList" || node.type === "orderedList") {
          if (node.content && Array.isArray(node.content)) {
            node.content.forEach((item: any, index: number) => {
              const itemPrefix = node.type === "orderedList" ? `${index + 1}. ` : BULLET_PREFIX
              traverseNode(item, listDepth + 1, itemPrefix)
            })
          }
          return
        }

        if (node.type === "listItem") {
          if (node.content && Array.isArray(node.content)) {
            let prefixUsed = false
            node.content.forEach((child: any) => {
              if ((child.type === "paragraph" || child.type === "heading") && !prefixUsed) {
                pushBlock(child, prefix, "listItem", child.attrs?.level, listDepth)
                prefixUsed = true
              } else if (child.type === "bulletList" || child.type === "orderedList") {
                traverseNode(child, listDepth, "")
              } else if (child.type === "paragraph" || child.type === "heading") {
                pushBlock(child, "", child.type === "heading" ? "heading" : "paragraph", child.attrs?.level, listDepth)
              } else if (child.type === "codeBlock") {
                pushBlock(child, "", "codeBlock", undefined, listDepth)
              }
            })
            if (!prefixUsed) {
              pushBlock({ type: "paragraph", content: [] }, prefix, "listItem", undefined, listDepth)
            }
          } else {
            pushBlock(node, prefix, "listItem", undefined, listDepth)
          }
          return
        }

        if (node.type === "paragraph" || node.type === "heading") {
          if (!parseRawMarkdownText(node, listDepth)) {
            pushBlock(node, prefix, node.type === "heading" ? "heading" : "paragraph", node.attrs?.level, listDepth)
          }
          return
        }

        if (node.type === "codeBlock") {
          pushBlock(node, prefix, "codeBlock", undefined, listDepth)
          return
        }

        if (node.content && Array.isArray(node.content)) {
          node.content.forEach((child: any) => traverseNode(child, listDepth, prefix))
        }
      }

      parsed.content.forEach((node: any) => traverseNode(node, 0, ""))

      return blocks
    }
  } catch {
    return []
  }

  return []
}

export const buildExportBodyFromContent = (jsonContent: string): string => {
  if (!jsonContent || jsonContent.trim() === "") return ""

  const toIndentSpaces = (value: number) => {
    if (!Number.isFinite(value) || value <= 0) return ""
    const steps = Math.max(0, Math.round(value / 16))
    return " ".repeat(steps * 2)
  }

  const lineSpacingGap = (value: number) => {
    if (!Number.isFinite(value) || value <= 0) return 0
    if (value >= 1.8) return 2
    if (value >= 1.4) return 1
    return 0
  }

  const paragraphSpacingGap = (value: number) => {
    if (!Number.isFinite(value) || value <= 0) return 0
    if (value >= 24) return 2
    if (value >= 12) return 1
    return 0
  }

  const blocks = buildExportBlocksFromContent(jsonContent)
  if (blocks.length === 0) {
    return decodeHtmlEntities(jsonContent)
  }

  const lines: string[] = []

  blocks.forEach((block) => {
    const indent = toIndentSpaces(block.indentLeft)
    const indentRight = toIndentSpaces(block.indentRight)
    const firstIndent = toIndentSpaces(block.firstIndent)
    const spacingGap = lineSpacingGap(block.lineSpacing)
    const paragraphGap = paragraphSpacingGap(block.paragraphSpacing)

    block.lines.forEach((segments, index) => {
      const prefixIndent = index === 0 ? `${indent}${firstIndent}` : indent
      const text = segments
        .map((segment) => formatTextWithMarks(segment.text, segment.marks, segment.linkHref, segment.fontSize))
        .join("")
      const lineText = `${prefixIndent}${text}`
      lines.push(indentRight ? `${lineText}${indentRight}` : lineText)
    })

    lines.push("")
    for (let i = 0; i < spacingGap; i += 1) {
      lines.push("")
    }
    for (let i = 0; i < paragraphGap; i += 1) {
      lines.push("")
    }
  })

  return lines.join("\n").trim()
}

export const normalizeExportText = (value: string) => {
  let decoded = decodeHtmlEntities(value)
  const ampersandRun = /(?:[\p{L}\p{N}]&){3,}[\p{L}\p{N}]/u
  const ampersandRunWithSpaces = /(?:[\p{L}\p{N}]\s*&\s*){3,}[\p{L}\p{N}]/u

  if (ampersandRun.test(decoded)) {
    decoded = decoded.replace(/(?:[\p{L}\p{N}]&){3,}[\p{L}\p{N}]/gu, (match) =>
      match.replace(/&/g, ""),
    )
  }

  if (ampersandRunWithSpaces.test(decoded)) {
    decoded = decoded.replace(
      /(?:[\p{L}\p{N}]\s*&\s*){3,}[\p{L}\p{N}]/gu,
      (match) => match.replace(/\s*&\s*/g, ""),
    )
  }

  decoded = decoded.replace(/[\u00A0\u1680\u2000-\u200B\u202F\u205F\u3000]/g, " ")
  decoded = decoded.replace(/\b(?:[\p{L}\p{N}]\s+){3,}[\p{L}\p{N}]\b/gu, (match) =>
    match.replace(/\s+/g, ""),
  )
  decoded = decoded.replace(/[ \t]{2,}/g, " ")
  return decoded
}

const arrayBufferToBase64 = (buffer: ArrayBuffer) => {
  let binary = "";
  const bytes = new Uint8Array(buffer);
  const len = bytes.byteLength;
  for (let i = 0; i < len; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
};

export const generatePdfDocument = async (
  title: string,
  content: string,
  categories: string,
  rawContent: string
): Promise<Blob> => {
  const doc = new jsPDF({ unit: "pt", format: "letter" })

  try {
    const regularRes = await fetch("/fonts/NotoSansKR-Regular.ttf")
    if (regularRes.ok) {
      const regularBuf = await regularRes.arrayBuffer()
      doc.addFileToVFS("NotoSansKR-Regular.ttf", arrayBufferToBase64(regularBuf))
      doc.addFont("NotoSansKR-Regular.ttf", "NotoSansKR", "normal")
    }

    const boldRes = await fetch("/fonts/NotoSansKR-Bold.ttf")
    if (boldRes.ok) {
      const boldBuf = await boldRes.arrayBuffer()
      doc.addFileToVFS("NotoSansKR-Bold.ttf", arrayBufferToBase64(boldBuf))
      doc.addFont("NotoSansKR-Bold.ttf", "NotoSansKR", "bold")
    }
  } catch (e) {
    console.error("Failed to load fonts", e)
  }

  const margin = 48
  const pageHeight = doc.internal.pageSize.getHeight()
  const pageWidth = doc.internal.pageSize.getWidth()
  const maxWidth = pageWidth - margin * 2

  doc.setFont("NotoSansKR", "bold")
  doc.setFontSize(18)
  doc.text(title || "Untitled", margin, margin)

  doc.setFont("NotoSansKR", "normal")
  doc.setFontSize(10)
  doc.text(`Categories: ${categories || "Personal"}`, margin, margin + 18)
  doc.text(`Date: ${formatDate(new Date())}`, margin, margin + 32)

  doc.setFontSize(12)
  const bodyText = content || ""
  const blocks = buildExportBlocksFromContent(rawContent)
  let y = margin + 60
  const baseLineHeight = 16

  const getFontStyle = (marks: string[], isHeading = false) => {
    const isBold = marks.includes("bold") || isHeading
    const isItalic = marks.includes("italic")
    if (isBold && isItalic) return "bolditalic"
    if (isBold) return "bold"
    if (isItalic) return "italic"
    return "normal"
  }

  const getFontFamily = (marks: string[]) => (marks.includes("code") ? "courier" : "NotoSansKR")

  const resolveFontSize = (segment: ExportSegment, fallback: number) =>
    segment.fontSize && segment.fontSize > 0 ? segment.fontSize : fallback

  const measureText = (text: string, marks: string[], fontSize: number, isHeading = false) => {
    const style = getFontStyle(marks, isHeading)
    const family = getFontFamily(marks)
    doc.setFontSize(fontSize)
    doc.setFont(family, style)
    return doc.getTextWidth(text)
  }

  const wrapSegments = (segments: ExportSegment[], maxLineWidth: number, fallbackSize: number, isHeading = false) => {
    const lines: ExportSegment[][] = [[]]
    let currentWidth = 0

    segments.forEach((segment) => {
      const parts = segment.text.split(/(\s+)/)
      parts.forEach((part) => {
        if (!part) return
        const isWhitespace = part.trim() === ""
        if (isWhitespace && currentWidth === 0) {
          return
        }
        const width = measureText(part, segment.marks, resolveFontSize(segment, fallbackSize), isHeading)
        if (!isWhitespace && currentWidth + width > maxLineWidth && currentWidth > 0) {
          lines.push([])
          currentWidth = 0
        }
        lines[lines.length - 1].push({ text: part, marks: segment.marks, linkHref: segment.linkHref, fontSize: segment.fontSize })
        currentWidth += width
      })
    })

    return lines
  }

  const drawSegments = (segments: ExportSegment[], startX: number, lineY: number, fallbackSize: number, isHeading = false) => {
    let cursorX = startX
    segments.forEach((segment) => {
      const style = getFontStyle(segment.marks, isHeading)
      const family = getFontFamily(segment.marks)
      const fontSize = resolveFontSize(segment, fallbackSize)
      doc.setFontSize(fontSize)
      doc.setFont(family, style)
      doc.setTextColor(0, 0, 0)
      if (segment.linkHref) {
        doc.setTextColor(0, 102, 204)
      }
      doc.text(segment.text, cursorX, lineY)
      const width = doc.getTextWidth(segment.text)

      const underlineOffset = Math.max(1, fontSize * 0.08)
      const strikeOffset = Math.max(2, fontSize * 0.3)

      if (segment.marks.includes("underline") || segment.linkHref) {
        doc.line(cursorX, lineY + underlineOffset, cursorX + width, lineY + underlineOffset)
      }
      if (segment.marks.includes("strike")) {
        doc.line(cursorX, lineY - strikeOffset, cursorX + width, lineY - strikeOffset)
      }

      cursorX += width
    })
  }

  if (blocks.length === 0) {
    const lines = bodyText.split("\n")
    lines.forEach((line: string) => {
      if (y > pageHeight - margin) {
        doc.addPage()
        y = margin
      }

      if (line.trim() === "") {
        y += baseLineHeight
        return
      }

      const wrapped = doc.splitTextToSize(line, maxWidth)
      wrapped.forEach((wrappedLine: string) => {
        if (y > pageHeight - margin) {
          doc.addPage()
          y = margin
        }
        doc.text(wrappedLine, margin, y)
        y += baseLineHeight
      })
    })
  } else {
    blocks.forEach((block) => {
      const headingSizes: Record<number, number> = { 1: 22, 2: 18, 3: 16, 4: 14, 5: 13, 6: 12 }
      const blockFontSize = block.blockType === "heading"
        ? headingSizes[block.headingLevel ?? 1] ?? 12
        : block.blockType === "codeBlock"
          ? 11
          : 12
      doc.setFontSize(blockFontSize)
      const lineHeightBase = baseLineHeight * (block.lineSpacing > 0 ? block.lineSpacing : 1)
      const paragraphGap = block.paragraphSpacing || 0

      const isHeading = block.blockType === "heading"

      block.lines.forEach((segments, index) => {
        if (y > pageHeight - margin) {
          doc.addPage()
          y = margin
        }

        if (segments.length === 0) {
          y += lineHeightBase
          return
        }

        const extraIndent = index === 0 ? block.firstIndent : 0
        const baseX = margin + block.indentLeft + extraIndent
        const width = maxWidth - block.indentLeft - block.indentRight - extraIndent
        const wrappedLines = wrapSegments(segments, Math.max(20, width), blockFontSize, isHeading)

        wrappedLines.forEach((wrappedSegments) => {
          if (y > pageHeight - margin) {
            doc.addPage()
            y = margin
          }
          const lineFontSize = Math.max(
            blockFontSize,
            ...wrappedSegments.map((segment) => resolveFontSize(segment, blockFontSize)),
          )
          const lineHeight = lineHeightBase * (lineFontSize / 12)
          const lineWidth = wrappedSegments.reduce(
            (sum, segment) => sum + measureText(segment.text, segment.marks, resolveFontSize(segment, blockFontSize), isHeading),
            0,
          )
          let x = baseX
          if (block.textAlign === "center") {
            x = baseX + Math.max(0, (width - lineWidth) / 2)
          } else if (block.textAlign === "right") {
            x = baseX + Math.max(0, width - lineWidth)
          }
          drawSegments(wrappedSegments, x, y, blockFontSize, isHeading)
          y += lineHeight
        })
      })

      y += lineHeightBase
      if (paragraphGap > 0) {
        y += paragraphGap
      }
    })
  }

  return doc.output("blob")
}
