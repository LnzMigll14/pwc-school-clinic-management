import request from 'supertest';
import { createApp } from '../src/app.js';
import { User } from '../src/users/model.js';
import { hashPassword } from '../src/auth/password.js';

let counter = 0;
export const TEST_PASSWORD = 'Password123!';

export async function createStaff(overrides: Record<string, unknown> = {}) {
  counter++;
  const user = await User.create({
    role: 'staff',
    name: `Staff ${counter}`,
    title: 'Nurse',
    email: `staff${counter}@test.local`,
    passwordHash: await hashPassword(TEST_PASSWORD),
    mustChangePassword: false,
    ...overrides,
  });
  return { user, password: TEST_PASSWORD };
}

/** Logs in through the real route and returns an agent that keeps the cookie. */
export async function loginAs(user: { role: string; email?: string | null; studentNumber?: string | null }, password: string) {
  const agent = request.agent(createApp());
  const res =
    user.role === 'staff'
      ? await agent.post('/api/auth/staff/login').send({ email: user.email, password })
      : await agent.post('/api/auth/student/login').send({ studentNumber: user.studentNumber, password });
  if (res.status !== 200) throw new Error(`login failed: ${res.status} ${JSON.stringify(res.body)}`);
  return agent;
}

export function studentInput(overrides: Record<string, unknown> = {}) {
  counter++;
  return {
    studentNumber: `2024-${String(counter).padStart(5, '0')}`,
    firstName: 'Juan',
    lastName: `Dela Cruz ${counter}`,
    sex: 'M',
    birthDate: '2005-04-12',
    program: 'BS Information Technology',
    yearLevel: 2,
    guardian: { name: 'Rosa Dela Cruz', relationship: 'Mother', phone: '09171234567', email: 'rosa@test.local' },
    allergies: [],
    conditions: [],
    ...overrides,
  };
}

/** Creates a Student and its login account directly in the DB. */
export async function createStudentWithAccount(overrides: Record<string, unknown> = {}) {
  const { Student } = await import('../src/students/model.js');
  const student = await Student.create(studentInput(overrides));
  const user = await User.create({
    role: 'student',
    name: `${student.firstName} ${student.lastName}`,
    studentNumber: student.studentNumber,
    student: student._id,
    passwordHash: await hashPassword(TEST_PASSWORD),
    mustChangePassword: false,
  });
  return { student, user, password: TEST_PASSWORD };
}
