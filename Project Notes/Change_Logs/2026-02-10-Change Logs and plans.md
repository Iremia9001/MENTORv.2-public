# Change Logs and Plans

Instruction: Keep this format daily. Number changes in the order completed. Carry forward unfinished items from the prior day's Future Plans.

## Changes (Today)
1. Notes/Folders - Added export submenus for ellipsis and right-click menus.
2. Menus - Fixed submenu clipping by portaling dropdown/context menu subcontent.
3. Menus - Prevented context menu clicks from triggering note/folder navigation.
4. Menus - Enabled hover-open and hover-out close behavior for right-click export submenu.
5. Menus - Consolidated ellipsis and right-click menu items to stay in sync.
6. Editor - Added indent/spacing submenus with custom numeric inputs, including left/right block indent and first-line indent.
7. Editor - Preserved text selection while using formatting menus and context toolbar.
8. Editor - Made formatting toggle active state more visible and synced to selection updates.
9. Exports - Updated TXT/PDF exports to reflect paragraph spacing, line spacing, and indent adjustments.
10. Editor - Restored selection for context toolbar opens and ensured paste-as-plain-text clears marks.
11. Editor/Exports - Made active formatting states visible via aria-pressed styling and preserved inline text styles in TXT/PDF exports.
12. Editor/Exports - Captured alignment, headings, code blocks, and link styling for TXT/PDF exports with selection snapshots.
13. Editor - Added font size control with exact pt input and clamped numeric inputs to allowed ranges.
14. Editor - Kept indent/spacing submenus open on selection, removed presets, and added limit hints.
15. Editor - Preserved selection while typing exact values in spacing/font inputs.
16. Editor - Deferred numeric clamping until commit and kept blur selection visible.
17. Editor/Exports - Limited first-line indent to paragraph/heading blocks and added font size rendering in exports.
18. Editor - Double-enter on an empty paragraph clears first-line indent for the next paragraph.
19. Editor - Double-enter now clears first-line indent in-place without adding extra blank lines.
20. Editor - First-line indent reset now triggers on the second Enter after an indented line, without accumulating extra blank lines.
21. Editor - Font size input now applies stepper changes immediately and avoids toolbar teleport on Enter.
22. Editor - Added formatting-input focus tracking and stronger selection highlight while editing numeric fields.
23. Editor - Added a ProseMirror selection highlight extension to keep highlighted text visible while formatting inputs are focused.
24. Editor - Stabilized the selection highlight plugin instance to avoid keyed plugin RangeError.
25. Exports - Centralized note export helpers and normalized bullet prefixes for consistent TXT/PDF output.
26. Summaries - Added TXT/PDF export support for summary outputs using the note export pipeline.
27. Summaries - Preserved underline and font-size marks when converting summary HTML to Tiptap JSON.
28. Dashboard - Restored folder breadcrumb computation to resolve folderPath runtime error.
29. Dashboard - Fixed student verification modal gating to use studentIdStatus.
30. Notes - Repaired create-notes page header/constants after export refactor.
31. Login - Removed remember-me UI/persistence and fixed sign-in loading message.
32. Trash - Prevented auto-delete text and restore/delete buttons from overlapping on cards.
33. Trash - Added deleted-date sorting, always-visible actions, and hover-only floating auto-delete badges.
34. Trash - Unified auto-delete info into a single hover pill and made the header sticky below the app bar.
35. Trash - Added hover drawer actions, Date Deleted labels, and time-remaining auto-delete messaging.
36. Archive - Disabled formatting context toolbar in read-only archived note view.
37. Settings - Removed manual trash clearing entry (use Trash page delete-all instead).
38. Settings - Added unsaved-changes prompt on exit for profile/trash/password edits.
39. Settings - Moved change-password inputs into a modal and removed inline current password field.
40. Settings - Allowed spaces in the delete-account confirmation input while keeping sanitization.
41. Settings - Re-enabled password autofill for delete-account confirmation.
42. Signup - Added email OTP verification before finishing account creation.
43. Signup - Deferred account creation until image upload or skip confirmation.
44. Signup - Added skip verification option with confirmation warning.
45. Signup - Improved password field tab order and OTP modal wording.
46. Signup - Auto-focused OTP input on open.
47. Signup - Added Turnstile verification inside the OTP modal.
48. Signup - Limited OTP Turnstile to resend only (verification no longer requires it).
49. Signup - Show OTP Turnstile only after requesting a resend.
50. Login - Added email OTP modal with resend Turnstile and updated copy/email.
51. Settings - Added login OTP enable/disable toggle with password confirmation.
52. Signup - Auto sign in after account creation and redirect to dashboard.
53. Auth - Enabled login OTP by default for new accounts.
54. Auth - Added trusted device skip for login OTP with short-lived cookie.
55. Settings/Auth - Enforced Google linking only when emails match.
56. Settings/Auth - Added mismatch error message for Google linking.
57. Settings/Auth - Return to settings when Google link flow is canceled.
58. Settings - Enforced password strength rules on enable/change flows to match existing requirements.
59. Settings - Added password strength hints in enable/change password dialogs.
60. Signup - Added password strength hint on the landing signup password step.
61. Settings - Replaced native unsaved-changes confirm with an app-styled modal for navigation exits.
62. Auth - Fixed async cookie access in NextAuth redirect callback for Next.js dynamic API rules.
63. OCR - Improved error handling to surface server messages and avoid undefined errors.
64. Build - Added jszip dependency for dashboard export bundling.
65. Resources - Allowed spaces while typing in search input by adjusting input sanitization.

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
