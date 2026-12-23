# IT Vendor Selection App – Brief

## Purpose
This is a multi-company app for IT vendor selection. Each company has its own users, projects, vendors, requirements, scores, and settings. Within a company, the project manager can run multiple vendor selection projects and score many vendors per project. Project managers (PMs) and business analysts (BAs) can load requirements, have vendors and internal scorers score them, and compare vendors on a dashboard.

## Roles
- Project owner (PM or BA): creates projects; manages vendors, scorers, requirements, priorities and deadlines.
- Scorer: always an individual company person. Up to 20 per project.
- Vendor: external supplier. Up to 10 per project.

## Projects
- Each project is fully separate, with its own vendors, scorers, requirements and scores.
- A vendor's scores belong to one project only and never carry over.

## Multiple companies
- The app will be used by multiple, separate companies (organisations).
- Each company's data (projects, vendors, scorers, requirements, scores, views) must be completely separate, and enforced on the server. No user can ever see another company's data.
- Each company has its own administrator who manages its users and settings.

## Requirements
- Two types: Requirements/User Stories, and Non-Functional Requirements (NFRs). Support at least 200 of each per project.
- Loaded by importing a spreadsheet (CSV and Excel .xlsx). Each row has a unique Requirement ID.
- Each requirement has a priority of 9, 3, 1 or 0. The PM/BA can edit priorities in the app.
- Requirement text can only be changed by re-importing. On re-import:
  - match rows by Requirement ID
  - add new requirements, update changed ones, mark missing ones as "withdrawn" (never delete) and keep their scores and comments
  - show a summary of changes for the PM/BA to confirm before applying
  - existing scores and comments must never be changed or lost

## Scoring
- By default scores are 0 or 1, Not Met or Met.
- "Partly met" (0.5) is a per-project setting (`projects.scoringScale = "three-point"`, off by default), for scorers and vendors alike:
  - Partly met always needs a comment (enforced on the server: convex/scoringScale.ts `assertScoreAllowed`)
  - totals use priority x the average of the scorers' values (a Must scored Met, Partly met, Not met earns 4.5 of 9); Met/Not met projects keep the verdict rule (Met if half or more said Met)
  - a project can't switch back to Met/Not met while any Partly met answers or scores exist
  - keyboard: P = Partly met (comment first)
- Split: a requirement is Split when 2+ scorers gave different scores and their average is 0.34 to 0.66 (convex/scoreTotals.ts `isSplit`).
  - Consultants and company admins record an agreed verdict with a reason (table `agreedVerdicts`, convex/agreedVerdicts.ts), from the comparison grid's detail view
  - the agreed verdict REPLACES the scorers' result in every total (dashboard, comparison grid, report) and is listed in the sign-off report and export
  - unresolved splits show on the grid ("Split: needs a verdict"), the dashboard coverage column and My to-do
- Must warnings: "Fails N Musts" (final result below 0.34) and "N Musts only partly met" (0.34 to 0.66), using the agreed verdict where there is one; unscored Musts are ignored. A warning only, never a disqualification. Shown on the dashboard, comparison grid totals, sign-off report and export (`mustCheck` in convex/scoreTotals.ts, wording in src/lib/mustWarning.ts).
- Vendors:
  - see only the requirement ID and text, never priorities, company scores, other vendors or scorer views
  - enter a 0 or 1 and a comment, if applicable, for each requirement
  - these restrictions must be enforced on the server, not just hidden in the UI
- Scorers:
  - score each vendor against each requirement (0 or 1, optional comment)
  - grid view: requirements as rows, one column per individual scorer
  - whether scorers can see each other's scores is a per-project setting the PM/BA controls
  - each scorer score stores the scorer department snapshot at entry time for reporting accuracy
- Record who entered every score and when.

## Selection stages and the demo shortlist (step 10)
- New projects start at the RFP stage (`projects.selectionStage = "rfp"`): vendors answer; scorers can't score and see no vendors.
- An admin moves the project to Demos (project page, "Selection stage") and ticks the shortlist (`projectVendors.shortlisted`). Scorers then score shortlisted vendors only, after the demos.
- Not-shortlisted vendors: not scored, can't lead, don't hold up "scoring complete"; answers kept; vendors are not told. Labelled "Not shortlisted" on the dashboard and report.
- The shortlist can change during Demos (never to nobody). Moving back to RFP is only possible before any scoring.
- Move to Demos unlocks only when every vendor has submitted, or reached their own deadline without submitting. Only vendors who submitted can be shortlisted (also when adding during Demos). To give a vendor more time, extend the vendor deadline first.
- Older projects (no stage stored) count as Demos with every vendor shortlisted (convex/selectionStage.ts).
- My to-do nudges admins when every vendor has submitted at the RFP stage.

## Conflict-of-interest declarations (step 10)
- Each assigned scorer declares once per project, before scoring: "no conflicts" or which vendors (table `conflictDeclarations`, convex/conflicts.ts). They can change it later; every change is logged.
- The server refuses scoring until a declaration exists, and refuses scoring a vendor the scorer declared a conflict with (scores.ts `assertNoConflict`).
- Declaring a conflict after scoring: those scores stop counting (scorerHistory filters conflicted scopes).
- A conflicted scorer isn't expected to score that vendor: the dashboard's "scoring complete", coverage and My to-do allow for it.
- Admins see every scorer's declaration on the project page; the sign-off report and export list them. Scorers get a My to-do item until they declare.

## People on projects
- A Company Admin can optionally also be a project scorer: add them in Assign scorers (labelled "(Admin)"). The project page then shows them the scoring panel too.
- "Remove from project" (Assigned members) takes a scorer or vendor off a project (admin.removeProjectScorer / removeProjectVendor). Nothing is deleted:
  - a removed scorer's scores are kept but stop counting (scorerHistory `activeScorerScopeKeys`); re-adding them makes them count again
  - a removed vendor's contacts lose access; answers, costs and questions are kept and come back if the vendor is re-added
- "Change email" (People and vendor contacts; admin.updateWorkspacePersonEmail): a pending invitation is re-issued to the new address with a fresh 14-day expiry; an accepted person's record is updated so they're recognised by the new verified address. Refuses an address already used in the workspace. Logged.
  - The app does NOT change a person's sign-in address at WorkOS (deliberately: that power could take over accounts). Routine for an accepted person: Company Admin changes it in the app, then asks the Consultant to change it in the WorkOS dashboard; until then the person signs in with the old address and nothing breaks. With SSO, the client's IT changes it in their identity provider and WorkOS picks it up at the next SSO sign-in (same account, so the app still recognises them).

## Vendor evidence links
- Vendors can add up to 5 https:// links per requirement (with an optional name) to documents kept elsewhere, e.g. SharePoint. Links only: the app is not a document store.
- Rules in convex/evidenceLinks.ts, checked on the server and on screen: https only, a real web address, no username/password in the link. Unsafe links are never sent to the screen.
- Scorers see the links with the vendor's answer (after marking the vendor complete, like comments); admins see them in vendor review, the comparison grid, the report and the export.
- The vendor screen warns that links needing the vendor's own sign-in won't open for scorers.

## Clarification log
- Vendors ask a question on any requirement ("Ask a question" on their answer page) until their deadline (table `clarifications`, convex/clarifications.ts).
- Consultants and company admins answer in the project page's Clarifications section; open questions also appear in My to-do.
- Fairness: an answer is shared with every vendor on the project, and with scorers, WITHOUT saying who asked. "Answer privately" shows it only to the asking vendor (for questions about their own submission).
- Before an answer, only the asking vendor sees their question. Vendor names are only ever shown to Consultants and company admins.
- The sign-off report and export include every question, answer and who it was shared with.

## Commercial comparison
- Consultants and company admins enter each vendor's one-off and annual cost (plus optional notes) on the project dashboard (table `vendorCosts`, convex/commercial.ts).
- One currency per project (GBP default, or EUR; no conversion) and one comparison period per project (1 to 10 years, default 5).
- Period total = one-off + annual x years (convex/commercialMaths.ts). The lowest total is highlighted.
- Shown beside the fit score on the dashboard, in the sign-off report and on the export's "Commercial" sheet; costs are NEVER added into the fit score.
- Vendors and scorers never see costs.

## Vendor views
- For each vendor, each assigned scorer can write and edit their own overall views until the scorer deadline.
- Scorer views save automatically and show a clear saved state in the scorer UI.
- Admins (consultants and company admins) can see all scorer views for a vendor, including scorer name, department snapshot at entry time, and last updated date.
- Scorers only see peer scorer views when the project setting for peer visibility is ON and only after completing their own scoring for that vendor.
- Vendors never see scorer views.

## Deadlines, status and notifications
- The PM/BA sets a scoring deadline for vendors (and for scorers).
- Show each vendor's and scorer's status (not started / in progress / submitted) and when they submitted.
- A project with no vendor deadline never locks vendor answers. The deadline row created at a vendor's first answer is only a placeholder (dueAt === createdAt); `effectiveVendorDueAt` in convex/vendorDeadlines.ts is the one rule for when answers lock.
- Show which scorers have scored, and when.
- Notify scorers when they need to act (e.g. a vendor has submitted, new requirements imported, a deadline is approaching). In-app notifications first; email can come later.

## Dashboard
- Weighted score per requirement = priority × score.
- For each vendor: total for Requirements/User Stories, total for NFRs, and combined total.
- The count of 0s (Not Met) should be subtracted from the total scores
- Highlight the vendor with the highest combined total.
- Show the breakdown by requirement type and by scorer.
- Highlight any requirements not yet scored (per vendor and per scorer).

## Decisions
1. A vendor's official total is based on the company scorers' scores, averaged across scorers. The vendor's own self-scores are shown alongside for comparison but do not count.
2. Company staff log in with company single sign-on (SSO), not shared logins.
  - Scorers are individual people only.
  - Staff log in as themselves and each score records who entered it, when, and the scorer's department snapshot.
3. Priority 0 means Out Of Scope. These requirements are shown but add nothing to totals. A requirement can be set to 0 at any time, and it stays in the app for traceability (never deleted).

## Logins
- Company staff log in with their own company's SSO. This must support Microsoft (Entra ID / M365), Google Workspace, and other standard SSO providers (SAML or OIDC), configured per company.
- Use an authentication service that supports per-company SSO and works with Convex (e.g. WorkOS or Clerk). Recommend one and explain the choice and any costs in plain English.
- Build with a simple temporary login first, and make SSO easy to switch on per company later.
- Vendors: separate external login (e.g. emailed sign-in link), restricted to their own project and their own scores only.
- Vendor contacts are invited from an organisation's Manage contacts page. The Add vendor organisation form does not ask for an email; existing reference emails do not create invitations.
- A contact's workspace membership links to its vendor organisation; project access requires that organisation to be assigned to the project. Conflicting workspace invitations or memberships must not choose an organisation by order.
- Existing incorrect links require the development/preview-only contact repair and, where evidence conflicts, explicitly confirmed mappings. Inspect historical answers before repair: old contact-keyed rows do not prove which organisation the answers originally belonged to.

## Build status

Legend:
- A = real and stored in Convex with server-side checks
- B = working on screen only or partially wired
- C = not built

| Area | Status | Notes |
| --- | --- | --- |
| Multi-company app model | A | Real company membership and project-scoped data model are enforced in Convex and verified by automated tests. |
| Company admin / scorer / vendor roles | A | Roles are modelled and enforced via membership and access checks in Convex. |
| Project separation | A | Project membership is validated server-side; the data model enforces isolation across projects and companies. |
| Requirement import | A | Import logic is now protected by a preview-and-confirm Convex flow and validated by tests. |
| Requirement priority validation | A | Priority constraints are enforced in Convex on import and saved rows. |
| Vendor scoring and score validation | A | Real Convex score submission and score history are in place, with audit fields for who entered each score and when. |
| Vendor self-view restrictions | A | Vendor project views are filtered server-side to only their own rows, while scorer/admin rows remain appropriately visible. |
| Company score and scorer-view isolation | A | Score-view writes are enforced by project membership and role checks; vendor access is isolated to their own project-view data. |
| Dashboard totals and weighted score math | A | Dashboard aggregation is implemented and validated in Convex tests against seeded project data. |
| Deadline and notification logic | A | Deadline and reminder state are persisted and enforced server-side for project membership, visibility, and submission rules. |
| SSO and login flows | A | WorkOS AuthKit preview sign-in is verified working in the browser; local redirects are restored for dev, and production-only preview-admin guardrails are enforced server-side. |
| Vendor emailed-link login | B | The app can flow through the email-based AuthKit path, but the separate vendor-specific project-scoped emailed-link flow still needs the final app-level wiring and validation. |
| Preview admin membership guard | A | The preview-only admin sync guard is enforced in Convex and tested so it cannot run in production. |
| Server-side access checks | A | Company and project access checks are implemented and validated by Convex tests. |
| Consultant workspace catalogue | A | The consultant directory is routed through a single canonical component so / and /workspaces share the same lifecycle UI, while archived/test workspaces are clearly labelled. |
| TEST-badged preview data | A | Test workspaces are clearly labelled with a TEST badge wherever they appear in the consultant UI and in seeded preview data. |
| Screen map and route governance | A | Every route is accounted for in the project brief and the app uses the canonical screen implementation instead of legacy duplicate layouts. |
| Real data persistence in Convex | A | Core app data is persisted and queried in Convex with automated access-isolation coverage. |

## Screen map

Shared app UI rules for workspace screens:
- Every workspace page uses the same shell: common workspace header, matching tab strip, and a signed-in status panel.
- The role-based left navigation menu is always present on workspace screens for every role; on narrow screens it collapses behind a Menu button and opens as a drawer.
- Workspace headers include a Projects shortcut for roles that can access projects.
- Breadcrumbs are required on workspace pages, with All workspaces for consultant flows and a back-link to the vendor list before vendor contact records.
- Vendor breadcrumbs and links must only point to routes vendors can open (My workspaces, My projects, then project-level scoring pages).
- Role-based menus follow the server-authorized model: consultant gets the full workspace set, company admin gets Overview/People/Departments/Vendors, company scorers stay on Overview for now, and vendor contacts only see Vendor home.
- Card labels and detail values use a smaller default type scale, truncate long content with ellipses, and keep full text on hover/focus; longer emails and IDs may wrap instead of overflowing.
- Requirement and scoring lists expose Expand all/Collapse all controls on long per-row editors.
- Priority display uses explicit labels (P9 Critical, P3 High, P1 Low, P0 Out of scope) and score entry links are labelled Score requirements.
- Activity log entries show a concise summary line first, with expandable details and changed-fields breakdown where applicable.
- Activity log labels prefer human names (workspace/project/actor) and only fall back to legacy technical identifiers when a name is unavailable.

The app uses a single canonical consultant home route for the workspace directory and a dedicated activity log route. The route-to-component map below is the source of truth for the consultant and company screens during Phase 3 planning.

| Route | Component / page | Notes |
| --- | --- | --- |
| / | `src/app/page.tsx` -> `AuthGate` -> `ConsultantWorkspaceDirectoryPage` | Canonical consultant home; same implementation as /workspaces |
| /login | App login flow | WorkOS AuthKit login entry page |
| /workspaces | `src/app/workspaces/page.tsx` -> `AuthGate` -> `ConsultantWorkspaceDirectoryPage` | Consultant workspace directory and lifecycle controls |
| /workspaces/activity | `src/app/workspaces/activity/page.tsx` -> `AuthGate` -> `ConsultantActivityLogPage` | Server-filtered activity log for consultants |
| /workspaces/import | `src/app/workspaces/import/page.tsx` -> `AuthGate` -> `ConsultantWorkspaceImportPage` | Bulk import entry for consultant-managed workspaces |
| /workspaces/[companyId] | `src/app/workspaces/[companyId]/page.tsx` -> `AuthGate` -> `ConsultantWorkspaceOverviewPage` | Company/workspace landing page with direct project list on the dashboard (consultants/company admins: all workspace projects; scorers/vendors: assigned projects only) |
| /workspaces/[companyId]/projects | `src/app/workspaces/[companyId]/projects/page.tsx` -> `AuthGate` -> `ConsultantWorkspaceProjectsPage` | Real workspace project catalogue: project list, New project form, and access-controlled project creation for the active company |
| /workspaces/[companyId]/projects/[projectId] | `src/app/workspaces/[companyId]/projects/[projectId]/page.tsx` -> `AuthGate` -> `ConsultantWorkspaceProjectDetailPage` | Real project detail screen with assignment controls (individual scorers only), project edit controls (name, description, vendor/scorer deadlines, archive/restore), dedicated scoring settings panel (default OFF scorer peer-visibility toggle with activity logging), consultant/company-admin vendor-response review (status/progress, answer review, post-deadline amendment with reason/history, optional reopen date, and all scorer overall views with scorer name + department snapshot + last updated), Phase 6a requirement comparison grid for consultants/company admins only (scorer-average and vendor-self switch, sticky comparison table, cell drill-down details, type/priority/withdrawn filters, and weighted totals with best-vendor highlight), department-grouped scorer progress, and company-scorer scoring workboard/grid with completion-gated vendor side-by-side answers plus autosaved scorer overall views (peer views shown only after own completion when peer visibility is enabled) |
| /workspaces/[companyId]/projects/[projectId]/dashboard | `src/app/workspaces/[companyId]/projects/[projectId]/dashboard/page.tsx` -> `AuthGate` -> `ProjectDashboardPage` (`src/components/project-dashboard-page.tsx`) | Phase 6b project dashboard, consultants and company admins only (server-enforced via `api.dashboard.getProjectDashboard`): scorers' scores / vendor self-scores switch, leading vendor (Provisional until all scorers complete all vendors; ties shown), vendor totals table (Requirements, NFRs, combined, Must/Should/Could, coverage, OPEN/SUBMITTED/CLOSED status), Requirements/NFR bar chart, what needs action, unscored requirements per vendor, scorer progress by current department. Opened from the "Open dashboard" button on the project page |
| /workspaces/[companyId]/projects/[projectId]/report | `src/app/workspaces/[companyId]/projects/[projectId]/report/page.tsx` -> `AuthGate` -> `ProjectReportPage` (`src/components/project-report-page.tsx`) | Sign-off report, consultants and company admins only (server-enforced via `api.report.getProjectReport`, whose summary reuses `buildProjectDashboard` so figures always match the dashboard). Printable document (Save as PDF via the browser) plus Download Excel (`src/lib/projectReportExport.ts`: Summary, Comparison, Scorer scores, Overall views, Amendments tabs). Opened from the dashboard |
| /workspaces/[companyId]/projects/[projectId]/answer-requirements | `src/app/workspaces/[companyId]/projects/[projectId]/answer-requirements/page.tsx` -> `AuthGate` -> `VendorProjectAnswerRequirementsPage` | Vendor-only requirement answering surface with autosave, submit confirmation, deadline lock, and amendment visibility |
| /workspaces/[companyId]/people | `src/app/workspaces/[companyId]/people/page.tsx` -> `AuthGate` -> `ConsultantWorkspacePeoplePage` | People and role management with required department assignment for company admins/scorers, invite-time department selection, and editable names and departments logged to activity |
| /workspaces/[companyId]/departments | `src/app/workspaces/[companyId]/departments/page.tsx` -> `AuthGate` -> `ConsultantWorkspaceDepartmentsPage` | Managed department list (create, rename, deactivate) for workspace people |
| /workspaces/[companyId]/vendors | `src/app/workspaces/[companyId]/vendors/page.tsx` -> `AuthGate` -> `ConsultantWorkspaceVendorsPage` | Workspace-level vendor management and vendor-home redirect for vendor contacts |
| /workspaces/[companyId]/vendors/[vendorId]/contacts | `src/app/workspaces/[companyId]/vendors/[vendorId]/contacts/page.tsx` -> `AuthGate` -> `ConsultantWorkspaceVendorContactsPage` | Vendor contact invitations, editable names logged to activity, status, and reactivation |
| /workspaces/[companyId]/requirements | `src/app/workspaces/[companyId]/requirements/page.tsx` -> `AuthGate` -> `ConsultantWorkspaceRequirementsPage` | Workspace requirements summary by project (active/withdrawn/out-of-scope counts) with links to project detail pages |
| /workspaces/[companyId]/scoring | `src/app/workspaces/[companyId]/scoring/page.tsx` -> `AuthGate` -> `ConsultantWorkspaceScoringPage` | Workspace scoring summary by project (vendor submissions and scorer completion pairs) with links to project detail pages |

Note (Nov 2026): the old `/projects/...` routes, `middleware.ts` (duplicate of `proxy.ts`), and the unused legacy helpers (`src/lib/scoring.ts`, `deadlines.ts`, `projectDraft.ts`, `projectPeople.ts`, `projectScoring.ts`) were removed. Old `/projects` addresses now return "page not found". The only scoring maths is `convex/scoreTotals.ts`.

### Phase 6b status and handover (built with Claude, Nov 2026)
- ONE scoring calculation: `convex/scoreTotals.ts` (pure functions, hand-worked tests in `convex/scoreTotals.test.ts`). Used by `api.dashboard.getProjectDashboard` AND `api.scores.getProjectRequirementComparison`; the project page's comparison totals read the server's `totalsByVendor`. Never add another copy of the totals maths.
- Official total = sum of priority x the scorers' VERDICT per requirement: average the scorers' 0/1 scores, then 0.5 or more = Met (1), under 0.5 = Not Met (0). A 50/50 split counts as Met (decided by the product owner, Nov 2026). Examples: 1 of 2 Met -> Met; 4 of 8 -> Met; 3 of 8 -> Not Met. Vendor self-scores shown alongside for comparison only. Out of scope (0) and withdrawn are excluded; nothing is ever subtracted. Totals rounded to 2 decimal places.
- Leader: highest combined total among vendors with any score; ties report all tied vendors; "Provisional" until every assigned scorer has completed every vendor; hidden when migrations are pending or records conflict.
- Dashboard access: consultants and company admins of the workspace only (scorers and vendors rejected on the server).
- Done: 6b(a) totals query, 6b(b) vendor status / unscored / scorer progress, 6b(c) dashboard page.
- Sign-off report done (Excel + PDF). Next: final security and launch checks. Spreadsheet import hardened: `xlsx` upgraded from 0.18.5 (CVE-2023-30533, CVE-2024-22363) to SheetJS 0.20.3 from cdn.sheetjs.com (the npm registry copy is no longer updated). Import limits live in `convex/importLimits.ts`: .csv/.xlsx only, 5 MB max, real .xlsx check, 1,000 rows max, Requirement ID ≤ 40 characters, text ≤ 4,000 characters. The server re-checks rows and lengths in `previewRequirementImport` and `applyRequirementImport`.

### Client branding (Nov 2026)
- Per workspace (client company): logo (PNG/JPEG/WebP, max 1 MB; SVG refused) and display name, stored on `companies.brandLogoStorageId` / `companies.brandName`.
- Set ONLY by VS Consultants (`convex/branding.ts`, server-enforced; Activity log entry `update_workspace_branding`). UI: "Client branding" panel on the workspace Overview page (`src/components/workspace-branding-panel.tsx`), consultants only.
- Shown to everyone in that workspace in the page header (via `getCurrentUserAccess().branding`), and on sign-off reports (logo + name on PDF; name on Excel Summary).

### Live (production) setup — went live 24 Nov 2026
- Live address: https://vs.maxwellknight.co.uk (Vercel Production, branch `main`). Preview stays at vspreview.maxwellknight.co.uk with its own Preview env vars and WorkOS Staging.
- Convex Production deployment: little-egret-984 (EU region), URL https://little-egret-984.eu-west-1.convex.cloud. Env vars: APP_ENVIRONMENT=production, WORKOS_CLIENT_ID, WORKOS_API_KEY, CONVEX_CONSULTANT_GRANT_SECRET (values in password manager only).
- Vercel Production env vars: WORKOS_CLIENT_ID, WORKOS_API_KEY, WORKOS_COOKIE_PASSWORD, WORKOS_AUTHKIT_DOMAIN, NEXT_PUBLIC_WORKOS_REDIRECT_URI=https://vs.maxwellknight.co.uk/auth/callback, NEXT_PUBLIC_CONVEX_URL (Production Convex URL above).
- WorkOS Production: redirect https://vs.maxwellknight.co.uk/auth/callback (default), sign-out redirect and homepage https://vs.maxwellknight.co.uk.
- Releasing: the Vercel build does NOT deploy Convex. To release: merge into `main`, run `npx convex deploy` (confirm little-egret-984) BEFORE pushing `main`, so the database functions are ready before the website calls them.
- Automatic checks (Dec 2026): `.github/workflows/checks.yml` runs `next typegen`, both type-checks and `vitest run` on every push. Push `consultant-admin` first and wait for the green tick on GitHub before moving `main` forward; the `main` branch rule only accepts commits that passed "Type-check and tests".
- First production Consultant (Frazer) granted 24 Nov 2026.
- Live end-to-end test passed 28 Nov 2026 (workspace, invites, import, vendor answers, scoring, dashboard, report, sign-out).
- Consultant in People (28 Nov 2026): Consultants are NOT added as company or project members when they create a workspace or project (they already have access to everything). The workspace People list shows the creating Consultant as a read-only entry: their Consultant name, role "Consultant", department "Consultancy" (a label only, not a real department). Older auto-added "Admin" rows for Consultants are shown the same way and hidden from project member lists.
- Company admins can manage every project in their own company (add scorers/vendors, project views, deadlines), whether or not they are a member of that project.
- Shared project access (Dec 2026): all per-project permission checks (scoring, dashboard/report, scorer screens, requirements, deadlines, project views, adding scorers/vendors, project page, member list) use `convex/projectAccess.ts`, tested in `convex/projectAccess.test.ts`. The project list keeps its own department-aware rule.
- Database indexes (Dec 2026): 90 of 103 whole-table lookups now use indexes, with results in the same order as before (two lists sort oldest-first explicitly). Added `workspaceInvites.by_email` for the sign-in invitation check. Left as table scans on purpose: two 'first match by name/email' lookups, and rare preview/test-data and workspace-deletion tools. New queries must use `.withIndex()`.
- Invitations without an email service (Dec 2026): pending invitations have "Copy invitation" and "Open in email" buttons (wording in `src/lib/invitationMessage.ts`, agreed with Frazer for scorers/admins and vendors). Automatic email (MailerSend, EU-hosted) is deferred.
- My to-do (Dec 2026): `convex/todo.ts` works out each person's to-do list live from existing data (nothing stored): vendors (answer/submit), scorers (score each vendor), admins/Consultants (setup gaps, vendors not submitted, scorers still scoring, invitations not accepted, report ready). Shown at the top of the workspace Overview, as a count on the Overview tab, and as a count per workspace on the Consultant's workspaces list. It reuses `buildProjectDashboard`, `buildScorerWorkboardRows` and `buildVendorProgress`, so numbers always match the screens. Queries return deadline dates; the browser turns them into words. Watch: the Consultant's per-workspace counts recompute every workspace, so revisit (for example, cache) once there are many active projects.
- Sign-out returns to the live home page, which immediately shows the sign-in page. This is expected.

## Deployment to-do
- Production Convex deployment: set APP_ENVIRONMENT=production (this locks all test/seed/repair tools) and set CONVEX_CONSULTANT_GRANT_SECRET to a random value of at least 32 characters (generate with: node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"; keep it in a password manager).
- First production Consultant: sign in once on the live site, copy your user ID (starts with user_) from WorkOS Production > Users, then in the Convex dashboard (Production deployment > Functions) run admin:grantConsultantRole with {"secret":"<GRANT_SECRET>","userId":"<REAL_WORKOS_USER_ID>","email":"<EMAIL>","displayName":"<NAME>"}. Remove a Consultant with admin:revokeConsultantRole {"secret":"<GRANT_SECRET>","userId":"<REAL_WORKOS_USER_ID>"}.
- After deploying to Vercel, add https://<vercel-address>/auth/callback to WorkOS Staging Redirects.
- Later, add the live address to WorkOS Production Redirects.
- At launch, set the WorkOS Production Sign-out Redirect to the live app home URL.
- The custom domain vspreview.maxwellknight.co.uk is temporarily pointed at the consultant-admin branch. When consultant-admin is merged into preview, point the domain back at the preview branch in Vercel (Settings > Domains).

## Code layout (step 9 tidy-up)
- Screens no longer call the server with type checks switched off: use `api.module.fn`, never `(api as any)`; pass IDs as `Id<"table">`.
- src/components/workspace-ui.tsx: shared building blocks (CollapsibleSection, StatusPill, labels, formatting).
- src/components/workspace-shell.tsx: the page frame (side menu, fixed top bar with tabs, breadcrumbs).
- src/components/project-panels.tsx: project-page panels (edit, scoring settings, vendor responses, scorer scoring, agreed verdicts).
- src/components/person-editors.tsx: Edit name / Change email.
- consultant-workspace-pages.tsx keeps the pages themselves and re-exports the moved pieces, so existing imports still work. Split further a little at a time, never as one big rewrite.

## Later options (agreed, not yet scheduled)
- Automatic emails through MailerSend (EU-hosted), sending from the subdomain mail.maxwellknight.co.uk: invitations, "added to a project", deadline reminders, "answers ready to score". Today: in-app My to-do plus Copy invitation / Open in email.
- Sign-in file update: rename middleware.ts to proxy.ts (Next.js 16), as its own tested step. Never as part of other work.
- WorkOS custom domain for sign-in emails and pages (about $99 a month).
- Go-to-market list: Vercel Pro, GDPR / ICO registration, an EU representative.

## Technology
- Next.js, Convex, GitHub and Vercel (I have used these before).

## Consultant workspace model and security

### Persona: Vendor Selection (VS) Consultant
A platform-level super-admin who onboards client companies and has full admin over every workspace.

Definition: A workspace belongs to exactly one company, and each company has exactly one workspace (so in the database, workspace and company are the same record, matching one WorkOS organisation). There can be many workspaces. A workspace holds everything that company needs to run vendor selections: its people (admins and individual scorers with required departments), its vendors, and one or more projects. Each project has its own requirements, NFRs, priorities, scoring, deadlines and dashboard. People and vendors belong to the workspace and are assigned to projects.

Access:
- VS Consultants: full access to every workspace.
- Company people: their own workspace only, according to their role.
- Vendors: only the projects they are invited to, and only their own requirement view and scores (never priorities, company scores, scorer views or other vendors).
- No company can ever see another company's workspace.
- Server access checks must match the signed-in user by user ID or email, never by display name alone. Legacy users who depended only on a name match must have their membership linked to their actual sign-in identity.

The VS Consultant can:
- Create, archive and delete workspaces (archive = hidden/read-only and restorable; delete = permanent, only after archiving, confirmed by typing the workspace name)
- Manage workspaces: add and manage companies, company admins, company people and vendors
- See the full catalogue of workspaces and help each company manage its projects, people, requirements, vendors and scoring
- Bulk import data, either as a whole workspace or separately into an existing company (e.g. just Requirements, People or Vendors):
  - downloadable Excel template, one tab per data type
  - dry run showing what will be added, changed or rejected before anything is saved
  - match records by ID so re-imports update rather than duplicate
  - test data clearly labelled as test
- Manage dashboards, reporting and data for each workspace

Security rules:
- The Consultant role can only be granted on the server, never through sign-up or any company-facing screen.
- A proper server-only role grant is required; the previous preview admin helper is replaced by a dedicated one-off Convex internal function or CLI command run by the developer, never a UI action.
- Every Consultant action is recorded in an activity log (who, what, when, which workspace), not just lifecycle actions.
- Company users must never be able to see or use Consultant features, enforced on the server.
- Automated tests must prove both of these.
- All test data must be clearly labelled as test data in the import and seed commands.

### Phase 1 implementation requirements
Phase 1 is approved with the following changes:
1. Add a safe, server-only way to grant the VS Consultant role, using a one-off Convex internal function or CLI command run by me, never a screen. This replaces the previous preview-admin helper and removes it.
2. Add a preview/development-only command to load realistic test data (several workspaces, people, vendors, projects), with an automated test proving it cannot run in Production. All test data must be labelled as test.
3. Add workspace-level vendor management in Phase 3, including creating and managing vendors at the workspace level, with assignment to projects later.
4. Every phase must record every Consultant action in the activity log (who, what, when, which workspace), not only workspace lifecycle actions.
5. Phases 4 and 5 must reuse the existing project, requirement, import and scoring code and tests. Do not rebuild them. Reused items are the current project model, requirement import flow, scoring validation and persistence, and related tests. New items are the consultant workspace catalogue, server-only consultant role grant, workspace-level vendor management, activity logging, and workspace/project reporting exports.
6. Add a phase before final hardening for Consultant reporting and data management: dashboards per workspace and project, plus export features for Excel/PDF sign-off results.

### Phase plan (approved with changes)
1. Phase 1 — Consultant role grant and preview-only data seed
2. Phase 2 — Workspace lifecycle and admin controls
3. Phase 3 — Workspace-level people and vendor management
4. Phase 4 — Projects, requirements, priorities and dashboard data
5. Phase 5 — Vendor and scorer workflows with strict data separation
6. Phase 6 — Bulk import and dry-run validation
7. Phase 7 — Consultant reporting and data management exports
8. Phase 8 — Final hardening and release prep

Phase 6 reporting rule:
- Dashboard and score reporting must use the department recorded on each scorer score entry (snapshot at score time), not the scorer's current department.

Phase 6b vendor-answer rule (implementation awaiting deployment and data review):
- Each project has one answer per vendor organisation and requirement. The answer stores the organisation and is shared with its active contact; edits record who changed what and when.
- A vendor organisation has one active contact. A second contact cannot be invited until the active contact is deactivated; contact changes are logged.
- Replacement contacts continue the organisation's existing answers.
- After contact links are repaired, a separate development/preview-only backfill assigns organisations to existing answers. Unmatched answers and duplicate answers for the same organisation and requirement are reported for review, never guessed or included in totals.
- Old answer records alone cannot prove their original organisation. Review the contact and answer evidence before confirming a repair or backfill; backfilling from a repaired link does not establish historical truth.
- Before backfill, show a clear migration-required message rather than assigning old answers using current contact links. Dashboard and comparison totals must never double-count or identify a winner from incomplete or conflicting data.
- Company scorer scores, completions, views, deadlines and answer amendments also store organisation snapshots. A separate development/preview-only history backfill reports unmatched and conflicting records; conflicting records remain excluded until reviewed.
- Snapshot fields remain optional for existing data. Tightening them requires a later schema step only after the data is migrated and reviewed successfully.
- The legacy workspace-bundle import must reject bundles containing scores until score import can identify the organisation and actual project requirement safely.

### Phase 1 status update
- Consultant access and preview-only workspace visibility are in place and enforced on the server.
- The consultant home, workspace directory and activity-log route are all wired to Convex-backed access queries.
- Test-workspace records are clearly labelled in the UI with a TEST badge wherever they appear in the consultant directory.
- The signed-in email and server-provided role remain visible in the preview environment only, without exposing assumptions in production.
- Remaining work is the next phase: workspace lifecycle and admin controls.

### How to grant the first VS Consultant
The first Consultant must be granted by a developer-run server-only action, not by a user-facing screen.

Exact approach to follow in Phase 1:
- add an internal Convex mutation or script that can only run outside Production, or can be restricted to a trusted local/dev environment, and accepts my personal email or WorkOS user ID
- validate the caller is a trusted admin environment (server-side only)
- grant the Consultant role on the server and create the corresponding workspace access records
- keep the action out of any company-facing route or sign-up flow
- log the role grant in the activity log with user, action, timestamp, and workspace context

This is the approved replacement for the previous preview admin helper and must remove the prior ensurePreviewAdminMembership flow entirely.

### Test data and production guard
The preview/development seed command must:
- create realistic test workspaces, people, vendors and projects
- label every created record as test data
- be disabled in Production with an automated test proving it cannot run there
- be clearly isolated from production records and excluded from any production metrics or exports until explicitly promoted

## Ease of use (step 6)
- New look: light theme (page bg slate-100, white cards, sky-700 accent, Geist font, 16px base).
- Confirmation boxes: in-app `useConfirmDialog()` (src/components/confirm-dialog.tsx), never window.confirm. Escape or clicking outside cancels.
- Error messages: always `friendlyErrorMessage(error, "fallback")` (src/lib/errorMessage.ts), never the raw server text.
- Departments can't be deactivated while people are in them; the page says so before asking the server.
- Getting started: a five-step list on the workspace Overview for Consultants and company admins (`todo.getWorkspaceSetup`), ticked off live; it disappears when all five are done.
- Empty screens use `EmptyState` (src/components/empty-state.tsx): what the space is for, and what to do next.
- Foldable sections (`CollapsibleSection`) show a ▸ arrow that turns to ▾ when open; every dashboard section folds (summary and Leading vendor start open).
- The workspace tabs (Overview, Projects, People...) sit inside the sticky top bar so they never scroll away.
- Leading vendor shows "score / range (percent)", e.g. 184 / 230 (80%).
- Cancelled and expired invitations fold into "Past invitations" on the People page.
- Vendors' "Review and submit" sits at the top of their requirements, like the scorers' Mark complete.
- Folded requirements keep their Not met / (Partly met) / Met buttons visible, for scorers and vendors; choosing Partly met without a comment opens the requirement.
- Assigned members (project page) is shown to Consultants and company admins only.
- Light / Dark / Auto switch in the top bar (src/components/theme-toggle.tsx), remembered per browser (localStorage "vs-theme"); Auto follows the device. Dark mode swaps the colour palette in src/app/globals.css (html.dark), so screens keep using the normal light classes: no "dark:" classes needed. The sign-off report (.force-light) and printing always stay light. A tiny script in src/app/layout.tsx sets the mode before the page is drawn.

## How to work with me
- I am not a coder. Explain things in plain English and give me exact commands one at a time.
- Build in small phases. After each phase, tell me how to test it and wait for my go-ahead.
