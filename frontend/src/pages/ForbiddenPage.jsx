import { Link } from 'react-router-dom'
import { ShieldAlert } from 'lucide-react'

export default function ForbiddenPage() {
  return <div className="state-view error page-state" role="alert">
    <ShieldAlert size={28} aria-hidden="true" />
    <strong>403 · You do not have access to this page</strong>
    <span>Your role does not include this area. If you need it, ask an Admin to change your role.</span>
    <Link className="button secondary inline-button" to="/projects">Back to projects</Link>
  </div>
}
