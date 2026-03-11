# Project Architecture
Last Updated: February 23, 2026

## 1. Purpose and scope
MENTOR is a Next.js application for note management, study support, and AI-assisted learning. It provides authenticated users with tools to create, organize, and review notes, generate summaries and quizzes, and manage learning resources. The scope includes user authentication, note lifecycle management, AI-assisted features (bot, summaries, custom & AI quizzes), and extensive admin management.

## 2. User roles and permissions
- **Student/User**: Can sign up, manage their profile, create and organize notes, generate summaries/quizzes, and manage resources.
- **Admin**: Can access admin routes to manage accounts (delete/verify users), review content, view activity logs, and use admin-specific tools.
- **System Services**: Server-side API routes execute privileged operations like cleanup, quota tracking, rate limiting, and AI request management.

## 3. High-level system architecture
- **Frontend**: Next.js App Router with server and client components, UI in `app/` and shared components in `components/`.
- **API layer**: Route handlers in `app/api/` for auth, notes, summaries, search, security validations, and admin actions.
- **Data layer**: Firestore as the primary data store for users, notes, summaries, security trackers, and related metadata.
- **Auth**: NextAuth v5 with multiple providers. Added heavy security layers: Cloudflare Turnstile CAPTCHA, distributed rate limiting, staged account lockouts, and OTP validation limits.
- **AI services**: AI client wrappers and caching in `lib/` to interface with external AI providers (Groq).
- **Realtime collaboration**: Yjs WebSocket server in `collab/` for shared editing sessions.

## 4. Environment & Deployment
- Next.js builds and runs with environment variables for auth, Firestore, and AI providers.
- Turnstile keys and provider secrets configured per environment.
- Use `ENCRYPTION_KEY` for encrypting internal tokens (Google OAuth tokens are AES-256-GCM encrypted at rest).
- Production uses CSP headers with required external domains.
- Firestore region is set to `asia-southeast1` (Singapore).

---

## Directory Map (As of Feb 2026)
```text
.
|-- app/
|   |-- (app)/
|   |   |-- admin/
|   |   |-- ai/
|   |   |-- ai-chatbot/
|   |   |-- ai-quiz/
|   |   |-- ai-summary/
|   |   |-- archived/
|   |   |-- chat/
|   |   |-- create-notes/
|   |   |-- dashboard/
|   |   |-- favorites/             <-- *New
|   |   |-- notes/
|   |   |-- performance/
|   |   |-- quizzes/
|   |   |-- resources/
|   |   |-- settings/
|   |   |-- summaries/
|   |   |-- trash/
|   |   |-- verification-pending/
|   |   |-- layout.tsx
|   |-- admin/
|   |-- api/
|   |   |-- admin/                 <-- Includes user deletion ops
|   |   |-- ai/                    <-- Includes quiz validation and results
|   |   |-- auth/                  <-- Includes login-lockout, OTP routes, validate session
|   |   |-- chat-sessions/
|   |   |-- link-preview/
|   |   |-- notes/
|   |   |-- search/
|   |   |-- summaries/
|   |-- globals.css
|   |-- layout.tsx
|   |-- page.tsx
|-- collab/
|   |-- y-websocket-server.js
|-- components/
|   |-- dashboard/
|   |-- login/                     <-- Enhanced with Turnstile and Lockout Countdown
|   |-- modals/
|   |-- notes/
|   |-- ui/
|   |-- admin-layout-client.tsx
|   |-- admin-sidebar.tsx
|   |-- admin-topbar.tsx
|   |-- ai-chat-bubble.tsx
|   |-- app-layout-client.tsx
|   |-- app-sidebar-mobile.tsx
|   |-- app-sidebar.tsx
|   |-- login-page.tsx
|   |-- providers.tsx
|   |-- theme-provider.tsx
|-- contexts/
|-- hooks/
|-- lib/
|   |-- auth/                      <-- crypto.ts, rate-limit.ts, email-verification.ts
|   |-- email-mask.ts              <-- *New privacy logic
|   |-- ai-cache.ts
|   |-- ai-client.ts
|   |-- ai-daily-limits.ts
|   |-- ...
|-- __tests__/
|   |-- api/                       <-- ai-endpoints.test.ts
|   |-- middleware/                <-- session-enforcement.test.ts
|-- middleware.ts
```

---

## Firestore Database Schema
Below is the definitive data struct map for our schema, upgraded to reflect all modern sub-systems including AI Quizzes and Advanced Security.

### `users`
User account information.
- `email` (string, required, indexed)
- `emailVerified` (boolean)
- `passwordHash` (string, optional)
- `name` (string, optional)
- `image` (string, optional)
- `createdAt`, `updatedAt` (timestamp)

### `accounts`
OAuth account links (for Gmail/Google login).
- `userId` (string, indexed)
- `provider` (string)
- `providerAccountId` (string)
- `accessToken` & `refreshToken` (string, encrypted via AES-256-GCM)
- `_encryptedTokens` (boolean)
- `expiresAt`, `tokenType`, `scope`
- `createdAt`, `updatedAt`

### `verificationTokens`
Email verification and password reset tokens.
- `identifier` (string, indexed)
- `token` (string, indexed)
- `expires` (timestamp, 24 hours span)
- `type` (string: "email" or "password-reset")

### `accountLockouts` (Security Feature)
Tracks brute force and login failures.
- `email` (string, indexed)
- `failedAttempts` (number)
- `lockedUntil` (timestamp | null)
- `lastFailedAttempt` (timestamp)

### `rateLimits` (Security Feature)
Replaces in-memory throttling, supporting distributed backends.
- `count` (number)
- `resetTime` (timestamp/number)
- `createdAt`, `lastRequest` (timestamp)

### `quizzes` 
AI-Generated Quiz instances.
- `userId` (string, indexed)
- `noteId` (number, associated physical note)
- `questions` (array of generated question objects)
- `hasUserQuestions` (boolean - flags if custom questions were mixed in)
- `quizType` (string)
- `difficulty` (string: easy/medium/hard)
- `numQuestions` (number)
- `createdAt` (timestamp)

### `customQuizzes`
User-crafted manual quiz definitions.
- `title` (string)
- `subject` (string)
- `noteId` (number)
- `questions` (array of Custom Question Objects: `{question, options, correctOptionIndex, explanation}`)
- `createdAt` (timestamp)

### `quizResults`
Tracks the scores when a user takes any Quiz.
- `quizId` (string, indexed against `quizzes` or `customQuizzes`)
- `noteId` (number)
- `score` (number, percentage 0-100)
- `correctAnswers`, `incorrectAnswers`, `totalQuestions` (number)
- `difficulty` (string)
- `quizTypes` (array of strings)
- `createdAt` (timestamp)

---

## Script Tools: Gmail API Token Generator
This script helps you generate a refresh token for Gmail API to send verification emails reliably without locking.

### Run
```bash
npm run generate-gmail-token
# or
node scripts/generate-gmail-token.js
```

### Flow
1. Generates an authorization URL using `GMAIL_API_CLIENT_ID` and `GMAIL_API_CLIENT_SECRET`.
2. Open URL in browser, authorize the OAuth consent screen.
3. Redirect returns a code. Paste the entire URL back into the script.
4. Generates a non-expiring `GMAIL_REFRESH_TOKEN` to add to the `.env` file.
