// Dev only: realistic worst-case records added on top of the demo seed (`npm run dev:worst`).
// Every value is something a real clinic could produce; together they stress the UI's layouts.
import { startOfManilaDay } from '../lib/manilaTime.js';
import { Student } from '../students/model.js';
import { User } from '../users/model.js';
import { Visit } from '../visits/model.js';

const LONG_COMPLAINT =
  'Student reports a throbbing headache on the left side that started during the 7:30 AM class and has been getting worse since. ' +
  'She says she only slept about three hours because of a group project deadline, skipped breakfast, and drank two cans of energy drink. ' +
  'Light from the projector made it worse. She also mentions mild nausea, no vomiting, and some blurring of vision that comes and goes. ' +
  'Similar episodes happened twice last month, both during exam week, and went away after sleeping. ' +
  'No fever, no recent head injury, no new medicines. Mother has a history of migraine. ' +
  'She asked to be excused from the afternoon laboratory class and wants a note for her professor.';

export async function addWorstCase(passwordHash: string, now = new Date()) {
  const staff = await User.insertMany([
    { role: 'staff', name: 'Ma. Concepcion Esperanza Villanueva-Dela Cruz', title: 'Head Nurse', email: 'maria.concepcion.villanueva-delacruz@pwc-clinic.test', passwordHash },
    { role: 'staff', name: 'Jo Uy', title: 'Nurse', email: 'j.uy@pwc-clinic.test', passwordHash, active: false },
  ]);
  const handler = staff[0]._id;

  const guardian = (name: string, email?: string) => ({ name, relationship: 'Mother', phone: '09171234567', email });
  const students = await Student.insertMany([
    {
      studentNumber: '2021-00042',
      firstName: 'María José Concepción',
      middleName: 'de los Santos',
      lastName: 'Villanueva-Montenegro y Fernández',
      sex: 'F',
      birthDate: new Date('2001-02-28'),
      program: 'Bachelor of Science in Hospitality Management major in Culinary Arts and Kitchen Operations',
      yearLevel: 5,
      contactNumber: '+63 917 123 4567 (Globe) / 0999 765 4321 (Smart)',
      guardian: { name: 'Bartholomew Fitzgerald Villanueva-Montenegro', relationship: 'Legal guardian (maternal grandfather)', phone: '+63 82 224 1234 loc. 205', email: 'bartholomew.fitzgerald.villanueva@northwind-industries-holdings.example.com' },
      allergies: ['Penicillin', 'Amoxicillin', 'Cephalosporins', 'Mefenamic acid', 'Ibuprofen', 'Aspirin', 'Shrimp', 'Crab', 'Peanuts', 'Latex', 'Sulfonamides (sulfa drugs)', 'Dust mites'],
      conditions: ['Asthma (uses salbutamol inhaler as needed)', 'Iron-deficiency anemia', 'Migraine with aura', 'G6PD deficiency'],
    },
    { studentNumber: '2025-00007', firstName: 'Jo', lastName: 'Uy', sex: 'M', birthDate: new Date('2007-06-01'), program: 'BSN', yearLevel: 1, guardian: guardian('Li Uy'), allergies: [], conditions: [] },
    { studentNumber: '2024-31337', firstName: 'Đặng Thị Ngọc', lastName: 'Hân', sex: 'F', birthDate: new Date('2005-09-10'), program: 'AB Communication', yearLevel: 2, guardian: guardian("Seán O'Brien-Ó Súilleabháin"), allergies: ['Seafood'], conditions: [] },
    { studentNumber: '2023-12345', firstName: 'jose protacio', middleName: 'mercado', lastName: 'rizal jr.', sex: 'M', birthDate: new Date('2004-06-19'), program: 'BS Information Technology', yearLevel: 3, guardian: guardian('teodora alonso'), allergies: [], conditions: ['<b>Hypertension</b> & "borderline" diabetes'] },
  ]);
  await User.insertMany(students.map((s) => ({ role: 'student', name: `${s.firstName} ${s.lastName}`, studentNumber: s.studentNumber, student: s._id, passwordHash })));
  const [long, short, viet, lower] = students;

  const today = startOfManilaDay(now).getTime();
  const at = (minsAgo: number) => new Date(Math.max(now.getTime() - minsAgo * 60_000, today + 450 * 60_000));
  const closed = (student: unknown, minsAgo: number, extra: Record<string, unknown> = {}) => ({
    student, handledBy: handler, timeIn: at(minsAgo), timeOut: at(minsAgo - 20), complaintCategory: 'fever', complaintText: 'Fever', assessment: 'Low-grade fever', treatment: 'Rest', outcome: 'back_to_class', status: 'closed', ...extra,
  });
  await Visit.insertMany([
    // In the clinic right now: long, short, diacritics, lowercase.
    { student: long._id, handledBy: handler, timeIn: at(5), complaintCategory: 'headache', complaintText: LONG_COMPLAINT, status: 'open', vitals: { bpSystolic: 138, bpDiastolic: 92, temperatureC: 37.4, pulse: 112, respiratoryRate: 24 } },
    { student: short._id, handledBy: handler, timeIn: at(8), complaintCategory: 'other', complaintText: 'Eye', status: 'open' },
    { student: viet._id, handledBy: handler, timeIn: at(12), complaintCategory: 'dizziness', complaintText: 'Chóng mặt — dizzy after PE', status: 'open' },
    { student: lower._id, handledBy: staff[1]._id, timeIn: at(15), complaintCategory: 'injury_wound', complaintText: '<script>alert(1)</script> cut on finger & "bleeding"', status: 'open' },
    // History for the long-name student: referral with a long note, a voided entry with a long reason.
    closed(long._id, 600, {
      complaintCategory: 'stomach_ache', outcome: 'referred', assessment: 'Acute abdominal pain, right lower quadrant, rule out appendicitis; rebound tenderness present',
      treatment: 'Nothing by mouth, vital signs monitored every 15 minutes, guardian informed by phone at 2:40 PM',
      referralNote: 'Referred to Southern Philippines Medical Center Emergency Room via school service vehicle accompanied by Nurse Villanueva-Dela Cruz for surgical evaluation',
    }),
    closed(long._id, 700, { status: 'voided', voidReason: 'Entered under the wrong student: this was for her classmate with the same surname in BS Hospitality Management 5', voidedBy: handler, voidedAt: at(650) }),
    // An outbreak day: 60 visits today pushes the counts to three digits in the month and stresses the heatmap.
    ...Array.from({ length: 60 }, (_, i) => closed([long, short, viet, lower][i % 4]._id, 30 + i * 4, { outcome: i % 3 ? 'sent_home' : 'back_to_class' })),
  ]);
}
