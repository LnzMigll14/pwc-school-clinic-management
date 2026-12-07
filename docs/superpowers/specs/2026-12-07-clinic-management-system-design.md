# PWC Davao School Clinic Management System — Design

Date: 2026-12-07
Status: draft, awaiting approval

## Intent and why

A web system for the school clinic of Philippine Women's College of Davao. It replaces paper logbooks: when a student walks in, clinic staff record what the student feels and what was done, and every visit is kept as part of that student's history.

It is a **portfolio / capstone project**, not yet a system the clinic runs on. That means:
- It runs on realistic **fake data** only (seeded), never real student records.
- It should still be built the way a real clinic system must be (proper logins, roles, private health data, tamper-evident records), because that is what a capstone panel and a recruiter will probe.

## Users and roles

| Role | Who | Can do |
|---|---|---|
| **Staff** | Doctors, head nurse, nurses | Everything: students, visits, inventory, notifications, reports, exports, staff and student accounts. All staff have equal (admin) access. |
| **Student** | Enrolled students | View-only: their own profile and their own visit history (and download their own visit slip PDF). Nothing else. |

Staff accounts carry a **title** (Doctor / Head Nurse / Nurse) that is shown wherever their name appears, e.g. "Dr. Reyes", "Nurse Santos".

## Goals (phase 1)

1. **Logins** for staff and students, with the two roles above.
2. **Student profiles**: student ID, full name, sex, birthdate, program/course, year level, contact number, guardian (name, relationship, phone, email), allergies, known conditions. Staff create and edit; students view their own.
3. **Visit records**. Each walk-in is a **new record** appended to the student's history; old visits are never replaced. Fields:
   - time in (auto-stamped on create), time out (stamped when staff close the visit)
   - chief complaint: a category from a fixed list (headache, fever, stomach ache, dysmenorrhea, injury/wound, dizziness, cough/colds, toothache, other…) plus free-text description
   - vitals (all optional): BP, temperature, pulse, respiratory rate
   - assessment (free text)
   - medicines given (picked from inventory, with quantity) and other treatment (free text)
   - outcome: Back to class / Rested in clinic / Sent home / Referred (with referral note)
   - handled by (the logged-in staff member)
4. **Student history page**: all visits, newest first, with quick counts (e.g. visits this month) and allergies/conditions shown prominently.
5. **Edit tracking (audit trail)**: every create/edit of a visit, student profile, or inventory item records who, when, and what changed (before/after). Visits are **never hard-deleted**; a wrong visit is *voided* with a reason and stays visible as voided. Each visit page shows its edit history.
6. **Medicine inventory**:
   - medicine list (name, form/strength, unit, low-stock threshold)
   - stock held in **batches**, each with quantity and expiry date
   - giving a medicine on a visit deducts stock automatically, earliest-expiry batch first
   - restocks add a batch; manual adjustments (e.g. disposing expired stock) require a reason
   - every stock change is a logged movement (restock / dispensed / adjustment), linked to the visit when dispensed
   - flags: low stock, expiring within 30 days, expired
   - stock can never go negative; a visit cannot dispense more than is on hand
   - **expired batches cannot be dispensed** and do not count as "on hand"; they stay listed (flagged) until staff dispose of them with an adjustment (*my call*: safety over flexibility)
   - correcting a visit's medicines creates compensating stock movements, never silent changes
   - **voiding a visit** asks staff "Was the medicine actually given?" If no, stock is returned via compensating movements; if yes, it stays deducted. Either way it is logged (*my call*)
7. **Guardian email notifications**:
   - sent **automatically** the first time a visit is saved with outcome *Sent home* or *Referred* (on create or edit). **At most one automatic email per visit**; later outcome changes do not auto-send again (*my call*)
   - staff can also press **"Notify guardian"** on any visit (sends regardless, logged)
   - content: student name, date/time, short reason (complaint category), outcome, clinic contact number. **No assessment, vitals, or medical notes.**
   - each visit shows notification status (sent / failed + when); a failed email never blocks saving the visit, and staff can retry
8. **Exports**:
   - PDF **visit slip** for a single visit (what a student shows a teacher to be excused). Shows only: student name, ID, program/year, date, time in/out, outcome, handling staff, clinic name and contact. **No complaint, vitals, or assessment**; the teacher only needs to know the student was seen (*my call*)
   - students viewing their own record see their full visits (including voided ones, marked as voided) but not the audit trail; the audit trail is staff-only (*my call*)
   - PDF of a student's full visit history
   - CSV (opens in Excel) of visit lists (filtered by date range) and report tables
9. **Reports page** (staff): visits per day / month, top complaint categories, outcome breakdown (how many sent home / referred), low-stock and expiring medicines. Filterable by date range.
10. **Seed data**: a script that fills the database with realistic fake students, staff, medicines, and several months of visits, so demos look lived-in. One command to reset.
11. **Account management** (staff): create/deactivate staff accounts; create/deactivate student accounts.
12. **Public demo mode** (on in the deployed demo, off locally by choice of env var) (*my calls*):
    - published demo accounts (one staff, one student) are **protected**: they cannot be deactivated or have their password changed, and skip the forced first-login password change
    - **all outgoing email is redirected** to one inbox the owner controls (`DEMO_MAIL_TO`), with the intended recipient shown in the subject/body, so fake guardian addresses never receive mail and the demo can't be used to spam
    - staff see a **"Reset demo data"** button that re-runs the seed, so a visitor who empties the stock or voids everything can't break the demo for the next one

## Non-goals (phase 1)

- Real student data or deployment at the actual clinic.
- Notifying teachers (would need class schedules). The PDF visit slip covers this.
- SMS/text notifications (paid in PH; mention as future work).
- Appointment booking, telemedicine, mobile app.
- Integration with the school's enrollment / student information system.
- Multiple campuses or clinics.
- Finer permission levels among staff (all staff are equal).

## Anti-goals (failure even if it "works")

- A student can see any data that isn't theirs.
- A visit or stock count can change or disappear without a trace.
- Stock goes negative, or expired medicine is dispensed without warning.
- Medical details (assessment, vitals, notes) end up in emails.
- Visit entry is slow enough that a nurse would rather use paper. Finding a student and starting a visit should take seconds (search by ID or name as you type).

## Constraints

- **Stack: MERN** (MongoDB, Express, React, Node). Chosen by the project owner.
- Free tiers only (portfolio budget).
- Handles health data, so it should be defensible under the Philippine **Data Privacy Act (RA 10173)** in spirit: least access, audit trail, no medical data in email, passwords hashed.
- Panel / recruiter will see it live: it needs a public demo link and demo login credentials for each role.

## Approaches considered

| Approach | Trade-off | Verdict |
|---|---|---|
| **MERN** (React + Express + MongoDB) | Owner's choice; full control, common in portfolios. Permissions must be enforced in Express (no database-level row security), so authorization middleware must be done carefully and tested. | **Picked** |
| Next.js + Supabase (owner's JDM-Shift stack) | Least work; database-level row security for the student-only rule; but not what the owner wants to show. | Not chosen |
| Laravel + MySQL | Familiar to PH capstone panels; new language for the owner and off-brand for the portfolio. | Not chosen |

## Decided how (my calls unless marked)

These are proposals made during design; the owner chose MERN, the rest are the designer's calls and can be overridden.

- **Language:** TypeScript on both client and server (*my call*: matches the owner's more recent work and catches bugs in a data-heavy app).
- **Client:** React + Vite + Tailwind + React Router.
- **Server:** Node + Express + Mongoose.
- **Database:** MongoDB Atlas free tier (M0). Use **transactions** for anything that touches a visit and stock together, so a visit never saves with half its stock deducted.
- **Auth** (*my call*): staff log in with email + password; students log in with student ID + password. Passwords hashed (bcrypt). Session as a JWT in an **httpOnly cookie**. Staff create student accounts with a temporary password; the student must change it at first login.
- **Authorization** (*my call*): one middleware for "must be staff" and one for "must be this student". Every student-facing endpoint is scoped to the logged-in student's own ID on the server, never trusting an ID from the client. Covered by tests.
- **Audit trail** (*my call*): a single `auditLogs` collection (actor, action, entity type + id, before/after changes, timestamp), written by the server on every mutation.
- **Email** (*my call*): an HTTP email API, **Brevo** free tier (300/day, one verified sender address, no domain needed). Not SMTP: Render's free tier is reported to block outbound SMTP ports, so verify that at build time; if SMTP turns out to work, Nodemailer + Gmail is an acceptable swap. Emails are sent after the visit is saved; failures are recorded on the visit.
- **Hosting** (*my call*): one Render web service where Express serves both the API and the built React app (same origin, so cookies just work, one thing to deploy). Note: Render's free tier sleeps when idle, so the first load after a pause takes ~30–60 s. Warm it up before a defense.
- **Complaint categories** are a fixed list (so reports can count them) plus free text.

## Left to the builder

- Exact folder layout, API route names, and the Mongoose schema details beyond the fields listed above.
- PDF library (server-side like pdfkit, or client-side) and CSV generation approach.
- Charting library for reports.
- Test tooling. Authorization rules (student can only see self, staff-only routes) and stock math (FEFO deduction, no negatives, compensating movements) **must** have tests; everything else is the builder's judgment.
- Pagination and search implementation details.

## Decided later (not in this doc)

- **Visual design / look and feel** (colors, layout, school branding). This will be worked out in a separate design step before UI is built.
