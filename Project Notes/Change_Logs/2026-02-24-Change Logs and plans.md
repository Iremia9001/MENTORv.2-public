# Change Logs and plans
**Date:** February 24, 2026

## ✅ Changes Made Today (Feb 24)

### 1. Gmail Account Deletion OTP Flow
- **New API Route:** Implemented `app/api/auth/delete-account-otp/route.ts` to provide a secure OTP-based deletion flow for Gmail-only accounts.
- **Security Features:** Integrated Cloudflare Turnstile verification and robust server-side rate-limiting (max 5 requests/hour, 60s resend delay).
- **Index Optimization:** Fixed a Firestore "missing index" error by optimizing query patterns for verification tokens.

### 2. Custom Category Management
- **New Dialog:** Created `ManageCategoriesDialog` allowing users to create, edit, and delete up to 20 custom categories for their notes and quizzes.
- **Data Synchronization:** Integrated category management with the user profile API to persist changes across sessions.
- **Category UI:** Integrated the management dialog into the "Your Insights" page for easier access.

### 3. "Your Insights" Page Enhancements
- **Dynamic Trends:** Integrated `recharts` to visualize learning trends, tracking quiz scores and study activity over time.
- **Mentor Analysis:** Implemented a new "Mentor Analysis" section that provides personalized study advice based on strongest/weakest subjects.
- **Category Breakdown:** Added a visual breakdown of mastery levels per category with dynamic progress bars.
- **Performance Optimized:** Implemented skeleton loading states and parallel data fetching for a smoother user experience.

### 4. Password Security & Visibility
- **Visibility Toggles:** Added "eye" icon toggles to all password fields (Current, New, Confirm) in User and Admin settings.
- **Sync Fix:** Resolved a critical bug where the "Enable Password" button would incorrectly appear after profile refreshes by guarding the `hasPassword` state update correctly.
- **UX Refinement:** Added `tabIndex={-1}` to toggles and enabled **Enter** key submission for all sensitive security modals.
- **TypeScript Fixes:** Resolved critical type mismatches and bugs in the `login-page.tsx` component, ensuring robust OAuth redirects and form accessibility.
- **Duplicate Note Fix:** Resolved a race condition in the note editor where rapid auto-saves or exiting while "Syncing" could result in duplicate notes with names like "(2)".

### 5. PDF Export & Formatting Fixes (Early AM)
- **Export Robustness:** Refined `lib/note-export.ts` to better handle complex formatting and line breaks from pasted content (e.g., Wikipedia).
- **Font Support:** Integrated improved custom font handling to ensure consistent rendering across different PDF viewers.

### 6. Sidebars & Danger Zone
- **Logout Confirmations:** Added a global confirmation alert dialog to the Logout action in both standard and admin sidebars.
- **Section Cleanup:** Removed "Logout" from the settings "Danger Zone" to reserve it for destructive actions only.

## 🚀 Plans for Tomorrow
- **Testing:** Perform a full sweep of the custom category logic across different note types.
- **UI Consistency:** Ensure all modals across the app follow the new `<form>` and `Enter` key behavior.
- **Monitoring:** Monitor Firestore logs for any further rate-limiting or index issues with the new OTP flow.
