import { useAuth } from '../auth.jsx'
import { useCrumbs } from '../layout/AppLayout.jsx'
import { roleLabels } from '../routing.js'
import { PageHeader } from '../ui.jsx'

const roles = [
  ['admin', 'Admin', ['Approve or deny new sign-ups and assign roles (Admin page → Pending approvals).', 'Create, archive and restore projects; add and remove project members.',
    'Everything a Project Manager can do on projects you are a member of.', 'Review the security audit log of role, membership and project changes.']],
  ['project_manager', 'Project Manager', ['Add sheets and upload drawing revisions (PDF or image, up to 50 MB).', 'Place tickets on drawings, assign them to project Contractors and set due dates.',
    'Edit tickets, mark them Complete or reopen them; filter All tickets and export punch list PDFs.', 'Upload and delete project documents.']],
  ['contractor', 'Contractor', ['See the tickets assigned to you on My Tasks, sorted by due date with overdue ones flagged.', 'Move your tickets to In Progress and Review; a Project Manager marks them Complete.',
    'Comment, add photo and video evidence, and draw markups on the latest drawing revision.', 'Download project documents.']],
  ['pending', 'Pending', ['New accounts wait on the Pending page until an Admin approves them; the page opens SiteSync automatically once approved.']],
]

const tools = [
  ['Pan', 'Drag the drawing to move around it. Use the zoom buttons or + and − on the keyboard; Fit drawing resets the view.'],
  ['Freehand markup', 'Draw on the drawing. Choose a layer first; layers can be hidden or shown with the chips above the drawing. Undo, redo and clear affect only your own markups and are saved immediately.'],
  ['Place ticket', 'Project Managers and Admins click a spot on the latest revision to create a ticket pinned there. Pins stay in place at every zoom level.'],
  ['Revision selector', 'Switch between uploaded revisions of a sheet. Earlier revisions are read-only.'],
  ['Save plan data / Download', 'Save the open revision’s tickets and markups as JSON, or download the original drawing file.'],
  ['Ticket statuses', 'Open → In Progress → Review → Complete. A ticket is overdue when it is not Complete and its due date has passed in the project’s time zone.'],
]

// Static help: what each role does and how the tools work.
export default function HelpPage() {
  useCrumbs([{ label: 'Help' }])
  const { me } = useAuth()
  return <>
    <PageHeader eyebrow="HELP" title="Using SiteSync" description={`You are signed in as ${roleLabels[me?.role] || 'a user'}. Every permission is also checked by the server, so options you cannot use are hidden or disabled.`} />
    <section className="panel" aria-labelledby="roles-heading"><h2 id="roles-heading">What each role does</h2>
      <div className="settings-grid">{roles.map(([key, label, tasks]) => <div key={key} className={'help-role' + (me?.role === key ? ' current' : '')}>
        <h3>{label}{me?.role === key && <span className="muted"> · your role</span>}</h3><ul>{tasks.map(task => <li key={task}>{task}</li>)}</ul></div>)}</div>
    </section>
    <section className="panel" aria-labelledby="tools-heading"><h2 id="tools-heading">Drawing workspace tools</h2>
      <dl className="help-list">{tools.map(([term, text]) => <div key={term}><dt>{term}</dt><dd>{text}</dd></div>)}</dl>
    </section>
    <section className="panel" aria-labelledby="files-heading"><h2 id="files-heading">File limits</h2>
      <ul><li>Drawings: PDF, PNG or JPEG up to 50 MB.</li><li>Photos: JPEG, PNG or HEIC up to 10 MB. Videos: MP4 or MOV up to 100 MB.</li><li>Documents: PDF, images, Word, Excel, CSV or text up to 50 MB.</li></ul>
    </section>
    <section className="panel" aria-labelledby="keys-heading"><h2 id="keys-heading">Keyboard</h2>
      <ul><li>Tab moves between controls; every page starts with a “Skip to content” link.</li><li>In the drawing viewer: + / − zoom, Page Up / Page Down change page, Ctrl+Z undo, Ctrl+Y or Ctrl+Shift+Z redo.</li><li>Esc closes dialogs.</li></ul>
    </section>
  </>
}
