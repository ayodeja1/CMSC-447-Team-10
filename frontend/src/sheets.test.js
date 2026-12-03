import test from 'node:test'
import assert from 'node:assert/strict'
import { groupSheets, latestRevision, sheetLabel } from './sheets.js'

test('sheets group by discipline in standard order and sort by number', () => {
  const groups = groupSheets([
    { title: 'Roof', sheetNumber: 'S-201', discipline: 'Structural' }, { title: 'Level 2', sheetNumber: 'A-102', discipline: 'Architectural' },
    { title: 'Level 10', sheetNumber: 'A-110', discipline: 'Architectural' }, { title: 'Notes', sheetNumber: '', discipline: 'Unknown' },
  ])
  assert.deepEqual(groups.map(group => group.discipline), ['Architectural', 'Structural', 'General'])
  assert.deepEqual(groups[0].sheets.map(sheet => sheet.sheetNumber), ['A-102', 'A-110'])
  assert.deepEqual(groupSheets([]), [])
})

test('labels and latest revision', () => {
  assert.equal(sheetLabel({ sheetNumber: 'A-101', title: 'Plan' }), 'A-101 · Plan'); assert.equal(sheetLabel({ title: 'Plan' }), 'Plan')
  assert.equal(latestRevision({ revisions: [{ revisionNo: 2 }, { revisionNo: 1 }] }).revisionNo, 2); assert.equal(latestRevision({ revisions: [] }), null)
})
