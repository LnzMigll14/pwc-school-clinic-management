// Mirrors server/src/visits/constants.ts — keep in sync.
export const COMPLAINT_CATEGORIES = ['headache', 'fever', 'stomach_ache', 'dysmenorrhea', 'injury_wound', 'dizziness', 'cough_colds', 'toothache', 'other'] as const;
export type ComplaintCategory = (typeof COMPLAINT_CATEGORIES)[number];

export const OUTCOMES = ['back_to_class', 'rested', 'sent_home', 'referred'] as const;
export type Outcome = (typeof OUTCOMES)[number];

export const CATEGORY_LABEL: Record<ComplaintCategory | 'others', string> = {
  headache: 'Headache',
  fever: 'Fever',
  stomach_ache: 'Stomach ache',
  dysmenorrhea: 'Dysmenorrhea',
  injury_wound: 'Injury / wound',
  dizziness: 'Dizziness',
  cough_colds: 'Cough / colds',
  toothache: 'Toothache',
  other: 'Other',
  others: 'Others',
};

export const OUTCOME_LABEL: Record<Outcome, string> = {
  back_to_class: 'Back to class',
  rested: 'Rested in clinic',
  sent_home: 'Sent home',
  referred: 'Referred',
};

export const STAFF_TITLES = ['Doctor', 'Head Nurse', 'Nurse'] as const;
export const titledName = (s: { name: string; title?: string }) =>
  s.title === 'Doctor' ? `Dr. ${s.name}` : s.title ? `${s.title} ${s.name}` : s.name;

/** Same inclusive ranges the API enforces (server/src/visits/constants.ts). */
export const VITAL_RANGES = {
  temperatureC: [30, 45],
  pulse: [20, 250],
  respiratoryRate: [5, 80],
  bpSystolic: [50, 260],
  bpDiastolic: [30, 160],
} as const;

// Mirrors server/src/inventory/model.ts.
export const MEDICINE_FORMS = ['tablet', 'capsule', 'syrup', 'suspension', 'sachet', 'ointment', 'cream', 'solution', 'drops', 'nebule', 'other'] as const;
export type MedicineForm = (typeof MEDICINE_FORMS)[number];

export const MOVEMENT_LABEL = { restock: 'Restocked', dispense: 'Given on a visit', return: 'Returned from a visit', adjustment: 'Adjusted' } as const;

export const medicineName = (m: { name: string; strength: string }) => `${m.name} ${m.strength}`;
export const medicineGiven = (m: { medicine: { name: string; strength: string }; quantity: number }) => `${medicineName(m.medicine)} × ${m.quantity}`;
