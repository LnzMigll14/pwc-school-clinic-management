# PWC School Clinic

A clinic management system for the student clinic of Philippine Women's College of Davao. Clinic staff log visits, keep student health profiles, and see at a glance who is in the clinic and what is going around. Students sign in to read their own clinic records.

> Portfolio project. Every name, student number, and health record in it is made up.

![Staff dashboard](docs/screenshots/dashboard.png)

## What it does

**For clinic staff**

- **Visits.** Open a visit when a student walks in, record vitals, assessment, and treatment, then close it with an outcome: back to class, rested in clinic, sent home, or referred. Visits can be edited or voided with a reason. They are never deleted.
- **Student profiles.** Program and year, allergies and conditions (shown up front on every visit form), guardian contact, and the full visit history with per-visit edit history.
- **Dashboard.** Visits today, this week, or this month compared with the same period before, who is in the clinic now, visits per month, a busiest-times heatmap, and the top complaints.
- **Staff accounts.** Add staff, reset passwords with a one-time temporary password, and deactivate logins.
- **Audit trail.** Every create, edit, void, and account change is recorded with who did it and what changed.

**For students**

- A read-only page with their own visits, and a way to change their password. Nothing else is visible to them.

**Security and privacy**

Built in the spirit of the Philippine Data Privacy Act (RA 10173): least access, a full audit trail, and no deleting of health records.

- Passwords hashed with bcrypt. Sessions in an httpOnly, SameSite cookie.
- New accounts and reset passwords must be changed at first login.
- Login rate limiting (10 attempts per 15 minutes).
- Every request is validated on the server with Zod, with length limits that the forms mirror.

| Student profile | New visit |
| --- | --- |
| ![Student profile](docs/screenshots/student-profile.png) | ![New visit form](docs/screenshots/new-visit.png) |

It is built to work on a phone too:

| Staff, on a phone | Student, on a phone |
| --- | --- |
| <img src="docs/screenshots/mobile-dashboard.png" alt="Dashboard on a phone" width="300"> | <img src="docs/screenshots/mobile-student.png" alt="Student records on a phone" width="300"> |

## Tech stack

| Part | Built with |
| --- | --- |
| Client | React 19, Vite, Tailwind CSS 4, React Router, TanStack Query, lucide-react |
| Server | Node, Express 5, Mongoose (MongoDB), Zod, bcryptjs, jsonwebtoken |
| Tests | Vitest, Supertest, Testing Library, mongodb-memory-server |
| Language | TypeScript throughout |

## Run it locally

You need Node.js 22 or newer. No database is required for the quick start.

```powershell
npm install
```

Then start the API and the site, each in its own terminal:

```powershell
npm run dev:memory
```

```powershell
npm run dev:client
```

Open http://localhost:5173. `dev:memory` starts an in-memory MongoDB and fills it with demo data, so everything resets when you stop it.

### Demo logins

| Role | Sign in with | Password |
| --- | --- | --- |
| Staff | `demo.staff@pwc-clinic.test` | `ClinicDemo123!` |
| Student | `2024-00001` | `ClinicDemo123!` |

### Stress-test data

`npm run dev:worst` starts the same in-memory API with extra records built to break layouts: very long names and emails, one-letter names, missing optional fields, and the longest values the API accepts. It adds the staff login `maria.concepcion.villanueva-delacruz@pwc-clinic.test` and students `2021-00042`, `2025-00007`, `2024-31337`, and `2023-12345`, all with the same demo password.

### With a real database

1. Copy `.env.example` to `.env` in the repo root and fill in `MONGODB_URI` (a MongoDB Atlas connection string works) and a `JWT_SECRET` of at least 32 characters.
2. To load demo data, set `ALLOW_SEED=true` and run `npm run seed -w server`. **This wipes the database first.** Set `ALLOW_SEED` back to `false` afterwards.
3. Run `npm run dev` for the API and `npm run dev:client` for the site.

## Tests

```powershell
npm test
```

This runs the server and client test suites. The server tests run against an in-memory MongoDB, so they need no setup.

## Project layout

```
client/          React app
  src/pages/       Login, staff screens, student records
  src/components/  Shared UI (modals, chips, inputs, the app shell)
  src/lib/         API client, formatting, shared limits
server/          Express API
  src/auth/        Logins, sessions, password changes
  src/visits/      Visits and visit history
  src/students/    Student profiles
  src/staff/       Staff accounts
  src/dashboard/   Dashboard numbers
  src/audit/       Audit trail
  src/seed/        Demo data
  src/dev/         In-memory dev server and stress-test data
design/mockups/  The approved HTML mockups
docs/            Design spec, implementation plans, screenshots
```

## Design

- [Design spec](docs/superpowers/specs/2026-12-07-clinic-management-system-design.md): the goals, data model, and decisions behind the app.
- [Screen mockups](design/mockups/screens.html) and the [dashboard mockup](design/mockups/staff-dashboard.html), approved before the screens were built.

## Roadmap

Planned in the design spec but not built yet:

- Medicine inventory, with stock deducted when medicine is given during a visit
- Email notifications to guardians
- PDF visit slips and CSV exports (the Export button is in place but disabled)
- A reports page
- A public read-only demo mode
