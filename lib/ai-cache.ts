/**
 * AI Response Caching Utility
 * 
 * Provides in-memory caching for AI responses to:
 * - Reduce API calls and costs
 * - Provide fallback when AI is unavailable
 * - Improve response time for repeated queries
 * 
 * Production: Replace with Redis/Database for multi-user support
 */

export type AIMode = "chat" | "summary" | "quiz"

// In-memory cache: { mode: { input: output } }
const aiCache: Record<AIMode, Record<string, string>> = {
  chat: {},
  summary: {},
  quiz: {},
}

// For production: Replace with database queries
// Example with Firestore:
// async function getCachedResponse(mode: AIMode, input: string): Promise<string | null> {
//   const doc = await db.collection('ai-cache').doc(`${mode}-${hashInput(input)}`).get()
//   return doc.exists ? doc.data()?.output : null
// }

/**
 * Get cached AI response if available
 */
export function getCachedResponse(mode: AIMode, input: string): string | null {
  const normalizedInput = input.trim().toLowerCase()
  return aiCache[mode][normalizedInput] || null
}

/**
 * Store AI response in cache
 */
export function setCachedResponse(mode: AIMode, input: string, output: string): void {
  const normalizedInput = input.trim().toLowerCase()
  aiCache[mode][normalizedInput] = output
}

/**
 * Clear cache for specific mode or all modes
 */
export function clearCache(mode?: AIMode): void {
  if (mode) {
    aiCache[mode] = {}
  } else {
    aiCache.chat = {}
    aiCache.summary = {}
    aiCache.quiz = {}
  }
}

/**
 * Get cache statistics
 */
export function getCacheStats() {
  return {
    chat: Object.keys(aiCache.chat).length,
    summary: Object.keys(aiCache.summary).length,
    quiz: Object.keys(aiCache.quiz).length,
    total: Object.keys(aiCache.chat).length + 
           Object.keys(aiCache.summary).length + 
           Object.keys(aiCache.quiz).length,
  }
}

/**
 * Main AI response handler with caching and fallback
 * 
 * @param mode - AI mode (chat, summary, quiz)
 * @param input - User input
 * @param callAI - Function to call AI API
 * @returns AI response (from cache or fresh)
 */
export async function getAIResponse(
  mode: AIMode,
  input: string,
  callAI: (mode: AIMode, input: string, options?: { allowStudyData?: boolean }) => Promise<string>,
  options?: { allowStudyData?: boolean }
): Promise<{ response: string; fromCache: boolean; error?: string }> {
  
  // Check cache first
  const cached = getCachedResponse(mode, input)
  if (cached) {
    return { response: cached, fromCache: true }
  }

  // Try to get fresh response from AI
  try {
    const response = await callAI(mode, input, options)
    
    // Store in cache for future use
    setCachedResponse(mode, input, response)
    
    return { response, fromCache: false }
  } catch (error) {
    console.error(`AI ${mode} error:`, error)
    
    // Fallback: Try to return any cached response for this mode
    const anyCached = Object.values(aiCache[mode])[0]
    if (anyCached) {
      return { 
        response: "⚠️ AI is temporarily unavailable. Here's a previous response as reference:\n\n" + anyCached, 
        fromCache: true,
        error: "AI temporarily unavailable (using cached fallback)"
      }
    }
    
    // No cache available, return friendly error
    const errorMessage = error instanceof Error ? error.message : "Unknown error"
    const friendlyMessage = getFriendlyErrorMessage(errorMessage, mode)
    
    return { 
      response: friendlyMessage, 
      fromCache: false,
      error: errorMessage
    }
  }
}

/**
 * Generate friendly error messages based on error type
 */
function getFriendlyErrorMessage(error: string, mode: AIMode): string {
  if (error.includes("rate limit") || error.includes("429")) {
    return "🚦 AI is experiencing high traffic right now. Please try again in a few moments!"
  }
  
  if (error.includes("quota") || error.includes("limit exceeded")) {
    return "📊 AI quota has been reached. Please try again later or contact support."
  }
  
  if (error.includes("timeout") || error.includes("network")) {
    return "🌐 Connection to AI service timed out. Please check your internet and try again."
  }
  
  if (error.includes("API key") || error.includes("authentication")) {
    return "🔑 AI service authentication issue. Please contact support."
  }
  
  const modeMessages = {
    chat: "💬 AI chat is temporarily unavailable. Please try again in a moment!",
    summary: "📝 AI summarizer is temporarily unavailable. Please try again in a moment!",
    quiz: "❓ AI quiz generator is temporarily unavailable. Please try again in a moment!",
  }
  
  return modeMessages[mode] || "AI is temporarily unavailable. Please try again later."
}
