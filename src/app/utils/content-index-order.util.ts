// Orders a content hierarchy by the authored `index` (1-based, restarts under each parent), not by API array order.
export const indexOfChild = (child: any, position: number): number =>
  Number(child?.index ?? position + 1)

// Returns a new array; children without `index` use their array position, so equal keys keep their order.
export const orderChildrenByIndex = <T>(children: T[] | null | undefined): T[] =>
  (children || [])
    .map((child, position) => ({ child, index: indexOfChild(child, position) }))
    .sort((a, b) => a.index - b.index)
    .map(({ child }) => child)

// Returns a new tree with every level ordered; the input is never mutated.
export const orderTreeByIndex = <T extends { children?: T[] | null }>(node: T): T => {
  if (!node || !Array.isArray(node.children) || !node.children.length) {
    return node
  }
  return {
    ...node,
    children: orderChildrenByIndex(node.children).map(child => orderTreeByIndex(child)),
  }
}
