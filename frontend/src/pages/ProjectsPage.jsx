import { Link } from 'react-router-dom'
import { FolderKanban } from 'lucide-react'
import { useCrumbs, useShell } from '../layout/AppLayout.jsx'
import { useAuth } from '../auth.jsx'
import { Empty, ErrorState, Loading, PageHeader } from '../ui.jsx'

export default function ProjectsPage() {
  useCrumbs([{ label: 'Projects' }])
  const { me } = useAuth()
  const { projects, projectsError, projectsLoading, reloadProjects } = useShell()
  const manager = me?.role !== 'contractor'
  return <>
    <PageHeader eyebrow="WORKSPACE" title="Projects" description="Projects you are a member of. Open a project to see its sheets, tickets and documents."
      actions={me?.role === 'admin' && <Link className="button primary" to="/admin">Create project</Link>} />
    {projectsLoading ? <Loading label="Loading projects…" /> :
      projectsError ? <ErrorState error={projectsError} onRetry={reloadProjects} /> :
      !projects.length ? <Empty title="No projects yet">You are not a member of any project. {me?.role === 'admin' ? 'Create one on the Admin page.' : 'Ask an Admin to add you to a project.'}</Empty> :
      <ul className="card-grid" aria-label="Your projects">
        {projects.map(project => <li key={project.id} className="card">
          <FolderKanban size={20} aria-hidden="true" />
          <div><h2><Link to={'/projects/' + project.id + '/sheets'}>{project.name}</Link></h2>
            <p>{project.archived ? 'Archived · read-only' : 'Active'} · {project.timezone}</p></div>
          <div className="card-links"><Link to={'/projects/' + project.id + '/sheets'}>Sheets</Link>
            {manager && <Link to={'/projects/' + project.id + '/tickets'}>Tickets</Link>}
            <Link to={'/projects/' + project.id + '/documents'}>Documents</Link></div>
        </li>)}
      </ul>}
  </>
}
