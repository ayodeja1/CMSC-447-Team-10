import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react'
import { Link, NavLink, Outlet, useNavigate, useParams } from 'react-router-dom'
import {
  Bell, ChevronDown, ChevronRight, CircleHelp, ClipboardList, FolderOpen, Layers3, ListChecks,
  LogOut, Moon, Settings2, ShieldCheck, Sun,
} from 'lucide-react'
import { api } from '../api.js'
import { useAuth } from '../auth.jsx'
import { initials, navItems, roleLabels } from '../routing.js'

const ShellContext = createContext(null)
export function useShell() { return useContext(ShellContext) }

// Pages call this to set the top-bar breadcrumb: [{ label, to? }, …].
export function useCrumbs(crumbs) {
  const { setCrumbs } = useShell()
  const key = JSON.stringify(crumbs)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { setCrumbs(crumbs) }, [key, setCrumbs])
}

const icons = { sheets: Layers3, tickets: ClipboardList, tasks: ListChecks, documents: FolderOpen, notifications: Bell, help: CircleHelp, settings: Settings2, admin: ShieldCheck }
const lastProjectKey = 'sitesync-last-project'

export function useTheme() {
  const [theme, setTheme] = useState(() => { try { return window.localStorage.getItem('sitesync-theme') || 'light' } catch { return 'light' } })
  useEffect(() => {
    document.documentElement.dataset.theme = theme
    try { window.localStorage.setItem('sitesync-theme', theme) } catch { /* private mode */ }
  }, [theme])
  return [theme, setTheme]
}

export default function AppLayout() {
  const { me, signOut } = useAuth()
  const navigate = useNavigate()
  const params = useParams()
  const [theme, setTheme] = useTheme()
  const [crumbs, setCrumbs] = useState([])
  const [projects, setProjects] = useState([])
  const [projectsError, setProjectsError] = useState('')
  const [projectsLoading, setProjectsLoading] = useState(true)
  const [unread, setUnread] = useState(0)
  const [switcherOpen, setSwitcherOpen] = useState(false)
  const switcher = useRef(null)
  const stored = (() => { try { return window.localStorage.getItem(lastProjectKey) || '' } catch { return '' } })()
  const projectId = params.id || (projects.some(project => project.id === stored) ? stored : projects[0]?.id) || ''
  const project = projects.find(item => item.id === projectId)

  useEffect(() => { if (params.id) try { window.localStorage.setItem(lastProjectKey, params.id) } catch { /* ignore */ } }, [params.id])

  const reloadProjects = useCallback(async () => {
    try { setProjects((await api('/projects')).projects); setProjectsError('') }
    catch (error) { setProjectsError(error.message) }
    finally { setProjectsLoading(false) }
  }, [])
  const refreshUnread = useCallback(async () => {
    try { setUnread((await api('/notifications/unread-count')).count) } catch { /* the badge is optional */ }
  }, [])
  useEffect(() => { void reloadProjects(); void refreshUnread() }, [reloadProjects, refreshUnread])
  useEffect(() => {
    const timer = window.setInterval(refreshUnread, 60000)
    return () => window.clearInterval(timer)
  }, [refreshUnread])
  useEffect(() => {
    if (!switcherOpen) return undefined
    const close = event => { if (!switcher.current?.contains(event.target)) setSwitcherOpen(false) }
    const escape = event => { if (event.key === 'Escape') setSwitcherOpen(false) }
    document.addEventListener('pointerdown', close); document.addEventListener('keydown', escape)
    return () => { document.removeEventListener('pointerdown', close); document.removeEventListener('keydown', escape) }
  }, [switcherOpen])

  async function logout() { await signOut(); navigate('/signin', { replace: true }) }

  const shell = { setCrumbs, projects, project, projectId, reloadProjects, projectsError, projectsLoading, unread, refreshUnread }
  return <ShellContext.Provider value={shell}>
    <div className="app-shell">
      <a className="skip-link" href="#main-content">Skip to content</a>
      <aside className="sidebar" aria-label="Main navigation">
        <Link to="/projects" className="brand"><div className="brand-mark"><Layers3 size={19} /></div><span>SiteSync</span></Link>
        <div className="project-switcher" ref={switcher}>
          <button className="project-switch" aria-haspopup="listbox" aria-expanded={switcherOpen} onClick={() => setSwitcherOpen(open => !open)}>
            <span className="project-avatar">{project ? initials(project.name) : '–'}</span>
            <span className="project-label"><strong>{project?.name || 'No project selected'}</strong><small>{project ? project.archived ? 'Archived · read-only' : project.timezone : projects.length ? 'Choose a project' : 'No projects yet'}</small></span>
            <ChevronDown size={16} />
          </button>
          {switcherOpen && <ul className="project-menu" role="listbox" aria-label="Projects">
            {projects.map(item => <li key={item.id}><button role="option" aria-selected={item.id === projectId} onClick={() => { setSwitcherOpen(false); navigate('/projects/' + item.id + '/sheets') }}>{item.name}{item.archived && ' (archived)'}</button></li>)}
            <li><button role="option" aria-selected={false} onClick={() => { setSwitcherOpen(false); navigate('/projects') }}>All projects…</button></li>
          </ul>}
        </div>
        <nav className="nav-section"><div className="section-title">WORKSPACE</div>
          {navItems(me, projectId).map(item => {
            const Icon = icons[item.key]
            return <NavLink key={item.key} to={item.to} className={({ isActive }) => 'nav-item' + (isActive ? ' active' : '')}>
              <Icon size={17} aria-hidden="true" />{item.label}
              {item.key === 'notifications' && unread > 0 && <span className="nav-count unread" aria-label={unread + ' unread'}>{unread > 99 ? '99+' : unread}</span>}
            </NavLink>
          })}
        </nav>
        <div className="sidebar-bottom">
          <div className="profile"><div className="profile-avatar" aria-hidden="true">{initials(me?.displayName || me?.email)}</div>
            <div><strong>{me?.displayName || me?.email}</strong><small>{roleLabels[me?.role] || 'Account'}</small></div>
            <button className="icon-button" aria-label="Sign out" title="Sign out" onClick={logout}><LogOut size={17} /></button>
          </div>
        </div>
      </aside>
      <div className="main-area">
        <header className="topbar">
          <nav className="breadcrumbs" aria-label="Breadcrumb">
            {crumbs.map((crumb, index) => <span key={index} className="crumb">
              {index > 0 && <ChevronRight size={15} aria-hidden="true" />}
              {crumb.to && index < crumbs.length - 1 ? <Link to={crumb.to}>{crumb.label}</Link> : <strong aria-current={index === crumbs.length - 1 ? 'page' : undefined}>{crumb.label}</strong>}
            </span>)}
          </nav>
          <div className="top-actions">
            <Link className="icon-button" to="/notifications" aria-label={unread ? `Notifications, ${unread} unread` : 'Notifications'}><Bell size={18} />{unread > 0 && <i className="notification-dot" />}</Link>
            <button className="icon-button theme-toggle" aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`} aria-pressed={theme === 'dark'} onClick={() => setTheme(current => current === 'dark' ? 'light' : 'dark')}>{theme === 'dark' ? <Sun size={18} /> : <Moon size={18} />}</button>
            <div className="top-divider" /><Link className="help-button" to="/help"><CircleHelp size={17} />Help</Link>
          </div>
        </header>
        <main className="content" id="main-content" tabIndex={-1}><Outlet /></main>
      </div>
    </div>
  </ShellContext.Provider>
}
