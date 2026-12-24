import { useCallback, useEffect, useState } from 'react'
import { io } from 'socket.io-client'

export function useRoom({ roomId, name, color = '#5876dc' }) {
  const [socket, setSocket] = useState(null)
  const [connected, setConnected] = useState(false)
  const [participants, setParticipants] = useState([])
  const [cursors, setCursors] = useState([])
  const [lastOperation, setLastOperation] = useState(null)
  const [timer, setTimer] = useState(null)
  useEffect(() => {
    const url = import.meta.env.VITE_SOCKET_URL || `http://${window.location.hostname}:3001`
    const connection = io(url, { reconnectionAttempts: 6, timeout: 2500 })
    setSocket(connection)
    connection.on('connect', () => { setConnected(true); connection.emit('room:join', { roomId, name, color }) })
    connection.on('disconnect', () => setConnected(false))
    connection.on('room:state', ({ participants: people, elements, timer: roomTimer }) => { setParticipants(people || []); setLastOperation({ type: 'replace', elements: elements || [] }); setTimer(roomTimer || null) })
    connection.on('room:participants', (people) => setParticipants(people || []))
    connection.on('board:operation', setLastOperation)
    connection.on('cursor:update', (cursor) => setCursors((current) => [...current.filter((item) => item.id !== cursor.id), cursor]))
    connection.on('cursor:leave', (id) => setCursors((current) => current.filter((item) => item.id !== id)))
    connection.on('timer:update', setTimer)
    connection.on('room:error', (message) => console.warn('LiveBoard room:', message))
    return () => connection.disconnect()
  }, [roomId, name, color])
  const sendOperation = useCallback((operation) => socket?.emit('board:operation', operation), [socket])
  const sendCursor = useCallback((position) => socket?.volatile.emit('cursor:move', position), [socket])
  const updateTimer = useCallback((remaining, running) => socket?.emit('timer:update', { remaining, running }), [socket])
  return { connected, participants: participants.length ? participants : [{ id: 'local-user', name, color }], cursors, lastOperation, timer, sendOperation, sendCursor, updateTimer, socketId: socket?.id }
}