import { useCallback, useEffect, useRef, useState } from 'react'
import { Arrow, Circle, Group, Layer, Line, Rect, Stage, Text } from 'react-konva'
import { PenLine } from 'lucide-react'

const makeId = () => crypto.randomUUID()

function BoardElement({ element, onChange, canDrag }) {
  const common = { id: element.id, stroke: element.color, strokeWidth: element.size || 3, lineCap: 'round', lineJoin: 'round' }
  const updatePosition = (event) => {
    const dx = event.target.x() - (element.x || 0)
    const dy = event.target.y() - (element.y || 0)
    const changes = { x: event.target.x(), y: event.target.y() }
    if (element.type === 'line' || element.type === 'arrow') {
      changes.endX = element.endX + dx
      changes.endY = element.endY + dy
    }
    onChange(element.id, changes)
  }
  if (element.type === 'pen') return <Line {...common} points={element.points} tension={0.25} />
  if (element.type === 'rectangle') return <Rect {...common} x={element.x + Math.min(0, element.width)} y={element.y + Math.min(0, element.height)} width={Math.abs(element.width)} height={Math.abs(element.height)} cornerRadius={4} draggable={canDrag} onDragEnd={updatePosition} />
  if (element.type === 'circle') return <Circle {...common} x={element.x} y={element.y} radius={element.radius} draggable={canDrag} onDragEnd={updatePosition} />
  if (element.type === 'line') return <Line {...common} x={element.x} y={element.y} points={[0, 0, element.endX - element.x, element.endY - element.y]} draggable={canDrag} onDragEnd={updatePosition} />
  if (element.type === 'arrow') return <Arrow {...common} x={element.x} y={element.y} points={[0, 0, element.endX - element.x, element.endY - element.y]} pointerLength={11} pointerWidth={10} draggable={canDrag} onDragEnd={updatePosition} />
  if (element.type === 'text') return <Text {...common} x={element.x} y={element.y} text={element.text} fontSize={element.fontSize || 22} fill={element.color} width={220} draggable={canDrag} onDragEnd={updatePosition} />
  if (element.type === 'sticky') return <Group x={element.x} y={element.y} draggable={canDrag} onDragEnd={updatePosition}><Rect width={190} height={150} fill="#fff1b8" stroke="#e9d477" strokeWidth={1} shadowColor="#24313b" shadowBlur={8} shadowOpacity={0.08} shadowOffsetY={3} cornerRadius={5} /><Text x={15} y={16} width={160} height={120} text={element.text} fontSize={17} lineHeight={1.35} fill="#514a34" wrap="word" /></Group>
  return null
}

export default function BoardCanvas({ activeTool, brushColor, brushSize, elements, canDraw = true, onAdd, onErase, onUpdate, onPointerMove, onViewportChange, remoteCursors, setExportRef }) {
  const containerRef = useRef(null)
  const stageRef = useRef(null)
  const draftRef = useRef(null)
  const eraseRef = useRef(new Set())
  const [dimensions, setDimensions] = useState({ width: 900, height: 700 })
  const [viewport, setViewport] = useState({ x: 0, y: 0, scale: 1 })
  const [draft, setDraft] = useState(null)
  const [laser, setLaser] = useState(null)
  const [spacePressed, setSpacePressed] = useState(false)
  useEffect(() => {
    const node = containerRef.current
    if (!node) return undefined
    const observer = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect
      setDimensions((current) => current.width === width && current.height === height ? current : { width, height })
    })
    observer.observe(node)
    return () => observer.disconnect()
  }, [])
  useEffect(() => { setExportRef(stageRef.current) }, [setExportRef, dimensions])
  useEffect(() => {
    const onZoom = (event) => { const scale = Math.min(2.5, Math.max(0.35, event.detail)); setViewport((current) => ({ ...current, scale })); onViewportChange({ ...viewport, scale }) }
    window.addEventListener('liveboard:zoom', onZoom)
    return () => window.removeEventListener('liveboard:zoom', onZoom)
  }, [onViewportChange, viewport])
  useEffect(() => {
    const down = (event) => { if (event.code === 'Space') { event.preventDefault(); setSpacePressed(true) } }
    const up = (event) => { if (event.code === 'Space') setSpacePressed(false) }
    window.addEventListener('keydown', down); window.addEventListener('keyup', up)
    return () => { window.removeEventListener('keydown', down); window.removeEventListener('keyup', up) }
  }, [])
  const getBoardPoint = useCallback(() => {
    const pointer = stageRef.current?.getPointerPosition()
    return pointer ? { x: (pointer.x - viewport.x) / viewport.scale, y: (pointer.y - viewport.y) / viewport.scale } : null
  }, [viewport])
  const collectErase = (point) => {
    elements.filter((element) => {
      const xs = element.points ? element.points.filter((_, index) => index % 2 === 0) : [element.x || 0, element.endX || element.x || 0]
      const ys = element.points ? element.points.filter((_, index) => index % 2 === 1) : [element.y || 0, element.endY || element.y || 0]
      const minX = Math.min(...xs) - 25
      const maxX = Math.max(...xs) + (element.type === 'sticky' ? 190 : Math.abs(element.width || 0)) + 25
      const minY = Math.min(...ys) - 25
      const maxY = Math.max(...ys) + (element.type === 'sticky' ? 150 : Math.abs(element.height || 0)) + 25
      return point.x >= minX && point.x <= maxX && point.y >= minY && point.y <= maxY
    }).forEach((element) => eraseRef.current.add(element.id))
  }
  const startDrawing = (event) => {
    if (event.evt.button === 1 || activeTool === 'hand' || spacePressed || activeTool === 'select') return
    if (!canDraw) return
    const point = getBoardPoint()
    if (!point) return
    if (activeTool === 'text' || activeTool === 'sticky') {
      const text = window.prompt(activeTool === 'text' ? 'Text for this board' : 'Write a note')
      if (text?.trim()) onAdd({ id: makeId(), type: activeTool, x: point.x, y: point.y, text: text.trim(), color: brushColor, size: brushSize })
      return
    }
    if (activeTool === 'eraser') { eraseRef.current.clear(); collectErase(point); return }
    const element = activeTool === 'pen' ? { id: makeId(), type: 'pen', points: [point.x, point.y], color: brushColor, size: brushSize } : { id: makeId(), type: activeTool, x: point.x, y: point.y, endX: point.x, endY: point.y, width: 0, height: 0, radius: 0, color: brushColor, size: brushSize }
    draftRef.current = element
    setDraft(element)
  }
  const moveDrawing = () => {
    const point = getBoardPoint()
    if (!point) return
    onPointerMove(point)
    if (activeTool === 'laser') { setLaser(point); return }
    if (activeTool === 'eraser') { collectErase(point); return }
    if (!draftRef.current) return
    const current = draftRef.current
    const updated = current.type === 'pen' ? { ...current, points: [...current.points, point.x, point.y] } : { ...current, endX: point.x, endY: point.y, width: point.x - current.x, height: point.y - current.y, radius: Math.hypot(point.x - current.x, point.y - current.y) }
    draftRef.current = updated
    setDraft(updated)
  }
  const endDrawing = () => {
    if (draftRef.current) {
      const completed = draftRef.current.type === 'rectangle'
        ? { ...draftRef.current, x: Math.min(draftRef.current.x, draftRef.current.endX), y: Math.min(draftRef.current.y, draftRef.current.endY), width: Math.abs(draftRef.current.width), height: Math.abs(draftRef.current.height) }
        : draftRef.current
      onAdd(completed)
      draftRef.current = null
      setDraft(null)
    }
    if (eraseRef.current.size) onErase([...eraseRef.current])
    eraseRef.current.clear()
  }
  const handleWheel = (event) => {
    event.evt.preventDefault()
    const stage = stageRef.current
    const pointer = stage.getPointerPosition()
    const nextScale = Math.min(2.5, Math.max(0.35, event.evt.deltaY < 0 ? viewport.scale * 1.06 : viewport.scale / 1.06))
    const mousePoint = { x: (pointer.x - viewport.x) / viewport.scale, y: (pointer.y - viewport.y) / viewport.scale }
    const next = { scale: nextScale, x: pointer.x - mousePoint.x * nextScale, y: pointer.y - mousePoint.y * nextScale }
    setViewport(next); onViewportChange(next)
  }
  const panning = activeTool === 'hand' || spacePressed
  return <div ref={containerRef} className={`canvas-container ${panning ? 'is-panning' : ''}`}>
    <Stage ref={stageRef} width={dimensions.width} height={dimensions.height} x={viewport.x} y={viewport.y} scaleX={viewport.scale} scaleY={viewport.scale} draggable={panning} onDragEnd={(event) => { const next = { ...viewport, x: event.target.x(), y: event.target.y() }; setViewport(next); onViewportChange(next) }} onMouseDown={startDrawing} onMouseMove={moveDrawing} onMouseUp={endDrawing} onTouchStart={startDrawing} onTouchMove={moveDrawing} onTouchEnd={endDrawing} onWheel={handleWheel}>
      <Layer>{elements.map((element) => <BoardElement key={element.id} element={element} onChange={onUpdate} canDrag={canDraw && activeTool === 'select'} />)}{draft && <BoardElement element={draft} onChange={() => {}} canDrag={false} />}{remoteCursors.map((cursor) => <Group key={cursor.id} x={cursor.x} y={cursor.y} listening={false}><Arrow points={[0, 0, 11, 16]} pointerLength={5} pointerWidth={5} fill={cursor.color} stroke={cursor.color} strokeWidth={2} /><Rect x={12} y={13} width={Math.max(58, cursor.name.length * 7 + 18)} height={22} fill={cursor.color} cornerRadius={4} /><Text x={20} y={17} text={cursor.name} fontSize={11} fill="#fff" /></Group>)}{activeTool === 'laser' && laser && <Circle x={laser.x} y={laser.y} radius={7} fill="#ed5d54" shadowColor="#ed5d54" shadowBlur={12} opacity={0.88} listening={false} />}</Layer>
    </Stage>
    {!elements.length && !draft && <div className="empty-canvas-hint"><div className="hint-icon"><PenLine size={17} /></div><strong>Your canvas is ready</strong><span>Start sketching an idea or invite your team to join.</span></div>}
  </div>
}