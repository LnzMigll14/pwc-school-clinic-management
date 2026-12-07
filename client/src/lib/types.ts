import type { ComplaintCategory, Outcome } from './labels';

export type Ref<T> = T; // populated references from the API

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
}

export interface VisitHistory { visits: Visit[]; counts: { total: number; thisMonth: number } }

export interface AuditEntry {
  _id: string;
  actor: StaffRef;
  action: string;
  changes?: Record<string, { from: unknown; to: unknown }>; // omitted when empty (Mongoose minimize)
  note?: string;
  at: string;
}
