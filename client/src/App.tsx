import { BrowserRouter, Route, Routes } from 'react-router';
import { ToastProvider } from './components/Toast';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AuthProvider } from './auth/AuthProvider';
import { AppShell } from './components/AppShell';
import { HomeRedirect, RequireGuest, RequireStaff, RequireStudent, RequireUser } from './auth/guards';
import Login from './pages/Login';
import ChangePassword from './pages/ChangePassword';
import Dashboard from './pages/staff/Dashboard';
import Students from './pages/staff/Students';
import StudentProfile from './pages/staff/StudentProfile';
import StudentForm from './pages/staff/StudentForm';
import VisitForm from './pages/staff/VisitForm';
import Visits from './pages/staff/Visits';
import Staff from './pages/staff/Staff';
import Inventory from './pages/staff/Inventory';
import MedicinePage from './pages/staff/Medicine';
import MyRecords from './pages/student/MyRecords';

const staff = (el: React.ReactNode) => (
  <RequireStaff>
    <AppShell>{el}</AppShell>
  </RequireStaff>
);

export function AppRoutes() {
  return (
    <ToastProvider>
      <Routes>
        <Route
          path="/login"
          element={
            <RequireGuest>
              <Login />
            </RequireGuest>
          }
        />
        <Route
          path="/change-password"
          element={
            <RequireUser>
              <ChangePassword />
            </RequireUser>
          }
        />
        <Route path="/" element={staff(<Dashboard />)} />
        <Route path="/visits" element={staff(<Visits />)} />
        <Route path="/visits/new" element={staff(<VisitForm />)} />
        <Route path="/visits/:id/edit" element={staff(<VisitForm />)} />
        <Route path="/students" element={staff(<Students />)} />
        <Route path="/students/new" element={staff(<StudentForm />)} />
        <Route path="/students/:id" element={staff(<StudentProfile />)} />
        <Route path="/students/:id/edit" element={staff(<StudentForm />)} />
        <Route path="/staff" element={staff(<Staff />)} />
        <Route path="/inventory" element={staff(<Inventory />)} />
        <Route path="/inventory/:id" element={staff(<MedicinePage />)} />
        <Route
          path="/me"
          element={
            <RequireStudent>
              <MyRecords />
            </RequireStudent>
          }
        />
        <Route path="*" element={<HomeRedirect />} />
      </Routes>
    </ToastProvider>
  );
}

const queryClient = new QueryClient({ defaultOptions: { queries: { retry: 1, refetchOnWindowFocus: false } } });

export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <AuthProvider>
          <AppRoutes />
        </AuthProvider>
      </BrowserRouter>
    </QueryClientProvider>
  );
}
