import type { CircuitModel } from './circuitModel';

type GraphNode = {
  id: string;
};

type GraphConnection = {
  componentId: string;
  from: string;
  to: string;
};

type OptionalGraph = {
  nodes: GraphNode[];
  connections: GraphConnection[];
  topologyKnown?: boolean;
  validationErrors?: string[];
};

export interface CircuitGraphAnalysis {
  valid: boolean;
  topologyKnown: boolean;
  errors: string[];
  warnings: string[];
  connectedComponentCount: number;
  nodeCount: number;
  connectionCount: number;
}

export function analyzeCircuitGraph(
  model: CircuitModel
): CircuitGraphAnalysis {
  const graph = (
    model as CircuitModel & { graph?: OptionalGraph }
  ).graph;

  if (!graph) {
    return {
      valid: true,
      topologyKnown: false,
      errors: [],
      warnings: [
        'No explicit circuit graph is available yet.',
      ],
      connectedComponentCount: 0,
      nodeCount: 0,
      connectionCount: 0,
    };
  }

  const errors = [...(graph.validationErrors ?? [])];
  const warnings: string[] = [];
  const nodeIds = new Set<string>();
  const componentIds = new Set(
    model.components.map((component) => component.id)
  );
  const connectionsByComponent = new Map<
    string,
    GraphConnection[]
  >();

  for (const node of graph.nodes ?? []) {
    if (!node.id?.trim()) {
      errors.push('A circuit node has an empty ID.');
      continue;
    }

    if (nodeIds.has(node.id)) {
      errors.push(`Duplicate node ID: ${node.id}.`);
      continue;
    }

    nodeIds.add(node.id);
  }

  for (const connection of graph.connections ?? []) {
    if (!componentIds.has(connection.componentId)) {
      errors.push(
        `Connection references missing component '${connection.componentId}'.`
      );
      continue;
    }

    if (connection.from === connection.to) {
      errors.push(
        `Component '${connection.componentId}' connects a node to itself.`
      );
    }

    if (!nodeIds.has(connection.from)) {
      errors.push(
        `Component '${connection.componentId}' references missing node '${connection.from}'.`
      );
    }

    if (!nodeIds.has(connection.to)) {
      errors.push(
        `Component '${connection.componentId}' references missing node '${connection.to}'.`
      );
    }

    const links =
      connectionsByComponent.get(connection.componentId) ?? [];

    links.push(connection);
    connectionsByComponent.set(connection.componentId, links);
  }

  for (const component of model.components) {
    const label = component.label || component.id;
    const links =
      connectionsByComponent.get(component.id) ?? [];

    if (links.length !== 1) {
      errors.push(
        `Component '${label}' must have exactly one connection record; found ${links.length}.`
      );
    }

    if (!Number.isFinite(component.value)) {
      errors.push(
        `Component '${label}' has an invalid numeric value.`
      );
    }

    if (
      component.value < 0 &&
      component.type !== 'voltage_source' &&
      component.type !== 'current_source'
    ) {
      errors.push(
        `Component '${label}' has a negative passive-component value.`
      );
    }
  }

  if (!graph.topologyKnown) {
    warnings.push(
      'Circuit connectivity has not been confirmed; do not assume a series or parallel arrangement.'
    );
  }

  if (nodeIds.size < 2 && model.components.length > 0) {
    warnings.push(
      'Fewer than two valid nodes are defined for a circuit with components.'
    );
  }

  return {
    valid: errors.length === 0,
    topologyKnown: Boolean(graph.topologyKnown),
    errors: [...new Set(errors)],
    warnings: [...new Set(warnings)],
    connectedComponentCount: connectionsByComponent.size,
    nodeCount: nodeIds.size,
    connectionCount: (graph.connections ?? []).length,
  };
}

export function getCircuitGraphSummary(
  model: CircuitModel
): string {
  const analysis = analyzeCircuitGraph(model);

  if (!analysis.nodeCount && !analysis.connectionCount) {
    return 'No explicit circuit connectivity is available yet.';
  }

  if (!analysis.valid) {
    return `Circuit graph validation failed: ${analysis.errors.join(' ')}`;
  }

  if (!analysis.topologyKnown) {
    return (
      `Graph contains ${analysis.nodeCount} nodes and ` +
      `${analysis.connectionCount} connections, but topology is unconfirmed.`
    );
  }

  return (
    `Validated circuit graph: ${analysis.nodeCount} nodes, ` +
    `${analysis.connectionCount} connections.`
  );
}