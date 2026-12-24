import { useCallback, useEffect, useRef, useState } from 'react'

const STORAGE_PREFIX = 'liveboard-board-'

export function applyBoardOperation(elements, operation) {
  if (!operation) return elements
  if (operation.type === 'add' && operation.element) return elements.some((item) => item.id === operation.element.id) ? elements : [...elements, operation.element]
  if (operation.type === 'add-many' && Array.isArray(operation.elements)) return [...elements, ...operation.elements.filter((added) => !elements.some((item) => item.id === added.id))]
  if (operation.type === 'update') return elements.map((item) => item.id === operation.id ? { ...item, ...operation.changes } : item)
  if (operation.type === 'remove' && Array.isArray(operation.ids)) { const ids = new Set(operation.ids); return elements.filter((item) => !ids.has(item.id)) }
  if (operation.type === 'clear') return []
  if (operation.type === 'replace' && Array.isArray(operation.elements)) return operation.elements
  return elements
}

export function useBoard(sendOperation = () => {}, roomId = 'default') {
  const [elements, setElements] = useState(() => {
    try { return JSON.parse(localStorage.getItem(`${STORAGE_PREFIX}${roomId}`) || '[]') }
    catch { return [] }
  })
  const [undoCount, setUndoCount] = useState(0)
  const [redoCount, setRedoCount] = useState(0)
  const elementsRef = useRef(elements)
  const undoRef = useRef([])
  const redoRef = useRef([])
  const exportRef = useRef(null)
  const sendRef = useRef(sendOperation)
  useEffect(() => {
    elementsRef.current = elements
    sendRef.current = sendOperation
  }, [elements, sendOperation])
  useEffect(() => { localStorage.setItem(`${STORAGE_PREFIX}${roomId}`, JSON.stringify(elements)) }, [elements, roomId])

  const commit = useCallback((operation, inverse) => {
    const next = applyBoardOperation(elementsRef.current, operation)
    elementsRef.current = next
    setElements(next)
    undoRef.current.push({ operation: inverse, inverse: operation })
    redoRef.current = []
    setUndoCount(undoRef.current.length)
    setRedoCount(0)
    sendRef.current(operation)
  }, [])
  const addElement = useCallback((element) => commit({ type: 'add', element }, { type: 'remove', ids: [element.id] }), [commit])
  const removeElements = useCallback((ids) => {
    const removed = elementsRef.current.filter((item) => ids.includes(item.id))
    if (removed.length) commit({ type: 'remove', ids }, { type: 'add-many', elements: removed })
  }, [commit])
  const updateElement = useCallback((id, changes) => {
    const previous = elementsRef.current.find((item) => item.id === id)
    if (!previous) return
    const priorChanges = Object.fromEntries(Object.keys(changes).map((key) => [key, previous[key]]))
    commit({ type: 'update', id, changes }, { type: 'update', id, changes: priorChanges })
  }, [commit])
  const clear = useCallback(() => {
    if (elementsRef.current.length) commit({ type: 'clear' }, { type: 'replace', elements: elementsRef.current })
  }, [commit])
  const applyRemote = useCallback((operation) => {
    const next = applyBoardOperation(elementsRef.current, operation)
    elementsRef.current = next
    setElements(next)
  }, [])
  const undo = useCallback(() => {
    const entry = undoRef.current.pop()
    if (!entry) return
    const next = applyBoardOperation(elementsRef.current, entry.operation)
    elementsRef.current = next
    setElements(next)
    redoRef.current.push(entry)
    setUndoCount(undoRef.current.length)
    setRedoCount(redoRef.current.length)
    sendRef.current(entry.operation)
  }, [])
  const redo = useCallback(() => {
    const entry = redoRef.current.pop()
    if (!entry) return
    const next = applyBoardOperation(elementsRef.current, entry.inverse)
    elementsRef.current = next
    setElements(next)
    undoRef.current.push(entry)
    setUndoCount(undoRef.current.length)
    setRedoCount(redoRef.current.length)
    sendRef.current(entry.inverse)
  }, [])
  const setExportRef = useCallback((node) => { exportRef.current = node }, [])
  const exportImage = useCallback(() => exportRef.current?.toDataURL({ pixelRatio: 2, mimeType: 'image/png' }) || null, [])
  return { elements, addElement, removeElements, updateElement, clear, undo, redo, canUndo: undoCount > 0, canRedo: redoCount > 0, applyRemote, setExportRef, exportImage }
}