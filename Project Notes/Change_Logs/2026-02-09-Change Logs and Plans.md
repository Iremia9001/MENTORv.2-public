# Change Logs and Plans

## Changes (Today)
1. Signup - Added Turnstile verification (client widget + server validation), honeypot trap, IP rate limit, and delayed responses for email checks.
2. Settings - Added Google-linked indicator using the Google logo with subtle animation.
3. Settings - Removed password toggle switch and added enable/disable buttons with disable confirmation modal.
4. Settings - Added helper text to explain Google/password linking and sign-in behavior.
5. Auth - Added password settings API with enable, change, and disable support (Google link required to disable).
6. Profile - Exposed `hasPassword` and linked providers for settings rendering.
7. Input sanitation - Added shared sanitizers and applied them to search/chat/admin/editor inputs (client + server search).
8. Auth - Added Turnstile enforcement for forgot-password and resend-verification flows.
9. Auth - Added risk-based Turnstile on login after failed attempts (client widget + server validation).
10. Auth - Forgot-password flow now detects Google-linked accounts and clarifies that creating a password re-enables email/password sign-in.
11. Security - Added HTML sanitization for summaries and safe URL validation for markdown and editor links to reduce XSS risk.
12. Security - Added baseline CSP headers with Turnstile allowances to reduce script injection risk.
13. Summaries - Save summary content as Tiptap JSON to preserve formatting and surface API errors; retry on name conflicts.
14. Trash - Added auto-delete preferences, cleanup API, and UI updates to respect 1/7/30-day retention or disable.
15. Settings - Changed trash retention label from "Daily" to "1 day".
16. Trash - Repaired JSX in trash grid cards to resolve build parsing errors.
17. Notes - Blocked starred items from trashing/permanent delete across dashboard, archived, and trash flows with destructive toasts.
18. Trash - Added deletion mode options (Immediate Delete, Keep Items Indefinitely) plus manual empty trash.
19. Account - Added delete account API and confirmation modal requiring password + "CONFIRM DELETION" with guidance text.
20. Archive - Added sort/filter controls, unified list/grid toggle, and read-only navigation into notes.

## Future Plans
- Implement the multi-category model so notes can store multiple categories consistently in data and UI.
- Update the UI and autosuggest so category suggestions are clearer and more accurate.
- Fix long breadcrumb UI so it truncates cleanly without breaking layout.
- Add an indent/spacing menu to control paragraph spacing and block indentation.
- Add an option to filter community sites (ex: reddit) and tighten search constraints in resources. + Focus on academic resources.
- Enforce unique names per folder for both notes and folders with consistent validation. <--- only check
- Move conflict handling for moving notes/folders to a dedicated flow with clearer messaging.
- Resolve sync conflict errors during multi-document edits with safer merge handling. <--- check if working
- Run verification QA checks to validate edge cases in onboarding and auth.
- Polish the resources page layout, spacing, and empty states.
- Polish the notes page layout, spacing, and loading states.
- Build insights features and surface relevant study metrics.
- Build settings features to cover account, preferences, and integrations.
- Resolve account type conflicts and edge-case transitions.
- Refine category autosuggest to reduce noise and improve relevance.
- Add duplicate and export to context window of notes and folders in vertical ellipsis.
- Add terms and conditions
- Add support for test keys and non-production CAPTCHA configuration docs.
- Fix title required for note after opening generated summary.
- Fix issue where newly created note has name "Untitled" that inputs itself while you are typing instead of A.) being instantly typed as soon as new note is created or B.) being empty unless exited with no title.
- Unsaved settings in settings should have prompt
- Current password input field in security should be in disable password modal rather than being in the security field. <-- for checking if good UI/UX design.
