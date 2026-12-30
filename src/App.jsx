import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ArrowDownToLine, ArrowRight, Calculator, Check, ChevronDown, Circle, Clock3, Code2, Eraser, Eye, EyeOff, Hand, Link2, LockKeyhole, LogOut, Minus, Moon, MousePointer2, PenLine, Plus, Presentation, Redo2, RotateCcw, Search, Settings2, Shapes, Square, StickyNote, Sun, TimerReset, Trash2, Type, User, Users, X, Zap } from 'lucide-react'
import { useBoard } from './hooks/useBoard.js'
import { useRoom } from './hooks/useRoom.js'
import './App.css'

const BoardCanvas = lazy(() => import('./components/BoardCanvas.jsx'))
const MathTools = lazy(() => import('./components/MathTools.jsx'))

const COLORS = ['#242b32', '#5876dc', '#e8795f', '#33a48b', '#a16bd1', '#e6ab45']
const QUESTIONS = [
  { title: 'LRU Cache', type: 'Data structures', level: 'Medium', time: '35 min' },
  { title: 'Merge intervals', type: 'Arrays', level: 'Medium', time: '30 min' },
  { title: 'Design a URL shortener', type: 'System design', level: 'Medium', time: '45 min' },
  { title: 'Rate limiter', type: 'System design', level: 'Advanced', time: '45 min' },
  { title: 'Number of islands', type: 'Graphs', level: 'Medium', time: '35 min' },
]
const TOOL_GROUPS = [
  [{ id: 'select', label: 'Select', icon: MousePointer2 }, { id: 'hand', label: 'Pan canvas', icon: Hand }],
  [{ id: 'pen', label: 'Pen', icon: PenLine }, { id: 'eraser', label: 'Eraser', icon: Eraser }],
  [{ id: 'rectangle', label: 'Rectangle', icon: Square }, { id: 'circle', label: 'Circle', icon: Circle }, { id: 'arrow', label: 'Arrow', icon: ArrowRight }, { id: 'line', label: 'Line', icon: Minus }],
  [{ id: 'text', label: 'Text', icon: Type }, { id: 'sticky', label: 'Sticky note', icon: StickyNote }],
]

function IconButton({ icon: Icon, label, onClick, active = false, disabled = false }) {
  return <button aria-label={label} className={`icon-button ${active ? 'is-active' : ''}`} disabled={disabled} onClick={onClick} title={label} type="button"><Icon size={17} strokeWidth={1.8} /></button>
}

function App() {
  const [roomId] = useState(() => new URLSearchParams(location.search).get('room') || localStorage.getItem('liveboard-room') || crypto.randomUUID().slice(0, 8))
  const [participantId] = useState(() => {
    let id = localStorage.getItem('liveboard-participant-id')
    if (!id) { id = crypto.randomUUID(); localStorage.setItem('liveboard-participant-id', id) }
    return id
  })
  const [name, setName] = useState(() => localStorage.getItem('liveboard-name') || `Guest ${crypto.randomUUID().slice(0, 4).toUpperCase()}`)
  const [boardTitle, setBoardTitle] = useState(() => localStorage.getItem('liveboard-title') || 'System design interview')
  const [activeTool, setActiveTool] = useState('pen')
  const [brushColor, setBrushColor] = useState(COLORS[0])
  const [profileColor] = useState(() => localStorage.getItem('liveboard-color') || COLORS[Math.floor(Math.random() * COLORS.length)])
  const [brushSize, setBrushSize] = useState(4)
  const [darkMode, setDarkMode] = useState(false)
  const [focused, setFocused] = useState(false)
  const [presenting, setPresenting] = useState(false)
  const [panelOpen, setPanelOpen] = useState(false)
  const [sideTab, setSideTab] = useState('people')
  const [questionFilter, setQuestionFilter] = useState('')
  const [questionCategory, setQuestionCategory] = useState('All questions')
  const [questionBank, setQuestionBank] = useState(QUESTIONS)
  const [selectedQuestion, setSelectedQuestion] = useState(QUESTIONS[0])
    function addQuestion() {
      const title = window.prompt('Question title')
      if (!title?.trim()) return
      const question = { title: title.trim(), type: questionCategory === 'All questions' ? 'Data structures' : questionCategory, level: 'Medium', time: '30 min' }
      setQuestionBank((current) => [...current, question])
      setSelectedQuestion(question)
      setToast('Question added to your interview kit')
    }
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [authOpen, setAuthOpen] = useState(false)
  const [authMode, setAuthMode] = useState('login')
  const [authBusy, setAuthBusy] = useState(false)
  const [authError, setAuthError] = useState('')
  const [authFields, setAuthFields] = useState({ name: '', email: '', password: '' })
  const [showPassword, setShowPassword] = useState(false)
  const [rememberAccount, setRememberAccount] = useState(() => localStorage.getItem('liveboard-remember') === 'true')
  const [acceptTerms, setAcceptTerms] = useState(false)
  const [account, setAccount] = useState(() => {
    try { return JSON.parse(localStorage.getItem('liveboard-account') || 'null') } catch { return null }
  })
  const [seconds, setSeconds] = useState(25 * 60)
  const [timerRunning, setTimerRunning] = useState(false)
  const [toast, setToast] = useState('')
  const [zoom, setZoom] = useState(1)
  const [canvasOffset, setCanvasOffset] = useState({ x: 0, y: 0 })
  const handleRoomTimer = useCallback((timer) => {
    setSeconds(timer.remaining)
    setTimerRunning(timer.running)
  }, [setSeconds, setTimerRunning])
  const room = useRoom({ roomId, name, color: profileColor, participantId, onTimer: handleRoomTimer })
  const board = useBoard(room.sendOperation, roomId)
  const { lastOperation, sendOperation, error } = room
  const { elements, applyRemote } = board
  const seededRoomRef = useRef(false)

  useEffect(() => {
    localStorage.setItem('liveboard-room', roomId)
    localStorage.setItem('liveboard-name', name)
    localStorage.setItem('liveboard-color', profileColor)
    localStorage.setItem('liveboard-title', boardTitle)
  }, [roomId, name, profileColor, boardTitle])
  useEffect(() => {
    if (!lastOperation) return
    if (lastOperation.type === 'replace' && !seededRoomRef.current) {
      seededRoomRef.current = true
      if (room.isHost && !lastOperation.elements.length && elements.length) sendOperation({ type: 'replace', elements })
      else applyRemote(lastOperation)
      return
    }
    applyRemote(lastOperation)
  }, [lastOperation, applyRemote, elements, sendOperation, room.isHost])
  useEffect(() => {
    if (!timerRunning) return undefined
    const interval = window.setInterval(() => setSeconds((value) => Math.max(0, value - 1)), 1000)
    return () => window.clearInterval(interval)
  }, [timerRunning])
  useEffect(() => {
    if (!toast) return undefined
    const timeout = window.setTimeout(() => setToast(''), 2200)
    return () => window.clearTimeout(timeout)
  }, [toast])
  useEffect(() => {
    function onKeyDown(event) {
      if (event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement) return
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'z') { event.preventDefault(); if (room.canDraw) event.shiftKey ? board.redo() : board.undo() }
      else if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'y') { event.preventDefault(); if (room.canDraw) board.redo() }
      else {
        const shortcuts = { v: 'select', h: 'hand', p: 'pen', e: 'eraser', r: 'rectangle', o: 'circle', a: 'arrow', l: 'line', t: 'text', n: 'sticky' }
        const tool = TOOL_GROUPS.flat().find((item) => item.id === shortcuts[event.key.toLowerCase()])
        if (tool) setActiveTool(tool.id)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [board, room.canDraw])

  const timeLabel = `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`
  const filteredQuestions = useMemo(() => questionBank.filter((question) => {
    const matchesText = `${question.title} ${question.type}`.toLowerCase().includes(questionFilter.toLowerCase())
    const matchesCategory = questionCategory === 'All questions' || (questionCategory === 'System design' ? question.type === 'System design' : question.type !== 'System design')
    return matchesText && matchesCategory
  }), [questionBank, questionFilter, questionCategory])
  const apiUrl = import.meta.env.VITE_API_URL || `http://${window.location.hostname}:3001`

  async function submitAuth(event) {
    event.preventDefault()
    setAuthBusy(true)
    setAuthError('')
    try {
      const response = await fetch(`${apiUrl}/api/auth/${authMode}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(authFields),
      })
      const data = await response.json()
      if (!response.ok) throw new Error(data.error || 'Unable to continue')
      localStorage.setItem('liveboard-account', JSON.stringify(data.account))
      localStorage.setItem('liveboard-auth-token', data.token)
      localStorage.setItem('liveboard-remember', String(rememberAccount))
      setAccount(data.account)
      setName(data.account.name)
      setAuthOpen(false)
      setAuthFields({ name: '', email: '', password: '' })
      setShowPassword(false)
      setAcceptTerms(false)
      setToast(authMode === 'signup' ? 'Account created' : 'Signed in')
    } catch (error) {
      setAuthError(error.message)
    } finally {
      setAuthBusy(false)
    }
  }

  async function logoutAccount() {
    try {
      const token = localStorage.getItem('liveboard-auth-token')
      await fetch(`${apiUrl}/api/auth/logout`, { method: 'POST', headers: token ? { Authorization: `Bearer ${token}` } : {} })
    } catch {
      // Local cleanup still signs the user out of this browser.
    }
    localStorage.removeItem('liveboard-account')
    localStorage.removeItem('liveboard-auth-token')
    setAccount(null)
    setAuthOpen(false)
    setToast('Signed out')
  }

  async function shareRoom() {
    const url = new URL(location.href)
    url.searchParams.set('room', roomId)
    try { await navigator.clipboard.writeText(url.toString()); setToast('Invite link copied') }
    catch { window.prompt('Copy this invite link', url.toString()) }
  }
  function exportBoard() {
    const dataUrl = board.exportImage()
    if (!dataUrl) return
    const link = document.createElement('a')
    link.download = `liveboard-${roomId}.png`
    link.href = dataUrl
    link.click()
    setToast('Board exported as PNG')
  }
  function updateZoom(value) {
    const next = Math.min(2.5, Math.max(0.35, value))
    setZoom(next)
    window.dispatchEvent(new CustomEvent('liveboard:zoom', { detail: next }))
  }
  function addMathElements(mathElements) {
    if (!room.canDraw) { setToast('Drawing is not enabled for you in this room'); return }
    mathElements.forEach((element) => board.addElement(element))
    setToast(`${mathElements.length} math elements added to board`)
  }
  function insertMathFormula(text) {
    if (!room.canDraw) { setToast('Drawing is not enabled for you in this room'); return }
    const textCount = elements.filter((element) => element.type === 'text').length
    board.addElement({ id: crypto.randomUUID(), type: 'text', x: 330, y: 120 + (textCount % 8) * 32, text, color: '#318b76', size: 2, fontSize: 24 })
    setToast('Formula added to board')
  }

  return <main className={`app-shell ${darkMode ? 'theme-dark' : ''} ${focused ? 'focus-mode' : ''}`}>
    {!focused && <header className="topbar">
      <div className="brand-lockup"><div className="brand-mark"><Shapes size={19} strokeWidth={2.2} /></div><span className="brand-name">liveboard</span><span className="topbar-divider" /><button className="board-name" type="button" onClick={() => { const next = window.prompt('Board title', boardTitle); if (next?.trim()) setBoardTitle(next.trim()) }}>{boardTitle} <ChevronDown size={14} /></button></div>
      <div className="room-status"><span className={`status-dot ${room.connected ? 'online' : ''}`} />{room.connected ? 'Live' : 'Local session'}<span className="status-divider" />Room {roomId}</div>
      <div className="topbar-actions"><div className="avatar-stack" aria-label={`${room.participants.length} participants`}>{room.participants.slice(0, 3).map((person) => <span className="avatar" key={person.id} style={{ backgroundColor: person.color }} title={person.name}>{person.name.slice(0, 1)}</span>)}</div><button className="share-button" type="button" onClick={shareRoom}><Link2 size={15} /><span>Share</span></button><IconButton icon={darkMode ? Sun : Moon} label={darkMode ? 'Switch to light mode' : 'Switch to dark mode'} onClick={() => setDarkMode((value) => !value)} /><button className="profile-button" type="button" onClick={() => { setAuthError(''); setAuthMode(account ? 'account' : 'login'); setAuthOpen(true) }} title={account ? account.name : 'Sign up or log in'}>{account ? account.name.slice(0, 1) : <User size={15} />}</button></div>
    </header>}
    <div className="workspace">
      {!focused && <nav className="left-rail" aria-label="Workspace tools"><IconButton icon={MousePointer2} label="Board" active /><span className="rail-rule" /><IconButton icon={Users} label="Participants" onClick={() => { setSideTab('people'); setPanelOpen((value) => !value) }} /><IconButton icon={Clock3} label="Interview timer" onClick={() => { setSideTab('people'); setPanelOpen(true) }} /><IconButton icon={Code2} label="Question bank" onClick={() => { setSideTab('questions'); setPanelOpen(true) }} /><IconButton icon={Calculator} label="Math tools" onClick={() => { setSideTab('math'); setPanelOpen(true) }} /><IconButton icon={LockKeyhole} label="Private notes" onClick={() => { setSideTab('people'); setPanelOpen(true) }} /><div className="rail-spacer" /><IconButton icon={Presentation} label="Focus mode" onClick={() => setFocused(true)} /><IconButton icon={Settings2} label="Settings" onClick={() => setSettingsOpen(true)} /></nav>}
      <section className="board-area" aria-label="Whiteboard" style={{ backgroundSize: `${22 * zoom}px ${22 * zoom}px`, backgroundPosition: `${canvasOffset.x}px ${canvasOffset.y}px` }}>
        <div className="canvas-status"><span className="status-dot online" /> Autosaved <span className="saved-time">just now</span></div>
        <Suspense fallback={<div className="canvas-loading">Loading board…</div>}><BoardCanvas activeTool={presenting ? 'laser' : activeTool} brushColor={brushColor} brushSize={brushSize} elements={room.access === 'approved' ? board.elements : []} canDraw={room.canDraw} onAdd={board.addElement} onErase={board.removeElements} onUpdate={board.updateElement} onPointerMove={room.sendCursor} onViewportChange={(next) => { setZoom(next.scale); setCanvasOffset({ x: next.x, y: next.y }) }} remoteCursors={room.cursors} setExportRef={board.setExportRef} /></Suspense>
        {room.access !== 'approved' && <div className="access-gate"><strong>{room.access === 'denied' ? 'Access not approved' : room.access === 'pending' ? 'Waiting for host approval' : 'Joining room…'}</strong><span>{room.access === 'pending' ? 'The host will let you into the live board shortly.' : room.access === 'denied' ? 'Ask the host for a new invite.' : 'Connecting to the meeting room.'}</span></div>}
        <div className="floating-toolbar" role="toolbar" aria-label="Drawing tools">
          {TOOL_GROUPS.map((group, groupIndex) => <div className="tool-group" key={groupIndex}>{group.map(({ id, label, icon }) => <IconButton key={id} icon={icon} label={label} active={activeTool === id} disabled={!room.canDraw && id !== 'hand' && id !== 'select'} onClick={() => setActiveTool(id)} />)}</div>)}
          <div className="tool-group color-picker-group"><label className={`color-swatch-control ${!room.canDraw ? 'disabled' : ''}`} title="Custom brush color"><input aria-label="Custom brush color" type="color" disabled={!room.canDraw} value={brushColor} onChange={(event) => setBrushColor(event.target.value)} /><span style={{ backgroundColor: brushColor }} /></label><select aria-label="Brush size" className="brush-size" disabled={!room.canDraw} value={brushSize} onChange={(event) => setBrushSize(Number(event.target.value))}><option value="2">S</option><option value="4">M</option><option value="7">L</option><option value="11">XL</option></select></div>
        </div>
        {!focused && <div className="canvas-controls"><IconButton icon={Minus} label="Zoom out" onClick={() => updateZoom(zoom - 0.1)} /><button className="zoom-value" type="button" onClick={() => updateZoom(1)}>{Math.round(zoom * 100)}%</button><IconButton icon={Plus} label="Zoom in" onClick={() => updateZoom(zoom + 0.1)} /><span className="control-divider" /><IconButton icon={RotateCcw} label="Undo" disabled={!room.canDraw || !board.canUndo} onClick={board.undo} /><IconButton icon={Redo2} label="Redo" disabled={!room.canDraw || !board.canRedo} onClick={board.redo} /><span className="control-divider" /><IconButton icon={ArrowDownToLine} label="Export as PNG" disabled={room.access !== 'approved'} onClick={exportBoard} /><IconButton icon={Trash2} label="Clear board" disabled={!room.canDraw} onClick={board.clear} /></div>}
        {presenting && <div className="presentation-badge"><span /> Presentation mode <button type="button" onClick={() => setPresenting(false)}>Exit</button></div>}
        {focused && <div className="focus-exit"><IconButton icon={ArrowRight} label="Exit focus mode" onClick={() => setFocused(false)} /></div>}
      </section>
      {!focused && <aside className={`right-panel ${panelOpen ? 'panel-open' : ''}`}>
        <div className="panel-tabs" role="tablist" aria-label="Board panel"><button className={sideTab === 'people' ? 'selected' : ''} onClick={() => { setSideTab('people'); setPanelOpen(true) }} type="button" role="tab"><Users size={15} /> People</button><button className={sideTab === 'questions' ? 'selected' : ''} onClick={() => { setSideTab('questions'); setPanelOpen(true) }} type="button" role="tab"><Code2 size={15} /> Interview</button><button className={sideTab === 'math' ? 'selected' : ''} onClick={() => { setSideTab('math'); setPanelOpen(true) }} type="button" role="tab"><Calculator size={15} /> Math</button><button className="panel-close" type="button" aria-label="Close panel" onClick={() => setPanelOpen(false)}><X size={15} /></button></div>
        {sideTab === 'people' ? <>
          <div className="panel-section participants-section">
            <div className="section-heading"><h2>In this room</h2><span className="count-pill">{room.participants.length}</span></div>
            <div className="participant-list">{room.participants.map((person) => <div className="participant-entry" key={person.id}>
              <div className="participant-row"><span className="participant-avatar" style={{ backgroundColor: person.color }}>{person.name.slice(0, 1)}</span><div className="participant-info"><strong>{person.name}{person.id === room.socketId ? ' (you)' : ''}</strong><span>{person.isHost ? 'Host' : person.canDraw ? 'Can draw' : 'Can view'}</span></div>{person.isHost && <span className="host-badge">Host</span>}<span className={`presence-dot ${room.connected ? 'online' : ''}`} /></div>
              {room.isHost && !person.isHost && <div className="participant-controls"><button type="button" onClick={() => room.setDrawPermission(person.participantId, !person.canDraw)}>{person.canDraw ? 'Make viewer' : person.drawRequested ? 'Allow drawing · requested' : 'Allow drawing'}</button><button type="button" onClick={() => room.removeParticipant(person.participantId)}>Remove</button></div>}
            </div>)}</div>
            {room.pending.length > 0 && <div className="pending-requests"><strong>Waiting for approval · {room.pending.length}</strong>{room.pending.map((person) => <div className="pending-row" key={person.id}><span>{person.name}</span><button type="button" onClick={() => room.approveParticipant(person.participantId, false)}>View</button><button type="button" onClick={() => room.approveParticipant(person.participantId, true)}>Draw</button></div>)}</div>}
            {!room.isHost && room.access === 'approved' && room.participants.find((person) => person.participantId === participantId)?.canDraw === false && <button className="invite-link draw-request-button" type="button" onClick={room.requestDraw}>Request drawing permission</button>}
            {room.isHost && <button className={`invite-link pause-drawing ${room.pausedDrawing ? 'paused' : ''}`} type="button" onClick={() => room.pauseDrawing(!room.pausedDrawing)}>{room.pausedDrawing ? 'Resume drawing for everyone' : 'Pause drawing for everyone'}</button>}
            <button className="invite-link" type="button" onClick={shareRoom}><Plus size={15} /> Invite a participant</button>
          </div>
          <div className="panel-section timer-section"><div className="section-heading"><div className="heading-with-icon"><Clock3 size={15} /><h2>Interview timer</h2></div>{room.isHost && <IconButton icon={TimerReset} label="Reset timer" onClick={() => { setTimerRunning(false); setSeconds(25 * 60); room.updateTimer(25 * 60, false) }} />}</div><div className="timer-display"><span>{timeLabel}</span><span className="timer-label">{timerRunning ? 'In progress' : 'Ready when you are'}</span></div>{room.isHost ? <div className="timer-actions"><button className="timer-start" type="button" onClick={() => { const next = !timerRunning; setTimerRunning(next); room.updateTimer(seconds, next) }}>{timerRunning ? 'Pause timer' : 'Start timer'}</button><button className="duration-button" type="button" onClick={() => { setTimerRunning(false); setSeconds(45 * 60); room.updateTimer(45 * 60, false) }}>45 min</button></div> : <span className="timer-label">The host controls this timer</span>}</div>
          <div className="panel-section question-summary"><div className="section-heading"><div className="heading-with-icon"><Zap size={15} /><h2>Current prompt</h2></div><button className="text-action" type="button" onClick={() => setSideTab('questions')}>Change</button></div><div className="current-question"><span className="question-kicker">{selectedQuestion.type}</span><strong>{selectedQuestion.title}</strong><div><span className="difficulty-dot" />{selectedQuestion.level}<span className="question-time">{selectedQuestion.time}</span></div></div></div>
          <div className="panel-section notes-section"><div className="section-heading"><div className="heading-with-icon"><LockKeyhole size={15} /><h2>Private notes</h2></div><span className="private-tag">Only you</span></div><textarea aria-label="Private interviewer notes" placeholder="Capture your observations..." defaultValue={localStorage.getItem(`liveboard-notes-${roomId}`) || ''} onChange={(event) => localStorage.setItem(`liveboard-notes-${roomId}`, event.target.value)} /></div>
          <div className="panel-footer"><button type="button" className={presenting ? 'footer-action on' : 'footer-action'} onClick={() => setPresenting((value) => !value)}><Presentation size={15} /> {presenting ? 'Stop presenting' : 'Present board'} <span className="laser-dot" /></button><span className="footer-separator" /><IconButton icon={ArrowRight} label="Toggle focus mode" onClick={() => setFocused((value) => !value)} /></div>
        </> : sideTab === 'questions' ? <div className="question-panel">
          <div className="question-panel-header"><div><span className="eyebrow">INTERVIEW KIT</span><h2>Question bank</h2></div><IconButton icon={X} label="Close question bank" onClick={() => { setSideTab('people'); setPanelOpen(false) }} /></div>
          <label className="question-search"><Search size={15} /><input value={questionFilter} onChange={(event) => setQuestionFilter(event.target.value)} placeholder="Search questions" /></label>
          <div className="question-filters"><select aria-label="Filter questions by category" className="filter-select" value={questionCategory} onChange={(event) => setQuestionCategory(event.target.value)}><option>All questions</option><option>Algorithms</option><option>System design</option></select><span>{filteredQuestions.length} questions</span></div>
          <div className="question-list">{filteredQuestions.map((question) => <button key={`${question.title}-${question.type}`} type="button" className={`question-card ${selectedQuestion.title === question.title ? 'chosen' : ''}`} onClick={() => { setSelectedQuestion(question); setSideTab('people'); setPanelOpen(false); setToast(`${question.title} selected`) }}><span className="question-card-top"><span>{question.type}</span><span>{question.time}</span></span><strong>{question.title}</strong><span className="question-card-bottom"><span className="difficulty-dot" />{question.level}<ArrowRight size={14} /></span></button>)}{filteredQuestions.length === 0 && <div className="empty-questions"><strong>No matching questions</strong><span>Try a different search term.</span></div>}</div>
          <button className="add-question-button" type="button" onClick={addQuestion}><Plus size={15} /> Add a question</button>
        </div> : <Suspense fallback={<div className="canvas-loading">Loading math tools…</div>}><MathTools apiUrl={apiUrl} onInsertElements={addMathElements} onInsertFormula={insertMathFormula} exportBoard={board.exportImage} /></Suspense>}
      </aside>}
    </div>
    {authOpen && <div className="dialog-backdrop auth-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setAuthOpen(false) }}><section className="auth-dialog auth-dialog-upgraded" role="dialog" aria-modal="true" aria-labelledby="auth-title"><div className="dialog-heading"><div><span className="eyebrow">LIVEBOARD ACCOUNT</span><h2 id="auth-title">{authMode === 'account' ? 'Your account' : authMode === 'signup' ? 'Create your account' : 'Welcome back'}</h2></div><IconButton icon={X} label="Close account dialog" onClick={() => setAuthOpen(false)} /></div>{authMode === 'account' ? <><div className="account-summary"><span className="account-avatar">{account?.name?.slice(0, 1)}</span><div><strong>{account?.name}</strong><span>{account?.email}</span></div></div><button className="auth-submit auth-logout" type="button" onClick={logoutAccount}><LogOut size={15} /> Sign out</button></> : <><div className="auth-tabs auth-tabs-upgraded" role="tablist"><button type="button" role="tab" className={authMode === 'login' ? 'selected' : ''} onClick={() => { setAuthMode('login'); setAuthError('') }}>Log in</button><button type="button" role="tab" className={authMode === 'signup' ? 'selected' : ''} onClick={() => { setAuthMode('signup'); setAuthError('') }}>Sign up</button></div><form className="auth-form" onSubmit={submitAuth}>{authMode === 'signup' && <label>Name<input value={authFields.name} onChange={(event) => setAuthFields((current) => ({ ...current, name: event.target.value }))} minLength={2} maxLength={40} required placeholder="Alex Morgan" /></label>}<label>Email<input type="email" value={authFields.email} onChange={(event) => setAuthFields((current) => ({ ...current, email: event.target.value }))} maxLength={254} required placeholder="you@example.com" /></label><label><span>Password</span><div className="auth-input-wrap"><LockKeyhole size={16} /><input type={showPassword ? 'text' : 'password'} value={authFields.password} onChange={(event) => setAuthFields((current) => ({ ...current, password: event.target.value }))} minLength={8} maxLength={128} required placeholder={authMode === 'signup' ? '8 characters minimum' : 'Enter your password'} /><button type="button" className="password-toggle" aria-label={showPassword ? 'Hide password' : 'Show password'} onClick={() => setShowPassword((value) => !value)}>{showPassword ? <EyeOff size={16} /> : <Eye size={16} />}</button></div></label>{authMode === 'signup' ? <label className="auth-checkbox"><input type="checkbox" checked={acceptTerms} onChange={(event) => setAcceptTerms(event.target.checked)} required /><span>I agree to the Terms and Privacy Policy</span></label> : <div className="auth-options"><label className="auth-checkbox"><input type="checkbox" checked={rememberAccount} onChange={(event) => setRememberAccount(event.target.checked)} /><span>Remember me</span></label><button type="button" className="auth-text-button" onClick={() => setAuthError('Password reset is handled by the account team in this MVP.')}>Forgot password?</button></div>}{authError && <div className="auth-error">{authError}</div>}<button className="auth-submit" type="submit" disabled={authBusy}>{authBusy ? 'Please wait…' : authMode === 'signup' ? 'Create account' : 'Log in'}<ArrowRight size={15} /></button></form></>}</section></div>}
    {settingsOpen && <div className="dialog-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setSettingsOpen(false) }}><section className="settings-dialog" role="dialog" aria-modal="true" aria-labelledby="settings-title"><div className="dialog-heading"><div><span className="eyebrow">PREFERENCES</span><h2 id="settings-title">Board settings</h2></div><IconButton icon={X} label="Close settings" onClick={() => setSettingsOpen(false)} /></div><label className="settings-field">Display name<input value={name} onChange={(event) => setName(event.target.value)} maxLength={40} /></label><label className="settings-toggle"><span><strong>Dark appearance</strong><small>Use a darker canvas and panels</small></span><input type="checkbox" checked={darkMode} onChange={(event) => setDarkMode(event.target.checked)} /></label><div className="settings-room"><span>Room ID</span><strong>{roomId}</strong></div><button className="settings-done" type="button" onClick={() => setSettingsOpen(false)}>Done</button></section></div>}
    {(toast || error) && <div className="toast-message"><Check size={15} />{toast || error}</div>}
    {!focused && <span className="connection-label">{room.connected ? 'All changes synced' : 'Changes saved on this device'}</span>}
  </main>
}

export default App
