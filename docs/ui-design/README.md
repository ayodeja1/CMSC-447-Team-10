# SiteSync — User Interface Design Document (Version 2)

**Course:** CMSC 447 Software Engineering I · UMBC · Fall 2026  
**Team:** Team 10 (Ayodeji Adesina, Zakari James, Rukvith Challa)  
**Document dated:** November 15, 2026  
**Submission:** Submitted in Blackboard November 15, 2026; grade not yet shown at the time this index was written.

## Source of truth

The shared, complete file is the [SiteSync UI Document (Google Drive)](https://docs.google.com/document/d/1TeK9K91nqU7rSwMLKC_JIjAIYVfuONnL/edit). This GitHub file is a discoverability and traceability index, **not** a substitute for the full team document, its screenshots/mockups, or required Google Drive sharing.

## What the document covers

- Purpose, intended audience, and references (Section 1).
- Screen layout, reusable components, role-based controls, error handling, and navigation (Section 2).
- Navigation diagram, screen inventory, and walkthroughs (Section 3).
- Field types, limits, allowed formats, validation messages, and implementation status (Section 4).
- Customer/team sign-off areas and contributions appendix.

### Implemented versus planned screens

The document identifies **S1–S5** as screens in the current prototype: Drawing Workspace, Account Sign-In, Place a Ticket, Ticket Details, and Sheet Information.

It identifies **S6–S10** as **planned Sprint 3 mockups**: Contractor Tasks, Sign Up, Media Gallery, Admin and Plan Members, and Export Report. A Plan Collaborators dialog is described as existing in code but not yet linked into the interface. The document should not be taken as evidence that S6–S10 are implemented or released.

Role picker behavior in Local preview is a demonstration, not a way to change real account permissions. Account-ticket permissions are designed to be enforced by authenticated membership and server-side authorization.

## Contribution tracking

- **Ayodeji Adesina:** Section 1.1 (purpose) and Sections 2.1–2.5 (layout, common controls, role display, error handling, navigation).
- **Zakari James:** Sections 3 (walkthrough) and 4 (data validation), as attributed in the shared document.
- The remaining document sections and approvals are team-owned; check the live Google Drive copy for their current status.

**Jira:** [SCRUM-108 — UI design documentation](https://umbc-team-soft-engineering-447.atlassian.net/browse/SCRUM-108) tracks Ayodeji's completed documentation retrospectively in Sprint 3.

**Related application implementation:** [SCRUM-54 — Save and retain information on plans](https://umbc-team-soft-engineering-447.atlassian.net/browse/SCRUM-54) is a separate engineering task. Documenting a planned interface does not mean that implementing it is complete.

## Maintenance

Update the shared Google Drive document first when the UI design changes. Keep this index and its *built versus planned* notes consistent with the actual application and Jira; use reviewed pull requests, and do not mark prototype mockups as delivered features.
