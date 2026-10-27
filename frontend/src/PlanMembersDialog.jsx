import { useEffect, useRef, useState } from 'react'
import { accountRoleLabels, canManagePlanMembers } from './ticketPermissions.js'

export default function PlanMembersDialog({ members = [], role = 'viewer', onRemove, onClose }) {
  const dialogRef = useRef(null)
  const [confirmId, setConfirmId] = useState(null)
  const [message, setMessage] = useState('')
  const isAdmin = canManagePlanMembers(role)

  useEffect(() => {
    const dialog = dialogRef.current
    if (dialog && !dialog.open) dialog.showModal()
    return () => dialog?.close()
  }, [])

  function handleRemove(member) {
    if (!isAdmin) return
    onRemove(member.id)
    setConfirmId(null)
    setMessage(`${member.name} has been removed from this plan.`)
  }

  return (
    <dialog
      ref={dialogRef}
      className="ticket-dialog plan-members-dialog"
      aria-labelledby="plan-members-heading"
      onCancel={onClose}
    >
      <div className="plan-members-header">
        <h2 id="plan-members-heading">Plan Collaborators</h2>
        <p>Manage project members and access permissions for this architectural plan.</p>
      </div>

      <div className={`plan-role-indicator ${isAdmin ? 'admin-access' : 'restricted-access'}`}>
        {isAdmin
          ? 'Administrator privileges active: you can remove members from this plan.'
          : `Viewing as ${accountRoleLabels[role] || role}: only administrators can remove people from plans.`}
      </div>

      {message && <p className="ticket-message" role="status">{message}</p>}

      <ul className="plan-members-list" aria-label="Collaborators list">
        {members.map(member => (
          <li key={member.id} className="plan-member-row">
            <div className="plan-member-info">
              <strong>{member.name}</strong>
              <small>{member.email}</small>
            </div>
            <div className="plan-member-meta">
              <span className={`member-badge badge-${member.role}`}>
                {accountRoleLabels[member.role] || member.role}
              </span>
              {isAdmin && (
                confirmId === member.id ? (
                  <div className="confirm-remove-group" role="group" aria-label="Confirm removal">
                    <span className="confirm-prompt">Remove?</span>
                    <button
                      type="button"
                      className="button danger tiny-btn"
                      onClick={() => handleRemove(member)}
                    >
                      Yes
                    </button>
                    <button
                      type="button"
                      className="button secondary tiny-btn"
                      onClick={() => setConfirmId(null)}
                    >
                      No
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    className="button secondary remove-member-btn"
                    onClick={() => { setConfirmId(member.id); setMessage('') }}
                    title={`Remove ${member.name} from this plan`}
                  >
                    Remove
                  </button>
                )
              )}
            </div>
          </li>
        ))}
      </ul>

      <div className="ticket-dialog-actions">
        <button type="button" className="button primary" onClick={onClose}>
          Done
        </button>
      </div>
    </dialog>
  )
}
