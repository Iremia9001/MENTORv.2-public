# Change Logs and Plans

Instruction: Keep this format daily. Number changes in the order completed. Carry forward unfinished items from the prior day's Future Plans.

## Changes (Today)
1. Login - Reset Turnstile widget after failed attempts to avoid stale verification tokens.
2. Auth - Added staged account lockouts (30s, 5m, 15m, 1h) with a 6-attempt cap and 24-hour failure reset.
3. Auth - Preserved failed-attempt counts after lockout expiry to enforce escalation until reset window or success.
4. Auth - Added per-IP and per-device throttling for login attempts to reduce credential stuffing.
5. API - Login OTP endpoint now returns lockout metadata for countdown UI and client handling.
6. Login - Added lockout countdown UI, disabled submit during lockout, and synced Turnstile resets.
7. API - Added login lockout status endpoint for refresh-safe countdown display.
8. Login - Added debounced lockout status check by email to keep timer visible after refresh.
9. Login - Auto-show Turnstile widget after lockout expires when failed attempts exist.
10. Auth - Reset Turnstile tokens on all error paths across login, signup, forgot-password, and admin OTP flows.
11. Auth - Added Turnstile verification to admin OTP resend flow with IP forwarding and soft-failure handling.
12. Auth - Implemented email masking for privacy in OTP verification screens (login OTP, signup OTP, forgot password, admin OTP).
13. Utils - Extracted maskEmail helper to lib/email-mask.ts for consistent masking pattern (st**@g**.com style).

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
- Add terms and conditions
- Add support for test keys and non-production CAPTCHA configuration docs.
- Fix title required for note after opening generated summary.
- Fix issue where newly created note has name "Untitled" that inputs itself while you are typing instead of A.) being instantly typed as soon as new note is created or B.) being empty unless exited with no title. <-- should already be implemented. Check if it exists.
- Add time display format in settings.
