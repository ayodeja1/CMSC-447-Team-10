# Documentation

Project documentation and final Sprint 3 deliverables.

## Structure

| Path | Contents |
| --- | --- |
| `SRS-V3.md` | Reviewable source for the final Software Requirements Specification |
| `SDD-FINAL.md` | Reviewable source for the final System Design Document |
| `final/` | Submission-ready Word exports of the SRS and SDD |
| `figures/` | Architecture, ER, and role-workflow figures used by both documents |
| `E2E-TEST-SCRIPT.md` | Manual role walkthrough, SCRUM-71 two-device test, and demo flow |
| `SETUP.md` / `DEPLOY.md` | Local and production procedures |
| `RLS-REVIEW.md` | Measured authorization matrix and gap resolution |
| `JIRA-EVIDENCE.md` | Test evidence organized for Jira |

## Conventions

- Prefer Markdown for written documents so changes are reviewable in pull
  requests.
- Name files with the sprint or topic first, for example
  `sprint-1-report.md`.
- Export diagrams to an image or PDF alongside the source file so reviewers do
  not need the authoring tool.
- Rebuild Word artifacts with `scripts/build_final_docs.py` after changing the
  SRS, SDD, or generated figures, then render and visually inspect every page.
