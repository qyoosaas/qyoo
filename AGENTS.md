<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.
<!-- LOVABLE:END -->

- Use shared `PageHeader`, `SegmentedTabs`, and responsive `AppShell` patterns for all finance screens so navigation and action hierarchy remain consistent.
- Command-palette workflow commands navigate with an `action` search parameter that the destination page consumes and clears after opening the requested form.
- Openable finance records use full-row pointer interaction; identifiers stay plain without hover underlines.
- Credit/debit notes share one table (credit_notes.kind) and post through the create_credit_note RPC; why: one atomic posting path for both sides.
- Team roles live in user_roles and are written only by server functions in src/lib/team.functions.ts (service client after an admin check); why: the browser must never grant itself roles.
- Production posts only on completion via complete_production_order (materials at weighted-average cost, BOM labour/overhead absorbed to 5200, finished goods to 1230); planning/starting posts nothing; why: matches the orders-never-post rule.
- Access control: roles are admin/editor/viewer, enforced by RESTRICTIVE RLS write policies using public.can_edit()/is_admin() (settings, tax_rates, accounting_periods, companies are admin-only); UI role checks are display-only. Why: RPCs are security invoker, so RLS covers every write path.
- Browser-side writes that a role may be refused go through applyWrite in src/lib/fin-write.ts, chained with .select("id") (never .single()); why: restrictive RLS drops such writes matching zero rows without an error, so a plain update would report a false success.
- Commercial print layouts use a shared body-level PrintDocument portal with print-only CSS; why: document pagination excludes the app shell and statements reuse the current filtered data without changing accounting logic.
- VAT201 uses a pure calculation module and a period-scoped, unsaved review draft; why: missing filing classifications must be confirmed explicitly without changing posted records or claiming FTA submission.
- Document OCR runs in the separate deploy/document-ai Python container; Qyoo resolves admin-only reader settings on each processing call and keeps DOC_AI_TOKEN server-only. Why: native OCR cannot run in the app runtime and connection changes must take effect immediately.
- The reader bridge returns OCR text to the existing deterministic field parser, caps OCR-derived confidence for review, and never falls back silently on remote failures. Why: one financial parser preserves validation and prevents invented results during outages.
- Setup guide indicators describe record availability, never verified launch readiness; derive them from existing company-scoped queries without saved completion flags. Why: sample data and read failures must not imply real-world setup is complete.
