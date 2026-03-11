const PROTECTED_BLOCKS_REGEX = /```[\s\S]*?```|`[^`]*`|\$\$[\s\S]*?\$\$|\$[^$\n]*?\$/g

function convertTextSegment(segment: string): string {
  let out = segment

  out = out.replace(/\bsqrt\(\s*([^)]*?)\s*\)/g, (_match, inner: string) => {
    const trimmed = inner.trim()
    if (!trimmed) return _match
    return `$\\sqrt{${trimmed}}$`
  })

  out = out.replace(/\b(\d+)\s*\/\s*(\d+)\b(?!\s*\/)/g, (_match, numerator: string, denominator: string) => {
    return `$\\frac{${numerator}}{${denominator}}$`
  })

  out = out.replace(/\b([A-Za-z0-9]+)\s*\^\s*([A-Za-z0-9]+)\b/g, (_match, base: string, exponent: string) => {
    return `$${base}^{${exponent}}$`
  })

  return out
}

export function formatMathForKatex(text: string): string {
  if (!text) return text

  let result = ""
  let lastIndex = 0
  let match: RegExpExecArray | null

  while ((match = PROTECTED_BLOCKS_REGEX.exec(text)) !== null) {
    const matchStart = match.index
    const matchEnd = match.index + match[0].length

    if (matchStart > lastIndex) {
      const before = text.slice(lastIndex, matchStart)
      result += convertTextSegment(before)
    }

    result += match[0]
    lastIndex = matchEnd
  }

  if (lastIndex < text.length) {
    const remaining = text.slice(lastIndex)
    result += convertTextSegment(remaining)
  }

  return result
}
