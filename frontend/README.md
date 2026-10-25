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

Markup, server upload, revision history, and persistent storage are not part of
this first viewer slice.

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

This ticket provides local rendering. Markup and ticket interactions belong to
later work; server storage and revision history are not implemented.
