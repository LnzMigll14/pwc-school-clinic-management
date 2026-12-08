import type { ComplaintCategory, MedicineForm, Outcome } from './labels';

export interface User {
  _id: string;
  role: 'staff' | 'student';
  name: string;
  title?: 'Doctor' | 'Head Nurse' | 'Nurse';
  email?: string;
  studentNumber?: string;
  student?: string;
  mustChangePassword: boolean;
  active: boolean;
}

export interface Guardian { name: string; relationship: string; phone: string; email?: string }

export interface Student {
  _id: string;
  studentNumber: string;
  firstName: string;
  middleName?: string;
  lastName: string;
  sex: 'F' | 'M';
  birthDate: string;
  program: string;
  yearLevel: number;
  contactNumber?: string;
  guardian: Guardian;
  allergies: string[];
  conditions: string[];
  updatedAt?: string;
}

export interface Vitals { bpSystolic?: number; bpDiastolic?: number; temperatureC?: number; pulse?: number; respiratoryRate?: number }

export interface StaffRef { _id: string; name: string; title?: User['title'] }

export interface Visit {
  _id: string;
  student: string | Pick<Student, '_id' | 'studentNumber' | 'firstName' | 'lastName'>;
  handledBy: StaffRef | string;
  timeIn: string;
  timeOut?: string;
  complaintCategory: ComplaintCategory;
  complaintText: string;
  vitals?: Vitals;
  assessment?: string;
  treatment?: string;
  outcome?: Outcome;
  referralNote?: string;
  status: 'open' | 'closed' | 'voided';
  voidReason?: string;
  voidedAt?: string;
  voidedBy?: StaffRef | string;
  medicines?: VisitMedicine[]; // missing on older data and on students' voided visits
}

export type MedicineRef = Pick<Medicine, '_id' | 'name' | 'strength' | 'form' | 'unit'>;
export interface VisitMedicine { medicine: MedicineRef; quantity: number; allocations?: { batch: string; quantity: number }[] }

export interface StockSummary { onHand: number; expiredQuantity: number; nearestExpiry: string | null; lowStock: boolean; expiringSoon: boolean; hasExpired: boolean }

export interface Medicine {
  _id: string;
  name: string;
  strength: string;
  form: MedicineForm;
  unit: string;
  lowStockThreshold: number;
  active: boolean;
}
export type MedicineWithStock = Medicine & StockSummary;

export interface Batch { _id: string; batchNo?: string; initialQuantity: number; quantity: number; expiryDate: string; receivedAt: string; expired: boolean }

export interface Movement {
  _id: string;
  batch?: string;
  type: 'restock' | 'dispense' | 'return' | 'adjustment';
  quantity: number;
  visit?: { _id: string; student: string } | string;
  reason?: string;
  actor: StaffRef;
  at: string;
}

export interface InventoryAlerts { lowStock: AlertItem[]; expiringSoon: AlertItem[]; expired: AlertItem[] }
type AlertItem = { medicine: Medicine; summary: StockSummary };

export interface VisitHistory { visits: Visit[]; counts: { total: number; thisMonth: number } }

export interface AuditEntry {
  _id: string;
  actor: StaffRef;
  action: string;
  changes?: Record<string, { from: unknown; to: unknown }>; // omitted when empty (Mongoose minimize)
  note?: string;
  at: string;
}
