import { describe, expect, it } from 'vitest'
import { applyBoardOperation } from './useBoard.js'

const first = { id: 'one', type: 'text', text: 'Idea' }
const second = { id: 'two', type: 'text', text: 'Plan' }

describe('applyBoardOperation', () => {
  it('adds an element once by id', () => {
    expect(applyBoardOperation([first], { type: 'add', element: first })).toEqual([first])
    expect(applyBoardOperation([], { type: 'add', element: first })).toEqual([first])
  })

  it('adds missing elements and removes by id', () => {
    expect(applyBoardOperation([first], { type: 'add-many', elements: [first, second] })).toEqual([first, second])
    expect(applyBoardOperation([first, second], { type: 'remove', ids: ['one'] })).toEqual([second])
    expect(applyBoardOperation([first], { type: 'update', id: 'one', changes: { x: 12, y: 24 } })).toEqual([{ ...first, x: 12, y: 24 }])
  })

  it('clears or replaces a board', () => {
    expect(applyBoardOperation([first, second], { type: 'clear' })).toEqual([])
    expect(applyBoardOperation([first], { type: 'replace', elements: [second] })).toEqual([second])
  })
})