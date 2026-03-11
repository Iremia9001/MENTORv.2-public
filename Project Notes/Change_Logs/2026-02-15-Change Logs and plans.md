# Change Logs and Plans

Instruction: Keep this format daily. Number changes in the order completed. Carry forward unfinished items from the prior day's Future Plans.

## Changes (2026-02-15)
1. OTP Expiry Consistency – Updated all OTP-related UI and email copy to reflect a 10-minute expiry (was 15 minutes) for login, signup, forgot password, and admin flows.
2. OTP Autofocus UX – Ensured all OTP modals (login, signup, forgot password, admin) autofocus the first input after a failed verification attempt, clearing the code and restoring focus for fast retry.
3. Code Audit – Searched and removed all stale "15 minutes" expiry references from source (confirmed only present in build artifacts, which will update on next build).
4. Refactored OTP Input Handling – Standardized use of input refs and focus helpers across all OTP modals for consistent UX.
5. **Login lockout by IP + device** – Replaced per-email account lockout with per-IP and per-device lockout. Keys: `ip-lockout-{hash(ip)}` and `device-lockout-{deviceKey}` in `accountLockouts`. Prevents account DoS (attacker cannot lock a victim’s account); only the attempting IP/device is locked. Added `lib/auth/client-identity.ts` (getClientIp, getDeviceKey), `recordFailedLoginAttemptByIpAndDevice`, `isLoginBlockedByIpOrDevice`, `clearFailedLoginAttemptsByIpAndDevice` in firestore; auth config and login-otp/login-lockout routes use them.
6. **Merge conflict resolution** – Resolved merge conflicts after merging main: admin-otp (429 response with `resetTime`), admin verify-otp (sessionStorage cooldown + rate-limit countdown, both lockout and rate-limit messages/disabled state), login-page and modals (forgot-password, signup) – kept both `useOtpLockout` and `useRateLimitCountdown` so verify lockout and send rate-limit countdown work together.
7. **Build fix** – Removed duplicate `checkRateLimit` import in `app/api/auth/admin-otp/route.ts`.
8. **OTP rate limit reset on success** – On successful login or OTP verify, the relevant OTP send rate limits are now reset so the user is not blocked from requesting OTP again. Implemented: (1) credentials authorize: reset `login-otp`, `login-otp-ip`, `login-attempt-ip`, `login-attempt-device`; (2) verify-login-otp: reset `login-otp`, `login-otp-ip`; (3) verify-forgot-otp: reset `forgot-password`, `forgot-password-ip`; (4) verify-signup-otp: reset `signup-otp`, `signup-otp-ip`; (5) verify-admin-otp: reset `admin-otp`. Uses existing `resetRateLimit(key, keyPrefix)`; resets are fire-and-forget so they do not block the response.
9. **Notes offline / connection loss** – When save fails due to network (e.g. "Failed to fetch"): show toast "Couldn't save – Check your connection. Changes will retry when you're back online." and show "Couldn't save" with AlertCircle in the header until the next successful save. Autosave continues to run (debounced) so when connection returns, the next attempt can succeed. See design note below for expected behavior and workarounds.
10. **Type filter restored** – Restored "Type" in the filter submenu (filter only, not sort) on Dashboard, Favorites, and Archived. Type options: All, Folders, Notes, Favorites. "Favorites" as a type filters to starred items.
11. **Favorites context menu for archived items** – On the Favorites page, opening the context menu for an archived note now shows "Unarchive" instead of "Archive". Implemented by passing `onUnarchive` when `note.archived` and using `handleUnarchiveWithToast`.
12. **Back / breadcrumb navigation to source page** – When opening a note from Favorites, the create-notes URL includes `fromFavorites=1` and the back button navigates to `/favorites`. Same for Archived (`fromArchive` → `/archived`). Ensures back and breadcrumb return to the page the user came from.
13. **Archived opening: single loading state + sidebar preserved** – Replaced `window.location.assign` with `router.push` when opening notes from Archived (client-side navigation, no full reload). App layout now shows the shell (sidebar + header) with a spinner in the main content during auth/mount loading instead of full-screen loading, so the sidebar stays visible and there is only one in-content "Loading note..." state when opening archived notes.
14. **Folders open under respective pages** – From Favorites, clicking a folder goes to `/favorites?folderId=...` with breadcrumb "Favorites > FolderName"; from Archived, to `/archived?folderId=...` with "Archived > FolderName". Trash already supported this; aligned Trash with `handleFolderClick`, `router.replace`, and URL validation. Root of breadcrumb returns to the list (no folderId).
15. **Trash breadcrumb always visible** – Breadcrumb on Trash is always rendered and moved inside the sticky header so it remains visible when inside a folder (no longer below the fold).
16. **Sticky headers on all notes pages** – Made headers sticky on Home (dashboard), Favorites, Archived, and Trash so the title, breadcrumb, search, and filters stay visible when scrolling. Consistent sticky wrapper: `sticky top-14 z-10 bg-background/95 backdrop-blur ...`.
17. **Create-notes loading JSX fix** – Fixed parse error when showing loading state: removed early full-page return, render same shell with in-content loading vs. note content via ternary, and properly closed the note-paper div and ternary before `<Dialog>`.

## Design decisions (2026-02-15)

- **Should OTP rate limiting reset on successful login?**  
  **Yes – implemented.** OTP send rate limits are now reset on successful credentials login and on successful OTP verification (login, forgot-password, signup, admin) so legitimate users can request OTP again after the next attempt without waiting for the window to expire.

- **IP and device lockout: same email only, or any account from that IP/device?**  
  **Current behavior: lockout applies to any login from that IP/device (any email).** Failed attempts are keyed only by IP and device (no email in the key). After 6 failures from an IP/device, that IP/device is locked for all login attempts regardless of which email is used. So it is “out of any account” from that IP/device. Recommendation: keep current behavior (do not switch to per-email lockout). Per-(IP, email) / per-(device, email) would reduce impact on shared IPs (e.g. office/school) but would let an attacker brute-force many accounts from one IP (one account at a time). The current design blocks all login attempts from that IP/device after 6 failures, which is simpler and better for stopping single-IP brute force and account DoS. Consider the alternative only if you have very heavy shared-IP usage and accept weaker per-account brute-force protection.

- **Expected behavior for notes when user loses internet while typing**  
  **Expected:** (1) Draft stays in the editor (React state); no data loss as long as the user stays on the page. (2) Autosave requests fail; the UI should not claim "Saved". (3) User is informed that the last save failed and that changes will retry when back online. (4) When connection returns, the next debounced autosave (or further typing) will retry and can succeed. **Workarounds:** (1) Do not close or refresh the tab while offline—no localStorage/IndexedDB draft persistence yet; unsaved content is only in memory. (2) Stay on the note; navigating away without saving will lose unsaved changes if the last save failed. (3) Check the header: "Couldn't save" means the last attempt failed; once back online, keep typing or wait for the next autosave to retry. Future: optional offline draft persistence and/or "Retry" button when save failed.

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
- Add time display format in settings.
- Consider adding a UX hint after OTP failure (e.g., "Code cleared, please re-enter") for extra clarity.
- Change immediate delete message notice in trash to say that deleted files will be permanently deleted.
- When creating note inside a folder/nested folder, clicking back should bring you back to the nested folder instead to home.
- Add way for user to see storage limit/remaining in settings for user (with corresponding notification when almost full).
- Add deletion in history of summaries quizzes.
- Add question count in generate quizzes separate from difficulty.
- Fix UI of filter in Recently created quizzes section
- Fix interaction of AI pages (quizzes, summaries, analytics) if a note is deleted.

