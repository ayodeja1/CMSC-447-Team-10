import { disciplines } from './validation.js'

// Groups sheets by discipline in the standard order, sorted by sheet number.
export function groupSheets(sheets) {
  const groups = new Map(disciplines.map(name => [name, []]))
  for (const sheet of sheets || []) (groups.get(sheet.discipline) || groups.get('General')).push(sheet)
  const byNumber = (a, b) => (a.sheetNumber || '~').localeCompare(b.sheetNumber || '~', undefined, { numeric: true }) || a.title.localeCompare(b.title)
  return [...groups.entries()].filter(([, list]) => list.length).map(([discipline, list]) => ({ discipline, sheets: [...list].sort(byNumber) }))
}

export const sheetLabel = sheet => [sheet?.sheetNumber, sheet?.title].filter(Boolean).join(' · ')
export const latestRevision = sheet => sheet?.revisions?.[0] || null
