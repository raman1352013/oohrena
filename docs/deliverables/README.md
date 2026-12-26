# OOHRENA MVP — required developer deliverables (Mandate Part 16)

Index of the 29 documents the Global-Ready MVP Mandate asks the development team to deliver, with where each one is. State on 22 Dec 2026. *Founder accepted* is left blank for the Founder / management.

Documents under `generated/` are written from the code by `npm run docs:gen -w @oohrena/api` and always match it.

| No. | Deliverable | Document | Submission status | Founder accepted |
|---|---|---|---|---|
| 1 | Existing MVP Audit Report | [`../MVP_COMPLETION_AUDIT.md`](../MVP_COMPLETION_AUDIT.md) (baseline, 11 Dec) + current state in [`../DEVELOPER_WORK_LIST.md`](../DEVELOPER_WORK_LIST.md) and [`SCOPE_FREEZE_REGISTER.md`](SCOPE_FREEZE_REGISTER.md) | Submitted | |
| 2 | Final Approved Architecture | [`ARCHITECTURE.md`](ARCHITECTURE.md) | Submitted | |
| 3 | Founder / Director / Admin Authority Matrix | [`../generated/AUTHORITY_MATRIX.md`](../generated/AUTHORITY_MATRIX.md) | Submitted | |
| 4 | RBAC and Territory Permission Matrix | [`../generated/RBAC_MATRIX.md`](../generated/RBAC_MATRIX.md); city limits in [`ARCHITECTURE.md`](ARCHITECTURE.md) §4 (per-area: D33) | Submitted | |
| 5 | Geography Master Design | [`ARCHITECTURE.md`](ARCHITECTURE.md) §4 | Submitted | |
| 6 | Organization and Employee Design | [`ARCHITECTURE.md`](ARCHITECTURE.md) §5 | Submitted | |
| 7 | Database Schema | [`../generated/SCHEMA_AND_ERD.md`](../generated/SCHEMA_AND_ERD.md) (82 collections) | Submitted | |
| 8 | ER Diagram | [`../generated/SCHEMA_AND_ERD.md`](../generated/SCHEMA_AND_ERD.md) → ER diagram (Mermaid) | Submitted | |
| 9 | Unique ID Strategy | [`../generated/ID_REGISTRY.md`](../generated/ID_REGISTRY.md) (46 prefixes), [`../IDS_AND_STATUSES.md`](../IDS_AND_STATUSES.md) | Submitted | |
| 10 | Module Dependency Matrix | [`ARCHITECTURE.md`](ARCHITECTURE.md) §6 | Submitted | |
| 11 | Complete MVP Scope Freeze Register | [`SCOPE_FREEZE_REGISTER.md`](SCOPE_FREEZE_REGISTER.md) | Submitted | |
| 12 | Screen-by-Screen Blueprint | [`SCREEN_BLUEPRINT.md`](SCREEN_BLUEPRINT.md) | Submitted | |
| 13 | API Catalogue | [`../generated/API_CATALOGUE.md`](../generated/API_CATALOGUE.md) (434 endpoints) | Submitted | |
| 14 | Vendor and Inventory Workflows | [`../generated/WORKFLOWS.md`](../generated/WORKFLOWS.md) (11 status flows), [`VENDOR_MANUAL.md`](VENDOR_MANUAL.md) | Submitted | |
| 15 | City Replication Test Results | [`../P4_TEST_EVIDENCE.md`](../P4_TEST_EVIDENCE.md) → UAT-SR-01…05 (`second-city` test, green on CI) | Submitted | |
| 16 | Security Architecture | [`ARCHITECTURE.md`](ARCHITECTURE.md) §7, [`../P4_SECURITY_REVIEW.md`](../P4_SECURITY_REVIEW.md) | Submitted | |
| 17 | QA / UAT Results | [`../P4_TEST_EVIDENCE.md`](../P4_TEST_EVIDENCE.md) (automated + E2E), [`../P4_UAT_SCRIPT.md`](../P4_UAT_SCRIPT.md), UAT sheet [`../uat/OOHRENA_UAT_SHEET.xlsx`](../uat/OOHRENA_UAT_SHEET.xlsx) | Submitted — practice run of 26 Dec 2026 filled in (88 + 122 cases, 22 faults found and fixed); official UAT results to be filled by the Orai team | |
| 18 | Performance and Load Test Report | `docs/P4_LOAD_TEST.md` | Submitted (24 Dec 2026, repeated 26 Dec, local runs; pass marks = D36 suggestion until decided) | |
| 19 | Deployment and Rollback Plan | [`DEPLOYMENT_AND_ROLLBACK.md`](DEPLOYMENT_AND_ROLLBACK.md), [`../PRODUCTION_SETUP.md`](../PRODUCTION_SETUP.md), [`../GO_LIVE_RUNBOOK.md`](../GO_LIVE_RUNBOOK.md) | Submitted | |
| 20 | Backup and Recovery Plan | [`../BACKUP_RESTORE_RUNBOOK.md`](../BACKUP_RESTORE_RUNBOOK.md) | Submitted — staging drill pending | |
| 21 | Admin Manual | [`ADMIN_MANUAL.md`](ADMIN_MANUAL.md) | Submitted | |
| 22 | Employee Manual | [`EMPLOYEE_MANUAL.md`](EMPLOYEE_MANUAL.md) | Submitted | |
| 23 | Vendor Manual | [`VENDOR_MANUAL.md`](VENDOR_MANUAL.md) | Submitted | |
| 24 | Technical Handover Documentation | [`TECHNICAL_HANDOVER.md`](TECHNICAL_HANDOVER.md) | Submitted | |
| 25 | Source Code and Repository Handover | [`TECHNICAL_HANDOVER.md`](TECHNICAL_HANDOVER.md) §1, §5 | Submitted — repository transfer to a company organisation pending | |
| 26 | Infrastructure and Credential Ownership Register | [`INFRASTRUCTURE_OWNERSHIP_REGISTER.md`](INFRASTRUCTURE_OWNERSHIP_REGISTER.md) | Submitted — owners to be filled in | |
| 27 | Known Issues and Risk Register | [`KNOWN_ISSUES_AND_RISKS.md`](KNOWN_ISSUES_AND_RISKS.md) | Submitted | |
| 28 | Founder Acceptance Register | [`../P4_ACCEPTANCE_REGISTER.md`](../P4_ACCEPTANCE_REGISTER.md) | Submitted — management columns blank | |
| 29 | Post-MVP Development Roadmap | [`POST_MVP_ROADMAP.md`](POST_MVP_ROADMAP.md) | Submitted | |

Also for the client and the testers: the user flow with screenshots, [`../OOHRENA_USER_FLOW_ENGLISH.pdf`](../OOHRENA_USER_FLOW_ENGLISH.pdf) and [`../OOHRENA_USER_FLOW_HINGLISH.pdf`](../OOHRENA_USER_FLOW_HINGLISH.pdf) (made from [`../OOHRENA_OVERVIEW.html`](../OOHRENA_OVERVIEW.html)); tester guide in Hinglish [`../TESTER_GUIDE_HINGLISH.md`](../TESTER_GUIDE_HINGLISH.md); manual browser test for Claude Duet / QA [`../CLAUDE_DUET_TEST_PROMPT.md`](../CLAUDE_DUET_TEST_PROMPT.md).
