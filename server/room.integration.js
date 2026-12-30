import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { createServer } from 'node:net'
import process from 'node:process'
import { setTimeout as delay } from 'node:timers/promises'
import { test } from 'node:test'
import { io } from 'socket.io-client'

async function availablePort() {
  const server = createServer()
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  const { port } = server.address()
  await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()))
  return port
}

function once(socket, event, predicate = () => true) {
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => {
      socket.off(event, listener)
      reject(new Error(`Timed out waiting for ${event}`))
    }, 3000)
    const listener = (value) => {
      if (!predicate(value)) return
      clearTimeout(timeout)
      socket.off(event, listener)
      resolve(value)
    }
    socket.on(event, listener)
  })
}

async function connect(socket) {
  await new Promise((resolve, reject) => {
    socket.once('connect', resolve)
    socket.once('connect_error', reject)
  })
}

test('meeting approval, drawing permissions, pause, and host timer are enforced', async (context) => {
  const port = await availablePort()
  const server = spawn(process.execPath, ['server/index.js'], {
    env: { ...process.env, PORT: String(port), CLIENT_ORIGIN: '*' },
    stdio: 'ignore',
  })
  const url = `http://127.0.0.1:${port}`
  const clients = []
  context.after(() => {
    clients.forEach((client) => client.disconnect())
    server.kill()
  })

  let ready = false
  for (let attempt = 0; attempt < 40; attempt += 1) {
    try {
      const response = await fetch(`${url}/api/health`)
      if (response.ok) { ready = true; break }
    } catch { /* The server may not have bound its port yet. */ }
    await delay(50)
  }
  assert.equal(ready, true, 'server should start')

  const host = io(url, { forceNew: true, reconnection: false })
  const guest = io(url, { forceNew: true, reconnection: false })
  clients.push(host, guest)
  await Promise.all([connect(host), connect(guest)])

  const hostState = once(host, 'room:state')
  host.emit('room:join', { roomId: 'room-test', name: 'Host', color: '#5876dc', participantId: 'host-identity-0001' })
  assert.equal((await hostState).hostId, 'host-identity-0001')

  const pendingAccess = once(guest, 'room:access', (access) => access.status === 'pending')
  const hostPending = once(host, 'room:management', (state) => state.pending?.length === 1)
  guest.emit('room:join', { roomId: 'room-test', name: 'Guest', color: '#e8795f', participantId: 'guest-identity-0001' })
  await Promise.all([pendingAccess, hostPending])

  const rejectedOperation = once(guest, 'room:error', (message) => message.includes('disabled'))
  guest.emit('board:operation', { type: 'add', element: { id: 'guest-draft', type: 'text', x: 10, y: 10, text: 'blocked', color: '#e8795f', size: 2 } })
  await rejectedOperation

  const guestState = once(guest, 'room:state')
  const accessApproved = once(guest, 'room:access', (access) => access.status === 'approved')
  host.emit('room:approve', { participantId: 'guest-identity-0001', canDraw: false })
  await Promise.all([guestState, accessApproved])

  const drawRequest = once(host, 'room:management', (state) => state.participants.some((person) => person.participantId === 'guest-identity-0001' && person.drawRequested))
  guest.emit('room:request-draw')
  await drawRequest

  const permissionGranted = once(host, 'room:management', (state) => state.participants.some((person) => person.participantId === 'guest-identity-0001' && person.canDraw))
  host.emit('room:permission', { participantId: 'guest-identity-0001', canDraw: true })
  await permissionGranted

  const boardUpdate = once(host, 'board:operation', (operation) => operation.element?.id === 'guest-draft')
  guest.emit('board:operation', { type: 'add', element: { id: 'guest-draft', type: 'text', x: 10, y: 10, text: 'allowed', color: '#e8795f', size: 2 } })
  await boardUpdate

  const paused = once(guest, 'room:management', (state) => state.pausedDrawing)
  host.emit('room:pause-drawing', { paused: true })
  await paused

  const blockedDuringPause = once(guest, 'room:error', (message) => message.includes('disabled'))
  guest.emit('board:operation', { type: 'add', element: { id: 'paused-draft', type: 'text', x: 10, y: 20, text: 'blocked', color: '#e8795f', size: 2 } })
  await blockedDuringPause

  const timerUpdate = once(guest, 'timer:update', (timer) => timer.remaining <= 1200 && timer.remaining >= 1198 && timer.running)
  host.emit('timer:update', { remaining: 1200, running: true })
  await timerUpdate
})
