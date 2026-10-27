# Frontend

Client-side application for the initial drawing viewer.

## Status

**Initial stack: React + Vite.**

The first implementation is a browser-based drawing viewer. The team can
revisit this initial stack choice as the project architecture takes shape.

## Planned scope

The punch list application frontend is expected to include:

- Top navigation and project selector
- Sidebar navigation
- Sheets, Tasks, RFIs, Field Reports, Documents, Photos, Submittals
- Team and Settings
- PDF / document viewing area with sheet and revision information
- Download, Export, and Filter controls
- Sheet Info panel
- PDF zoom controls and markup toolbar

These are planned features, not implemented ones.

## Run locally

```bash
npm install
npm run dev
```

Open the local URL printed by Vite. Use **Upload drawing** to preview a PDF or
image from your computer. The current viewer runs entirely in the browser;
uploads are local previews and are not sent to a server or saved after reload.

## Current viewer scope

- Render PDF pages and common browser-supported images, fitted to the viewing area
- Move through pages in a PDF; reset navigation when changing files
- Zoom in/out and drag to pan the drawing
- Download the selected local file
- Show errors for unsupported or unreadable files
- Keep the viewer accessible in narrow browser windows

Server upload, revision history, and persistent storage are not implemented.
Markups are temporary and remain in this tab; downloading returns the original
file without the markup overlay.

## SCRUM-20 manual verification

1. Start the app and confirm the labeled sample drawing is visible.
2. Choose a multipage PDF. Confirm the full first page fits, then navigate to
   another page using the arrows and page number field.
3. Choose a PNG or JPEG. Confirm it renders and the page count resets to 1.
4. Choose a portrait drawing and resize the window. Confirm the full drawing
   still fits at 100% zoom.
5. Choose an unreadable PDF or image. Confirm an error appears, then select a
   valid drawing to recover. Selecting the same file again should also work.
6. Confirm zoom, pan, fit, and download still work with a selected drawing.

SCRUM-20 introduced local rendering. SCRUM-51 adds the temporary markup
controls described below. Ticket interactions, server storage, and revision
history remain separate work.

## SCRUM-51 toolbar

- Select **Pan drawing** or **Freehand markup** to choose how dragging behaves.
- Markups use drawing-relative coordinates and stay aligned during zoom,
  panning and resizing. Each PDF page has its own history.
- Undo, redo, and clear apply to the current page. Clear can be undone.
- Focus the drawing viewer to use Ctrl/Cmd+Z for undo, Ctrl/Cmd+Shift+Z
  or Ctrl/Cmd+Y for redo.
- Selecting another file clears temporary markups and resets the active tool.
- Zoom stays between 50% and 300%; fit resets both zoom and panning.
- Markup is disabled while a selected drawing is loading or unreadable.

Run `npm test` for markup history and coordinate checks. In the browser, draw
on two PDF pages, undo and redo on each, clear and undo clear, then pan, zoom,
resize, and switch files. Confirm marks stay on their original page and reset
when selecting another file. Confirm Pan moves the sheet without adding marks.

Ticket placement and role permissions remain separate tasks.

## SCRUM-52 ticket placement

Select **Place ticket**, then click a location on the drawing. Enter a required
title and optional description, then choose **Create ticket**. A numbered pin
appears at that location. Click a pin to reopen its details. **Place at center**
provides a keyboard-accessible placement option. Cancel or Escape creates no pin.

Pins use drawing-relative coordinates and remain aligned during pan, zoom,
and resizing. PDF pages have separate pins; ticket numbers are unique within
the selected drawing. Switching files clears temporary tickets and markups.
Reloading also clears them. Downloads remain the original file.

Validation: `npm test` covers ticket creation, text validation, page isolation,
IDs, coordinate validation, and document resets, alongside toolbar history
checks. In the browser, create and reopen a ticket, cancel another, navigate
PDF pages, zoom/pan, and switch files. Confirm existing markup still works.
Persistence and role-based ticket interactions are not implemented here.
