import { createServer } from 'node:http'
import { Buffer } from 'node:buffer'
import { pbkdf2Sync, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto'
import process from 'node:process'
import 'dotenv/config'
import express from 'express'
import { all, create } from 'mathjs'
import { Server } from 'socket.io'
import { z } from 'zod'

const port = Number(process.env.PORT) || 3001
const app = express()
const httpServer = createServer(app)
const clientOrigin = process.env.CLIENT_ORIGIN || '*'
const io = new Server(httpServer, { cors: { origin: clientOrigin } })
const math = create(all)
const rooms = new Map()
const accounts = new Map()
const sessions = new Map()

const authInput = z.object({
  name: z.string().trim().min(2).max(40).optional(),
  email: z.string().trim().email().max(254).transform((value) => value.toLowerCase()),
  password: z.string().min(8).max(128),
})

function passwordHash(password) {
  const salt = randomBytes(16).toString('hex')
  const hash = pbkdf2Sync(password, salt, 120000, 32, 'sha256').toString('hex')
  return `pbkdf2$120000$${salt}$${hash}`
}

function passwordMatches(password, stored) {
  const [algorithm, roundsText, salt, hash] = stored.split('$')
  if (algorithm !== 'pbkdf2') return false
  const candidate = pbkdf2Sync(password, salt, Number(roundsText), 32, 'sha256')
  const actual = Buffer.from(hash, 'hex')
  return actual.length === candidate.length && timingSafeEqual(actual, candidate)
}

function publicAccount(account) {
  return { id: account.id, name: account.name, email: account.email }
}

function bearerToken(request) {
  const authorization = request.get('authorization') || ''
  return authorization.startsWith('Bearer ') ? authorization.slice(7) : null
}

const roomInput = z.object({
  roomId: z.string().regex(/^[a-zA-Z0-9_-]{4,48}$/),
  name: z.string().trim().min(1).max(40),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/),
  participantId: z.string().regex(/^[a-zA-Z0-9_-]{8,80}$/),
})
const elementSchema = z.object({
  id: z.string().min(1).max(80),
  type: z.enum(['pen', 'rectangle', 'circle', 'arrow', 'line', 'text', 'sticky']),
  x: z.number().finite().min(-10000000).max(10000000).optional(),
  y: z.number().finite().min(-10000000).max(10000000).optional(),
  endX: z.number().finite().min(-10000000).max(10000000).optional(),
  endY: z.number().finite().min(-10000000).max(10000000).optional(),
  width: z.number().finite().min(-10000000).max(10000000).optional(),
  height: z.number().finite().min(-10000000).max(10000000).optional(),
  radius: z.number().finite().min(0).max(10000000).optional(),
  points: z.array(z.number().finite().min(-10000000).max(10000000)).max(12000).optional(),
  text: z.string().max(2000).optional(),
  fontSize: z.number().finite().min(8).max(120).optional(),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/),
  size: z.number().finite().min(1).max(32),
}).strict()
const operationSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('add'), element: elementSchema }),
  z.object({ type: z.literal('add-many'), elements: z.array(elementSchema).max(500) }),
  z.object({ type: z.literal('update'), id: z.string().min(1).max(80), changes: z.object({ x: z.number().finite().min(-10000000).max(10000000).optional(), y: z.number().finite().min(-10000000).max(10000000).optional(), endX: z.number().finite().min(-10000000).max(10000000).optional(), endY: z.number().finite().min(-10000000).max(10000000).optional() }).strict() }),
  z.object({ type: z.literal('remove'), ids: z.array(z.string().min(1).max(80)).max(500) }),
  z.object({ type: z.literal('clear') }),
  z.object({ type: z.literal('replace'), elements: z.array(elementSchema).max(5000) }),
])
const cursorSchema = z.object({ x: z.number().finite().min(-10000000).max(10000000), y: z.number().finite().min(-10000000).max(10000000) })
const timerSchema = z.object({ remaining: z.number().int().min(0).max(24 * 60 * 60), running: z.boolean() })
const participantAction = z.object({ participantId: z.string().regex(/^[a-zA-Z0-9_-]{8,80}$/) })
const permissionAction = participantAction.extend({ canDraw: z.boolean() })
const pauseAction = z.object({ paused: z.boolean() })
const imageDataSchema = z.string().max(5_500_000).regex(/^data:image\/(png|jpeg|webp);base64,/)
const tutorInput = z.object({ question: z.string().trim().min(1).max(2000), level: z.enum(['Beginner', 'Intermediate', 'Advanced']), imageData: imageDataSchema.optional() })
const diagramInput = z.object({ imageData: imageDataSchema })
const tutorOutput = z.object({ hints: z.array(z.string().max(500)).min(1).max(4), steps: z.array(z.string().max(700)).min(1).max(10), answer: z.string().max(1000), practice: z.string().max(500) })
const diagramOutput = z.object({ summary: z.string().max(300), steps: z.array(z.string().max(300)).max(6).optional(), corrections: z.array(z.object({ id: z.string().min(1).max(80), label: z.string().max(120), type: z.enum(['line', 'arrow', 'circle', 'rectangle', 'text']), x: z.number().finite().min(-10000000).max(10000000), y: z.number().finite().min(-10000000).max(10000000), endX: z.number().finite().min(-10000000).max(10000000).optional(), endY: z.number().finite().min(-10000000).max(10000000).optional(), width: z.number().finite().min(-10000000).max(10000000).optional(), height: z.number().finite().min(-10000000).max(10000000).optional(), radius: z.number().finite().min(0).max(10000000).optional(), text: z.string().max(2000).optional(), color: z.string().regex(/^#[0-9a-fA-F]{6}$/), size: z.number().finite().min(1).max(32), fontSize: z.number().finite().min(8).max(120).optional() }).strict()).max(30) })

async function requestModel(messages) {
  const response = await fetch(process.env.AI_API_URL || 'https://api.openai.com/v1/chat/completions', {
    method: 'POST',
    headers: { Authorization: `Bearer ${process.env.AI_API_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ model: process.env.AI_MODEL || 'gpt-4o-mini', response_format: { type: 'json_object' }, messages }),
  })
  const payload = await response.json()
  if (!response.ok) throw new Error(payload.error?.message || 'The configured AI provider rejected the request')
  const content = payload.choices?.[0]?.message?.content
  if (!content) throw new Error('The AI provider returned an empty response')
  return JSON.parse(content)
}

function demoTutor(question, level, hasImage) {
  const expression = question.match(/(?:calculate|evaluate|what is)\s+([\d.()+*/^\s-]+)\??$/i)?.[1]
  if (expression) {
    try {
      const answer = String(math.evaluate(expression))
      return { demo: true, hints: ['Follow the order of operations: parentheses, powers, multiplication and division, then addition and subtraction.'], steps: [`Start with ${expression.trim()}.`, 'Apply the operations in standard order.', ...(hasImage ? ['The local demo cannot interpret the attached board sketch.'] : []), `The result is ${answer}.`], answer, practice: 'Calculate 18 / 3 + 4^2.' }
    } catch { /* Invalid arithmetic receives the general demo response below. */ }
  }
  return { demo: true, hints: ['Identify what is given and what the question asks you to find.', 'Choose a relevant definition or formula, then apply one step at a time.'], steps: [`Read the problem and name the unknown. (${level} explanation demo)`, 'Choose a rule that connects the known values to the unknown.', ...(hasImage ? ['The local demo cannot interpret the attached board sketch.'] : []), 'Check whether the result fits the original question.'], answer: 'Demo mode does not generate a subject-specific answer. Configure AI_API_KEY for a model-generated solution.', practice: 'What is the area of a circle with radius 4?' }
}

function getRoom(roomId) {
  if (!rooms.has(roomId)) rooms.set(roomId, { elements: [], participants: new Map(), pending: new Map(), hostId: null, pausedDrawing: false, timer: { remaining: 1500, running: false, updatedAt: Date.now() } })
  return rooms.get(roomId)
}

function roomParticipants(room) {
  return [...room.participants.values()].map((profile) => ({ ...profile, isHost: profile.participantId === room.hostId }))
}

function publishRoomManagement(roomId, room) {
  const management = { participants: roomParticipants(room), pausedDrawing: room.pausedDrawing }
  io.to(roomId).emit('room:management', management)
  const host = [...room.participants.values()].find((profile) => profile.participantId === room.hostId)
  const hostSocket = host && io.sockets.sockets.get(host.id)
  hostSocket?.emit('room:management', { ...management, pending: [...room.pending.values()] })
}

function roomTimer(room) {
  const remaining = room.timer.running
    ? Math.max(0, room.timer.remaining - Math.floor((Date.now() - room.timer.updatedAt) / 1000))
    : room.timer.remaining
  return { remaining, running: room.timer.running && remaining > 0 }
}

function applyOperation(elements, operation) {
  if (operation.type === 'add') return elements.some((item) => item.id === operation.element.id) ? elements : [...elements, operation.element]
  if (operation.type === 'add-many') {
    const ids = new Set(elements.map((item) => item.id))
    return [...elements, ...operation.elements.filter((item) => !ids.has(item.id))]
  }
  if (operation.type === 'update') return elements.map((item) => item.id === operation.id ? { ...item, ...operation.changes } : item)
  if (operation.type === 'remove') {
    const ids = new Set(operation.ids)
    return elements.filter((item) => !ids.has(item.id))
  }
  if (operation.type === 'clear') return []
  return operation.elements
}

const standardJsonParser = express.json({ limit: '1mb' })
const imageJsonParser = express.json({ limit: '6mb' })
app.use((request, response, next) => {
  const origin = request.get('origin')
  if (clientOrigin === '*' || origin === clientOrigin) response.setHeader('Access-Control-Allow-Origin', clientOrigin === '*' ? '*' : origin)
  if (clientOrigin !== '*' && origin && origin !== clientOrigin) return response.status(403).json({ error: 'Origin not allowed' })
  response.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization')
  response.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS')
  if (request.method === 'OPTIONS') return response.sendStatus(204)
  return next()
})
app.use((request, response, next) => (['/api/ai/diagram', '/api/ai/tutor'].includes(request.path) ? imageJsonParser : standardJsonParser)(request, response, next))
app.post('/api/auth/signup', (request, response) => {
  const parsed = authInput.safeParse(request.body)
  if (!parsed.success || !parsed.data.name) return response.status(400).json({ error: 'Enter a name, valid email, and a password of at least 8 characters' })
  if (accounts.has(parsed.data.email)) return response.status(409).json({ error: 'An account with this email already exists' })
  const account = { id: randomUUID(), name: parsed.data.name, email: parsed.data.email, password: passwordHash(parsed.data.password) }
  accounts.set(account.email, account)
  const token = randomUUID()
  sessions.set(token, account.id)
  return response.status(201).json({ token, account: publicAccount(account) })
})

app.post('/api/auth/login', (request, response) => {
  const parsed = authInput.omit({ name: true }).safeParse(request.body)
  if (!parsed.success) return response.status(400).json({ error: 'Enter a valid email and password' })
  const account = accounts.get(parsed.data.email)
  if (!account || !passwordMatches(parsed.data.password, account.password)) return response.status(401).json({ error: 'Email or password is incorrect' })
  const token = randomUUID()
  sessions.set(token, account.id)
  return response.json({ token, account: publicAccount(account) })
})

app.post('/api/auth/logout', (request, response) => {
  const token = bearerToken(request)
  if (token) sessions.delete(token)
  return response.json({ ok: true })
})

app.get('/api/auth/me', (request, response) => {
  const accountId = sessions.get(bearerToken(request))
  const account = [...accounts.values()].find((item) => item.id === accountId)
  if (!account) return response.status(401).json({ error: 'Not signed in' })
  return response.json({ account: publicAccount(account) })
})

app.get('/api/health', (_request, response) => response.json({ status: 'ok', rooms: rooms.size }))
app.post('/api/ai/tutor', async (request, response) => {
  const parsed = tutorInput.safeParse(request.body)
  if (!parsed.success) return response.status(400).json({ error: 'Enter a math question and select an explanation level' })
  if (!process.env.AI_API_KEY) return response.json(demoTutor(parsed.data.question, parsed.data.level, Boolean(parsed.data.imageData)))
  try {
    const result = await requestModel([
      { role: 'system', content: `You are a careful math tutor. Explain at the ${parsed.data.level.toLowerCase()} level. Return only JSON with hints (array of up to 4 short hints that do not reveal the final result), steps (array of clear steps), answer (concise final answer), and practice (one similar question). If the question is ambiguous, say so in the steps and ask for the missing information in the answer.` },
      { role: 'user', content: parsed.data.imageData ? [{ type: 'text', text: parsed.data.question }, { type: 'image_url', image_url: { url: parsed.data.imageData, detail: 'high' } }] : parsed.data.question },
    ])
    const validated = tutorOutput.safeParse(result)
    if (!validated.success) return response.status(502).json({ error: 'The AI provider returned an unsupported explanation format' })
    return response.json({ ...validated.data, demo: false })
  } catch (error) {
    return response.status(502).json({ error: error.message || 'The AI tutor request failed' })
  }
})

app.post('/api/ai/diagram', async (request, response) => {
  const parsed = diagramInput.safeParse(request.body)
  if (!parsed.success) return response.status(400).json({ error: 'Could not read the board image' })
  if (!process.env.AI_API_KEY) {
    return response.json({
      demo: true,
      summary: 'Demo proposal only: handwriting recognition is not enabled.',
      steps: ['The board image is not interpreted in demo mode.', 'These sample triangle elements are only a preview.', 'Select or clear suggested elements before applying.'],
      corrections: [
        { id: randomUUID(), label: 'Triangle side AB', type: 'line', x: 320, y: 390, endX: 500, endY: 390, color: '#318b76', size: 2 },
        { id: randomUUID(), label: 'Triangle side AC', type: 'line', x: 320, y: 390, endX: 380, endY: 250, color: '#318b76', size: 2 },
        { id: randomUUID(), label: 'Triangle side BC', type: 'line', x: 380, y: 250, endX: 500, endY: 390, color: '#318b76', size: 2 },
        { id: randomUUID(), label: 'Vertex label A', type: 'text', x: 305, y: 395, text: 'A', color: '#318b76', size: 2, fontSize: 18 },
        { id: randomUUID(), label: 'Vertex label B', type: 'text', x: 495, y: 395, text: 'B', color: '#318b76', size: 2, fontSize: 18 },
        { id: randomUUID(), label: 'Vertex label C', type: 'text', x: 375, y: 225, text: 'C', color: '#318b76', size: 2, fontSize: 18 },
      ],
    })
  }
  try {
    const result = await requestModel([
      { role: 'system', content: 'Inspect the math diagram image. Suggest a clean, mathematically reasonable redraw and corrected labels. Return JSON with summary, steps (up to 6 short explanation steps), and corrections. Each correction must have a unique id, label, type (line, arrow, circle, rectangle, or text), board coordinates x and y within 0..1000, color as a six-digit hex string, size 2, and any needed endX/endY, width/height, radius, text, or fontSize. Use only visible content; do not invent facts. If uncertain, preserve the sketch and explain uncertainty in summary. Keep coordinates in a 1000 by 700 board.' },
      { role: 'user', content: [{ type: 'text', text: 'Suggest corrected editable diagram elements based on this whiteboard snapshot. Do not apply anything; the student will review proposals.' }, { type: 'image_url', image_url: { url: parsed.data.imageData, detail: 'high' } }] },
    ])
    const validated = diagramOutput.safeParse(result)
    if (!validated.success) return response.status(502).json({ error: 'The AI provider returned unsupported diagram corrections' })
    return response.json({ ...validated.data, demo: false })
  } catch (error) {
    return response.status(502).json({ error: error.message || 'The diagram assistant request failed' })
  }
})

app.get('/api/ai/status', (_request, response) => response.json({ configured: Boolean(process.env.AI_API_KEY), model: process.env.AI_API_KEY ? process.env.AI_MODEL || 'gpt-4o-mini' : null }))

app.get('/api/rooms/:roomId', (request, response) => {
  const parsed = roomInput.safeParse({ roomId: request.params.roomId, name: 'Guest', color: '#5876dc', participantId: 'guest000' })
  if (!parsed.success) return response.status(400).json({ error: 'Invalid room id' })
  const room = rooms.get(parsed.data.roomId)
  if (!room) return response.status(404).json({ error: 'Room not found' })
  return response.json({ elements: room.elements, timer: roomTimer(room), participants: room.participants.size })
})

io.on('connection', (socket) => {
  socket.data.roomId = null

  socket.on('room:join', (payload) => {
    const parsed = roomInput.safeParse(payload)
    if (!parsed.success) return socket.emit('room:error', 'Invalid room details')
    if (socket.data.roomId) leaveRoom(socket)
    const { roomId, name, color, participantId } = parsed.data
    const room = getRoom(roomId)
    if (room.participants.size + room.pending.size >= 12) return socket.emit('room:error', 'This room has reached its participant limit')
    if (!room.hostId) room.hostId = participantId
    const existing = [...room.participants.values()].find((person) => person.participantId === participantId)
    const profile = { id: socket.id, participantId, name, color, canDraw: participantId === room.hostId || Boolean(existing?.canDraw), drawRequested: false }
    socket.data.roomId = roomId
    socket.data.participantId = participantId
    socket.data.profile = profile
    if (participantId !== room.hostId && !existing) {
      room.pending.set(socket.id, profile)
      socket.emit('room:access', { status: 'pending' })
      publishRoomManagement(roomId, room)
      return
    }
    socket.join(roomId)
    room.participants.set(socket.id, profile)
    socket.emit('room:access', { status: 'approved' })
    socket.emit('room:state', { participants: roomParticipants(room), elements: room.elements, timer: roomTimer(room), hostId: room.hostId, pausedDrawing: room.pausedDrawing })
    publishRoomManagement(roomId, room)
  })

  socket.on('room:approve', (payload) => {
    const action = permissionAction.safeParse(payload)
    if (!action.success) return
    const { participantId, canDraw } = action.data
    const roomId = socket.data.roomId
    const room = rooms.get(roomId)
    if (!room || socket.data.participantId !== room.hostId || typeof participantId !== 'string' || typeof canDraw !== 'boolean') return
    const pending = [...room.pending.entries()].find(([, profile]) => profile.participantId === participantId)
    if (!pending) return
    const [pendingId, profile] = pending
    const participantSocket = io.sockets.sockets.get(pendingId)
    if (!participantSocket) { room.pending.delete(pendingId); publishRoomManagement(roomId, room); return }
    room.pending.delete(pendingId)
    profile.canDraw = canDraw
    participantSocket.data.profile = profile
    participantSocket.join(roomId)
    room.participants.set(pendingId, profile)
    participantSocket.emit('room:access', { status: 'approved' })
    participantSocket.emit('room:state', { participants: roomParticipants(room), elements: room.elements, timer: roomTimer(room), hostId: room.hostId, pausedDrawing: room.pausedDrawing })
    publishRoomManagement(roomId, room)
  })

  socket.on('room:permission', (payload) => {
    const action = permissionAction.safeParse(payload)
    if (!action.success) return
    const { participantId, canDraw } = action.data
    const roomId = socket.data.roomId
    const room = rooms.get(roomId)
    if (!room || socket.data.participantId !== room.hostId || typeof participantId !== 'string' || typeof canDraw !== 'boolean') return
    const target = [...room.participants.values()].find((profile) => profile.participantId === participantId && participantId !== room.hostId)
    if (!target) return
    target.canDraw = canDraw
    target.drawRequested = false
    publishRoomManagement(roomId, room)
  })

  socket.on('room:request-draw', () => {
    const roomId = socket.data.roomId
    const room = rooms.get(roomId)
    const profile = room?.participants.get(socket.id)
    if (!profile || profile.canDraw || profile.participantId === room.hostId) return
    profile.drawRequested = true
    publishRoomManagement(roomId, room)
  })

  socket.on('room:remove', (payload) => {
    const action = participantAction.safeParse(payload)
    if (!action.success) return
    const { participantId } = action.data
    const roomId = socket.data.roomId
    const room = rooms.get(roomId)
    if (!room || socket.data.participantId !== room.hostId || typeof participantId !== 'string' || participantId === room.hostId) return
    const targetEntry = [...room.participants.entries()].find(([, profile]) => profile.participantId === participantId)
    if (targetEntry) {
      const [targetId] = targetEntry
      const targetSocket = io.sockets.sockets.get(targetId)
      targetSocket?.leave(roomId)
      targetSocket?.emit('room:access', { status: 'denied' })
      if (targetSocket) targetSocket.data.roomId = null
      room.participants.delete(targetId)
    }
    const pending = [...room.pending.entries()].find(([, profile]) => profile.participantId === participantId)
    if (pending) {
      const [pendingId] = pending
      io.sockets.sockets.get(pendingId)?.emit('room:access', { status: 'denied' })
      room.pending.delete(pendingId)
    }
    publishRoomManagement(roomId, room)
  })

  socket.on('room:pause-drawing', (payload) => {
    const action = pauseAction.safeParse(payload)
    if (!action.success) return
    const { paused } = action.data
    const roomId = socket.data.roomId
    const room = rooms.get(roomId)
    if (!room || socket.data.participantId !== room.hostId || typeof paused !== 'boolean') return
    room.pausedDrawing = paused
    publishRoomManagement(roomId, room)
  })

  socket.on('board:operation', (payload) => {
    const roomId = socket.data.roomId
    if (!roomId) return socket.emit('room:error', 'Join a room before editing')
    const parsed = operationSchema.safeParse(payload)
    if (!parsed.success) return socket.emit('room:error', 'Board operation was rejected')
    const room = rooms.get(roomId)
    const profile = room?.participants.get(socket.id)
    if (!profile || (!profile.canDraw && socket.data.participantId !== room.hostId) || room.pausedDrawing) return socket.emit('room:error', 'Drawing is currently disabled for you')
    if (parsed.data.type === 'replace' && parsed.data.elements.length > 5000) return socket.emit('room:error', 'Board size limit reached')
    room.elements = applyOperation(room.elements, parsed.data)
    io.to(roomId).emit('board:operation', parsed.data)
  })

  socket.on('cursor:move', (payload) => {
    const roomId = socket.data.roomId
    const parsed = cursorSchema.safeParse(payload)
    if (!roomId || !parsed.success || !rooms.get(roomId)?.participants.has(socket.id)) return
    socket.to(roomId).volatile.emit('cursor:update', { ...parsed.data, ...socket.data.profile })
  })

  socket.on('timer:update', (payload) => {
    const roomId = socket.data.roomId
    const parsed = timerSchema.safeParse(payload)
    if (!roomId || !parsed.success || socket.data.participantId !== rooms.get(roomId)?.hostId) return
    const room = rooms.get(roomId)
    room.timer = { ...parsed.data, updatedAt: Date.now() }
    io.to(roomId).emit('timer:update', roomTimer(room))
  })

  socket.on('disconnect', () => leaveRoom(socket))
})

function leaveRoom(socket) {
  const roomId = socket.data.roomId
  if (!roomId) return
  const room = rooms.get(roomId)
  room?.participants.delete(socket.id)
  room?.pending.delete(socket.id)
  socket.to(roomId).emit('cursor:leave', socket.id)
  if (room) publishRoomManagement(roomId, room)
  socket.leave(roomId)
  socket.data.roomId = null
}

httpServer.listen(port, () => console.log(`LiveBoard API listening on http://localhost:${port}`))