# Plan 1 — Backend Core Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A tested Express + MongoDB API for the PWC clinic: staff and student logins, staff account management, student profiles, visit records with per-student history, an audit trail on every change, and a seed script with realistic fake data.

**Architecture:** npm-workspaces monorepo; this plan builds only `server/`. Express app created by a `createApp()` factory so tests run it in-process with supertest against an in-memory MongoDB replica set (transactions need a replica set). Features live in folders (`auth/`, `staff/`, `students/`, `visits/`, `audit/`), each with its model, routes and tests. Every mutation writes its audit entry in the same transaction.

**Tech Stack:** Node ≥ 22, TypeScript (strict), Express 5, Mongoose, zod, bcrypt (`bcryptjs`), `jsonwebtoken`, `cookie-parser`, `express-rate-limit`; tests: Vitest, supertest, `mongodb-memory-server` (`MongoMemoryReplSet`).

**Spec:** `docs/superpowers/specs/2026-12-07-clinic-management-system-design.md`

**Later plans (not this one):** 2 inventory · 3 notifications, exports, reports, demo mode · 4 visual design · 5 React client · 6 Render deploy. This plan must leave room for them: the `Visit` model gets its `medicines` and `notification` fields in plans 2 and 3, and `User` gets `protected` in plan 3.

## Global Constraints

- Stack is MERN; TypeScript on the server, `strict: true`.
- Two roles only: `staff` (titles `Doctor` | `Head Nurse` | `Nurse`, all equal full access) and `student` (view-only, own data only).
- Staff log in with email + password; students log in with student number + password.
- Passwords hashed with bcrypt (cost 12 in prod, 4 in tests). Session = JWT in an httpOnly cookie named `token`, `sameSite: 'lax'`, `secure` in production, 8-hour expiry.
- Staff-created accounts (staff and students) get a temporary password and `mustChangePassword: true`.
- Every student-scoped read uses the student id from the session, never from the request.
- Visits are never hard-deleted; they are voided with a reason.
- Every create/update/void/close/deactivate of a user, student or visit writes an audit entry (actor, action, entity type + id, changed fields from→to, timestamp). Audit entries never contain `passwordHash`.
- All timestamps stored in UTC; "this month"/day boundaries computed in `Asia/Manila` (UTC+8, no DST).
- Error response shape everywhere: `{ "error": { "code": string, "message": string, "details"?: unknown } }`.
- Complaint categories (fixed): `headache`, `fever`, `stomach_ache`, `dysmenorrhea`, `injury_wound`, `dizziness`, `cough_colds`, `toothache`, `other`.
- Outcomes (fixed): `back_to_class`, `rested`, `sent_home`, `referred`. `referred` requires a non-empty `referralNote`.
- Fake data only. The seed wipes the database and must refuse to run unless `ALLOW_SEED=true`.

## Review Focus

1. **Student reads another student's data** by guessing ids (`GET /api/students/:id`, `/api/visits/:id`, `/api/students/:id/visits` as a student) → 403, never data. Tested in Task 5 and Task 6.
2. **A staff member deactivates their own account** (or the last active staff) → 409, so the clinic can't lock itself out. Tested in Task 4.
3. **Vitals typos** (temperature `368` instead of `36.8`, pulse `0`) → 400 with the field named, not stored. Tested in Task 6.
4. **Search input with regex characters** (`q=(`, `q=.*`) → treated literally, no 500 and no "match everything". Tested in Task 5.
5. **Deactivated account with a still-valid cookie** → next request is 401, not served. Tested in Task 2.

---

## File Structure

```
package.json                      workspaces: ["server"]
.gitignore                        node_modules, dist, .env
.env.example                      MONGODB_URI, JWT_SECRET, PORT, NODE_ENV, ALLOW_SEED, SEED_PASSWORD
server/
  package.json  tsconfig.json  vitest.config.ts
  src/
    index.ts                      starts server (connect DB, listen)
    app.ts                        createApp(): Express
    config.ts                     env parsing with zod
    db.ts                         connectDb(uri), withTransaction(fn)
    lib/errors.ts                 HttpError, notFound, errorHandler
    lib/validate.ts               parseBody / parseQuery (zod → 400)
    lib/manilaTime.ts             startOfManilaMonth(date), startOfManilaDay(date)
    auth/password.ts              hashPassword, verifyPassword
    auth/token.ts                 signToken, verifyToken
    auth/middleware.ts            requireAuth, requireStaff, requireStudent
    auth/routes.ts                /api/auth/*
    users/model.ts                User
    audit/model.ts                AuditLog
    audit/record.ts               recordAudit, computeChanges
    audit/routes.ts               /api/audit
    staff/routes.ts               /api/staff
    students/model.ts             Student
    students/routes.ts            /api/students, /api/me/profile
    visits/constants.ts           COMPLAINT_CATEGORIES, OUTCOMES
    visits/model.ts               Visit
    visits/routes.ts              /api/visits, /api/students/:id/visits, /api/me/visits
    seed/names.ts                 Filipino first/last names, programs
    seed/seed.ts                  seed(options) + CLI entry
  test/
    setup.ts                      MongoMemoryReplSet lifecycle, clear collections between tests
    helpers.ts                    createStaff, createStudentWithAccount, loginAs
    *.test.ts                     one per feature
```

---

### Task 1: Repo and server skeleton

**Files:**
- Create: `package.json`, `.gitignore`, `.env.example`, `server/package.json`, `server/tsconfig.json`, `server/vitest.config.ts`, `server/src/{index,app,config,db}.ts`, `server/src/lib/{errors,validate,manilaTime}.ts`, `server/test/setup.ts`
- Test: `server/test/app.test.ts`, `server/test/manilaTime.test.ts`

**Interfaces:**
- Produces:
  - `createApp(): express.Express` — JSON body (limit `100kb`), cookie-parser, all `/api` routers, then `notFound`, then `errorHandler`.
  - `class HttpError extends Error { constructor(status: number, code: string, message: string, details?: unknown) }`
  - `parseBody<T>(schema: z.ZodType<T>, body: unknown): T` — throws `HttpError(400, 'VALIDATION_ERROR', ..., zodIssues)`; `parseQuery` same.
  - `connectDb(uri: string): Promise<void>`; `withTransaction<T>(fn: (session: ClientSession) => Promise<T>): Promise<T>`
  - `config: { mongodbUri, jwtSecret, port, nodeEnv, isProd }` — `JWT_SECRET` required and ≥ 32 chars.
  - `startOfManilaDay(d: Date): Date`, `startOfManilaMonth(d: Date): Date` (UTC instants).
  - Scripts: root `npm test` → `npm test -w server`; server `dev` (tsx watch), `build` (tsc), `start`, `test` (vitest run), `seed`. `dev`, `start` and `seed` load the root `.env` with Node's built-in `--env-file=../.env` (no dotenv dependency).

- [ ] **Step 1:** `git init`; create root `package.json` (private, workspaces `["server"]`), `.gitignore`, `.env.example`; scaffold `server/` with the dependencies in the Tech Stack line and `test/setup.ts` (start one `MongoMemoryReplSet` in `beforeAll`, `connectDb` to it, delete all collections' docs in `afterEach`, stop in `afterAll`; set `process.env.JWT_SECRET` to a 32+ char test value before importing config).
- [ ] **Step 2: Write the failing tests**

```ts
// app.test.ts
test('GET /api/health returns ok', async () => {
  const res = await request(createApp()).get('/api/health');
  expect(res.status).toBe(200);
  expect(res.body).toEqual({ ok: true });
});
test('unknown route returns 404 in error shape', async () => {
  const res = await request(createApp()).get('/api/nope');
  expect(res.status).toBe(404);
  expect(res.body.error.code).toBe('NOT_FOUND');
});
test('malformed JSON returns 400 not 500', async () => {
  const res = await request(createApp()).post('/api/health').set('Content-Type', 'application/json').send('{bad');
  expect(res.status).toBe(400);
  expect(res.body.error.code).toBe('BAD_JSON');
});
// manilaTime.test.ts
test('month start in Manila', () => {
  // 2026-12-01 03:00 Manila == 2026-11-30T19:00Z
  expect(startOfManilaMonth(new Date('2026-11-30T19:00:00Z')).toISOString()).toBe('2026-11-30T16:00:00.000Z');
  expect(startOfManilaMonth(new Date('2026-11-30T15:59:00Z')).toISOString()).toBe('2026-10-31T16:00:00.000Z');
});
```

- [ ] **Step 3:** Run `npm test -w server` — expect FAIL (modules missing).
- [ ] **Step 4:** Implement the Interfaces above. `errorHandler` maps `HttpError` → its status; body-parser `SyntaxError` → 400 `BAD_JSON`; Mongo duplicate key (code 11000) → 409 `DUPLICATE`; anything else → 500 `INTERNAL` with no stack in the body.
- [ ] **Step 5:** Run `npm test -w server` — expect PASS.
- [ ] **Step 6:** Commit: `git add -A && git commit -m "chore: server skeleton with health route and test harness"` (spec and this plan go in the same first commit).

---

### Task 2: Users and authentication

**Files:**
- Create: `server/src/users/model.ts`, `server/src/auth/{password,token,middleware,routes}.ts`, `server/test/helpers.ts`
- Test: `server/test/auth.test.ts`

**Interfaces:**
- Consumes: `createApp`, `HttpError`, `parseBody`, `config` (Task 1).
- Produces:
  - `User` model: `{ role: 'staff'|'student', name: string, title?: 'Doctor'|'Head Nurse'|'Nurse', email?: string (unique sparse, lowercased), studentNumber?: string (unique sparse), student?: ObjectId<Student>, passwordHash: string, mustChangePassword: boolean, active: boolean (default true) }` + timestamps. `toJSON` strips `passwordHash`.
  - `hashPassword(plain: string): Promise<string>`, `verifyPassword(plain: string, hash: string): Promise<boolean>`
  - `signToken(userId: string): string`, `verifyToken(token: string): { sub: string } | null`
  - `requireAuth` — reads cookie, loads user, **401 `UNAUTHENTICATED`** if missing/invalid/user inactive; sets `req.user`. If `mustChangePassword`, **403 `PASSWORD_CHANGE_REQUIRED`** unless path is `/api/auth/me`, `/api/auth/logout` or `/api/auth/change-password`.
  - `requireStaff` / `requireStudent` — 403 `FORBIDDEN` on wrong role (used after `requireAuth`).
  - Routes: `POST /api/auth/staff/login {email,password}`, `POST /api/auth/student/login {studentNumber,password}` → 200 `{ user }` + cookie; wrong credentials or inactive → 401 `INVALID_CREDENTIALS` (same message for both, no user enumeration). `POST /api/auth/logout` → 204, clears cookie. `GET /api/auth/me` → `{ user }`. `POST /api/auth/change-password {currentPassword,newPassword}` → 204; `newPassword` ≥ 8 chars and ≠ current; clears `mustChangePassword`.
  - Login routes rate-limited: 10 requests / 15 min / IP (disabled when `NODE_ENV=test`).
  - Test helpers: `createStaff(overrides?: Partial<User>): Promise<{ user, password }>`, `createStudentWithAccount(overrides?): Promise<{ student, user, password }>` (completed after Task 5 adds `Student`; until then it is not used), `loginAs(user, password): Promise<supertest.Agent>` — logs in through the real route, keeps the cookie. Helpers create users with `mustChangePassword: false` unless overridden.

- [ ] **Step 1: Write the failing tests** in `auth.test.ts`:
  - `staff logs in with email (case-insensitive) and gets httpOnly cookie` — `Set-Cookie` contains `token=` and `HttpOnly`; body has no `passwordHash`.
  - `wrong password and unknown email both return 401 INVALID_CREDENTIALS`
  - `inactive staff cannot log in` → 401.
  - `GET /api/auth/me without cookie` → 401 `UNAUTHENTICATED`.
  - `deactivated user with valid cookie gets 401 on next request` — login, set `active=false` in DB, `GET /api/auth/me` → 401.
  - `mustChangePassword user is blocked from other routes until changing password` — `GET /api/staff` → 403 `PASSWORD_CHANGE_REQUIRED`; `POST /api/auth/change-password` → 204; then `GET /api/staff` → 200. (Mount a placeholder `GET /api/staff` returning `[]` if Task 4 isn't done; Task 4 replaces it.)
  - `change-password rejects wrong current password (401) and short new password (400)`
  - `logout clears cookie` — then `/me` → 401.
- [ ] **Step 2:** Run `npm test -w server -- auth` — expect FAIL.
- [ ] **Step 3:** Implement the Interfaces above.
- [ ] **Step 4:** Run `npm test -w server` — expect PASS.
- [ ] **Step 5:** Commit `feat: staff and student login with JWT cookie`.

---

### Task 3: Audit trail

**Files:**
- Create: `server/src/audit/{model,record,routes}.ts`
- Test: `server/test/audit.test.ts`

**Interfaces:**
- Consumes: `withTransaction`, `requireAuth`, `requireStaff`, test helpers.
- Produces:
  - `AuditLog` model: `{ actor: ObjectId<User>, action: string, entityType: 'user'|'student'|'visit', entityId: ObjectId, changes: Record<string, { from: unknown, to: unknown }>, note?: string, at: Date }`; index `{ entityType, entityId, at: -1 }`.
  - `computeChanges(before: object | null, after: object, fields: string[]): Record<string, {from, to}>` — only fields whose values differ (deep-equal; Dates compared by time); `before === null` → every field `from: null`. Never includes `passwordHash` even if listed.
  - `recordAudit(entry: { actorId, action, entityType, entityId, changes, note? }, session: ClientSession): Promise<void>`
  - `GET /api/audit?entityType=&entityId=` (staff) → `{ entries }` newest first, `actor` populated as `{ _id, name, title }`. Both query params required (400 otherwise).

- [ ] **Step 1: Write the failing tests:**
  - `computeChanges returns only changed fields` — `({a:1,b:2},{a:1,b:3},['a','b'])` → `{ b: { from: 2, to: 3 } }`.
  - `computeChanges treats equal dates and equal arrays as unchanged`
  - `computeChanges never includes passwordHash`
  - `GET /api/audit returns entries newest first with actor name and title` (insert two via `recordAudit`).
  - `student gets 403 on /api/audit`; `missing entityId → 400`.
- [ ] **Step 2:** Run — expect FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run `npm test -w server` — expect PASS.
- [ ] **Step 5:** Commit `feat: audit log with change diffs`.

---

### Task 4: Staff account management

**Files:**
- Create: `server/src/staff/routes.ts`
- Test: `server/test/staff.test.ts`

**Interfaces:**
- Consumes: `User`, `hashPassword`, `requireAuth`, `requireStaff`, `recordAudit`, `computeChanges`, `withTransaction`.
- Produces (all staff-only):
  - `GET /api/staff` → `{ staff: User[] }` sorted by name.
  - `POST /api/staff { name, title, email }` → 201 `{ user, tempPassword }`. Server generates a 12-char random temp password (`crypto.randomBytes`), sets `mustChangePassword: true`. Duplicate email → 409. Audit `action: 'create'`, entityType `user`, fields `name,title,email,active`.
  - `PATCH /api/staff/:id { name?, title?, active? }` → `{ user }`. Audit `update` (or `deactivate` when `active` goes false). Deactivating **yourself** → 409 `CANNOT_DEACTIVATE_SELF`. Deactivating the **last active staff** → 409 `LAST_ACTIVE_STAFF`. Target not staff → 404.
  - `POST /api/staff/:id/reset-password` → `{ tempPassword }`, sets `mustChangePassword: true`. Audit `reset_password` with empty changes.

- [ ] **Step 1: Write the failing tests:** create returns temp password once and new user must change it at login; duplicate email 409; audit entry written on create with no `passwordHash`; deactivate self → 409; deactivate another staff → 200 and that user can no longer log in; reset-password lets the user log in with the new temp password; student hitting any `/api/staff` route → 403.
- [ ] **Step 2:** Run — expect FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run `npm test -w server` — expect PASS.
- [ ] **Step 5:** Commit `feat: staff account management`.

---

### Task 5: Students and student accounts

**Files:**
- Create: `server/src/students/{model,routes}.ts`; finish `createStudentWithAccount` in `server/test/helpers.ts`
- Test: `server/test/students.test.ts`

**Interfaces:**
- Consumes: Tasks 2–4.
- Produces:
  - `Student` model: `{ studentNumber: string (unique, trimmed), firstName, middleName?, lastName, sex: 'F'|'M', birthDate: Date, program: string, yearLevel: 1..5, contactNumber?: string, guardian: { name, relationship, phone, email? }, allergies: string[], conditions: string[] }` + timestamps. Text fields trimmed; `firstName`, `lastName`, `program`, `guardian.name/relationship/phone` required; `guardian.email` validated as email when present.
  - Staff routes:
    - `GET /api/students?q=` → `{ students }` max 20, sorted lastName, firstName. `q` matches `studentNumber` prefix or any word-start of first/last name, case-insensitive, **regex-escaped**. Empty `q` → 20 most recently updated.
    - `POST /api/students` → 201 `{ student, account: { user, tempPassword } }` — creates `Student` and its `User` (`role: 'student'`, `studentNumber` copied, `name` = "First Last", `mustChangePassword: true`) in one transaction; audit `create` for the student.
    - `GET /api/students/:id` → `{ student, account: { active } }`
    - `PATCH /api/students/:id` → `{ student }`; `studentNumber` change also updates the linked `User.studentNumber` in the same transaction; audit `update` with changed fields.
    - `PATCH /api/students/:id/account { active }` and `POST /api/students/:id/reset-password` → mirror Task 4 behaviour for the linked user.
  - Student route: `GET /api/me/profile` → `{ student }` for `req.user.student`.
  - A student calling any staff route above → 403.

- [ ] **Step 1: Write the failing tests:**
  - `create student returns temp password; student can log in with student number and must change password`
  - `duplicate student number → 409`; `missing guardian phone → 400 naming guardian.phone`
  - `search by student number prefix, by last name, case-insensitive`
  - `search with q="(" and q=".*" returns 200 and only literal matches` (seed one student whose name contains neither → expect `[]`)
  - `PATCH writes audit with only changed fields`; `changing studentNumber lets the student log in with the new number`
  - `student can read own profile via /api/me/profile`
  - `student gets 403 on GET /api/students/:otherId and on GET /api/students/:ownId` (students use `/me` only)
  - `deactivated student account cannot log in`
- [ ] **Step 2:** Run — expect FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run `npm test -w server` — expect PASS.
- [ ] **Step 5:** Commit `feat: student profiles and accounts`.

---

### Task 6: Visits and history

**Files:**
- Create: `server/src/visits/{constants,model,routes}.ts`
- Test: `server/test/visits.test.ts`

**Interfaces:**
- Consumes: Tasks 1–5, `startOfManilaMonth`.
- Produces:
  - `COMPLAINT_CATEGORIES`, `OUTCOMES` (values from Global Constraints) as `as const` arrays and their union types.
  - `Visit` model: `{ student: ObjectId<Student>, handledBy: ObjectId<User>, timeIn: Date, timeOut?: Date, complaintCategory, complaintText: string, vitals?: { bpSystolic?, bpDiastolic?, temperatureC?, pulse?, respiratoryRate? }, assessment?: string, treatment?: string, outcome?: Outcome, referralNote?: string, status: 'open'|'closed'|'voided', voidReason?: string, voidedAt?: Date, voidedBy?: ObjectId<User> }` + timestamps; index `{ student, timeIn: -1 }`, `{ timeIn: -1 }`.
  - Vitals ranges (inclusive; out of range → 400 naming the field): `temperatureC` 30–45, `pulse` 20–250, `respiratoryRate` 5–80, `bpSystolic` 50–260, `bpDiastolic` 30–160, and `bpDiastolic < bpSystolic` when both given.
  - Staff routes:
    - `POST /api/visits { studentId, complaintCategory, complaintText, vitals?, assessment?, treatment?, outcome?, referralNote? }` → 201 `{ visit }`. `timeIn` = server now, `handledBy` = `req.user`, `status: 'open'`; if `outcome` given, also close it (`timeOut` = now, `status: 'closed'`). Unknown student → 404. Audit `create`.
    - `PATCH /api/visits/:id` (any of the create fields except `studentId`) → `{ visit }`; voided → 409 `VISIT_VOIDED`. Audit `update` with changed fields.
    - `POST /api/visits/:id/close { outcome, referralNote? }` → sets `outcome`, `timeOut` = now, `status: 'closed'`; already closed → 409; audit `close`.
    - `POST /api/visits/:id/void { reason }` (reason ≥ 3 chars) → `status: 'voided'`, `voidReason`, `voidedAt`, `voidedBy`; already voided → 409; audit `void` with `note: reason`. (Plan 2 adds the "medicine given?" stock question.)
    - `GET /api/visits?status=&from=&to=&page=` → `{ visits, total }` newest first, 50 per page, `student` populated with `studentNumber, firstName, lastName`, `handledBy` with `name, title`.
    - `GET /api/visits/:id` → `{ visit }` (populated as above).
    - `GET /api/students/:id/visits` → `{ visits, counts: { total, thisMonth } }` newest first, all statuses included; counts exclude voided; `thisMonth` from `startOfManilaMonth(now)`.
  - Student routes: `GET /api/me/visits` → same shape as above for `req.user.student`; voided visits included with `status: 'voided'`.
  - `referred` without `referralNote` → 400 on create, PATCH and close.

- [ ] **Step 1: Write the failing tests:**
  - `create stamps timeIn and handledBy from session, ignoring any timeIn/handledBy in body`
  - `two visits for the same student are two records; history returns both newest first`
  - `create with outcome closes the visit immediately`
  - `temperatureC 368 → 400 with details naming vitals.temperatureC`; `pulse 0 → 400`; `bpDiastolic >= bpSystolic → 400`
  - `referred without referralNote → 400`
  - `PATCH writes audit with from/to of changed fields only`; `PATCH on voided visit → 409`
  - `void requires reason, sets voided fields, writes audit with note; second void → 409`
  - `counts.thisMonth excludes voided and visits before the Manila month start` (insert one visit at `2026-11-30T15:59Z` and one at `2026-11-30T16:01Z`, freeze `now` to `2026-12-05` with `vi.setSystemTime`)
  - `student sees own visits via /api/me/visits including voided`
  - `student gets 403 on GET /api/visits/:id, GET /api/visits, GET /api/students/:id/visits, POST /api/visits`
- [ ] **Step 2:** Run — expect FAIL.
- [ ] **Step 3:** Implement. Every mutation + its `recordAudit` runs inside `withTransaction`.
- [ ] **Step 4:** Run `npm test -w server` — expect PASS.
- [ ] **Step 5:** Commit `feat: visit records, history and voiding`.

---

### Task 7: Seed script with realistic fake data

**Files:**
- Create: `server/src/seed/{names,seed}.ts`
- Test: `server/test/seed.test.ts`

**Interfaces:**
- Consumes: all models, `hashPassword`, `COMPLAINT_CATEGORIES`, `OUTCOMES`.
- Produces:
  - `seed(opts: { now?: Date, random?: () => number, password: string }): Promise<SeedSummary>` where `SeedSummary = { staff: number, students: number, visits: number, demo: { staffEmail: string, studentNumber: string } }`. Deletes all docs in `users`, `students`, `visits`, `auditlogs` first.
  - CLI (`npm run seed -w server`): exits 1 with a clear message unless `ALLOW_SEED=true`; password from `SEED_PASSWORD` (default `ClinicDemo123!`, also written in `.env.example`); prints the summary.
  - Hash the seed password **once** and reuse the hash for every seeded account (124 bcrypt hashes would take ~30 s).
  - Data: 4 staff — `Doctor` 1, `Head Nurse` 1, `Nurse` 2 — demo staff email `demo.staff@pwc-clinic.test`; 120 students with Filipino names (lists in `names.ts`, ≥ 40 first and ≥ 40 last names), student numbers `YYYY-NNNNN`, PWC-style programs (e.g. BS Nursing, BS Psychology, BS Information Technology, BS Accountancy, BS Hospitality Management, BEEd, BSEd), year levels 1–4, ~15% with allergies, ~10% with conditions (asthma, hypertension, migraine…); demo student `2024-00001`. About 6 months of visits ending at `now`: weekdays only, 3–10 per day, times 07:30–17:00 Manila, outcomes weighted (back_to_class ~60%, rested ~25%, sent_home ~10%, referred ~5%, with a referral note), complaint text matching its category, vitals realistic and inside the Task 6 ranges, ~1% voided with a reason. All seeded accounts `mustChangePassword: false`. Seeded with an injected `random` so tests are deterministic.
  - Seed writes models directly (no audit entries) — it represents pre-existing history.

- [ ] **Step 1: Write the failing tests:**
  - `seed creates 4 staff, 120 students, and visits only on weekdays inside 07:30–17:00 Manila`
  - `every seeded visit passes the Visit schema validation` (`await Visit.validate` on a sample or `validateSync` on all)
  - `running seed twice leaves the same counts` (no duplicates)
  - `demo staff and demo student can log in with the seed password`
  - `same random function gives same student numbers` (determinism)
- [ ] **Step 2:** Run — expect FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run `npm test -w server` — expect PASS. Then with a real Atlas URI and `ALLOW_SEED=true` in `.env`: `npm run seed -w server` prints the summary; with `npm run dev -w server` running, log in as the demo staff via `POST localhost:3000/api/auth/staff/login` (use `curl.exe` on Windows, keeping the cookie) → 200, then `GET /api/students?q=dela` with that cookie → students listed.
- [ ] **Step 5:** Commit `feat: seed script with fake clinic data`.
