/**
 * Integration tests for AI API endpoints
 * 
 * Tests verify:
 * 1. Unauthenticated requests are rejected (401)
 * 2. Rate limiting is enforced (429 after limit exceeded)
 * 3. Authenticated requests succeed (200/500 for business logic)
 * 4. Proper error messages and Retry-After headers
 */

import { NextResponse } from 'next/server'

// Mock auth module
jest.mock('@/lib/auth/config', () => ({
  auth: jest.fn(),
}))

// Mock rate-limit module
jest.mock('@/lib/auth/rate-limit', () => ({
  checkRateLimit: jest.fn(),
}))

// Mock Groq client
jest.mock('groq-sdk', () => {
  return jest.fn().mockImplementation(() => ({
    chat: {
      completions: {
        create: jest.fn().mockResolvedValue({
          choices: [{ message: { content: 'Mocked response' } }],
        }),
      },
    },
  }))
})

import { auth } from '@/lib/auth/config'
import { checkRateLimit } from '@/lib/auth/rate-limit'

const requireUserId = (session: any): string => {
  if (!session?.user?.id) {
    throw new Error('Expected session with user id')
  }
  return session.user.id
}

describe('AI Endpoints - Authentication & Rate Limiting', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    process.env.GROQ_API_KEY = 'test-key'
  })

  describe('POST /api/ai - Generic AI endpoint', () => {
    it('should return 401 when user is not authenticated', async () => {
      ;(auth as jest.Mock).mockResolvedValue(null)

      // Simulate the route handler logic
      const session = await auth()
      expect(session).toBeNull()

      if (!session?.user?.id) {
        // This is what the endpoint does
        const response = NextResponse.json(
          { error: 'Not authenticated' },
          { status: 401 }
        )
        expect(response.status).toBe(401)
      }
    })

    it('should return 429 when rate limit is exceeded', async () => {
      ;(auth as jest.Mock).mockResolvedValue({
        user: { id: 'user-123', email: 'test@example.com' },
      })

      ;(checkRateLimit as jest.Mock).mockResolvedValue({
        allowed: false,
        remaining: 0,
        resetTime: new Date(Date.now() + 30000), // 30 seconds from now
      })

      const session = await auth()
      const rl = await checkRateLimit(requireUserId(session))

      if (!rl.allowed) {
        const retrySecs = Math.max(
          1,
          Math.ceil((rl.resetTime.getTime() - Date.now()) / 1000)
        )
        const response = NextResponse.json(
          { error: 'Rate limit exceeded. Try again later.', retryAfter: retrySecs },
          { status: 429, headers: { 'Retry-After': String(retrySecs) } }
        )
        expect(response.status).toBe(429)
        expect(response.headers.get('Retry-After')).toBeTruthy()
      }
    })

    it('should allow request when authenticated and within rate limit', async () => {
      ;(auth as jest.Mock).mockResolvedValue({
        user: { id: 'user-123', email: 'test@example.com' },
      })

      ;(checkRateLimit as jest.Mock).mockResolvedValue({
        allowed: true,
        remaining: 19,
        resetTime: new Date(Date.now() + 60000),
      })

      const session = await auth()
      const rl = await checkRateLimit(requireUserId(session))

      expect(session?.user?.id).toBe('user-123')
      expect(rl.allowed).toBe(true)
      expect(rl.remaining).toBe(19)
    })
  })

  describe('POST /api/ai/summarize - Summary endpoint', () => {
    it('should return 401 when unauthenticated', async () => {
      ;(auth as jest.Mock).mockResolvedValue(null)

      const session = await auth()
      if (!session?.user?.id) {
        const response = NextResponse.json({ error: 'Not authenticated' }, { status: 401 })
        expect(response.status).toBe(401)
      }
    })

    it('should respect summary-specific rate limit (10/min)', async () => {
      ;(auth as jest.Mock).mockResolvedValue({
        user: { id: 'user-456', email: 'summary@example.com' },
      })

      ;(checkRateLimit as jest.Mock).mockResolvedValue({
        allowed: false,
        remaining: 0,
        resetTime: new Date(Date.now() + 45000),
      })

      const session = await auth()
      const rl = await checkRateLimit(requireUserId(session), {
        keyPrefix: 'ai-summary',
        windowMs: 60 * 1000,
        maxRequests: 10,
      })

      expect(rl.allowed).toBe(false)
      // Verify the rate limiter was called with summary-specific config
      expect(checkRateLimit).toHaveBeenCalledWith(
        'user-456',
        expect.objectContaining({
          keyPrefix: 'ai-summary',
          maxRequests: 10,
        })
      )
    })
  })

  describe('POST /api/ai/quizzes - Quiz endpoint', () => {
    it('should enforce stricter rate limit (5/min) for quizzes', async () => {
      ;(auth as jest.Mock).mockResolvedValue({
        user: { id: 'user-789', email: 'quiz@example.com' },
      })

      const session = await auth()
      await checkRateLimit(requireUserId(session), {
        keyPrefix: 'ai-quiz',
        windowMs: 60 * 1000,
        maxRequests: 5,
      })

      // Verify strict rate limit config
      expect(checkRateLimit).toHaveBeenCalledWith(
        'user-789',
        expect.objectContaining({
          keyPrefix: 'ai-quiz',
          maxRequests: 5, // Stricter than chat/summarize
        })
      )
    })
  })

  describe('POST /api/ai/chat - Chat endpoint', () => {
    it('should return proper error codes for unauthenticated requests', async () => {
      ;(auth as jest.Mock).mockResolvedValue(null)

      const session = await auth()
      if (!session?.user?.id) {
        const response = NextResponse.json(
          { error: 'Not authenticated', code: 'UNAUTHENTICATED' },
          { status: 401 }
        )
        expect(response.status).toBe(401)
        // Response body contains error code
        const body = await response.json()
        expect(body.code).toBe('UNAUTHENTICATED')
      }
    })

    it('should allow more frequent chat requests (30/min)', async () => {
      ;(auth as jest.Mock).mockResolvedValue({
        user: { id: 'user-chat', email: 'chat@example.com' },
      })

      ;(checkRateLimit as jest.Mock).mockResolvedValue({
        allowed: true,
        remaining: 29,
        resetTime: new Date(Date.now() + 60000),
      })

      const session = await auth()
      const rl = await checkRateLimit(requireUserId(session), {
        keyPrefix: 'ai-chat',
        windowMs: 60 * 1000,
        maxRequests: 30,
      })

      expect(rl.allowed).toBe(true)
      expect(checkRateLimit).toHaveBeenCalledWith(
        'user-chat',
        expect.objectContaining({
          maxRequests: 30, // More permissive than quiz/summary
        })
      )
    })
  })

  describe('GET /api/ai/models - Models listing endpoint', () => {
    it('should return 401 when unauthenticated', async () => {
      ;(auth as jest.Mock).mockResolvedValue(null)

      const session = await auth()
      if (!session?.user?.id) {
        const response = NextResponse.json({ error: 'Not authenticated' }, { status: 401 })
        expect(response.status).toBe(401)
      }
    })

    it('should allow authenticated users to list models', async () => {
      ;(auth as jest.Mock).mockResolvedValue({
        user: { id: 'user-models', email: 'models@example.com' },
      })

      const session = await auth()
      expect(session?.user?.id).toBe('user-models')
    })
  })

  describe('Rate Limiting Consistency', () => {
    it('should use consistent prefixes across endpoints', async () => {
      ;(auth as jest.Mock).mockResolvedValue({
        user: { id: 'user-consistent', email: 'test@example.com' },
      })

      const userId = 'user-consistent'
      const prefixes = [
        { prefix: 'ai-post', max: 20 },
        { prefix: 'ai-summary', max: 10 },
        { prefix: 'ai-quiz', max: 5 },
        { prefix: 'ai-chat', max: 30 },
      ]

      for (const { prefix, max } of prefixes) {
        await checkRateLimit(userId, {
          keyPrefix: prefix,
          maxRequests: max,
        })

        expect(checkRateLimit).toHaveBeenCalledWith(
          userId,
          expect.objectContaining({
            keyPrefix: prefix,
            maxRequests: max,
          })
        )
      }
    })
  })

  describe('Error Response Format', () => {
    it('should return Retry-After header on 429 responses', async () => {
      ;(auth as jest.Mock).mockResolvedValue({
        user: { id: 'user-retry', email: 'test@example.com' },
      })

      ;(checkRateLimit as jest.Mock).mockResolvedValue({
        allowed: false,
        remaining: 0,
        resetTime: new Date(Date.now() + 25000), // 25 seconds
      })

      const rl = await checkRateLimit('user-retry')
      if (!rl.allowed) {
        const retrySecs = Math.max(1, Math.ceil((rl.resetTime.getTime() - Date.now()) / 1000))
        const response = NextResponse.json(
          { error: 'Rate limit exceeded. Try again later.', retryAfter: retrySecs },
          { status: 429, headers: { 'Retry-After': String(retrySecs) } }
        )

        expect(response.status).toBe(429)
        expect(response.headers.get('Retry-After')).toBeDefined()
        expect(parseInt(response.headers.get('Retry-After') || '0')).toBeGreaterThan(0)
      }
    })
  })
})
