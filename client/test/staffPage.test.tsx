import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { mockApi, renderApp, staffUser, type Routes } from './util';

const doctor = { _id: 'd1', role: 'staff', name: 'Maria Lourdes Reyes', title: 'Doctor', email: 'reyes@x.test', active: true, mustChangePassword: false };

function setup(extra: Routes = {}) {
  return mockApi({
    'GET /api/auth/me': [200, { user: staffUser }],
    'GET /api/visits?status=open': [200, { visits: [], total: 0 }],
    'GET /api/staff': [200, { staff: [staffUser, doctor] }],
    ...extra,
  });
}

const rowOf = async (name: RegExp) => (await screen.findByText(name)).closest('li') as HTMLElement;

test('own row has no deactivate button', async () => {
  setup();
  renderApp('/staff');
  const mine = await rowOf(/Nurse Ana Santos/);
  expect(within(mine).getByText('(you)')).toBeInTheDocument();
  expect(within(mine).queryByRole('button', { name: 'Deactivate' })).not.toBeInTheDocument();
  const other = await rowOf(/Dr\. Maria Lourdes Reyes/);
  expect(within(other).getByRole('button', { name: 'Deactivate' })).toBeInTheDocument();
});

async function openAdd() {
  await userEvent.click(await screen.findByRole('button', { name: 'Add staff' }));
  const dialog = screen.getByRole('dialog');
  await userEvent.type(within(dialog).getByLabelText('Name'), 'Teresita Cruz');
  await userEvent.click(within(dialog).getByRole('button', { name: 'Head Nurse' }));
  await userEvent.type(within(dialog).getByLabelText('Email'), 'cruz@x.test');
  await userEvent.click(within(dialog).getByRole('button', { name: 'Add staff' }));
}

test('add staff shows temp password once', async () => {
  const { calls } = setup({ 'POST /api/staff': [201, { user: { ...doctor, _id: 'h1', name: 'Teresita Cruz', title: 'Head Nurse' }, tempPassword: 'Tq8-zz2-Mn4p' }] });
  renderApp('/staff');
  await openAdd();
  expect(calls.find((c) => c.method === 'POST')!.body).toEqual({ name: 'Teresita Cruz', title: 'Head Nurse', email: 'cruz@x.test' });
  const dialog = await screen.findByRole('dialog', { name: 'Staff account added' });
  expect(within(dialog).getByText('Tq8-zz2-Mn4p')).toBeInTheDocument();
  await userEvent.click(within(dialog).getByRole('button', { name: 'Done' }));
  await waitFor(() => expect(screen.queryByText('Tq8-zz2-Mn4p')).not.toBeInTheDocument());
});

test('409 duplicate email shows under Email', async () => {
  setup({ 'POST /api/staff': [409, { error: { code: 'DUPLICATE', message: 'A record with that value already exists', details: [{ path: 'email', message: 'Already in use' }] } }] });
  renderApp('/staff');
  await openAdd();
  const email = within(screen.getByRole('dialog')).getByLabelText('Email');
  await waitFor(() => expect(email).toHaveAccessibleDescription('Already in use'));
  expect(email).toHaveValue('cruz@x.test');
});

test('deactivate confirms with a toast whose Undo reactivates', async () => {
  const { calls } = setup({ 'PATCH /api/staff/d1': (body) => [200, { user: { ...doctor, ...body } }] });
  renderApp('/staff');
  await userEvent.click(within(await rowOf(/Dr\. Maria Lourdes Reyes/)).getByRole('button', { name: 'Deactivate' }));
  await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Deactivate' }));
  const toast = await screen.findByText('Dr. Maria Lourdes Reyes deactivated');
  await userEvent.click(within(toast.closest('li') as HTMLElement).getByRole('button', { name: 'Undo' }));
  await waitFor(() => expect(calls.filter((c) => c.method === 'PATCH').map((c) => c.body)).toEqual([{ active: false }, { active: true }]));
});

test('deactivate asks first, and Cancel changes nothing', async () => {
  const { calls } = setup();
  renderApp('/staff');
  await userEvent.click(within(await rowOf(/Dr\. Maria Lourdes Reyes/)).getByRole('button', { name: 'Deactivate' }));
  const dialog = screen.getByRole('dialog', { name: 'Deactivate Dr. Maria Lourdes Reyes?' });
  expect(within(dialog).getByRole('button', { name: 'Cancel' })).toHaveFocus();
  await userEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  expect(calls.some((c) => c.method === 'PATCH')).toBe(false);
});

test('reset password runs only after confirming', async () => {
  const { calls } = setup({ 'POST /api/staff/d1/reset-password': [200, { tempPassword: 'Zx9-aa1-Qq2w' }] });
  renderApp('/staff');
  await userEvent.click(within(await rowOf(/Dr\. Maria Lourdes Reyes/)).getByRole('button', { name: 'Reset password' }));
  expect(calls.some((c) => c.method === 'POST')).toBe(false);
  await userEvent.click(within(screen.getByRole('dialog', { name: /Reset .* password\?/ })).getByRole('button', { name: 'Reset password' }));
  expect(await screen.findByText('Zx9-aa1-Qq2w')).toBeInTheDocument();
});

test('Tab and Shift+Tab stay inside an open dialog', async () => {
  setup();
  renderApp('/staff');
  await userEvent.click(await screen.findByRole('button', { name: 'Add staff' }));
  const dialog = screen.getByRole('dialog');
  const name = within(dialog).getByLabelText('Name');
  const submit = within(dialog).getByRole('button', { name: 'Add staff' });
  expect(name).toHaveFocus();
  await userEvent.tab({ shift: true });
  expect(submit).toHaveFocus();
  await userEvent.tab();
  expect(name).toHaveFocus();
});

test('the temporary password stays up until Done', async () => {
  setup({ 'POST /api/staff/d1/reset-password': [200, { tempPassword: 'Zx9-aa1-Qq2w' }] });
  renderApp('/staff');
  await userEvent.click(within(await rowOf(/Dr\. Maria Lourdes Reyes/)).getByRole('button', { name: 'Reset password' }));
  await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Reset password' }));
  const dialog = await screen.findByRole('dialog', { name: 'Password reset' });
  await userEvent.keyboard('{Escape}');
  await userEvent.click(dialog.parentElement as HTMLElement);
  expect(screen.getByText('Zx9-aa1-Qq2w')).toBeInTheDocument();
  await userEvent.click(within(dialog).getByRole('button', { name: 'Done' }));
  await waitFor(() => expect(screen.queryByText('Zx9-aa1-Qq2w')).not.toBeInTheDocument());
});
