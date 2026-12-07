export const COMPLAINT_CATEGORIES = [
  'headache',
  'fever',
  'stomach_ache',
  'dysmenorrhea',
  'injury_wound',
  'dizziness',
  'cough_colds',
  'toothache',
  'other',
] as const;
export type ComplaintCategory = (typeof COMPLAINT_CATEGORIES)[number];

export const OUTCOMES = ['back_to_class', 'rested', 'sent_home', 'referred'] as const;
export type Outcome = (typeof OUTCOMES)[number];

export const VISIT_STATUSES = ['open', 'closed', 'voided'] as const;

/** Inclusive ranges; anything outside is almost certainly a typo. */
export const VITAL_RANGES = {
  temperatureC: [30, 45],
  pulse: [20, 250],
  respiratoryRate: [5, 80],
  bpSystolic: [50, 260],
  bpDiastolic: [30, 160],
} as const;
