import { derivative, evaluate, parse } from 'mathjs'

const SAFE_FUNCTIONS = new Set(['e', 'pi', 'i', 'Infinity', 'NaN', 'sin', 'cos', 'tan', 'asin', 'acos', 'atan', 'sinh', 'cosh', 'tanh', 'sqrt', 'abs', 'log', 'log10', 'exp', 'min', 'max', 'pow'])

export function solveEquation(expression) {
  const [left, right] = expression.split('=')
  if (!right || expression.indexOf('=') !== expression.lastIndexOf('=')) throw new Error('Enter one equation, such as 2*x + 3 = 7.')
  const difference = `(${left}) - (${right})`
  const symbols = new Set()
  parse(difference).traverse((node) => {
    if (node.isSymbolNode && !SAFE_FUNCTIONS.has(node.name)) symbols.add(node.name)
  })
  const variable = [...symbols][0]
  if (!variable) throw new Error('Add one variable, such as x, to the equation.')
  if (symbols.size > 1) throw new Error('The demo solver supports one variable at a time.')
  const at = (value) => Number(evaluate(difference, { [variable]: value }))
  const constant = at(0)
  const first = Number(derivative(difference, variable).evaluate({ [variable]: 0 }))
  const second = Number(derivative(derivative(difference, variable), variable).evaluate({ [variable]: 0 })) / 2
  if (![constant, first, second].every(Number.isFinite)) throw new Error('This equation could not be evaluated.')
  const close = (a, b) => Math.abs(a - b) < 1e-7
  if ([-3, -2, -1, 1, 2, 3].some((value) => !close(at(value), second * value ** 2 + first * value + constant))) {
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

export function plotFunction(expression) {
  const commands = []
  let drawingSegment = false
  for (let index = 0; index <= 60; index += 1) {
    const x = -5 + index / 6
    const y = Number(evaluate(expression, { x }))
    if (!Number.isFinite(y) || Math.abs(y) >= 8) {
      drawingSegment = false
      continue
    }
    commands.push(`${drawingSegment ? 'L' : 'M'}${30 + (x + 5) * 20},${70 - y * 8}`)
    drawingSegment = true
  }
  return commands.join(' ')
}

export function calculateExpression(expression) {
  if (expression.includes('=')) return solveEquation(expression)
  const value = evaluate(expression)
  const result = { result: String(value), steps: [`Evaluated ${expression.trim()} using standard operator order.`, `Result: ${String(value)}`] }
  if (/\bx\b/.test(expression)) result.graphPath = plotFunction(expression)
  return result
}