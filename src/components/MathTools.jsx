import { useMemo, useState } from 'react'
import { evaluate, derivative, parse } from 'mathjs'
import katex from 'katex'
import { ArrowDownToLine, Calculator, Check, ChevronRight, FunctionSquare, Lightbulb, Search, Sparkles, Triangle, WandSparkles } from 'lucide-react'

const FORMULAS = [
  { title: 'Quadratic formula', topic: 'Algebra', latex: 'x = \\frac{-b \\pm \\sqrt{b^2 - 4ac}}{2a}', text: 'x = (-b ± √(b² − 4ac)) / 2a', example: 'For x² − 5x + 6 = 0, the roots are 2 and 3.' },
  { title: 'Slope-intercept form', topic: 'Algebra', latex: 'y = mx + b', text: 'y = mx + b', example: 'y = 2x + 1 has slope 2 and y-intercept 1.' },
  { title: 'Pythagorean theorem', topic: 'Geometry', latex: 'a^2 + b^2 = c^2', text: 'a² + b² = c²', example: 'Legs 3 and 4 give a hypotenuse of 5.' },
  { title: 'Circle area', topic: 'Geometry', latex: 'A = \\pi r^2', text: 'A = πr²', example: 'A circle with radius 3 has area 9π.' },
  { title: 'Derivative power rule', topic: 'Calculus', latex: '\\frac{d}{dx}x^n = nx^{n-1}', text: 'd/dx (xⁿ) = nxⁿ⁻¹', example: 'The derivative of x³ is 3x².' },
  { title: 'Fundamental theorem of calculus', topic: 'Calculus', latex: '\\int_a^b f(x)\\,dx = F(b)-F(a)', text: '∫ₐᵇ f(x) dx = F(b) − F(a)', example: '∫₀² x dx = 2.' },
  { title: 'Sine rule', topic: 'Trigonometry', latex: '\\frac{a}{\\sin A} = \\frac{b}{\\sin B} = \\frac{c}{\\sin C}', text: 'a / sin A = b / sin B = c / sin C', example: 'Use a known side-angle pair to find another side.' },
  { title: 'Pythagorean identity', topic: 'Trigonometry', latex: '\\sin^2 \\theta + \\cos^2 \\theta = 1', text: 'sin² θ + cos² θ = 1', example: 'If sin θ = 3/5, then cos θ = 4/5 for an acute angle.' },
]

const SAFE_FUNCTIONS = new Set(['e', 'pi', 'i', 'Infinity', 'NaN', 'sin', 'cos', 'tan', 'asin', 'acos', 'atan', 'sinh', 'cosh', 'tanh', 'sqrt', 'abs', 'log', 'log10', 'exp', 'min', 'max', 'pow'])
const newId = () => crypto.randomUUID()

function equationResult(expression) {
  const [left, right] = expression.split('=')
  if (!right || expression.indexOf('=') !== expression.lastIndexOf('=')) throw new Error('Enter one equation, such as 2*x + 3 = 7.')
  const difference = `(${left}) - (${right})`
  const symbols = new Set()
  parse(difference).traverse((node) => {
    if (node.isSymbolNode && !SAFE_FUNCTIONS.has(node.name)) symbols.add(node.name)
  })
  const variable = [...symbols][0]
  if (!variable) throw new Error('Add one variable, such as x, to the equation.')
  const at = (value) => Number(evaluate(difference, { [variable]: value }))
  const constant = at(0)
  const first = Number(evaluate(derivative(difference, variable), { [variable]: 0 }))
  const second = Number(evaluate(derivative(derivative(difference, variable), variable), { [variable]: 0 })) / 2
  if (![constant, first, second].every(Number.isFinite)) throw new Error('This equation could not be evaluated.')
  const close = (a, b) => Math.abs(a - b) < 1e-7
  if (![1, -1, 2].every((value) => close(at(value), second * value ** 2 + first * value + constant))) {
    throw new Error('The demo solver supports linear and quadratic equations in one variable.')
  }
  if (Math.abs(second) < 1e-10) {
    if (Math.abs(first) < 1e-10) throw new Error(Math.abs(constant) < 1e-10 ? 'Every value satisfies this equation.' : 'This equation has no solution.')
    const root = -constant / first
    return { result: `${variable} = ${Number(root.toPrecision(8))}`, steps: [`Move all terms to one side: ${difference} = 0`, `Isolate ${variable}: ${variable} = -(${constant}) / (${first})`, `So ${variable} = ${Number(root.toPrecision(8))}`] }
  }
  const discriminant = first ** 2 - 4 * second * constant
  if (discriminant < 0) throw new Error('There are no real solutions. Complex roots are not shown in this calculator.')
  const roots = [(-first + Math.sqrt(discriminant)) / (2 * second), (-first - Math.sqrt(discriminant)) / (2 * second)]
  return { result: `${variable} = ${roots.map((root) => Number(root.toPrecision(8))).join(' or ')}`, steps: [`Write the equation as ${second}${variable}² + ${first}${variable} + ${constant} = 0`, `The discriminant is b² − 4ac = ${Number(discriminant.toPrecision(8))}`, `Substitute into the quadratic formula: ${roots.map((root) => Number(root.toPrecision(8))).join(' or ')}`] }
}

function buildGraph(expression) {
  const points = []
  for (let index = 0; index <= 60; index += 1) {
    const x = -5 + index / 6
    const y = Number(evaluate(expression, { x }))
    points.push({ x, y: Number.isFinite(y) && Math.abs(y) < 8 ? y : null })
  }
  const path = points.map((point, index) => point.y === null ? '' : `${index ? 'L' : 'M'}${30 + (point.x + 5) * 20},${70 - point.y * 8}`).join(' ')
  return path.replace(/(?:^|\s)L(?=\s|$)/g, '')
}

function makeLine(x, y, endX, endY, color = '#318b76') {
  return { id: newId(), type: 'line', x, y, endX, endY, color, size: 2 }
}

export default function MathTools({ apiUrl, onInsertElements, onInsertFormula, exportBoard }) {
  const [section, setSection] = useState('calculator')
  const [formulaSearch, setFormulaSearch] = useState('')
  const [topic, setTopic] = useState('All topics')
  const [expression, setExpression] = useState('')
  const [calculation, setCalculation] = useState(null)
  const [calcError, setCalcError] = useState('')
  const [graphPath, setGraphPath] = useState('')
  const [question, setQuestion] = useState('')
  const [level, setLevel] = useState('Beginner')
  const [tutorResult, setTutorResult] = useState(null)
  const [hintCount, setHintCount] = useState(0)
  const [showAnswer, setShowAnswer] = useState(false)
  const [tutorBusy, setTutorBusy] = useState(false)
  const [tutorError, setTutorError] = useState('')
  const [diagramResult, setDiagramResult] = useState(null)
  const [selectedCorrections, setSelectedCorrections] = useState([])
  const [diagramBusy, setDiagramBusy] = useState(false)
  const [diagramError, setDiagramError] = useState('')
  const formulas = useMemo(() => FORMULAS.filter((formula) => {
    const matchesText = `${formula.title} ${formula.topic}`.toLowerCase().includes(formulaSearch.toLowerCase())
    return matchesText && (topic === 'All topics' || formula.topic === topic)
  }), [formulaSearch, topic])

  function calculate() {
    setCalcError('')
    setCalculation(null)
    setGraphPath('')
    try {
      if (!expression.trim()) throw new Error('Enter a calculation first.')
      if (expression.includes('=')) {
        setCalculation(equationResult(expression))
        return
      }
      const value = evaluate(expression)
      setCalculation({ result: String(value), steps: [`Evaluated ${expression.trim()} using standard operator order.`, `Result: ${String(value)}`] })
      if (/\bx\b/.test(expression)) setGraphPath(buildGraph(expression))
    } catch (error) {
      setCalcError(error.message || 'Check the expression and try again.')
    }
  }

  function insertGraph() {
    if (!graphPath || !expression) return
    const centerX = 380
    const centerY = 250
    const axes = [makeLine(centerX - 160, centerY, centerX + 160, centerY), makeLine(centerX, centerY + 120, centerX, centerY - 120)]
    const points = []
    for (let index = 0; index <= 100; index += 1) {
      const x = -5 + index / 10
      const y = Number(evaluate(expression, { x }))
      if (!Number.isFinite(y) || Math.abs(y) > 4) continue
      points.push(centerX + x * 28, centerY - y * 28)
    }
    if (points.length > 4) axes.push({ id: newId(), type: 'pen', points, color: '#e8795f', size: 3 })
    onInsertElements(axes)
  }

  function addTriangleGuide() {
    onInsertElements([
      makeLine(280, 400, 480, 400), makeLine(280, 400, 350, 260), makeLine(350, 260, 480, 400),
      { id: newId(), type: 'text', x: 345, y: 240, text: 'c', color: '#318b76', size: 2, fontSize: 20 },
      { id: newId(), type: 'text', x: 365, y: 408, text: 'a', color: '#318b76', size: 2, fontSize: 20 },
      { id: newId(), type: 'text', x: 255, y: 320, text: 'b', color: '#318b76', size: 2, fontSize: 20 },
    ])
  }

  async function askTutor(event) {
    event.preventDefault()
    setTutorBusy(true)
    setTutorError('')
    setTutorResult(null)
    setHintCount(0)
    setShowAnswer(false)
    try {
      const response = await fetch(`${apiUrl}/api/ai/tutor`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ question, level }) })
      const data = await response.json()
      if (!response.ok) throw new Error(data.error || 'Tutor request failed')
      setTutorResult(data)
    } catch (error) {
      setTutorError(error.message || 'Could not reach the tutor service.')
    } finally {
      setTutorBusy(false)
    }
  }

  async function analyzeDiagram() {
    setDiagramBusy(true)
    setDiagramError('')
    setDiagramResult(null)
    try {
      const response = await fetch(`${apiUrl}/api/ai/diagram`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ imageData: exportBoard() }) })
      const data = await response.json()
      if (!response.ok) throw new Error(data.error || 'Diagram analysis failed')
      setDiagramResult(data)
      setSelectedCorrections(data.corrections.map((_, index) => index))
    } catch (error) {
      setDiagramError(error.message || 'Could not reach the diagram service.')
    } finally {
      setDiagramBusy(false)
    }
  }

  function applyCorrections() {
    const corrections = diagramResult?.corrections.filter((_, index) => selectedCorrections.includes(index)) || []
    if (corrections.length) onInsertElements(corrections.map((item) => ({ id: item.id, type: item.type, x: item.x, y: item.y, endX: item.endX, endY: item.endY, width: item.width, height: item.height, radius: item.radius, text: item.text, color: item.color, size: item.size, fontSize: item.fontSize })))
    setDiagramResult(null)
  }

  return <div className="math-panel">
    <div className="math-panel-header"><div><span className="eyebrow">MATH WORKSPACE</span><h2>Math tools</h2></div><span className="demo-chip">Tutor demo</span></div>
    <div className="math-tabs" role="tablist" aria-label="Math tools">
      <button type="button" role="tab" className={section === 'calculator' ? 'selected' : ''} onClick={() => setSection('calculator')}><Calculator size={14} />Calculator</button>
      <button type="button" role="tab" className={section === 'formulas' ? 'selected' : ''} onClick={() => setSection('formulas')}><FunctionSquare size={14} />Formulas</button>
      <button type="button" role="tab" className={section === 'tutor' ? 'selected' : ''} onClick={() => setSection('tutor')}><Sparkles size={14} />Tutor</button>
      <button type="button" role="tab" className={section === 'diagram' ? 'selected' : ''} onClick={() => setSection('diagram')}><WandSparkles size={14} />Diagram</button>
    </div>

    {section === 'calculator' && <div className="math-scroll">
      <div className="math-intro"><strong>Scientific calculator</strong><span>Radians for trig. Supports fractions, powers, roots and functions.</span></div>
      <label className="math-input-label">Expression or equation<input value={expression} onChange={(event) => setExpression(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter') calculate() }} placeholder="e.g. 2*x + 3 = 7" /></label>
      <div className="math-quick-keys">{['π', 'sqrt()', '^', 'sin()', 'cos()', 'tan()'].map((key) => <button key={key} type="button" onClick={() => setExpression((current) => current + (key.includes('()') ? key.slice(0, -1) : key === 'π' ? 'pi' : key))}>{key}</button>)}</div>
      <button className="math-primary" type="button" onClick={calculate}><Calculator size={14} />Calculate</button>
      {calcError && <p className="math-error" role="alert">{calcError}</p>}
      {calculation && <div className="math-result"><span className="eyebrow">RESULT</span><strong>{calculation.result}</strong><ol>{calculation.steps.map((step) => <li key={step}>{step}</li>)}</ol></div>}
      {graphPath && <div className="math-graph-block"><div className="section-heading"><strong>Graph of y = {expression}</strong><button className="text-action" type="button" onClick={insertGraph}><ArrowDownToLine size={13} /> Add to board</button></div><svg className="math-graph" role="img" aria-label={`Graph of ${expression}`} viewBox="0 0 260 140"><path d="M30 70H230M130 10V130" className="graph-axis" /><path d={graphPath} className="graph-line" /></svg></div>}
      <div className="math-drawing-block"><div className="section-heading"><strong>Diagram guides</strong><Triangle size={15} /></div><p>Insert editable geometry on the shared board.</p><button className="math-secondary" type="button" onClick={addTriangleGuide}><Triangle size={14} />Add labeled triangle</button></div>
    </div>}

    {section === 'formulas' && <div className="math-scroll">
      <label className="question-search"><Search size={15} /><input value={formulaSearch} onChange={(event) => setFormulaSearch(event.target.value)} placeholder="Search formulas" /></label>
      <select aria-label="Filter formulas by topic" className="filter-select formula-topic" value={topic} onChange={(event) => setTopic(event.target.value)}><option>All topics</option><option>Algebra</option><option>Geometry</option><option>Calculus</option><option>Trigonometry</option></select>
      <div className="formula-list">{formulas.map((formula) => <article className="formula-item" key={formula.title}><span className="formula-topic-label">{formula.topic}</span><strong>{formula.title}</strong><div className="formula-display" dangerouslySetInnerHTML={{ __html: katex.renderToString(formula.latex, { throwOnError: false, displayMode: true }) }} /><p>{formula.example}</p><button className="text-action" type="button" onClick={() => onInsertFormula(formula.text)}><ArrowDownToLine size={13} /> Insert on board</button></article>)}{formulas.length === 0 && <div className="empty-questions"><strong>No formulas found</strong><span>Try another topic or keyword.</span></div>}</div>
    </div>}

    {section === 'tutor' && <div className="math-scroll">
      <div className="demo-banner"><Sparkles size={15} /><span><strong>{tutorResult?.demo ? 'Demo response' : 'AI tutor'}</strong>{tutorResult?.demo ? 'No model API key is configured. Responses use the local demo.' : 'Connect an AI model with the server environment to enable generated explanations.'}</span></div>
      <form className="tutor-form" onSubmit={askTutor}><label className="math-input-label">Your math question<textarea value={question} onChange={(event) => setQuestion(event.target.value)} required placeholder="Ask a question or describe where you got stuck…" /></label><div className="level-control" aria-label="Explanation level">{['Beginner', 'Intermediate', 'Advanced'].map((item) => <button key={item} type="button" className={level === item ? 'selected' : ''} onClick={() => setLevel(item)}>{item}</button>)}</div><button className="math-primary" type="submit" disabled={tutorBusy}>{tutorBusy ? 'Working…' : 'Get explanation'}<ChevronRight size={14} /></button></form>
      {tutorError && <p className="math-error" role="alert">{tutorError}</p>}
      {tutorResult && <div className="tutor-result"><span className="eyebrow">GUIDED SOLUTION{tutorResult.demo ? ' · DEMO' : ''}</span><div className="tutor-actions"><button className="math-secondary" type="button" disabled={hintCount >= tutorResult.hints.length} onClick={() => setHintCount((count) => Math.min(count + 1, tutorResult.hints.length))}><Lightbulb size={14} />Show a hint</button><button className="text-action" type="button" onClick={() => setShowAnswer(true)}>Reveal solution</button></div>{tutorResult.hints.slice(0, hintCount).map((hint, index) => <p className="tutor-hint" key={`${hint}-${index}`}><Lightbulb size={13} />{hint}</p>)}{showAnswer && <><ol className="tutor-steps">{tutorResult.steps.map((step, index) => <li key={`${step}-${index}`}>{step}</li>)}</ol><div className="tutor-answer"><strong>Answer</strong><p>{tutorResult.answer}</p></div><button className="practice-button" type="button" onClick={() => { setQuestion(tutorResult.practice); setTutorResult(null); setShowAnswer(false); setHintCount(0) }}>Try a similar problem</button></>}</div>}
      <p className="math-footnote">The tutor is not a substitute for checking important work.</p>
    </div>}

    {section === 'diagram' && <div className="math-scroll">
      <div className="demo-banner"><WandSparkles size={15} /><span><strong>Diagram assistant · {diagramResult?.demo ? 'Demo' : 'Preview'}</strong>{diagramResult?.demo ? 'Demo mode does not recognize your drawing; it previews the correction review flow.' : 'A configured vision model can suggest clean geometry from the current board.'}</span></div>
      <p className="diagram-copy">Review suggested labels and geometry before adding anything to the shared board.</p>
      <button className="math-primary" type="button" disabled={diagramBusy} onClick={analyzeDiagram}>{diagramBusy ? 'Analyzing…' : 'Analyze board sketch'}<WandSparkles size={14} /></button>
      {diagramError && <p className="math-error" role="alert">{diagramError}</p>}
      {diagramResult && <div className="correction-review"><span className="eyebrow">{diagramResult.summary}</span>{diagramResult.corrections.map((item, index) => <label className="correction-option" key={item.id}><input type="checkbox" checked={selectedCorrections.includes(index)} onChange={(event) => setSelectedCorrections((current) => event.target.checked ? [...current, index] : current.filter((value) => value !== index))} /><span><strong>{item.label}</strong><small>{item.type} · suggested correction</small></span><Check size={14} /></label>)}<button className="math-primary" type="button" disabled={!selectedCorrections.length} onClick={applyCorrections}>Apply selected corrections</button></div>}
      <div className="math-drawing-block"><div className="section-heading"><strong>Manual drawing tools</strong><Triangle size={15} /></div><p>Use the triangle guide in Calculator for editable labeled sides, or draw with the board toolbar.</p><button className="math-secondary" type="button" onClick={addTriangleGuide}><Triangle size={14} />Insert triangle guide</button></div>
    </div>}
  </div>
}