# LiveBoard

LiveBoard is a collaborative whiteboard for technical interviews, live discussions, and brainstorming. This MVP runs in the existing React + Vite project, with a separate Express and Socket.IO server.

## Features

- Konva canvas with pen, eraser, rectangle, circle, arrow, line, text, and sticky note tools
- Color and brush size controls, object selection and movement, undo/redo, and clear
- Pan with the hand tool or Space; zoom with the mouse wheel or zoom controls
- Shareable room URLs, host approval, participant presence, live cursors, and a shared countdown timer
- Host-managed view/draw permissions, participant drawing requests, removal, and a room-wide drawing pause
- DSA and system design question list, private interviewer notes, presentation laser, and focus mode
- Math workspace with scientific calculations, linear/quadratic solving, graph plotting, searchable KaTeX formulas, and board-ready geometry guides
- Tutor hints, step-by-step explanations, opt-in board sketches, and review-before-apply diagram proposals
- Browser-local board and note autosave, PNG export, dark theme, and responsive layout
- Socket.IO input validation, room membership checks, reconnect snapshots, and participant limit

## Run on Windows

Install packages from PowerShell:

```powershell
npm.cmd install
```

Start the realtime server in one PowerShell window:

```powershell
npm.cmd run dev:server
```

Start the Vite app in another:

```powershell
npm.cmd run dev -- --host 0.0.0.0
```

Open the URL Vite prints, usually `http://localhost:5173`. The server listens on `http://localhost:3001`. To point the browser at another server, set `VITE_SOCKET_URL` in a root `.env` file. The server port is configurable with `PORT`; `CLIENT_ORIGIN` can restrict Socket.IO CORS in deployment.

## Math Tutor Configuration

The calculator and formula library work locally. Tutor and diagram requests are explicitly marked as **demo** until a model API key is configured; the demo does not recognize handwriting or generate subject-specific solutions. Copy `.env.example` to `.env` and set `AI_API_KEY` on the Node server to enable an OpenAI-compatible chat-completions provider. `AI_API_URL` can point at a compatible endpoint and `AI_MODEL` selects its model. Keep the key server-side; never add it to a `VITE_` variable. Diagram analysis requires a model that supports image input. Students review all suggested diagram changes before applying them.

Formula cards render with KaTeX. Inserting a formula places its readable Unicode text on the Konva board. Calculator equation solving currently supports real linear and quadratic equations in one variable; scientific expressions support Math.js syntax and use radians for trigonometry.

Other checks:

```powershell
npm.cmd test
npm.cmd run lint
npm.cmd run build
```

## Architecture

```mermaid
flowchart LR
  UI[React workspace and interview panels] --> Hook[useBoard and useRoom hooks]
  Hook --> Canvas[React Konva canvas]
  Hook --> Local[(Browser localStorage)]
  Hook <-->|Socket.IO events| Server[Express and Socket.IO server]
  Server --> Rooms[In-memory room store]
  UI -->|HTTP health and room snapshot| Server
```

The app shell owns tool selection and interview panels. `BoardCanvas` handles pointer input, viewport transforms, and Konva rendering. `useBoard` applies operations, local autosave, and participant-local undo/redo. `useRoom` owns socket lifecycle, reconnect behavior, presence, permissions, cursors, approvals, and timer messages. The server validates room profiles, shape payloads, participant actions, cursor positions, and timer updates before broadcasting room-scoped changes. New room visitors wait for the host to approve view or draw access.

## Engineering decisions and MVP limits

- Board changes are small validated operations (add, remove, update, clear, replace), not full canvas snapshots on every pointer movement. A completed stroke is sent as one operation.
- Undo/redo is local to the participant. It broadcasts inverse board operations so collaborators see the result, while preserving each participant's own history stack.
- Room state and permissions are held in server memory for this MVP. They survive client reconnects while the server is running; browser localStorage restores a user's board between visits and the host can seed an empty room. A server restart clears the in-memory copy.
- Private notes stay in that participant's browser and are never emitted to the room.
- Shared timer updates are timestamped by the server, so reconnecting participants receive the remaining duration rather than a stale start value.
- The question list and board title are sample MVP data. Authentication, durable server persistence, durable room ownership/permissions, and question authoring are follow-on work.

## Project map

```text
src/
  components/BoardCanvas.jsx   Konva canvas and drawing interactions
  components/MathTools.jsx     Calculator, formulas, tutor, and diagram assistant
  lib/math.js                  Scientific evaluation, equation solving, and graph plotting
  hooks/useBoard.js             Board state, operations, undo/redo, autosave
  hooks/useRoom.js              Socket.IO room lifecycle and shared events
  App.jsx                       Workspace shell and interview tools
server/
  index.js                      Express endpoints, AI provider bridge, and Socket.IO room server
  room.integration.js           Meeting approval and drawing-permission integration test
```