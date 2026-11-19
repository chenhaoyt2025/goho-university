/** Arrange a DAG for the signal-flow view without changing its graph or stored cable coordinates. */
export function layoutCustomGraph(definition, { columnWidth = 238, rowHeight = 172, padding = 24, direction = "horizontal" } = {}) {
  const nodes = definition?.nodes || [];
  const connections = definition?.connections || [];
  const nodeById = new Map(nodes.map((node) => [node.id, node]));
  const next = new Map(nodes.map((node) => [node.id, []]));
  const indegree = new Map(nodes.map((node) => [node.id, 0]));
  for (const edge of connections) {
    if (!nodeById.has(edge.from?.node_id) || !nodeById.has(edge.to?.node_id)) continue;
    next.get(edge.from.node_id).push(edge.to.node_id);
    indegree.set(edge.to.node_id, indegree.get(edge.to.node_id) + 1);
  }
  const layer = new Map(nodes.map((node) => [node.id, 0]));
  const queue = nodes.filter((node) => indegree.get(node.id) === 0).map((node) => node.id);
  const order = [];
  while (queue.length) {
    const id = queue.shift();
    order.push(id);
    for (const target of next.get(id) || []) {
      layer.set(target, Math.max(layer.get(target), layer.get(id) + 1));
      indegree.set(target, indegree.get(target) - 1);
      if (indegree.get(target) === 0) queue.push(target);
    }
  }
  // Invalid cyclic drafts remain visible in their original node order for correction.
  for (const node of nodes) if (!order.includes(node.id)) order.push(node.id);
  const byLayer = new Map();
  for (const id of order) {
    const key = layer.get(id) || 0;
    if (!byLayer.has(key)) byLayer.set(key, []);
    byLayer.get(key).push(id);
  }
  const positions = new Map();
  let maxRows = 1;
  for (const [column, ids] of byLayer) {
    maxRows = Math.max(maxRows, ids.length);
    ids.forEach((id, row) => positions.set(id, { x: padding + column * columnWidth, y: padding + row * rowHeight }));
  }
  const maxColumn = Math.max(0, ...byLayer.keys());
  if (direction === "vertical") {
    const verticalPositions = new Map();
    for (const [depth, ids] of byLayer) {
      const groupOffset = (maxRows - ids.length) * columnWidth / 2;
      ids.forEach((id, column) => verticalPositions.set(id, {
        x: padding + groupOffset + column * columnWidth,
        y: padding + depth * rowHeight,
      }));
    }
    return {
      positions: verticalPositions,
      width: padding * 2 + maxRows * columnWidth,
      height: padding * 2 + (maxColumn + 1) * rowHeight,
      columns: maxRows,
      rows: maxColumn + 1,
    };
  }
  return {
    positions,
    width: padding * 2 + (maxColumn + 1) * columnWidth,
    height: padding * 2 + maxRows * rowHeight,
    columns: maxColumn + 1,
    rows: maxRows,
  };
}
