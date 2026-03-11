# Change Logs and plans
**Date:** February 23, 2026

## ✅ Changes Made Yesterday & Today (Feb 22 - Feb 23)

### 1. UI Dividers for Favorites & Archived Views
- Replicated the Dashboard's visual grouping style within the nested folder views for the Favorites and Archived pages.
- Starred items and unstarred items inside nested folders are now cleanly separated by a "Favorites" title and an `<hr>` divider.
- Refactored `app/(app)/favorites/page.tsx` and `app/(app)/archived/page.tsx` to group their arrays into `starredItems` and `regularItems`.

### 2. Nested Favorites and Archiving State Logic
- Fixed a bug where archiving/favoriting items deep inside nested folders threw errors or didn't retain proper folder hierarchy.
- Established "Virtual Views" mechanism for Favorites and Archive where they show filtered contents from the actual filesystem hierarchy seamlessly.

### 3. Custom Quiz Saving Validation Fixes
- Researched bug where the custom quiz form failed to trigger the validations API check sequentially before creating the document correctly in the database.
- Improved error handling and submission lifecycle for User-created Custom Quizzes.

### 4. Admin Term of Service (TOS) & OTP Refinement
- **OTP "Signing You In" Notice:** Modified the behavior showing the logging-in spinner message; it now appears strictly during redirect and not randomly after successful verification steps.
- **Cancel Button Integration:** Introduced a cancel/back capability inside the OTP verification modals for logging in or signing up. 
- **Browser Back Button Support:** Supported browser history and "back" actions when taking OTP tests.
- **Admin Settings Feature Parity:** The admin workspace now features equivalent capabilities to the user settings (profile update, password change).
- **Sidebar Relocation:** Moved the admin settings option seamlessly into the shared `admin-sidebar.tsx` locations.

### 5. PDF Export & Formatting Fixes
- **Pure jsPDF & Custom TTF Injection:** Re-architected the PDF generator to bypass external DOM renderers. Injected TrueType Fonts (Noto Sans KR / Pretendard) directly into the `jsPDF` Virtual File System for flawless, native support of Korean characters and explicit bold fonts.
- **AST Parsing Engine Refactor:** Completely rewrote the `lib/note-export.ts` engine that converts TipTap Editor JSON into PDF nodes. Bold and Italic text marks are now accurately deserialized and sent to the PDF drawer. 
- **Nested List Margin Depth:** Rewrote the list rendering algorithm to recursively track `listDepth` inside `orderedList` and `bulletList` nodes, automatically indenting nested list items cleanly by 20pt offsets.
- **Wikipedia-Paste & Edge-Case Support:** Added explicit support for TipTap `hardBreak` nodes to preserve soft-line transitions (like `<br>` tags). Built a recursive fallback tree-traversal pipeline to cleanly extract text out from inside unexpected HTML markup wrapper elements (like `<blockquote>` or `<table>`) when pasting rich text from external sites.

## 🚀 Plans for Tomorrow
- (No explicit plans carried over from today; awaiting developer direction)
