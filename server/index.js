import { createServer } from 'node:http'
import { Buffer } from 'node:buffer'
import { pbkdf2Sync, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto'
import process from 'node:process'
import express from 'express'
import { Server } from 'socket.io'
import { z } from 'zod'

const port = Number(process.env.PORT) || 3001
const app = express()
const httpServer = createServer(app)
const io = new Server(httpServer, { cors: { origin: process.env.CLIENT_ORIGIN || '*' } })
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

function getRoom(roomId) {
  if (!rooms.has(roomId)) rooms.set(roomId, { elements: [], participants: new Map(), timer: { remaining: 1500, running: false, updatedAt: Date.now() } })
  return rooms.get(roomId)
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

app.use(express.json({ limit: '1mb' }))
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
app.get('/api/rooms/:roomId', (request, response) => {
  const parsed = roomInput.safeParse({ roomId: request.params.roomId, name: 'Guest', color: '#5876dc' })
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
    const { roomId, name, color } = parsed.data
    const room = getRoom(roomId)
    if (room.participants.size >= 12) return socket.emit('room:error', 'This room has reached its participant limit')
    socket.data.roomId = roomId
    socket.data.profile = { id: socket.id, name, color }
    socket.join(roomId)
    room.participants.set(socket.id, socket.data.profile)
    socket.emit('room:state', { participants: [...room.participants.values()], elements: room.elements, timer: roomTimer(room) })
    socket.to(roomId).emit('room:participants', [...room.participants.values()])
  })

  socket.on('board:operation', (payload) => {
    const roomId = socket.data.roomId
    if (!roomId) return socket.emit('room:error', 'Join a room before editing')
    const parsed = operationSchema.safeParse(payload)
    if (!parsed.success) return socket.emit('room:error', 'Board operation was rejected')
    const room = rooms.get(roomId)
    if (parsed.data.type === 'replace' && parsed.data.elements.length > 5000) return socket.emit('room:error', 'Board size limit reached')
    room.elements = applyOperation(room.elements, parsed.data)
    io.to(roomId).emit('board:operation', parsed.data)
  })

  socket.on('cursor:move', (payload) => {
    const roomId = socket.data.roomId
    const parsed = cursorSchema.safeParse(payload)
    if (!roomId || !parsed.success) return
    socket.to(roomId).volatile.emit('cursor:update', { ...parsed.data, ...socket.data.profile })
  })

  socket.on('timer:update', (payload) => {
    const roomId = socket.data.roomId
    const parsed = timerSchema.safeParse(payload)
    if (!roomId || !parsed.success) return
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
  socket.to(roomId).emit('cursor:leave', socket.id)
  socket.to(roomId).emit('room:participants', [...(room?.participants.values() || [])])
  socket.leave(roomId)
  socket.data.roomId = null
}

httpServer.listen(port, () => console.log(`LiveBoard API listening on http://localhost:${port}`))