import { useCallback, useEffect, useRef, useState } from 'react'
import { io } from 'socket.io-client'

export function useRoom({ roomId, name, color = '#5876dc', onTimer }) {
  const socketRef = useRef(null)
  const [connected, setConnected] = useState(false)
  const [socketId, setSocketId] = useState(null)
  const [participants, setParticipants] = useState([])
  const [cursors, setCursors] = useState([])
  const [lastOperation, setLastOperation] = useState(null)
  const [error, setError] = useState('')
  useEffect(() => {
    const url = import.meta.env.VITE_SOCKET_URL || `http://${window.location.hostname}:3001`
    const connection = io(url, { reconnectionAttempts: 6, timeout: 2500 })
    socketRef.current = connection
    connection.on('connect', () => { setConnected(true); setSocketId(connection.id); setError(''); connection.emit('room:join', { roomId, name, color }) })
    connection.on('disconnect', () => { setConnected(false); setSocketId(null) })
    connection.on('room:state', ({ participants: people, elements, timer }) => { setParticipants(people || []); setLastOperation({ type: 'replace', elements: elements || [] }); if (timer) onTimer?.(timer) })
    connection.on('room:participants', (people) => setParticipants(people || []))
    connection.on('board:operation', setLastOperation)
    connection.on('cursor:update', (cursor) => setCursors((current) => [...current.filter((item) => item.id !== cursor.id), cursor]))
    connection.on('cursor:leave', (id) => setCursors((current) => current.filter((item) => item.id !== id)))
    connection.on('timer:update', (timer) => onTimer?.(timer))
    connection.on('room:error', setError)
    return () => connection.disconnect()
  }, [roomId, name, color, onTimer])
  const sendOperation = useCallback((operation) => socketRef.current?.emit('board:operation', operation), [])
  const sendCursor = useCallback((position) => socketRef.current?.volatile.emit('cursor:move', position), [])
  const updateTimer = useCallback((remaining, running) => socketRef.current?.emit('timer:update', { remaining, running }), [])
  return { connected, participants: participants.length ? participants : [{ id: 'local-user', name, color }], cursors, lastOperation, error, sendOperation, sendCursor, updateTimer, socketId }
}