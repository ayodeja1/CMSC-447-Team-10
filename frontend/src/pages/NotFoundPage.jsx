import { Link } from 'react-router-dom'
import { MapPinOff } from 'lucide-react'
import AuthLayout from './AuthLayout.jsx'

export default function NotFoundPage() {
  return <AuthLayout title="Page not found" eyebrow="404">
    <div className="state-view"><MapPinOff size={26} aria-hidden="true" /><span>The page you opened does not exist or was moved.</span></div>
    <Link className="button primary inline-button" to="/projects">Go to SiteSync</Link>
  </AuthLayout>
}
