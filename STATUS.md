# LiveBoard status

## Completed
- Preserved the React + Vite app and existing Konva whiteboard, autosave, export, interview panel, and math tools.
- Added host approval for room entry, host-controlled view/draw access, draw requests, participant removal, and a room-wide drawing pause.
- Enforced drawing and timer permissions on the Socket.IO server; documented Windows setup and room behavior in README.
- Added integration coverage for meeting approval, draw grants/denials, pause enforcement, and host-controlled timer updates.

## Remaining
- Add searchable editable diagram-template library and the remaining template categories.
- Add durable room storage/ownership and richer replay/summary workflows.
- Continue UI/browser validation on multiple devices and production deployment hardening.

## Key decisions
- The first participant to create a room is its host; new participants wait for explicit host approval.
- Approval can grant view-only or drawing access. Viewers request drawing access; the host can pause all drawing.
- Room state and permissions are in-memory for this MVP; board autosave remains browser-local.
- AI tutor/diagram generation remains optional and requires server-side `AI_API_KEY`; demo mode is labeled in the Math panel.
