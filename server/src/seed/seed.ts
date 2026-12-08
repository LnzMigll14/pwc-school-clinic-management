import { Types } from 'mongoose';
import { hashPassword } from '../auth/password.js';
import { AuditLog } from '../audit/model.js';
import { startOfManilaDay } from '../lib/manilaTime.js';
import { Student } from '../students/model.js';
import { User } from '../users/model.js';
import { allocateFefo, InsufficientStockError } from '../inventory/fefo.js';
import { Medicine, StockBatch, StockMovement } from '../inventory/model.js';
import { COMPLAINT_MEDICINES, SEED_MEDICINES } from './medicines.js';
import type { ComplaintCategory, Outcome } from '../visits/constants.js';
import { Visit } from '../visits/model.js';
import { ALLERGIES, CONDITIONS, FEMALE_FIRST, LAST, MALE_FIRST, MIDDLE, PROGRAMS, RELATIONSHIPS } from './names.js';

export type SeedSummary = { staff: number; students: number; visits: number; medicines: number; demo: { staffEmail: string; studentNumber: string } };

const DEMO_STAFF_EMAIL = 'demo.staff@pwc-clinic.test';
const DEMO_STUDENT_NUMBER = '2024-00001';
const DAY = 86400_000;
const MANILA = 8 * 3600_000;
const SEED_DAYS = 182;

/** Small deterministic PRNG so seeded data (and tests) are reproducible. */
export function mulberry32(a: number): () => number {
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const COMPLAINTS: Record<ComplaintCategory, { weight: number; text: string[]; assessment: string[]; treatment: string[] }> = {
  headache: { weight: 22, text: ['Headache since morning', 'Throbbing headache after exam', 'Headache, did not eat breakfast'], assessment: ['Tension headache', 'Headache secondary to skipped meal'], treatment: ['Rest, advised to eat', 'Rest in clinic, hydration'] },
  fever: { weight: 12, text: ['Feeling feverish and weak', 'Fever and body aches since last night'], assessment: ['Febrile, probable viral infection', 'Low-grade fever'], treatment: ['Tepid sponge bath, increased fluids'] },
  stomach_ache: { weight: 14, text: ['Stomach pain after lunch', 'Abdominal pain and loose stools', 'Hyperacidity, burning feeling'], assessment: ['Dyspepsia', 'Acute gastroenteritis, mild', 'Hyperacidity'], treatment: ['Oral rehydration advised', 'Advised small frequent meals'] },
  dysmenorrhea: { weight: 12, text: ['Menstrual cramps', 'Severe cramps, first day of period'], assessment: ['Primary dysmenorrhea'], treatment: ['Warm compress, rest'] },
  injury_wound: { weight: 10, text: ['Scraped knee during PE class', 'Small cut on finger from paper cutter', 'Twisted ankle on the stairs'], assessment: ['Abrasion, left knee', 'Minor laceration', 'Ankle sprain, mild'], treatment: ['Wound cleaned and dressed', 'Cold compress, elevation'] },
  dizziness: { weight: 10, text: ['Dizzy during flag ceremony', 'Lightheaded, skipped breakfast'], assessment: ['Vasovagal episode', 'Dizziness, probable hypoglycemia'], treatment: ['Rest, given biscuits and water'] },
  cough_colds: { weight: 12, text: ['Cough and colds for 3 days', 'Runny nose and sore throat'], assessment: ['Upper respiratory tract infection', 'Allergic rhinitis'], treatment: ['Increased fluids, advised mask'] },
  toothache: { weight: 4, text: ['Toothache, lower molar'], assessment: ['Dental caries, probable'], treatment: ['Warm salt water gargle'] },
  other: { weight: 4, text: ['Eye irritation', 'Rashes on arm', 'Asthma attack, mild'], assessment: ['Allergic conjunctivitis', 'Contact dermatitis', 'Mild asthma exacerbation'], treatment: ['Observation', 'Advised to avoid irritant'] },
};
const OUTCOME_WEIGHTS: [Outcome, number][] = [['back_to_class', 60], ['rested', 25], ['sent_home', 10], ['referred', 5]];
const REFERRALS = ['Referred to hospital ER for further evaluation', 'Advised dental consultation', 'Referred to family physician for follow-up'];
const VOID_REASONS = ['Entered for the wrong student', 'Duplicate entry'];

export async function seed(opts: { now?: Date; random?: () => number; password: string }): Promise<SeedSummary> {
  const now = opts.now ?? new Date();
  const rnd = opts.random ?? Math.random;
  const int = (min: number, max: number) => min + Math.floor(rnd() * (max - min + 1));
  const pick = <T>(xs: readonly T[]) => xs[Math.floor(rnd() * xs.length)];
  const weighted = <T>(pairs: [T, number][]) => {
    let r = rnd() * pairs.reduce((s, [, w]) => s + w, 0);
    for (const [v, w] of pairs) if ((r -= w) < 0) return v;
    return pairs[pairs.length - 1][0];
  };

  await Promise.all([
    User.deleteMany({}),
    Student.deleteMany({}),
    Visit.deleteMany({}),
    AuditLog.deleteMany({}),
    Medicine.deleteMany({}),
    StockBatch.deleteMany({}),
    StockMovement.deleteMany({}),
  ]);
  const passwordHash = await hashPassword(opts.password); // once: hashing per account would take ~30 s

  const staff = await User.insertMany([
    { role: 'staff', name: 'Maria Lourdes Reyes', title: 'Doctor', email: 'dr.reyes@pwc-clinic.test', passwordHash },
    { role: 'staff', name: 'Teresita Cruz', title: 'Head Nurse', email: 'hn.cruz@pwc-clinic.test', passwordHash },
    { role: 'staff', name: 'Ana Santos', title: 'Nurse', email: DEMO_STAFF_EMAIL, passwordHash },
    { role: 'staff', name: 'Ramon Villanueva', title: 'Nurse', email: 'n.villanueva@pwc-clinic.test', passwordHash },
  ]);

  const year = new Date(now.getTime() + MANILA).getUTCFullYear();
  const used = new Set([DEMO_STUDENT_NUMBER]);
  const studentDocs = Array.from({ length: 120 }, (_, i) => {
    const sex = rnd() < 0.62 ? 'F' : 'M';
    const yearLevel = i === 0 ? 3 : int(1, 4);
    let studentNumber = DEMO_STUDENT_NUMBER;
    while (i > 0 && used.has(studentNumber)) studentNumber = `${year - yearLevel + 1}-${String(int(2, 99999)).padStart(5, '0')}`;
    used.add(studentNumber);
    const lastName = pick(LAST);
    return {
      studentNumber,
      firstName: pick(sex === 'F' ? FEMALE_FIRST : MALE_FIRST),
      middleName: rnd() < 0.8 ? pick(MIDDLE) : undefined,
      lastName,
      sex,
      birthDate: new Date(Date.UTC(year - 17 - yearLevel - int(0, 2), int(0, 11), int(1, 28))),
      program: pick(PROGRAMS),
      yearLevel,
      contactNumber: `09${int(10, 99)}${String(int(0, 9999999)).padStart(7, '0')}`,
      guardian: {
        name: `${pick(rnd() < 0.7 ? FEMALE_FIRST : MALE_FIRST)} ${lastName}`,
        relationship: pick(RELATIONSHIPS),
        phone: `09${int(10, 99)}${String(int(0, 9999999)).padStart(7, '0')}`,
        email: rnd() < 0.85 ? `guardian${i + 1}@example.com` : undefined,
      },
      allergies: rnd() < 0.15 ? [pick(ALLERGIES)] : [],
      conditions: rnd() < 0.1 ? [pick(CONDITIONS)] : [],
    };
  });
  const students = await Student.insertMany(studentDocs);
  await User.insertMany(
    students.map((s) => ({ role: 'student', name: `${s.firstName} ${s.lastName}`, studentNumber: s.studentNumber, student: s._id, passwordHash })),
  );

  const categories = Object.entries(COMPLAINTS).map(([k, v]) => [k as ComplaintCategory, v.weight] as [ComplaintCategory, number]);
  const visits: Record<string, unknown>[] = [];
  const today = startOfManilaDay(now).getTime();
  for (let d = today - SEED_DAYS * DAY; d <= today; d += DAY) {
    const weekday = new Date(d + MANILA).getUTCDay();
    if (weekday === 0 || weekday === 6) continue;
    for (let n = int(3, 10); n > 0; n--) {
      const timeIn = new Date(d + int(450, 1020) * 60_000); // 07:30–17:00 Manila
      if (timeIn > now) continue;
      const category = weighted(categories);
      const c = COMPLAINTS[category];
      const isOpen = now.getTime() - timeIn.getTime() < 30 * 60_000;
      const outcome = isOpen ? undefined : weighted(OUTCOME_WEIGHTS);
      const fever = category === 'fever';
      const sys = int(95, 130);
      const handler = pick(staff);
      const voided = !isOpen && rnd() < 0.01;
      visits.push({
        _id: new Types.ObjectId(),
        student: pick(students)._id,
        handledBy: handler._id,
        timeIn,
        timeOut: outcome ? new Date(timeIn.getTime() + int(10, 60) * 60_000) : undefined,
        complaintCategory: category,
        complaintText: pick(c.text),
        vitals:
          rnd() < 0.85
            ? {
                temperatureC: Math.round((fever ? 37.8 + rnd() * 1.7 : 36.0 + rnd() * 1.3) * 10) / 10,
                pulse: int(fever ? 90 : 62, fever ? 115 : 98),
                respiratoryRate: int(14, 22),
                bpSystolic: sys,
                bpDiastolic: int(60, Math.min(85, sys - 20)),
              }
            : undefined,
        assessment: isOpen ? undefined : pick(c.assessment),
        treatment: isOpen ? undefined : pick(c.treatment),
        outcome,
        referralNote: outcome === 'referred' ? pick(REFERRALS) : undefined,
        status: voided ? 'voided' : outcome ? 'closed' : 'open',
        ...(voided && { voidReason: pick(VOID_REASONS), voidedAt: new Date(timeIn.getTime() + DAY / 24), voidedBy: handler._id }),
      });
    }
  }
  const medicineCount = await seedInventory(visits, students, staff[1]._id, today, rnd, int, pick);
  await Visit.insertMany(visits);

  return { staff: staff.length, students: students.length, visits: visits.length, medicines: medicineCount, demo: { staffEmail: DEMO_STAFF_EMAIL, studentNumber: DEMO_STUDENT_NUMBER } };
}

/**
 * Medicines, batches with restock movements, and ~70% of non-voided visits given medicine that fits the
 * complaint, allocated earliest-expiry-first at each visit's time. Mutates `visits` to add their medicines.
 */
async function seedInventory(
  visits: Record<string, unknown>[],
  students: { _id: Types.ObjectId; allergies: string[] }[],
  receiver: Types.ObjectId,
  today: number,
  rnd: () => number,
  int: (min: number, max: number) => number,
  pick: <T>(xs: readonly T[]) => T,
): Promise<number> {
  const medicines = await Medicine.insertMany(SEED_MEDICINES.map(({ key: _key, batches: _batches, ...m }) => m));
  const byKey = new Map(SEED_MEDICINES.map((m, i) => [m.key, medicines[i]]));
  const batches = SEED_MEDICINES.flatMap((m, i) =>
    m.batches.map(([qty, receivedDaysAgo, expiresIn]) => ({
      _id: new Types.ObjectId(),
      medicine: medicines[i]._id,
      initialQuantity: qty,
      quantity: qty,
      receivedAt: new Date(today - receivedDaysAgo * DAY + 60 * 60_000), // 08:00 Manila
      expiryDate: new Date(today + expiresIn * DAY),
    })),
  );
  const movements: Record<string, unknown>[] = batches.map((b) => ({ medicine: b.medicine, batch: b._id, type: 'restock', quantity: b.quantity, actor: receiver, at: b.receivedAt }));
  const allergiesOf = new Map(students.map((s) => [String(s._id), s.allergies.map((a) => a.toLowerCase())]));

  const inOrder = [...visits].sort((a, b) => (a.timeIn as Date).getTime() - (b.timeIn as Date).getTime());
  for (const v of inOrder) {
    const options = COMPLAINT_MEDICINES[v.complaintCategory as ComplaintCategory];
    if (v.status === 'voided' || !options || rnd() >= 0.7) continue;
    const [key, min, max] = pick(options);
    const medicine = byKey.get(key)!;
    const quantity = int(min, max);
    if (allergiesOf.get(String(v.student))!.some((a) => medicine.name.toLowerCase().includes(a))) continue;
    const timeIn = v.timeIn as Date;
    const usable = batches.filter((b) => b.medicine.equals(medicine._id) && b.receivedAt <= timeIn);
    let allocations;
    try {
      allocations = allocateFefo(usable.map((b) => ({ id: String(b._id), quantity: b.quantity, expiryDate: b.expiryDate, receivedAt: b.receivedAt })), quantity, timeIn);
    } catch (e) {
      if (e instanceof InsufficientStockError) continue; // never seed negative stock
      throw e;
    }
    for (const a of allocations) {
      const b = batches.find((x) => String(x._id) === a.batchId)!;
      b.quantity -= a.quantity;
      movements.push({ medicine: medicine._id, batch: b._id, type: 'dispense', quantity: -a.quantity, visit: v._id, actor: v.handledBy, at: timeIn });
    }
    v.medicines = [{ medicine: medicine._id, quantity, allocations: allocations.map((a) => ({ batch: a.batchId, quantity: a.quantity })) }];
  }

  await StockBatch.insertMany(batches);
  await StockMovement.insertMany(movements);
  return medicines.length;
}
