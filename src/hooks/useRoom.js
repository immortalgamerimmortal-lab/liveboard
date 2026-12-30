import { useCallback, useEffect, useRef, useState } from 'react'
import { io } from 'socket.io-client'

export function useRoom({ roomId, name, color = '#5876dc', participantId, onTimer }) {
  const socketRef = useRef(null)
  const [connected, setConnected] = useState(false)
  const [socketId, setSocketId] = useState(null)
  const [participants, setParticipants] = useState([])
  const [pending, setPending] = useState([])
  const [access, setAccess] = useState('connecting')
  const [hostId, setHostId] = useState(null)
  const [pausedDrawing, setPausedDrawing] = useState(false)
  const [cursors, setCursors] = useState([])
  const [lastOperation, setLastOperation] = useState(null)
  const [error, setError] = useState('')
  useEffect(() => {
    const url = import.meta.env.VITE_SOCKET_URL || `http://${window.location.hostname}:3001`
    const connection = io(url, { reconnectionAttempts: 6, timeout: 2500 })
    socketRef.current = connection
    connection.on('connect', () => { setConnected(true); setSocketId(connection.id); setAccess('connecting'); setError(''); connection.emit('room:join', { roomId, name, color, participantId }) })
    connection.on('disconnect', () => { setConnected(false); setSocketId(null); setAccess('connecting') })
    connection.on('room:access', ({ status }) => setAccess(status))
    connection.on('room:state', ({ participants: people, elements, timer, hostId: ownerId, pausedDrawing: paused }) => { setParticipants(people || []); setHostId(ownerId || null); setPausedDrawing(Boolean(paused)); setAccess('approved'); setLastOperation({ type: 'replace', elements: elements || [] }); if (timer) onTimer?.(timer) })
    connection.on('room:management', ({ participants: people, pending: requests, pausedDrawing: paused }) => { setParticipants(people || []); setPending(requests || []); setPausedDrawing(Boolean(paused)) })
    connection.on('board:operation', setLastOperation)
    connection.on('cursor:update', (cursor) => setCursors((current) => [...current.filter((item) => item.id !== cursor.id), cursor]))
    connection.on('cursor:leave', (id) => setCursors((current) => current.filter((item) => item.id !== id)))
    connection.on('timer:update', (timer) => onTimer?.(timer))
    connection.on('room:error', setError)
    return () => connection.disconnect()
  }, [roomId, name, color, participantId, onTimer])
  const sendOperation = useCallback((operation) => socketRef.current?.emit('board:operation', operation), [])
  const sendCursor = useCallback((position) => socketRef.current?.volatile.emit('cursor:move', position), [])
  const updateTimer = useCallback((remaining, running) => socketRef.current?.emit('timer:update', { remaining, running }), [])
  const approveParticipant = useCallback((id, canDraw = false) => socketRef.current?.emit('room:approve', { participantId: id, canDraw }), [])
  const setDrawPermission = useCallback((id, canDraw) => socketRef.current?.emit('room:permission', { participantId: id, canDraw }), [])
  const requestDraw = useCallback(() => socketRef.current?.emit('room:request-draw'), [])
  const removeParticipant = useCallback((id) => socketRef.current?.emit('room:remove', { participantId: id }), [])
  const pauseDrawing = useCallback((paused) => socketRef.current?.emit('room:pause-drawing', { paused }), [])
  const isHost = hostId === participantId
  const self = participants.find((person) => person.participantId === participantId)
  return { connected, participants: participants.length ? participants : [{ id: 'local-user', name, color, participantId }], pending, access, isHost, canDraw: access === 'approved' && !pausedDrawing && (isHost || Boolean(self?.canDraw)), pausedDrawing, cursors, lastOperation, error, sendOperation, sendCursor, updateTimer, approveParticipant, setDrawPermission, requestDraw, removeParticipant, pauseDrawing, socketId }
}