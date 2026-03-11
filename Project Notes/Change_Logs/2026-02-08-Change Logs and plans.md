# Change Logs and Plans

## Changes (Today)
1. Editor input - Added code block autoformat by converting ``` + Enter into a code block.
2. Editor input - Refined Enter/Shift+Enter behavior inside code blocks and inserted a paragraph after exiting a block.
3. Export - Decoded HTML entities in TXT/PDF exports and normalized Wikipedia artifacts like spaced letters.
4. Link behavior - Normalized URLs, enabled Ctrl/Cmd-click and middle-click to open links, and blocked link clicks in preview.
5. Link preview - Added a Google Docs-style hover card and server metadata endpoint for title/description/favicon.
6. Link modal - Preserved selection, added optional label input, enabled editing existing links, and opened the modal from the preview pencil.
7. Toolbar state - Suppressed the floating toolbar while link preview or modal is open.
8. Dashboard - Fixed the `sortedItems` reference error on shift-click selection.
9. Untitled styling - Removed default-untitled tooltip and italic styling in create-notes and note cards.
10. Note cards - Restored missing imports to fix the `isDefaultUntitledNote` runtime error.
11. Untitled styling - Removed muted styling so the first untitled note matches other untitled titles.
12. Editor UX - Added a note-page context menu handler and listener so right-clicking empty space opens the formatting toolbar.
13. Editor state - Moved the external toolbar listener after editor initialization to fix the TDZ error.
14. Toolbar positioning - Corrected floating toolbar placement by using viewport coordinates for the fixed-position toolbar.
15. Link modal - Restored link button open behavior and cleared forced toolbar state.
16. Link modal - Reset URL and label state on open/close to avoid reusing previous link values.
17. Toolbar behavior - Collapsed the editor selection on modal close to prevent the toolbar from jumping to the top-left.
18. Link modal input - Ensured Set/Remove Link closes correctly and allowed mouse focus/drag selection in inputs.
19. Adjusted sidebar - Move collapse/uncollapse button to go along with sidebar when scrolling.
20. Signup - Added rate-limited email existence check on step 1 with standard warning toast.
21. Settings - Added Google-linked status, password enable/disable toggle, and live password update flow.
22. Auth - Added password settings API with enable, change, and disable support (Google link required to disable).
23. Profile - Exposed `hasPassword` and linked providers for settings rendering.
24. Input sanitation - Added shared sanitizers and applied them to search and chat inputs (client + server search).

## Future Plans
- Implement the multi-category model so notes can store multiple categories consistently in data and UI.
- Update the UI and autosuggest so category suggestions are clearer and more accurate.
- Fix long breadcrumb UI so it truncates cleanly without breaking layout.
- Add an indent/spacing menu to control paragraph spacing and block indentation.
- Add an option to filter community sites (ex: reddit) and tighten search constraints in resources.
- Fix/remove remember-me behavior in login.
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
- Fix auto-deletion after 30 days.
- Add anti-enumeration hardening for signup email checks (captcha, risk scoring, or delayed responses).
- Audit remaining input fields and admin tooling for sanitation coverage and consistency.
- Check for XSS vulnerability
