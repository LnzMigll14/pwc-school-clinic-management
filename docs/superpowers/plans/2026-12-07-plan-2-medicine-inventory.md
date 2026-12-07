# Plan 2 — Medicine Inventory Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Clinic staff manage a medicine list with stock held in expiry-dated batches; giving medicine on a visit deducts stock earliest-expiry-first, and every stock change is a logged movement.

**Architecture:** New `server/src/inventory/` feature folder. Stock lives in a `StockBatch` collection (one doc per received batch, holding remaining quantity); every change writes a `StockMovement`. Allocation is a pure function (`allocateFefo`) so the stock math is unit-tested without a database; routes apply its result with conditional `$inc` updates inside the plan-1 `withTransaction`, so concurrent dispenses can never push a batch below zero. Visits gain a `medicines` array; creating, editing and voiding a visit adjusts stock in the same transaction as the visit write.

**Tech Stack:** as plan 1 (Express 5, Mongoose, zod, Vitest, supertest, `MongoMemoryReplSet`). No new dependencies.

**Spec:** `docs/superpowers/specs/2026-12-07-clinic-management-system-design.md` (Goals §6, and §5 for audit)

**Depends on:** Plan 1 complete (`docs/superpowers/plans/2026-12-07-plan-1-backend-core.md`).

## Global Constraints

- Everything in plan 1's Global Constraints still applies.
- Stock can never go negative; a visit cannot dispense more than is on hand.
- **Expired batches cannot be dispensed and do not count as "on hand".** A batch is expired when `expiryDate < startOfManilaDay(now)` (usable through its expiry date). Expired batches with quantity > 0 stay listed and flagged until disposed of with an adjustment.
- Dispensing takes from the earliest-expiry non-expired batch first (FEFO); ties broken by earliest `receivedAt`.
- Every stock change is a `StockMovement`: `restock` (+), `dispense` (−, linked to visit), `return` (+, linked to visit), `adjustment` (±, requires reason ≥ 3 chars).
- Correcting a visit's medicines creates compensating movements, never silent changes.
- Voiding a visit that has medicines requires `medicineGiven: boolean`. `false` → all its stock is returned; `true` → stays deducted. Logged either way.
- Flags: **low stock** when `onHand <= lowStockThreshold`; **expiring soon** when a non-expired batch with quantity > 0 expires within 30 days (inclusive) of today (Manila); **expired** when an expired batch still has quantity > 0.
- Quantities are positive integers. A medicine dose unit (`unit`) is a label only; no unit conversion.
- Generic medicine names only in seed data (no brand names).

## Review Focus

1. **Two staff dispense the last units at the same moment** → exactly one succeeds, the other gets 409 `INSUFFICIENT_STOCK`; the batch ends at 0, never −1. Tested in Task 3.
2. **The only remaining stock is expired** → dispensing fails with 409 `INSUFFICIENT_STOCK` whose `details` show `onHand: 0, expired: n`, so staff understand why. Tested in Task 1 and Task 3.
3. **A visit with two medicines where the second is short** → nothing is saved: no visit, first medicine's stock unchanged. Tested in Task 3.
4. **Editing a visit from 2 tablets down to 1 (or removing the medicine)** → exactly the difference returns, to the batch it came from; stock invariant holds. Tested in Task 3.
5. **Restock typos** — quantity `0`, `-5`, `2.5`, or an expiry date already past → 400, nothing written. Tested in Task 2.

---

## File Structure

```
server/src/inventory/
  model.ts        Medicine, StockBatch, StockMovement
  fefo.ts         allocateFefo, isExpired, summarizeStock (pure)
  dispense.ts     dispense, returnAllocations, applyMedicineChanges (DB, session-bound)
  routes.ts       /api/medicines, /api/inventory/alerts
server/src/visits/model.ts     + medicines field
server/src/visits/routes.ts    create/PATCH/void call dispense.ts
server/src/audit/model.ts      entityType += 'medicine'
server/src/seed/medicines.ts   generic medicine list
server/src/seed/seed.ts        + medicines, batches, dispensing on seeded visits
server/test/fefo.test.ts  inventory.test.ts  visitMedicines.test.ts  seed.test.ts (extended)
```

---

### Task 1: Stock math (pure functions)

**Files:**
- Create: `server/src/inventory/fefo.ts`
- Test: `server/test/fefo.test.ts`

**Interfaces:**
- Consumes: `startOfManilaDay` (plan 1).
- Produces:
  - `type BatchView = { id: string, quantity: number, expiryDate: Date, receivedAt: Date }`
  - `type Allocation = { batchId: string, quantity: number }`
  - `isExpired(expiryDate: Date, now: Date): boolean` — `expiryDate < startOfManilaDay(now)`.
  - `allocateFefo(batches: BatchView[], quantity: number, now: Date): Allocation[]` — skips expired and empty batches, sorts by `expiryDate` then `receivedAt`, fills greedily. Throws `InsufficientStockError { requested, onHand, expired }` (a class exported from this file) when non-expired total < `quantity`.
  - `summarizeStock(batches: BatchView[], lowStockThreshold: number, now: Date): { onHand: number, expiredQuantity: number, nearestExpiry: Date | null, lowStock: boolean, expiringSoon: boolean, hasExpired: boolean }` — `nearestExpiry` over non-expired batches with quantity > 0; 30-day window inclusive.

- [ ] **Step 1: Write the failing tests** (`now = 2026-12-07T02:00:00Z`, i.e. 10:00 Manila):
  - `allocates from earliest expiry first` — batches A(qty 5, exp 2027-03-01), B(qty 5, exp 2027-01-01); request 7 → `[{B,5},{A,2}]`.
  - `ties on expiry use earliest receivedAt`
  - `skips expired batches` — C(qty 10, exp 2026-12-06 Manila) + A(qty 3); request 3 → `[{A,3}]`.
  - `batch expiring today is still usable` — exp `2026-12-07` Manila start → allocatable.
  - `throws InsufficientStockError with onHand and expired counts` — only C(qty 10, expired); request 1 → `{ requested: 1, onHand: 0, expired: 10 }`.
  - `summarizeStock flags` — onHand 5 with threshold 5 → `lowStock: true`; batch expiring 2027-01-06 → `expiringSoon: true`; 2027-01-07 → `false`; expired qty 3 → `hasExpired: true, expiredQuantity: 3`.
- [ ] **Step 2:** Run `npm test -w server -- fefo` — expect FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run — expect PASS.
- [ ] **Step 5:** Commit `feat: FEFO stock allocation and stock summary`.

---

### Task 2: Medicine catalog, restocks and adjustments

**Files:**
- Create: `server/src/inventory/{model,routes}.ts`
- Modify: `server/src/audit/model.ts` (add `'medicine'` to `entityType`), `server/src/app.ts` (mount router)
- Test: `server/test/inventory.test.ts`

**Interfaces:**
- Consumes: plan 1 `requireAuth`, `requireStaff`, `withTransaction`, `recordAudit`, `computeChanges`, `parseBody`; Task 1 `summarizeStock`, `isExpired`.
- Produces:
  - `Medicine`: `{ name: string, strength: string, form: 'tablet'|'capsule'|'syrup'|'suspension'|'sachet'|'ointment'|'cream'|'solution'|'drops'|'nebule'|'other', unit: string, lowStockThreshold: number (int ≥ 0), active: boolean (default true) }` + timestamps; unique index `{ name, strength, form }` (case-insensitive collation).
  - `StockBatch`: `{ medicine: ObjectId, batchNo?: string, initialQuantity: number, quantity: number (min 0), expiryDate: Date (stored as Manila start-of-day), receivedAt: Date }`; index `{ medicine, expiryDate }`.
  - `StockMovement`: `{ medicine, batch, type: 'restock'|'dispense'|'return'|'adjustment', quantity: number (signed), visit?: ObjectId, reason?: string, actor: ObjectId<User>, at: Date }`; index `{ medicine, at: -1 }`, `{ visit }`.
  - Routes (all staff-only):
    - `GET /api/medicines?q=&includeInactive=` → `{ medicines: (Medicine & StockSummary)[] }` sorted by name; `q` regex-escaped, matches name.
    - `POST /api/medicines` → 201 `{ medicine }`; duplicate → 409; audit `create`.
    - `PATCH /api/medicines/:id { name?, strength?, form?, unit?, lowStockThreshold?, active? }` → `{ medicine }`; audit `update`.
    - `GET /api/medicines/:id` → `{ medicine, summary, batches (quantity > 0, each with expired: boolean, sorted by expiry), movements (latest 50, actor populated name/title, visit id) }`.
    - `POST /api/medicines/:id/restock { quantity, expiryDate: 'YYYY-MM-DD', batchNo? }` → 201 `{ batch }` + `restock` movement. `expiryDate` must be ≥ today (Manila). Inactive medicine → 409.
    - `POST /api/medicines/:id/adjust { batchId, quantity (non-zero int), reason }` → `{ batch }` + `adjustment` movement; result below 0 → 409 `INSUFFICIENT_STOCK`; batch not of this medicine → 404. Uses conditional `$inc` (`quantity: { $gte: -delta }`) in a transaction.
    - `GET /api/inventory/alerts` → `{ lowStock, expiringSoon, expired }`, each an array of `{ medicine, summary }` for active medicines.

- [ ] **Step 1: Write the failing tests:**
  - `create medicine and list it with onHand 0 and lowStock true`
  - `duplicate name+strength+form (different case) → 409`
  - `restock adds a batch and a restock movement; onHand increases`
  - `restock rejects quantity 0, -5, 2.5 and an expiry before today with 400, writing nothing` (assert batch and movement counts unchanged)
  - `adjust -3 with reason disposes stock; adjust below zero → 409; missing reason → 400`
  - `expired batch excluded from onHand but shown with expired: true in detail`
  - `alerts lists low-stock, expiring-soon and expired medicines` (`vi.setSystemTime`)
  - `PATCH writes audit with changed fields`; `restock on inactive medicine → 409`
  - `student gets 403 on every /api/medicines and /api/inventory route`
- [ ] **Step 2:** Run — expect FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run `npm test -w server` — expect PASS.
- [ ] **Step 5:** Commit `feat: medicine catalog, restocks and adjustments`.

---

### Task 3: Dispensing medicines on visits

**Files:**
- Create: `server/src/inventory/dispense.ts`
- Modify: `server/src/visits/model.ts`, `server/src/visits/routes.ts`
- Test: `server/test/visitMedicines.test.ts`

**Interfaces:**
- Consumes: Task 1 `allocateFefo`, `InsufficientStockError`; Task 2 models; plan 1 visit routes and `withTransaction`.
- Produces:
  - `type VisitMedicine = { medicine: ObjectId<Medicine>, quantity: number, allocations: { batch: ObjectId, quantity: number }[] }`; `Visit.medicines: VisitMedicine[]` (default `[]`).
  - `dispense(medicineId, quantity, ctx: { visitId, actorId, now, session }): Promise<Allocation[]>` — loads that medicine's batches in the session, `allocateFefo`, then per allocation `StockBatch.updateOne({ _id, quantity: { $gte: q } }, { $inc: { quantity: -q } })`; `modifiedCount === 0` → throw `HttpError(409, 'INSUFFICIENT_STOCK')`; writes `dispense` movements. Inactive medicine → 409 `MEDICINE_INACTIVE`. `InsufficientStockError` → 409 `INSUFFICIENT_STOCK` with `details: { medicineId, requested, onHand, expired }`.
  - `returnAllocations(medicineId, allocations, ctx): Promise<void>` — `$inc` back per batch, writes `return` movements.
  - `applyMedicineChanges(prev: VisitMedicine[], next: { medicine, quantity }[], ctx): Promise<VisitMedicine[]>` — per medicine: delta > 0 → `dispense(delta)` and append allocations; delta < 0 → return `|delta|` units taking from the **latest-expiry allocations first** (keep the soonest-expiring ones dispensed), trimming/removing allocation entries; missing in `next` → return all. Same medicine listed twice in `next` → 400.
  - Visit routes change:
    - `POST /api/visits` and `PATCH /api/visits/:id` accept `medicines?: { medicineId, quantity }[]`; run `applyMedicineChanges` in the same transaction as the visit write. Audit `changes.medicines` stores `[{ medicine, quantity }]` (no allocations).
    - `POST /api/visits/:id/void { reason, medicineGiven? }` — when the visit has medicines and `medicineGiven` is missing → 400 `MEDICINE_GIVEN_REQUIRED`; `false` → `returnAllocations` for all; audit note records the choice.
    - **Carried over from plan 1's review:** the visit's status check (voided? open?) currently reads outside the transaction. Before void starts returning stock, re-read the visit inside the transaction (or filter the update on `status`) so a PATCH racing a void can't dispense against a voided visit or return stock twice. Switch `withTransaction` to `mongoose.connection.transaction()` at the same time so retried transactions reset document state. Add a test: concurrent `void` + `PATCH medicines` leaves stock consistent.
    - Visit GET responses (staff and `/api/me/visits`) populate `medicines.medicine` with `name, strength, form, unit`; student responses omit `allocations`.

- [ ] **Step 1: Write the failing tests:**
  - `creating a visit with 2 paracetamol deducts from the earliest-expiry batch and writes a dispense movement linked to the visit`
  - `dispense spanning two batches records two allocations`
  - `insufficient stock → 409 INSUFFICIENT_STOCK and no visit saved`
  - `only expired stock → 409 with details.onHand 0 and details.expired > 0`
  - `second medicine short → no visit, first medicine stock unchanged` (rollback)
  - `concurrent dispenses of the last unit: one 201, one 409, batch quantity 0` (`Promise.all` of two staff agents)
  - `PATCH 2 → 1 returns 1 unit to the later-expiring allocation; PATCH removing the medicine returns the rest` — after each, assert every batch's `quantity == sum(all movements for that batch)` (the restock movement included)
  - `inactive medicine cannot be dispensed (409) but existing visits still show it`
  - `void without medicineGiven on a visit with medicines → 400; medicineGiven false returns stock; true keeps it deducted`
  - `student's /api/me/visits shows medicine names without allocations`
- [ ] **Step 2:** Run — expect FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run `npm test -w server` — expect PASS (plan 1 visit tests included).
- [ ] **Step 5:** Commit `feat: dispense medicines on visits with FEFO and compensating returns`.

---

### Task 4: Seed medicines and stock

**Files:**
- Create: `server/src/seed/medicines.ts`
- Modify: `server/src/seed/seed.ts`
- Test: `server/test/seed.test.ts` (extend)

**Interfaces:**
- Consumes: Tasks 1–3 models and `allocateFefo`; plan 1 `seed()`.
- Produces: `seed()` also clears and fills `medicines`, `stockbatches`, `stockmovements`; `SeedSummary` gains `medicines: number`.
  - ~20 generic medicines a school clinic stocks, e.g. paracetamol 500 mg tablet, ibuprofen 400 mg tablet, mefenamic acid 500 mg capsule, butylscopolamine 10 mg tablet, loperamide 2 mg capsule, aluminum hydroxide + magnesium hydroxide tablet, omeprazole 20 mg capsule, cetirizine 10 mg tablet, loratadine 10 mg tablet, diphenhydramine 25 mg capsule, phenylephrine + chlorphenamine + paracetamol tablet, carbocisteine 500 mg capsule, ambroxol 30 mg tablet, meclizine 25 mg tablet, oral rehydration salts sachet, salbutamol 2.5 mg nebule, povidone-iodine 10% solution, mupirocin 2% ointment, hydrogen peroxide 3% solution.
  - Batches: 1–3 per medicine received across the 6 months, so that at `now` at least 2 medicines are low-stock, at least 2 have a batch expiring within 30 days, and 1 has an expired batch with quantity > 0.
  - Seeded visits get medicines that fit their complaint category (headache → paracetamol/ibuprofen, dysmenorrhea → mefenamic acid/butylscopolamine, stomach ache → antacid/butylscopolamine/loperamide, cough/colds → carbocisteine/ambroxol/decongestant, injury → povidone-iodine/mupirocin, dizziness → meclizine, fever → paracetamol), quantity 1–2, ~70% of non-voided visits. Allocate with `allocateFefo` at each visit's `timeIn`, in time order, and write the batch quantities and `dispense` movements that result; seed **restock** movements for every batch. Skip the medicine on a visit when stock would run out (never seed negative stock).

- [ ] **Step 1: Write the failing tests:**
  - `seed creates medicines with at least 2 low-stock, 2 expiring-soon, 1 expired` (via `summarizeStock` at the seed's `now`)
  - `stock invariant holds for every batch` — `quantity == sum of that batch's movements` and `quantity >= 0`
  - `seeded dispenses never come from a batch expired at the visit's timeIn`
- [ ] **Step 2:** Run — expect FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run `npm test -w server` — expect PASS; `npm run seed -w server` prints the new medicines count.
- [ ] **Step 5:** Commit `feat: seed medicine inventory and dispensing history`.
