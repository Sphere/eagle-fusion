import { indexOfChild, orderChildrenByIndex, orderTreeByIndex } from './content-index-order.util'

const deepFreeze = <T>(value: T): T => {
  if (value && typeof value === 'object') {
    Object.values(value).forEach(deepFreeze)
    Object.freeze(value)
  }
  return value
}

describe('content-index-order.util', () => {
  describe('indexOfChild', () => {
    it('[positive] uses the authored index', () => {
      expect(indexOfChild({ index: 3 }, 0)).toBe(3)
    })

    it('[positive] converts a numeric string index', () => {
      expect(indexOfChild({ index: '2' }, 5)).toBe(2)
    })

    it('[negative] falls back to the 1-based array position when index is missing', () => {
      expect(indexOfChild({}, 0)).toBe(1)
      expect(indexOfChild({ index: null }, 3)).toBe(4)
      expect(indexOfChild(undefined, 1)).toBe(2)
    })
  })

  describe('orderChildrenByIndex', () => {
    it('[positive] sorts siblings by index', () => {
      const result = orderChildrenByIndex([{ id: 'c', index: 3 }, { id: 'a', index: 1 }, { id: 'b', index: 2 }])
      expect(result.map(c => c.id)).toEqual(['a', 'b', 'c'])
    })

    it('[positive] children without index keep their array position', () => {
      const result = orderChildrenByIndex([{ id: 'a' }, { id: 'b' }, { id: 'c' }])
      expect(result.map(c => c.id)).toEqual(['a', 'b', 'c'])
    })

    it('[positive] a child without index slots in by its array position', () => {
      const result = orderChildrenByIndex([{ id: 'x', index: 3 }, { id: 'y' }, { id: 'z', index: 1 }])
      expect(result.map(c => c.id)).toEqual(['z', 'y', 'x'])
    })

    it('[positive] equal indexes keep their original order (stable)', () => {
      const result = orderChildrenByIndex([{ id: 'a', index: 1 }, { id: 'b', index: 1 }, { id: 'c', index: 1 }])
      expect(result.map(c => c.id)).toEqual(['a', 'b', 'c'])
    })

    it('[negative] null, undefined and empty input give an empty array', () => {
      expect(orderChildrenByIndex(null)).toEqual([])
      expect(orderChildrenByIndex(undefined)).toEqual([])
      expect(orderChildrenByIndex([])).toEqual([])
    })

    it('[negative] does not change the input array or its items', () => {
      const input = deepFreeze([{ id: 'b', index: 2 }, { id: 'a', index: 1 }])
      const result = orderChildrenByIndex(input)
      expect(result).not.toBe(input)
      expect(input.map(c => c.id)).toEqual(['b', 'a'])
    })
  })

  describe('orderTreeByIndex', () => {
    const tree = () => ({
      id: 'course',
      children: [
        { id: 'm2', index: 2, children: [{ id: 'B', index: 2, children: [] }, { id: 'A', index: 1, children: [] }] },
        { id: 'C', index: 1, children: [] },
        { id: 'm1', index: 3, children: [{ id: 'D', index: 2, children: [] }, { id: 'E', index: 1, children: [] }] },
      ],
    })

    it('[positive] orders every level independently, interleaving resources and modules', () => {
      const result: any = orderTreeByIndex(tree())
      expect(result.children.map((c: any) => c.id)).toEqual(['C', 'm2', 'm1'])
      expect(result.children[1].children.map((c: any) => c.id)).toEqual(['A', 'B'])
      expect(result.children[2].children.map((c: any) => c.id)).toEqual(['E', 'D'])
    })

    it('[positive] keeps every other property of each node', () => {
      const input = { id: 'r', title: 'T', children: [{ id: 'x', index: 2, extra: 1 }, { id: 'y', index: 1 }] }
      const result: any = orderTreeByIndex(input as any)
      expect(result.title).toBe('T')
      expect(result.children[1]).toEqual({ id: 'x', index: 2, extra: 1 })
    })

    it('[negative] returns leaves, null and undefined as they are', () => {
      const leaf = { id: 'l' }
      expect(orderTreeByIndex(leaf as any)).toBe(leaf)
      expect(orderTreeByIndex(null as any)).toBeNull()
      expect(orderTreeByIndex(undefined as any)).toBeUndefined()
      const empty = { id: 'e', children: [] as any[] }
      expect(orderTreeByIndex(empty)).toBe(empty)
      const nullChildren = { id: 'n', children: null as any }
      expect(orderTreeByIndex(nullChildren)).toBe(nullChildren)
    })

    it('[negative] does not mutate the input tree', () => {
      const input = deepFreeze(tree())
      const result = orderTreeByIndex(input as any)
      expect(result).not.toBe(input)
      expect(input.children.map(c => c.id)).toEqual(['m2', 'C', 'm1'])
      expect(input.children[0].children.map(c => c.id)).toEqual(['B', 'A'])
    })
  })
})
