# Roadmap

## Done
- [x] Document Intelligence & Import Engine (inbox, classification, extraction, validation, matching, review + approval)
- [x] Qyoo rebrand: name, logo, icon/favicon, brand colours and typography
- [x] Logo sizing: larger wordmark in app shell + auth, no background tile on the main logo; white rounded-square background only on the favicon

- [x] Document engine completion: real XLSX/PDF text reading (no invented data), product matching, atomic approval, Action Required alerts, delivery notes / credit notes / quotations

- [x] Account ledger pages from trial balance, customer/supplier statements of account, credit & debit notes, selectable expense VAT and editable VAT rates

- [x] Statement bill-wise/ledger-wise toggle, team management in Settings, end-to-end production (plan → start → complete)

- [x] Three-role access (admin / editor / viewer) enforced by the database, with refused writes reporting the real reason instead of a false "saved"

## Open
- [x] Sprint 4: collapsible Overview setup checklist and actionable empty states for Sales, Purchases and Banking. Three setup-indicator tests passed; temporary Editor browser checks covered Settings/import navigation, filter clearing, simulated empty first-record forms, loading-error retry and mobile layout. No accounting or sample records changed. Company editing and opening-balance entry are not part of this guide.
- [x] Sprint 3: admin-controlled reader settings, authenticated health check, downloadable cloud VM Docker/HTTPS deployment kit; 22 reader/VAT tests and six service tests passed. Signed-in Admin save/reload, missing-token warning, ZIP download, mobile layout and Viewer restrictions verified. Real OCR/model inference on the target VM remains unverified.
- [x] Sprint 2: UAE VAT201 working draft with seven-emirate sales breakdown, boxes 1–14, credit/debit adjustments, explicit classification/recoverability review, CSV and Print / PDF; 12 calculation tests plus signed-in temporary Viewer checks of live documents, export, A4 pagination, period reset and mobile layout. Review choices are unsaved; filing stays in the FTA portal; no ledger changes.
- [x] Sprint 1: matching A4 purchase orders, delivery notes, and filtered customer statements (Bill-wise / Ledger-wise); verified print actions, A4 PDFs, pagination, date/document filters and mobile access as a temporary Viewer
- [x] Complete the frontend UI/UX readiness pass across every main page, detail page, dialog, and responsive state
- [x] Standardize detail-page navigation, headers, action hierarchy, record links, loading/empty/error states, and confirmations
- [x] Add a usable mobile app shell and replace raw settings data with clear business controls
- [x] Verify all public-facing routes and representative workflows on desktop and mobile without changing accounting logic
- [x] Make command search actions open their intended form or workflow immediately after navigation
- [x] Replace code-style settings values with business controls and standardize openable records as full-row pointer targets
- [x] Printable UAE tax invoice (Print / PDF on invoice page)
- [ ] Activate and verify live PaddleOCR / PP-StructureV3 or Docling on the cloud VM: blocked on a running HTTPS reader address and matching DOC_AI_TOKEN secret; then enable the connection in Settings and test real scanned documents before approving them.
