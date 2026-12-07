# Plan 5 — Screens (React client) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The working web app on top of plan 1's API: login and password change, staff dashboard, students (search, profile, history, create/edit), visits (new, edit, close, void, list), staff accounts, and the student's own phone-first view. It looks like the approved mockups.

**Architecture:** New `client/` workspace: React + Vite + TypeScript + Tailwind, React Router for pages, TanStack Query for server data. One `api.ts` wraps `fetch` (cookies, the API's error shape). Auth state comes from `GET /api/auth/me`; route guards send staff, students and must-change-password users to the right place. Vite proxies `/api` to the Express server in dev. Two server additions: an in-memory dev mode (seeded, no Atlas needed) and `GET /api/dashboard` for the dashboard numbers and charts. Charts are plain SVG/CSS as in the mockups (no chart library).

**Tech Stack:** React 19, Vite, TypeScript (strict), Tailwind CSS 4, React Router, `@tanstack/react-query`; tests: Vitest + `@testing-library/react` + `jsdom` (client), Vitest + supertest (server).

**Spec:** `docs/superpowers/specs/2026-12-07-clinic-management-system-design.md`
**Design source (approved):** `design/mockups/staff-dashboard.html`, `design/mockups/screens.html`. Copy their tokens, spacing and components; when a screen and this plan disagree on layout, the mockup wins.

**Depends on:** plan 1 (built). Plans 2 (inventory) and 3 (emails, exports, reports, demo mode) are **not** built yet. This plan leaves clearly marked slots for them and must not fake their data.

## Global Constraints

- Everything in plan 1's Global Constraints still applies (roles, Manila time, error shape, categories/outcomes, fake data only).
- Design tokens (from the mockups, as CSS variables in `client/src/index.css` and mapped into Tailwind's theme): `--bg #F2EEE9`, `--card #FFFFFF`, `--card-soft #E8E2DB`, `--ink #221B1B`, `--muted #716767`, `--line #DDD5CD`, `--maroon #6E3033`, `--maroon-deep #4A1D20`, `--maroon-ink #F6EDE6`, `--cream #FAF6EE`, `--alert #B42318`, `--alert-bg #FDECEA`, `--ok #35502B`, `--ok-bg #E9EFE6`. Card radius 28px, pill buttons, font Open Sans.
- Red (`--alert`) only for real alerts: allergies, validation errors, stock alerts. Visit-count changes use neutral chips (more visits is not "bad").
- **Allergies are always visible** wherever a student is shown in a clinical context (profile, visit form, open-visit list).
- Students never see the staff header, navigation or any staff route; staff never see `/me`.
- Labels and complaint/outcome names come from one map: `client/src/lib/labels.ts` (`headache → "Headache"`, `sent_home → "Sent home"`, etc.).
- All times shown in `Asia/Manila` using `Intl.DateTimeFormat('en-PH', { timeZone: 'Asia/Manila', ... })`.
- Accessible basics: every input has a label, buttons are `<button>`, focus outline visible (`outline: 2px solid var(--maroon)`), keyboard can reach everything, color is never the only signal (chips carry text).
- No placeholder data in production code: the "Medicine given" picker and guardian-email status are **not rendered** until plans 2/3 add their API fields.

## Review Focus

1. **Session expires or account is deactivated mid-use** (any request returns 401) → the app returns to the login page with "Please log in again", and doesn't loop or show a blank screen. Tested in Task 3.
2. **Must-change-password user deep-links to `/students/123`** → is sent to `/change-password` first, and to their original page after changing. Tested in Task 3.
3. **Double-clicking Save on the visit form** → one visit is created (button disabled while saving). Tested in Task 7.
4. **API validation error on a form (400 with `details`)** → the message shows next to the matching field (`details[].path`), and what the user typed is kept. Tested in Task 6 and Task 7.
5. **Student with a very long name / many allergies, or an empty history** → layout holds (wraps, no overflow) and empty states say something useful ("No visits yet"). Checked in Task 6 and Task 10 manual steps.

---

## File Structure

```
package.json                         workspaces: ["server", "client"]; scripts dev, dev:memory, test
server/src/dev/memory.ts             in-memory replica set + seed + start API (dev only)
server/src/dashboard/routes.ts       GET /api/dashboard
server/src/lib/manilaTime.ts         + startOfManilaWeek
server/test/dashboard.test.ts
client/
  package.json  vite.config.ts  tsconfig.json  index.html
  src/
    main.tsx  App.tsx (routes)  index.css (tokens + Tailwind)
    lib/api.ts         fetch wrapper, ApiError
    lib/labels.ts      category/outcome/title labels
    lib/time.ts        formatTime, formatDate, formatDateTime (Manila)
    auth/AuthProvider.tsx  auth/guards.tsx
    components/        AppShell, Card, Chip, Button, Field, PillGroup, AllergyBox, Modal, EmptyState
    pages/Login.tsx  ChangePassword.tsx
    pages/staff/Dashboard.tsx  Students.tsx  StudentProfile.tsx  StudentForm.tsx  VisitForm.tsx  Visits.tsx  Staff.tsx
    pages/student/MyRecords.tsx
  test/  setup.ts  *.test.tsx
```

---

### Task 1: In-memory dev mode

**Files:**
- Create: `server/src/dev/memory.ts`
- Modify: `server/package.json` (script `dev:memory`), root `package.json` (workspaces add `client`; scripts `dev:memory` → `npm run dev:memory -w server`)

**Interfaces:**
- Consumes: plan 1 `seed`, `connectDb`, `createApp`.
- Produces: `npm run dev:memory` starts a `MongoMemoryReplSet`, seeds with password `ClinicDemo123!`, listens on `PORT` (default 3000) with `NODE_ENV=development` and a generated `JWT_SECRET` if none is set, and prints the demo logins (`demo.staff@pwc-clinic.test`, student `2024-00001`). Data is lost when it stops (stated in the printout). Run with plain `tsx`, not `tsx watch`: a restart would wipe and re-seed the data.

- [ ] **Step 1:** Implement `memory.ts` (set `process.env.JWT_SECRET` before dynamically importing `config.js`).
- [ ] **Step 2:** Run `npm run dev:memory` in the background; `curl.exe -s localhost:3000/api/health` → `{"ok":true}`; log in as demo staff with `curl.exe` → 200. Stop it.
- [ ] **Step 3:** Commit `chore: in-memory dev mode with seeded demo data`.

---

### Task 2: Dashboard endpoint

**Files:**
- Create: `server/src/dashboard/routes.ts`
- Modify: `server/src/lib/manilaTime.ts` (+ `startOfManilaWeek`), `server/src/app.ts` (mount at `/api/dashboard` behind `requireAuth, requireStaff`)
- Test: `server/test/dashboard.test.ts`, extend `server/test/manilaTime.test.ts`

**Interfaces:**
- Produces:
  - `startOfManilaWeek(d: Date): Date` — Monday 00:00 Manila.
  - `GET /api/dashboard?range=today|week|month` (default `today`) →
    ```ts
    {
      range: 'today'|'week'|'month',
      kpis: { visits: number, visitsPrev: number, sentHome: number, referred: number, avgMinutes: number | null },
      openVisits: { _id, timeIn, complaintCategory, student: { _id, studentNumber, firstName, lastName, program, yearLevel, allergies } }[],
      topComplaint: { category: ComplaintCategory, count: number } | null,
      monthly: { year: number, visits: number[12], lastYear: number[12], sentHome: number[12] },
      heatmap: { counts: number[5][5] },   // rows: 07:30–9, 9–11, 11–1, 1–3, 3–5 · cols: Mon–Fri · current Manila month
      topComplaints: { category: ComplaintCategory | 'others', count: number }[]  // current month, top 5 + 'others'
    }
    ```
  - Period rules (Manila): `today` = today vs the same weekday last week; `week` = Monday→now vs the same span last week; `month` = 1st→now vs the same span last month. `avgMinutes` = mean of `timeOut − timeIn` over closed visits in the period, rounded; `null` if none. **Voided visits never count anywhere.** Visits outside 07:30–17:00 or on weekends are left out of the heatmap only.
  - Implement with Mongo aggregation (`$match` on `timeIn` ranges + `$group`), shifting dates by +8h for month/day/hour buckets.

- [ ] **Step 1: Write the failing tests** (`vi.useFakeTimers({ toFake: ['Date'] })`, now = `2026-12-07T03:00:00Z`, Monday 11:00 Manila; insert visits directly):
  - `startOfManilaWeek of Sunday 23:00 Manila is the previous Monday`
  - `today kpis count today's non-voided visits and compare with last Monday`
  - `sentHome, referred and avgMinutes come from closed visits in range; avgMinutes null when none closed`
  - `openVisits lists open visits oldest first with student allergies`
  - `monthly has 12 numbers for this year and last year; voided excluded`
  - `heatmap puts a Tuesday 11:30 Manila visit in row 2 col 1`; `a Saturday visit is not in the heatmap`
  - `topComplaints groups beyond the top 5 into others`
  - `student gets 403`; `range=year → 400`
- [ ] **Step 2:** Run `npm test -w server -- dashboard` — expect FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run `npm test -w server` — expect PASS.
- [ ] **Step 5:** Commit `feat: dashboard stats endpoint`.

---

### Task 3: Client scaffold, API wrapper, auth and route guards

**Files:**
- Create: `client/` package (Vite React TS), `vite.config.ts` (proxy `/api` → `http://localhost:3000`; Vitest `environment: 'jsdom'`, `setupFiles: ['test/setup.ts']`), `src/index.css` (tokens + `@import "tailwindcss"` + `@theme` mapping), `src/main.tsx`, `src/App.tsx`, `src/lib/{api,labels,time}.ts`, `src/auth/{AuthProvider,guards}.tsx`, `src/pages/Login.tsx` (stub), `src/pages/ChangePassword.tsx` (stub)
- Test: `client/test/guards.test.tsx`, `client/test/api.test.ts`

**Interfaces:**
- Produces:
  - `class ApiError extends Error { status: number; code: string; details?: { path: string; message: string }[] }`
  - `api<T>(path: string, init?: { method?: string; body?: unknown }): Promise<T>` — `credentials: 'include'`, JSON in/out, 204 → `undefined`, non-2xx → throws `ApiError` from the error shape (falls back to `code: 'NETWORK'` when the body isn't JSON). On **401** from any path except `/api/auth/*/login` and `/api/auth/me`, calls the registered `onUnauthenticated()` handler.
  - `fieldErrors(err: unknown): Record<string, string>` — maps `ApiError.details` to `{ [path]: message }`.
  - `AuthProvider` + `useAuth(): { user: User | null, loading: boolean, loginStaff(email, password), loginStudent(studentNumber, password), logout(), refresh() }` — `user` from `GET /api/auth/me`; `onUnauthenticated` clears the user and navigates to `/login?expired=1`.
  - Guards (wrapping route elements): `<RequireStaff>`, `<RequireStudent>`, `<RequireGuest>`. Rules: no user → `/login?next=<path>`; `mustChangePassword` → `/change-password?next=<path>`; staff on a student route → `/`; student on a staff route → `/me`; logged-in user on `/login` → their home.
  - Routes: `/login`, `/change-password`, staff: `/` (dashboard), `/visits`, `/visits/new?student=<id>`, `/visits/:id/edit`, `/students`, `/students/new`, `/students/:id`, `/students/:id/edit`, `/staff`; student: `/me`. Unknown → home for the role.
  - `labels.ts`: `CATEGORY_LABEL: Record<ComplaintCategory, string>`, `OUTCOME_LABEL: Record<Outcome, string>`, plus the `ComplaintCategory`/`Outcome` unions (duplicated from the server constants; a comment points to `server/src/visits/constants.ts`).
  - `time.ts`: `formatTime(iso)`, `formatDate(iso)` (Today / Yesterday / "Dec 2"), `formatDateTime(iso)`, all Manila.

- [ ] **Step 1: Write the failing tests:**
  - `api throws ApiError with code and details from the error body`; `api returns undefined on 204`; `api calls onUnauthenticated on 401 from a data route but not from login`
  - `fieldErrors maps details paths to messages`
  - Guards (render `App` routes in a `MemoryRouter` with a stubbed `useAuth`): `no user on /students → /login?next=%2Fstudents`; `mustChangePassword user on /students/123 → /change-password?next=%2Fstudents%2F123`; `student on / → /me`; `staff on /me → /`; `logged-in staff on /login → /`
- [ ] **Step 2:** Run `npm test -w client` — expect FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run `npm test` (both workspaces) — expect PASS. `npm run dev:memory` + `npm run dev -w client` → `http://localhost:5173` redirects to `/login`.
- [ ] **Step 5:** Commit `feat(client): scaffold, api wrapper, auth and route guards`.

---

### Task 4: Login and change password

**Files:**
- Modify: `client/src/pages/Login.tsx`, `client/src/pages/ChangePassword.tsx`
- Create: `client/src/components/{Button,Field,Card}.tsx`
- Test: `client/test/login.test.tsx`

**Interfaces:**
- Login: one page, a two-option pill toggle **Staff | Student** (default Staff). Staff fields: Email, Password; Student fields: Student number, Password. Maroon seal + "PWC Clinic", tagline *"Innovation is our tradition."* under it. `?expired=1` shows "Your session ended. Please log in again." Errors: 401 → "Incorrect login details"; 429 → the API message. On success → `next` (if it's a same-origin path starting with `/`) or the role's home.
- Change password: Current password, New password (min 8), Confirm. Client checks confirm match and length before sending; API errors shown inline. On success → `refresh()` then `next` or home. Has a "Log out" link.
- `Field` props: `{ label: string, error?: string, hint?: string } & InputHTMLAttributes` — renders `<label>`, input, hint, error (`role="alert"`).

- [ ] **Step 1: Write the failing tests** (mock `fetch`): `staff login posts to /api/auth/staff/login and navigates to next`; `student toggle switches fields and posts student number`; `401 shows Incorrect login details and keeps the email typed`; `next=//evil.com is ignored`; `change password blocks mismatched confirm without calling the API`.
- [ ] **Step 2:** Run — expect FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run `npm test -w client` — PASS. Manual: log in as demo staff and demo student in the browser.
- [ ] **Step 5:** Commit `feat(client): login and change password`.

---

### Task 5: App shell and dashboard

**Files:**
- Create: `client/src/components/{AppShell,Chip,PillGroup,EmptyState,AllergyBox}.tsx`, `client/src/pages/staff/Dashboard.tsx`
- Test: `client/test/dashboard.test.tsx`

**Interfaces:**
- `AppShell` (all staff pages): header from the mockup: seal + "PWC Clinic" / "Philippine Women's College of Davao", pill nav **Dashboard · Visits (open count badge from `GET /api/visits?status=open` `total`, refetched every 60 s) · Students · More ▾ (Staff accounts)** (Inventory is added by plan 2), current user avatar with menu (name + title, Change password, Log out). The left rail is left out until plan 2 has notifications.
- Dashboard (`GET /api/dashboard?range=`, refetch every 60 s):
  - Title row with "● N in clinic now"; segmented **Today | This week | This month**; date label; buttons **Export** (rendered disabled, `title="Coming with exports"`, plan 3) and **＋ New visit** (→ `/visits/new`).
  - KPI cards: **Visits** (dark card; chip `↑/↓ n vs <last Monday | last week | last month>`), **Sent home · Referred**, **Avg time in clinic** (`—` when null), **Top complaint** (label + count; plan 2 replaces this card with Medicine alerts).
  - **In the clinic now** (dark card): open visits, oldest first: name, student number, program/year, complaint label, time in, **AllergyBox** chip when allergies exist, **Close visit** button opening a small modal (outcome pills + referral note when Referred) → `POST /api/visits/:id/close`; on success invalidate dashboard. Empty: "No one is in the clinic right now."
  - **Visits per month** bar chart (current month solid maroon, past months hatched, future months dashed outline; dashed average line; tooltip with visits, sent home, vs last year %), year toggle between `year` and `year − 1` using the `lastYear` array.
  - **Busiest times** heatmap (5 shades from `#EEE8E2` to `#4A1D20`, scaled to the max cell; cell has `title="N visits"`), **Top complaints** donut + legend.

- [ ] **Step 1: Write the failing tests** (mock the dashboard response): `renders KPI numbers and the vs-last-Monday chip for today`; `switching to This month refetches with range=month`; `open visit with allergies shows the allergy chip`; `Close visit with Referred requires a referral note before submitting`; `empty openVisits shows the empty message`; `avgMinutes null renders —`.
- [ ] **Step 2:** Run — FAIL. **Step 3:** Implement. **Step 4:** Run — PASS; manual check against `design/mockups/staff-dashboard.html` at 1440 px and 1024 px widths.
- [ ] **Step 5:** Commit `feat(client): app shell and dashboard`.

---

### Task 6: Students — search, profile, create/edit

**Files:**
- Create: `client/src/pages/staff/{Students,StudentProfile,StudentForm}.tsx`, `client/src/components/Modal.tsx`
- Test: `client/test/students.test.tsx`

**Interfaces:**
- **Students** (`/students`): search box (debounced 250 ms → `GET /api/students?q=`), results as rows (name, student number, program/year, allergy chip); **＋ Add student** button. Empty query shows "Recently updated".
- **Student profile** (`/students/:id`) as in `screens.html`: dark details card with **AllergyBox** on top (hidden when none), conditions, contact, guardian block, login status with **Reset password** (shows the temp password once in a Modal with a copy button) and **Deactivate/Activate login**; stats cards (visits this month, total, last visit) from `GET /api/students/:id/visits` counts; **Visit history** newest first with filter pills (All, Sent home, Referred), each row expandable: vitals, assessment, treatment, and **Edit history** from `GET /api/audit?entityType=visit&entityId=` (loaded on expand; lines like "Dec 2, 10:05 · Nurse Ramon Villanueva changed assessment: “Headache” → “Tension headache”"). Open visits also show **Close visit** (same modal as Task 5); open and closed visits show **Edit** and **Void**; voided visits are struck through with the reason and have no actions. **Void** opens a Modal asking for a reason (min 3 chars). Buttons **Edit profile** and **＋ New visit** (→ `/visits/new?student=:id`). The **Slip PDF** button is not rendered (plan 3).
- **StudentForm** (`/students/new`, `/students/:id/edit`): all plan 1 student fields; allergies and conditions as tag inputs (Enter adds a tag, × removes); guardian section. Create → shows the new account's temp password in a Modal, then goes to the profile. Edit sends only changed fields (PATCH).
- Server-side validation errors appear on the right fields via `fieldErrors` (`guardian.phone` → the guardian phone field).

- [ ] **Step 1: Write the failing tests:** `search debounces and lists results with allergy chip`; `profile shows allergy box first when allergies exist and hides it when none`; `expanding a visit loads and shows its edit history`; `void requires a reason of at least 3 characters`; `create student shows the temp password once`; `400 with guardian.phone detail shows the error under Guardian phone and keeps input`; `edit sends only changed fields`.
- [ ] **Step 2:** Run — FAIL. **Step 3:** Implement. **Step 4:** Run — PASS; manual: a student with 6 allergies and a 40-character name wraps cleanly; a student with no visits shows "No visits yet".
- [ ] **Step 5:** Commit `feat(client): students search, profile and forms`.

---

### Task 7: Visit form — new, edit, close

**Files:**
- Create: `client/src/pages/staff/VisitForm.tsx`
- Test: `client/test/visitForm.test.tsx`

**Interfaces:**
- `/visits/new?student=<id>`: if no `student`, step 1 is a student search (same search as Task 6) that sets it. Layout as `screens.html`: complaint category **PillGroup** (required), description (required), vitals (BP systolic/diastolic, temp °C step 0.1, pulse, resp. rate; client-side range check using the same ranges as plan 1, `VITAL_RANGES` copied into `labels.ts` with a pointer comment), assessment, other treatment, outcome **PillGroup** (optional; Referred reveals a required referral note), sticky student card on the right with **AllergyBox**, conditions, visits this month, last visit. Header hint: "Time in is stamped when you save."
- Save button: "Save as open visit" with no outcome, "Save and close visit" with one; **disabled while the request is in flight**. Success → the student's profile with the new visit expanded.
- `/visits/:id/edit`: same form prefilled, no student picker; sends PATCH with only changed fields; voided → shows "This visit was voided and can't be edited."
- The **Medicine given** section is not rendered (plan 2 adds it); the guardian-email note is not rendered (plan 3).

- [ ] **Step 1: Write the failing tests:** `save is disabled until category and description are filled`; `temperature 368 shows the range error and blocks save`; `Referred requires a referral note`; `button label changes with outcome`; `double click creates one visit` (two clicks, assert one POST); `400 details path vitals.pulse shows under Pulse`; `edit sends only changed fields`.
- [ ] **Step 2:** Run — FAIL. **Step 3:** Implement. **Step 4:** Run — PASS; manual: create, edit, close and void a visit end to end against `dev:memory`.
- [ ] **Step 5:** Commit `feat(client): visit form`.

---

### Task 8: Visits list

**Files:**
- Create: `client/src/pages/staff/Visits.tsx`
- Test: `client/test/visits.test.tsx`

**Interfaces:**
- `/visits`: tabs **Open (count) | All | Voided** → `GET /api/visits?status=&from=&to=&page=`; date-range inputs (Manila dates converted to UTC instants: from = start of day, to = end of day); table rows: time in, student (link to profile), complaint, outcome chip, handled by; open rows have **Close visit**. Pagination 50/page with "Showing 1–50 of N".

- [ ] **Step 1: Write the failing tests:** `Open tab requests status=open`; `date range sends Manila start/end of day as UTC ISO`; `pagination requests page 2`.
- [ ] **Step 2:** Run — FAIL. **Step 3:** Implement. **Step 4:** Run — PASS.
- [ ] **Step 5:** Commit `feat(client): visits list`.

---

### Task 9: Staff accounts

**Files:**
- Create: `client/src/pages/staff/Staff.tsx`
- Test: `client/test/staffPage.test.tsx`

**Interfaces:**
- `/staff` (More ▾ → Staff accounts): list (name with title, email, active chip); **＋ Add staff** Modal (name, title pills Doctor / Head Nurse / Nurse, email) → shows temp password once; per row **Deactivate/Activate** and **Reset password**. Your own row has no Deactivate button and says "(you)".

- [ ] **Step 1: Write the failing tests:** `own row has no deactivate button`; `add staff shows temp password once`; `409 duplicate email shows under Email`.
- [ ] **Step 2:** Run — FAIL. **Step 3:** Implement. **Step 4:** Run — PASS.
- [ ] **Step 5:** Commit `feat(client): staff accounts page`.

---

### Task 10: Student's own view

**Files:**
- Create: `client/src/pages/student/MyRecords.tsx`
- Test: `client/test/myRecords.test.tsx`

**Interfaces:**
- `/me` (no AppShell): phone-first single column, max-width 480 px centered on larger screens, as `screens.html`: small seal + **Log out**; "Hi, <first name>"; "Your clinic records. Only you and clinic staff can see these."; dark card with **AllergyBox** ("Allergy on file: …"), student number, program, guardian, "Something wrong? Tell the clinic staff."; **My visits** from `GET /api/me/visits`: date/time, status/outcome chip ("In clinic" for open), complaint label, assessment and treatment lines; voided struck through with "Entered by mistake. Not part of your record." No edit controls. The **Visit slip (PDF)** button is not rendered (plan 3). Empty: "You haven't visited the clinic yet."

- [ ] **Step 1: Write the failing tests:** `shows first name greeting and allergy`; `voided visit is struck through with the explanation`; `no visits shows the empty message`; `renders no staff navigation`.
- [ ] **Step 2:** Run — FAIL. **Step 3:** Implement. **Step 4:** Run `npm test` — PASS; manual at 375 px width (mobile preset): no horizontal scroll.
- [ ] **Step 5:** Commit `feat(client): student records view`.
