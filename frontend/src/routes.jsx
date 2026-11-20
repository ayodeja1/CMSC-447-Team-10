import { Navigate, Route, Routes } from 'react-router-dom'
import { RequireAuth, useAuth } from './auth.jsx'
import { homeFor, managerRoles } from './routing.js'
import AppLayout from './layout/AppLayout.jsx'
import SignInPage from './pages/SignInPage.jsx'
import SignUpPage from './pages/SignUpPage.jsx'
import PendingPage from './pages/PendingPage.jsx'
import NotFoundPage from './pages/NotFoundPage.jsx'
import ProjectsPage from './pages/ProjectsPage.jsx'
import DocumentsPage from './pages/DocumentsPage.jsx'
import NotificationsPage from './pages/NotificationsPage.jsx'
import HelpPage from './pages/HelpPage.jsx'
import { ForgotPasswordPage, ResetPasswordPage } from './pages/PasswordPages.jsx'
import SettingsPage from './pages/SettingsPage.jsx'
import AdminPage from './pages/AdminPage.jsx'
import SheetsPage from './pages/SheetsPage.jsx'
import WorkspacePage from './pages/WorkspacePage.jsx'
import TicketsPage from './pages/TicketsPage.jsx'
import TicketPage from './pages/TicketPage.jsx'
import MyTasksPage from './pages/MyTasksPage.jsx'
import { Loading } from './ui.jsx'

function Home() {
  const { me, loading } = useAuth()
  if (loading) return <div className="auth-page"><Loading /></div>
  return <Navigate to={me ? homeFor(me) : '/signin'} replace />
}

const guarded = (element, roles) => <RequireAuth roles={roles}>{element}</RequireAuth>

export default function AppRoutes() {
  return <Routes>
    <Route path="/" element={<Home />} />
    <Route path="/signin" element={<SignInPage />} />
    <Route path="/signup" element={<SignUpPage />} />
    <Route path="/forgot-password" element={<ForgotPasswordPage />} />
    <Route path="/reset-password" element={<ResetPasswordPage />} />
    <Route path="/pending" element={<PendingPage />} />
    <Route element={guarded(<AppLayout />)}>
      <Route path="/projects" element={<ProjectsPage />} />
      <Route path="/projects/:id" element={<Navigate to="sheets" replace />} />
      <Route path="/projects/:id/sheets" element={<SheetsPage />} />
      <Route path="/projects/:id/sheets/:sheetId" element={<WorkspacePage />} />
      <Route path="/projects/:id/tickets" element={guarded(<TicketsPage />, managerRoles)} />
      <Route path="/projects/:id/tickets/:ticketId" element={<TicketPage />} />
      <Route path="/projects/:id/documents" element={<DocumentsPage />} />
      <Route path="/my-tasks" element={guarded(<MyTasksPage />, ['contractor'])} />
      <Route path="/notifications" element={<NotificationsPage />} />
      <Route path="/help" element={<HelpPage />} />
      <Route path="/settings" element={<SettingsPage />} />
      <Route path="/admin" element={guarded(<AdminPage />, ['admin'])} />
    </Route>
    <Route path="*" element={<NotFoundPage />} />
  </Routes>
}
