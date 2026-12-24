import { describe, expect, it } from 'vitest'
import { calculateExpression, plotFunction, solveEquation } from './math.js'

describe('math tools', () => {
  it('evaluates scientific expressions', () => {
    expect(calculateExpression('1 / 2 + sqrt(9)').result).toBe('3.5')
    expect(Number(calculateExpression('sin(pi / 2)').result)).toBeCloseTo(1)
  })

  it('solves linear and quadratic equations with steps', () => {
    expect(solveEquation('2*x + 3 = 7').result).toBe('x = 2')
    expect(solveEquation('x^2 - 5*x + 6 = 0').result).toBe('x = 3 or 2')
    expect(solveEquation('2*x + 3 = 7').steps.length).toBeGreaterThan(1)
  })

  it('limits equation solving to one-variable quadratics', () => {
    expect(() => solveEquation('x^3 = 8')).toThrow('linear and quadratic')
    expect(() => solveEquation('x + y = 4')).toThrow('one variable')
  })

  it('plots functions as separated paths across discontinuities', () => {
    const graph = plotFunction('1 / x')
    expect(graph).toContain('M')
    expect(graph).toContain('L')
    expect(graph.match(/M/g).length).toBeGreaterThan(1)
  })
})