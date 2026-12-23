import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  addEdge,
  EdgeChangeset,
  ReactFlowProvider,
  useEdgesState,
  useNodesState,
  useReactFlow
} from '@xyflow/react';

import '@xyflow/react/style.css';
import './App.css';
import heroImage from './hero.png';
import CanvasWorkspace from './components/CanvasWorkspace.jsx';
import FlowTopbar from './components/FlowTopbar.jsx';
import PalettePanel from './components/PalettePanel.jsx';
import PropertyInspector from './components/PropertyInspector.jsx';
import ResultsPanel from './components/ResultsPanel.jsx';
import WorkspaceResizeHandle from './components/WorkspaceResizeHandle.jsx';
import unitKinds from './components/unitKinds.js';

const THEME_STORAGE_KEY = 'flowsheet-simulator-theme';

function getInitialTheme() {
  try {
    const storedTheme = window.localStorage.getItem(THEME_STORAGE_KEY);
    if (storedTheme === 'light' || storedTheme === 'dark') return storedTheme;
  } catch {
    // Keep the dark-first default when browser storage is unavailable.
  }

  return 'dark';
}

const initialNodes = [
  {
    id: 'F1',
    position: { x: 80, y: 140 },
    data: {
      label: 'Feed F1 · 100 kmol/h',
      unitType: 'FEED',
      params: { totalFlow: 100, moleFractions: [0.6, 0.4] }
    }
  },
  {
    id: 'F2',
    position: { x: 80, y: 320 },
    data: {
      label: 'Feed F2 · 50 kmol/h',
      unitType: 'FEED',
      params: { totalFlow: 50, moleFractions: [0.2, 0.8] }
    }
  },
  {
    id: 'M1',
    position: { x: 390, y: 230 },
    data: { label: 'Mixer M1', unitType: 'MIXER', params: {} }
  },
  {
    id: 'P1',
    position: { x: 710, y: 230 },
    data: { label: 'Product P1', unitType: 'PRODUCT', params: {} }
  }
];

const initialEdges = [
  {
    id: 'S_F1_M1',
    source: 'F1',
    target: 'M1',
    label: 'S1',
    data: { displayName: 'S1' }
  },
  {
    id: 'S_F2_M1',
    source: 'F2',
    target: 'M1',
    label: 'S2',
    data: { displayName: 'S2' }
  },
  {
    id: 'S_M1_P1',
    source: 'M1',
    target: 'P1',
    label: 'S3',
    data: { displayName: 'S3' }
  }
];

function displayNameForStream(edge, index) {
  return edge.data?.displayName ?? `S${index + 1}`;
}

function nextStreamDisplayName(edges) {
  const usedNames = new Set(
    edges.map((edge, index) => displayNameForStream(edge, index))
  );
  let sequence = 1;

  while (usedNames.has(`S${sequence}`)) {
    sequence += 1;
  }

  return `S${sequence}`;
}

function csvCell(value) {
  return `"${String(value ?? '').replaceAll('"', '""')}"`;
}

const initialComponents = [
  { id: 'A', name: 'A' },
  { id: 'B', name: 'B' }
];

function toFlowsheetPayload(components, nodes, edges) {
  return {
    components: components.map(({ id, name }) => ({ id, name })),
    units: nodes.map((node) => ({
      id: node.id,
      type: node.data.unitType,
      params: node.data.params ?? {}
    })),
    streams: edges.map((edge, index) => ({
      id: edge.id || `S${index + 1}`,
      fromUnitId: edge.source,
      toUnitId: edge.target
    }))
  };
}

function stableStringify(value) {
  if (value === undefined) return 'null';

  if (Array.isArray(value)) {
    return `[${value.map(stableStringify).join(',')}]`;
  }

  if (value && typeof value === 'object') {
    const keys = Object.keys(value)
      .filter((key) => value[key] !== undefined)
      .sort();

    return `{${keys
      .map((key) => `${JSON.stringify(key)}:${stableStringify(value[key])}`)
      .join(',')}}`;
  }

  return JSON.stringify(value);
}

function cloneHistoryValue(value) {
  if (Array.isArray(value)) return value.map(cloneHistoryValue);

  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value).map(([key, child]) => [
        key,
        cloneHistoryValue(child)
      ])
    );
  }

  return value;
}

function createUndoSnapshot({
  components,
  nodes,
  edges,
  flowsheetName,
  selectedNodeId,
  selectedEdgeId
}) {
  return {
    components: cloneHistoryValue(components),
    nodes: cloneHistoryValue(nodes),
    edges: cloneHistoryValue(edges),
    flowsheetName,
    selectedNodeId,
    selectedEdgeId
  };
}

function undoSnapshotKey(snapshot) {
  return stableStringify({
    components: snapshot.components,
    flowsheetName: snapshot.flowsheetName,
    nodes: snapshot.nodes.map(({ id, position, data }) => ({
      id,
      position,
      data
    })),
    edges: snapshot.edges.map(({ id, source, target, sourceHandle, targetHandle, label, data }) => ({
      id,
      source,
      target,
      sourceHandle,
      targetHandle,
      label,
      data
    }))
  });
}

function validateFlowsheetDraft(components, nodes, edges) {
  const errors = [];

  const isFiniteNumber = (value) =>
    typeof value === 'number' && Number.isFinite(value);

  const isObject = (value) =>
    value !== null && typeof value === 'object' && !Array.isArray(value);

  function checkIds(label, ids) {
    const seen = new Set();

    for (const id of ids) {
      if (typeof id !== 'string' || id.trim() === '') {
        errors.push(`${label} ID must not be blank`);
      } else if (seen.has(id)) {
        errors.push(`Duplicate ${label} ID: ${id}`);
      } else {
        seen.add(id);
      }
    }
  }

  checkIds('component', components.map((component) => component.id));
  checkIds('unit', nodes.map((node) => node.id));
  checkIds('stream', edges.map((edge) => edge.id));

  const componentIds = new Set(components.map((component) => component.id));
  const unitIds = new Set(nodes.map((node) => node.id));
  const incoming = new Map(nodes.map((node) => [node.id, 0]));
  const outgoing = new Map(nodes.map((node) => [node.id, 0]));

  for (const edge of edges) {
    if (!unitIds.has(edge.source)) {
      errors.push(
        `Stream ${edge.id} references unknown source unit: ${edge.source}`
      );
    } else {
      outgoing.set(edge.source, outgoing.get(edge.source) + 1);
    }

    if (!unitIds.has(edge.target)) {
      errors.push(
        `Stream ${edge.id} references unknown destination unit: ${edge.target}`
      );
    } else {
      incoming.set(edge.target, incoming.get(edge.target) + 1);
    }
  }

  const portRules = {
    FEED: {
      expected: '0 incoming and 1 outgoing',
      valid: (inCount, outCount) => inCount === 0 && outCount === 1
    },
    MIXER: {
      expected: 'at least 2 incoming and exactly 1 outgoing',
      valid: (inCount, outCount) => inCount >= 2 && outCount === 1
    },
    SPLITTER: {
      expected: 'exactly 1 incoming and at least 2 outgoing',
      valid: (inCount, outCount) => inCount === 1 && outCount >= 2
    },
    SEPARATOR: {
      expected: 'exactly 1 incoming and at least 2 outgoing',
      valid: (inCount, outCount) => inCount === 1 && outCount >= 2
    },
    REACTOR: {
      expected: 'exactly 1 incoming and 1 outgoing',
      valid: (inCount, outCount) => inCount === 1 && outCount === 1
    },
    PRODUCT: {
      expected: 'exactly 1 incoming and 0 outgoing',
      valid: (inCount, outCount) => inCount === 1 && outCount === 0
    }
  };

  for (const node of nodes) {
    const unitId = node.id;
    const type = node.data?.unitType;
    const params = node.data?.params ?? {};
    const inCount = incoming.get(unitId) ?? 0;
    const outCount = outgoing.get(unitId) ?? 0;
    const outputIds = edges
      .filter((edge) => edge.source === unitId)
      .map((edge) => edge.id);

    if (!type) {
      errors.push(`Unit ${unitId} has no type`);
      continue;
    }

    const rule = portRules[type];

    if (!rule) {
      errors.push(`Unit ${unitId} has unsupported type: ${type}`);
      continue;
    }

    if (!rule.valid(inCount, outCount)) {
      errors.push(
        `Unit ${unitId} (${type}) expects ${rule.expected}; got ` +
          `${inCount} incoming and ${outCount} outgoing streams`
      );
    }

    if (type === 'FEED') {
      if (!isFiniteNumber(params.totalFlow) || params.totalFlow <= 0) {
        errors.push(`Feed ${unitId} total flow must be finite and positive`);
      }

      const fractions = params.moleFractions;

      if (
        !Array.isArray(fractions) ||
        fractions.length !== components.length
      ) {
        errors.push(
          `Feed ${unitId} must have one mole fraction per component`
        );
      } else if (
        !fractions.every(
          (fraction) => isFiniteNumber(fraction) && fraction >= 0
        )
      ) {
        errors.push(
          `Feed ${unitId} mole fractions must be finite and non-negative`
        );
      } else {
        const total = fractions.reduce((sum, fraction) => sum + fraction, 0);

        if (Math.abs(total - 1) > 1e-9) {
          errors.push(`Feed ${unitId} mole fractions must sum to 1`);
        }
      }
    }

    if (type === 'SPLITTER' && outputIds.length >= 2) {
      const splitFractions = params.splitFractions;
      const hasExactKeys =
        isObject(splitFractions) &&
        Object.keys(splitFractions).length === outputIds.length &&
        outputIds.every((id) =>
          Object.prototype.hasOwnProperty.call(splitFractions, id)
        );

      if (!hasExactKeys) {
        errors.push(
          `Splitter ${unitId} needs one split fraction for each outlet stream`
        );
      } else {
        const fractions = outputIds.map((id) => splitFractions[id]);
        const valuesAreValid = fractions.every(
          (fraction) =>
            isFiniteNumber(fraction) &&
            fraction >= 0 &&
            fraction <= 1
        );

        if (!valuesAreValid) {
          errors.push(
            `Splitter ${unitId} fractions must be between 0 and 1`
          );
        } else {
          const total = fractions.reduce((sum, fraction) => sum + fraction, 0);

          if (Math.abs(total - 1) > 1e-9) {
            errors.push(`Splitter ${unitId} fractions must sum to 1`);
          }
        }
      }
    }

    if (type === 'SEPARATOR' && outputIds.length >= 2) {
      const recoveryMap = params.componentRecoveryByOutlet;
      const hasExactKeys =
        isObject(recoveryMap) &&
        Object.keys(recoveryMap).length === outputIds.length &&
        outputIds.every((id) =>
          Object.prototype.hasOwnProperty.call(recoveryMap, id)
        );

      if (!hasExactKeys) {
        errors.push(
          `Separator ${unitId} needs recovery data for each outlet stream`
        );
      } else {
        const vectorsAreValid = outputIds.every((id) => {
          const recoveries = recoveryMap[id];

          return (
            Array.isArray(recoveries) &&
            recoveries.length === components.length &&
            recoveries.every(
              (recovery) =>
                isFiniteNumber(recovery) &&
                recovery >= 0 &&
                recovery <= 1
            )
          );
        });

        if (!vectorsAreValid) {
          errors.push(
            `Separator ${unitId} needs one recovery from 0 to 1 per component and outlet`
          );
        } else {
          components.forEach((component, componentIndex) => {
            const total = outputIds.reduce(
              (sum, id) => sum + recoveryMap[id][componentIndex],
              0
            );

            if (Math.abs(total - 1) > 1e-9) {
              errors.push(
                `Separator ${unitId} recoveries for component ${component.id} must sum to 1`
              );
            }
          });
        }
      }
    }

    if (type === 'REACTOR') {
      const basisIndex = components.findIndex(
        (component) => component.id === params.basisComponent
      );

      if (
        typeof params.basisComponent !== 'string' ||
        !componentIds.has(params.basisComponent)
      ) {
        errors.push(
          `Reactor ${unitId} must select a valid basis component`
        );
      }

      const stoichiometry = params.stoichiometry;

      if (
        !Array.isArray(stoichiometry) ||
        stoichiometry.length !== components.length
      ) {
        errors.push(
          `Reactor ${unitId} must have one stoichiometric coefficient per component`
        );
      } else if (!stoichiometry.every(isFiniteNumber)) {
        errors.push(
          `Reactor ${unitId} stoichiometric coefficients must be finite numbers`
        );
      } else if (basisIndex >= 0 && stoichiometry[basisIndex] >= 0) {
        errors.push(
          `Reactor ${unitId} basis component must have a negative coefficient`
        );
      }

      if (
        !isFiniteNumber(params.conversion) ||
        params.conversion < 0 ||
        params.conversion > 1
      ) {
        errors.push(
          `Reactor ${unitId} conversion must be between 0 and 1`
        );
      }
    }
  }

  return [...new Set(errors)];
}

function FlowEditor() {
  const [theme, setTheme] = useState(getInitialTheme);
  const [isPaletteOpen, setIsPaletteOpen] = useState(false);
  const [isPaletteVisible, setIsPaletteVisible] = useState(true);
  const [isInspectorVisible, setIsInspectorVisible] = useState(true);
  const [isResultsVisible, setIsResultsVisible] = useState(false);
  const [isWorkspaceSummaryVisible, setIsWorkspaceSummaryVisible] = useState(true);
  const [paletteWidth, setPaletteWidth] = useState(254);
  const [inspectorWidth, setInspectorWidth] = useState(294);
  const [resultsHeight, setResultsHeight] = useState(250);
  const [confirmation, setConfirmation] = useState(null);
  const confirmationResolverRef = useRef(null);
  const confirmationDialogRef = useRef(null);
  const previousFocusRef = useRef(null);
  const [nodes, setNodes, onNodesChange] = useNodesState(initialNodes);
  const [edges, setEdges, onEdgesChange] = useEdgesState(initialEdges);
  const [components, setComponents] = useState(initialComponents);
  const [selectedNodeId, setSelectedNodeId] = useState(null);
  const [selectedEdgeId, setSelectedEdgeId] = useState(null);
  const [savedFlowsheets, setSavedFlowsheets] = useState([]);
  const [isLoadingList, setIsLoadingList] = useState(false);
  const [listError, setListError] = useState('');
  const [flowsheetName, setFlowsheetName] = useState('');
  const [savedIsExample, setSavedIsExample] = useState(false);
  const undoHistoryRef = useRef([]);
  const [undoCount, setUndoCount] = useState(0);

  const [isLoading, setIsLoading] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [isUpdating, setIsUpdating] = useState(false);
  const [deletingFlowsheetId, setDeletingFlowsheetId] = useState('');
  const isDeleting = Boolean(deletingFlowsheetId);
  const [isSolving, setIsSolving] = useState(false);

  const [savedId, setSavedId] = useState('');
  const [savedPayloadKey, setSavedPayloadKey] = useState('');
  const [saveMessage, setSaveMessage] = useState('');
  const [saveError, setSaveError] = useState('');

  const [solveError, setSolveError] = useState('');
  const [solveResult, setSolveResult] = useState(null);

  const canvasRef = useRef(null);
  const { screenToFlowPosition, fitView, setViewport } = useReactFlow();

  const streamDisplayNames = useMemo(
    () => new Map(edges.map((edge, index) => [
      edge.id,
      displayNameForStream(edge, index)
    ])),
    [edges]
  );

  const selectedNode = nodes.find((node) => node.id === selectedNodeId);
  const selectedEdge = edges.find((edge) => edge.id === selectedEdgeId);
  const undoStateRef = useRef({
    components,
    nodes,
    edges,
    flowsheetName,
    selectedNodeId,
    selectedEdgeId
  });

  useEffect(() => {
    undoStateRef.current = {
      components,
      nodes,
      edges,
      flowsheetName,
      selectedNodeId,
      selectedEdgeId
    };
  }, [components, nodes, edges, flowsheetName, selectedNodeId, selectedEdgeId]);

  const pushUndoSnapshot = useCallback((coalesceKey = '', coalesceWindowMs = 850) => {
    const history = undoHistoryRef.current;
    const now = Date.now();
    const lastEntry = history.at(-1);

    if (
      coalesceKey &&
      lastEntry?.coalesceKey === coalesceKey &&
      now - lastEntry.lastActionAt < coalesceWindowMs
    ) {
      lastEntry.lastActionAt = now;
      return;
    }

    const snapshot = createUndoSnapshot(undoStateRef.current);
    const key = undoSnapshotKey(snapshot);

    if (lastEntry?.key === key) return;

    history.push({ snapshot, key, coalesceKey, lastActionAt: now });
    if (history.length > 60) history.shift();
    setUndoCount(history.length);
  }, []);

  function clearUndoHistory() {
    undoHistoryRef.current = [];
    setUndoCount(0);
  }

  function undoLastEdit() {
    const history = undoHistoryRef.current;
    const entry = history.pop();
    if (!entry) return;

    const { snapshot } = entry;
    setNodes(cloneHistoryValue(snapshot.nodes));
    setEdges(cloneHistoryValue(snapshot.edges));
    setComponents(cloneHistoryValue(snapshot.components));
    setFlowsheetName(snapshot.flowsheetName);
    setSelectedNodeId(snapshot.selectedNodeId);
    setSelectedEdgeId(snapshot.selectedEdgeId);

    const previousEntry = history.at(-1);
    if (previousEntry) {
      previousEntry.coalesceKey = '';
      previousEntry.lastActionAt = 0;
    }

    setUndoCount(history.length);
    setSaveError('');
    setSaveMessage('Undid the last flowsheet edit. Save to keep the restored state.');
  }

  function handleFlowsheetNameChange(value) {
    if (value === flowsheetName) return;
    pushUndoSnapshot('flowsheet-name');
    setFlowsheetName(value);
  }

  const requestConfirmation = useCallback((details) => {
    return new Promise((resolve) => {
      const activeElement = document.activeElement;
      previousFocusRef.current =
        activeElement instanceof HTMLElement ? activeElement : null;
      confirmationResolverRef.current = resolve;
      setConfirmation(details);
    });
  }, []);

  const settleConfirmation = useCallback((confirmed) => {
    const resolve = confirmationResolverRef.current;
    const previousFocus = previousFocusRef.current;

    confirmationResolverRef.current = null;
    previousFocusRef.current = null;
    setConfirmation(null);

    if (previousFocus) {
      requestAnimationFrame(() => previousFocus.focus());
    }

    resolve?.(confirmed);
  }, []);

  useEffect(() => {
    if (!confirmation) return undefined;

    const dialog = confirmationDialogRef.current;
    dialog?.querySelector('[data-autofocus]')?.focus();

    function handleConfirmationKeyDown(event) {
      if (event.key === 'Escape') {
        event.preventDefault();
        settleConfirmation(false);
        return;
      }

      if (event.key !== 'Tab' || !dialog) return;

      const focusable = Array.from(
        dialog.querySelectorAll(
          'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])'
        )
      );

      if (focusable.length === 0) {
        event.preventDefault();
        return;
      }

      const first = focusable[0];
      const last = focusable[focusable.length - 1];

      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    }

    document.addEventListener('keydown', handleConfirmationKeyDown);
    return () =>
      document.removeEventListener('keydown', handleConfirmationKeyDown);
  }, [confirmation, settleConfirmation]);

  const currentPayloadKey = stableStringify({
    name: flowsheetName.trim(),
    flowsheet: toFlowsheetPayload(components, nodes, edges)
  });
  const blankDraftPayloadKey = stableStringify({
    name: '',
    flowsheet: toFlowsheetPayload(initialComponents, [], [])
  });

  const hasUnsavedChanges =
    !savedId || currentPayloadKey !== savedPayloadKey;

  const validationErrors = validateFlowsheetDraft(
    components,
    nodes,
    edges
  );

  const solveDisabled =
    !savedId ||
    hasUnsavedChanges ||
    validationErrors.length > 0 ||
    isSaving ||
    isUpdating ||
    isDeleting ||
    isSolving ||
    isLoading;
  const undoDisabled =
    undoCount === 0 ||
    isSaving ||
    isUpdating ||
    isDeleting ||
    isSolving ||
    isLoading;

  const solveButtonTitle = isSolving
    ? 'Solving the saved snapshot.'
    : !savedId
      ? 'Save a named snapshot before solving this draft.'
      : hasUnsavedChanges
        ? 'Create a new snapshot before solving these edits.'
        : validationErrors.length > 0
          ? 'Fix the validation errors before solving.'
          : isLoading || isSaving || isUpdating || isDeleting
            ? 'Wait for the current operation to finish.'
            : 'Solve this saved snapshot.';

  const solveButtonHint = isSolving
    ? 'Solving…'
    : !savedId
      ? 'Save a snapshot to solve'
      : hasUnsavedChanges
        ? 'Save changes to enable Solve'
        : validationErrors.length > 0
          ? 'Fix validation errors to solve'
          : isLoading || isSaving || isUpdating || isDeleting
            ? 'Waiting for the current action'
            : 'Ready to solve';

  const onConnect = useCallback(
    (connection) => {
      if (!connection.source || !connection.target) return;

      const duplicate = edges.some(
        (edge) =>
          edge.source === connection.source &&
          edge.target === connection.target &&
          edge.sourceHandle === connection.sourceHandle &&
          edge.targetHandle === connection.targetHandle
      );

      if (duplicate) return;

      pushUndoSnapshot();
      let suffix = edges.length + 1;
      let streamId =
        `S_${connection.source}_${connection.target}_${suffix}`;

      while (edges.some((edge) => edge.id === streamId)) {
        suffix += 1;
        streamId =
          `S_${connection.source}_${connection.target}_${suffix}`;
      }
      const displayName = nextStreamDisplayName(edges);

      const sourceNode = nodes.find(
        (node) => node.id === connection.source
      );

      if (sourceNode?.data.unitType === 'SPLITTER') {
        const outletIds = [
          ...edges
            .filter((edge) => edge.source === connection.source)
            .map((edge) => edge.id),
          streamId
        ];

        const equalFraction = 1 / outletIds.length;
        const splitFractions = Object.fromEntries(
          outletIds.map((id) => [id, equalFraction])
        );

        setNodes((currentNodes) =>
          currentNodes.map((node) =>
            node.id === connection.source
              ? {
                  ...node,
                  data: {
                    ...node.data,
                    params: {
                      ...(node.data.params ?? {}),
                      splitFractions
                    }
                  }
                }
              : node
          )
        );
      }

      if (sourceNode?.data.unitType === 'SEPARATOR') {
        const outletIds = [
          ...edges
            .filter((edge) => edge.source === connection.source)
            .map((edge) => edge.id),
          streamId
        ];

        const equalRecovery = 1 / outletIds.length;
        const componentRecoveryByOutlet = Object.fromEntries(
          outletIds.map((id) => [
            id,
            components.map(() => equalRecovery)
          ])
        );

        setNodes((currentNodes) =>
          currentNodes.map((node) =>
            node.id === connection.source
              ? {
                  ...node,
                  data: {
                    ...node.data,
                    params: {
                      ...(node.data.params ?? {}),
                      componentRecoveryByOutlet
                    }
                  }
                }
              : node
          )
        );
      }

      setSelectedEdgeId(null);
      setEdges((currentEdges) =>
        addEdge(
          {
            ...connection,
            id: streamId,
            label: displayName,
            data: { displayName }
          },
          currentEdges
        )
      );
    },
    [components, edges, nodes, pushUndoSnapshot, setEdges, setNodes]
  );

  function handleNodesChange(changes) {
    const removedIds = changes
      .getByType('remove')
      .map((change) => change.id);

    if (removedIds.length > 0) {
      pushUndoSnapshot('reactflow-delete', 300);
      if (removedIds.includes(selectedNodeId)) setSelectedNodeId(null);
    }

    onNodesChange(changes);
  }

  function handleNodeDragStart() {
    pushUndoSnapshot();
  }

  function handleEdgesChange(changes) {
    const removedIds = changes
      .getByType('remove')
      .map((change) => change.id);

    if (removedIds.length > 0) {
      pushUndoSnapshot('reactflow-delete', 300);
    }

    onEdgesChange(changes);

    if (removedIds.length === 0) return;

    if (removedIds.includes(selectedEdgeId)) {
      setSelectedEdgeId(null);
    }

    setNodes((currentNodes) =>
      currentNodes.map((node) => {
        const removedSplitterOutlet =
          node.data.unitType === 'SPLITTER' &&
          edges.some(
            (edge) =>
              edge.source === node.id && removedIds.includes(edge.id)
          );

        if (removedSplitterOutlet) {
          const remainingEdges = edges.filter(
            (edge) =>
              edge.source === node.id && !removedIds.includes(edge.id)
          );

          const oldFractions = node.data.params?.splitFractions ?? {};
          const weights = remainingEdges.map((edge) => {
            const fraction = Number(oldFractions[edge.id] ?? 0);
            return Number.isFinite(fraction) && fraction > 0
              ? fraction
              : 0;
          });

          const total = weights.reduce(
            (sum, fraction) => sum + fraction,
            0
          );

          const normalized =
            total > 0
              ? weights.map((fraction) => fraction / total)
              : weights.map(() => 1 / weights.length);

          const splitFractions = Object.fromEntries(
            remainingEdges.map((edge, index) => [
              edge.id,
              normalized[index]
            ])
          );

          return {
            ...node,
            data: {
              ...node.data,
              params: {
                ...(node.data.params ?? {}),
                splitFractions
              }
            }
          };
        }

        const removedSeparatorOutlet =
          node.data.unitType === 'SEPARATOR' &&
          edges.some(
            (edge) =>
              edge.source === node.id && removedIds.includes(edge.id)
          );

        if (removedSeparatorOutlet) {
          const remainingEdges = edges.filter(
            (edge) =>
              edge.source === node.id && !removedIds.includes(edge.id)
          );

          const oldRecoveryMap =
            node.data.params?.componentRecoveryByOutlet ?? {};
          const componentRecoveryByOutlet = {};

          components.forEach((_, componentIndex) => {
            const weights = remainingEdges.map((edge) => {
              const recovery = Number(
                oldRecoveryMap[edge.id]?.[componentIndex] ?? 0
              );

              return Number.isFinite(recovery) && recovery > 0
                ? recovery
                : 0;
            });

            const total = weights.reduce(
              (sum, recovery) => sum + recovery,
              0
            );

            const normalized =
              total > 0
                ? weights.map((recovery) => recovery / total)
                : weights.map(() => 1 / weights.length);

            remainingEdges.forEach((edge, outletIndex) => {
              if (!componentRecoveryByOutlet[edge.id]) {
                componentRecoveryByOutlet[edge.id] = [];
              }

              componentRecoveryByOutlet[edge.id][componentIndex] =
                normalized[outletIndex];
            });
          });

          return {
            ...node,
            data: {
              ...node.data,
              params: {
                ...(node.data.params ?? {}),
                componentRecoveryByOutlet
              }
            }
          };
        }

        return node;
      })
    );
  }

  function deleteSelectedStream() {
    if (
      !selectedEdge ||
      isLoading ||
      isSaving ||
      isUpdating ||
      isDeleting ||
      isSolving
    ) return;

    const streamId = selectedEdge.id;
    handleEdgesChange(
      new EdgeChangeset([{ id: streamId, type: 'remove' }])
    );
    setSaveError('');
    const displayName = selectedEdge.data?.displayName ?? streamId;
    setSaveMessage(`Deleted stream ${displayName}. Save as a new snapshot to keep this change.`);
  }

  function updateUnitParams(unitId, updateParams, coalesceKey) {
    pushUndoSnapshot(coalesceKey);
    setNodes((currentNodes) =>
      currentNodes.map((node) =>
        node.id === unitId
          ? {
              ...node,
              data: {
                ...node.data,
                params: updateParams(node.data.params ?? {})
              }
            }
          : node
      )
    );
  }

  function addUnit(kind) {
    let sequence =
      nodes.filter((node) => node.data.unitType === kind.type).length + 1;
    let id = `${kind.prefix}${sequence}`;

    while (nodes.some((node) => node.id === id)) {
      sequence += 1;
      id = `${kind.prefix}${sequence}`;
    }

    const bounds = canvasRef.current?.getBoundingClientRect();
    const centerX = bounds
      ? bounds.left + bounds.width / 2
      : window.innerWidth / 2;
    const centerY = bounds
      ? bounds.top + bounds.height / 2
      : window.innerHeight / 2;
    const offset = (nodes.length % 5) * 36;

    let params = {};

    if (kind.type === 'FEED') {
      params = {
        totalFlow: 100,
        moleFractions: components.map(() => 1 / components.length)
      };
    } else if (kind.type === 'SPLITTER') {
      params = { splitFractions: {} };
    } else if (kind.type === 'SEPARATOR') {
      params = { componentRecoveryByOutlet: {} };
    } else if (kind.type === 'REACTOR') {
      params = {
        basisComponent: components[0]?.id ?? '',
        stoichiometry: components.map((_, index) =>
          index === 0 ? -1 : index === 1 ? 1 : 0
        ),
        conversion: 0.5
      };
    }

    const newNode = {
      id,
      position: screenToFlowPosition({
        x: centerX + offset,
        y: centerY + offset
      }),
      data: {
        label: `${kind.title} ${id}`,
        unitType: kind.type,
        params
      }
    };

    pushUndoSnapshot();
    setNodes((currentNodes) => [...currentNodes, newNode]);
    setSelectedEdgeId(null);
    setSelectedNodeId(id);
  }

  function updateSelectedLabel(label) {
    if (!selectedNode) return;

    pushUndoSnapshot(`unit-label:${selectedNode.id}`);
    setNodes((currentNodes) =>
      currentNodes.map((node) =>
        node.id === selectedNode.id
          ? { ...node, data: { ...node.data, label } }
          : node
      )
    );
  }

  function updateSelectedFeedParam(field, value, componentIndex) {
    if (!selectedNode) return;

    updateUnitParams(selectedNode.id, (params) => {
      if (field === 'moleFractions') {
        const fractions = Array.isArray(params.moleFractions)
          ? [...params.moleFractions]
          : components.map(() => '');

        fractions[componentIndex] = value;

        return { ...params, moleFractions: fractions };
      }

      return { ...params, [field]: value };
    }, `feed:${selectedNode.id}:${field}:${componentIndex ?? ''}`);
  }

  function updateSelectedSplitFraction(streamId, value) {
    if (!selectedNode) return;

    updateUnitParams(selectedNode.id, (params) => ({
      ...params,
      splitFractions: {
        ...(params.splitFractions ?? {}),
        [streamId]: value
      }
    }), `splitter:${selectedNode.id}:${streamId}`);
  }

  function updateSelectedSeparatorRecovery(
    streamId,
    componentIndex,
    value
  ) {
    if (!selectedNode) return;

    updateUnitParams(selectedNode.id, (params) => {
      const currentMap = params.componentRecoveryByOutlet ?? {};
      const currentVector = Array.isArray(currentMap[streamId])
        ? components.map(
            (_, index) => currentMap[streamId][index] ?? ''
          )
        : components.map(() => '');

      currentVector[componentIndex] = value;

      return {
        ...params,
        componentRecoveryByOutlet: {
          ...currentMap,
          [streamId]: currentVector
        }
      };
    }, `separator:${selectedNode.id}:${streamId}:${componentIndex}`);
  }

  function updateSelectedReactorParam(field, value, componentIndex) {
    if (!selectedNode) return;

    updateUnitParams(selectedNode.id, (params) => {
      if (field === 'stoichiometry') {
        const stoichiometry = Array.isArray(params.stoichiometry)
          ? components.map(
              (_, index) => params.stoichiometry[index] ?? ''
            )
          : components.map(() => '');

        stoichiometry[componentIndex] = value;

        return { ...params, stoichiometry };
      }

      return { ...params, [field]: value };
    }, `reactor:${selectedNode.id}:${field}:${componentIndex ?? ''}`);
  }

  function addComponent() {
    let suffix = 1;

    while (components.some((component) => component.id === `C${suffix}`)) {
      suffix += 1;
    }

    const newComponent = {
      id: `C${suffix}`,
      name: `Component ${suffix}`
    };

    pushUndoSnapshot();
    setComponents((currentComponents) => [
      ...currentComponents,
      newComponent
    ]);

    setNodes((currentNodes) =>
      currentNodes.map((node) => {
        if (node.data.unitType === 'FEED') {
          const fractions = components.map(
            (_, index) =>
              node.data.params?.moleFractions?.[index] ?? 0
          );

          return {
            ...node,
            data: {
              ...node.data,
              params: {
                ...(node.data.params ?? {}),
                moleFractions: [...fractions, 0]
              }
            }
          };
        }

        if (node.data.unitType === 'REACTOR') {
          const stoichiometry = components.map(
            (_, index) =>
              node.data.params?.stoichiometry?.[index] ?? 0
          );

          return {
            ...node,
            data: {
              ...node.data,
              params: {
                ...(node.data.params ?? {}),
                stoichiometry: [...stoichiometry, 0]
              }
            }
          };
        }

        if (node.data.unitType === 'SEPARATOR') {
          const oldMap =
            node.data.params?.componentRecoveryByOutlet ?? {};
          const outletEdges = edges.filter(
            (edge) => edge.source === node.id
          );
          const defaultRecovery =
            outletEdges.length > 0 ? 1 / outletEdges.length : 0;

          const componentRecoveryByOutlet = Object.fromEntries(
            outletEdges.map((edge) => {
              const oldVector = Array.isArray(oldMap[edge.id])
                ? components.map(
                    (_, index) => oldMap[edge.id][index] ?? 0
                  )
                : components.map(() => 0);

              return [edge.id, [...oldVector, defaultRecovery]];
            })
          );

          return {
            ...node,
            data: {
              ...node.data,
              params: {
                ...(node.data.params ?? {}),
                componentRecoveryByOutlet
              }
            }
          };
        }

        return node;
      })
    );
  }

  function renameComponent(componentId, name) {
    pushUndoSnapshot(`component-name:${componentId}`);
    setComponents((currentComponents) =>
      currentComponents.map((component) =>
        component.id === componentId ? { ...component, name } : component
      )
    );
  }

  function removeComponent(removeIndex) {
    if (components.length <= 1) return;

    const removedComponent = components[removeIndex];
    const remainingComponents = components.filter(
      (_, index) => index !== removeIndex
    );

    pushUndoSnapshot();
    setComponents((currentComponents) =>
      currentComponents.filter((_, index) => index !== removeIndex)
    );

    setNodes((currentNodes) =>
      currentNodes.map((node) => {
        if (node.data.unitType === 'FEED') {
          const remainingFractions = components
            .map((_, index) =>
              Number(node.data.params?.moleFractions?.[index] ?? 0)
            )
            .filter((_, index) => index !== removeIndex)
            .map((fraction) =>
              Number.isFinite(fraction) && fraction > 0 ? fraction : 0
            );

          const total = remainingFractions.reduce(
            (sum, fraction) => sum + fraction,
            0
          );

          const normalized =
            total > 0
              ? remainingFractions.map((fraction) => fraction / total)
              : remainingFractions.map(
                  () => 1 / remainingFractions.length
                );

          return {
            ...node,
            data: {
              ...node.data,
              params: {
                ...(node.data.params ?? {}),
                moleFractions: normalized
              }
            }
          };
        }

        if (node.data.unitType === 'REACTOR') {
          const params = node.data.params ?? {};
          const stoichiometry = components
            .map((_, index) =>
              Number(params.stoichiometry?.[index] ?? 0)
            )
            .filter((_, index) => index !== removeIndex);

          let basisComponent = params.basisComponent;

          if (basisComponent === removedComponent.id) {
            basisComponent = remainingComponents[0].id;

            if (
              !Number.isFinite(Number(stoichiometry[0])) ||
              Number(stoichiometry[0]) >= 0
            ) {
              stoichiometry[0] = -1;
            }
          }

          return {
            ...node,
            data: {
              ...node.data,
              params: {
                ...params,
                basisComponent,
                stoichiometry
              }
            }
          };
        }

        if (node.data.unitType === 'SEPARATOR') {
          const params = node.data.params ?? {};
          const oldMap = params.componentRecoveryByOutlet ?? {};
          const componentRecoveryByOutlet = Object.fromEntries(
            Object.entries(oldMap).map(([streamId, recoveries]) => [
              streamId,
              Array.isArray(recoveries)
                ? recoveries.filter((_, index) => index !== removeIndex)
                : []
            ])
          );

          return {
            ...node,
            data: {
              ...node.data,
              params: {
                ...params,
                componentRecoveryByOutlet
              }
            }
          };
        }

        return node;
      })
    );
  }

  const loadSavedFlowsheets = useCallback(async () => {
    setIsLoadingList(true);
    setListError('');

    try {
      const response = await fetch('/api/flowsheets');
      const responseBody = await response.json().catch(() => null);

      if (!response.ok) {
        throw new Error(
          responseBody?.message ??
            responseBody?.error ??
            `Could not load saved flowsheets (HTTP ${response.status})`
        );
      }

      if (!Array.isArray(responseBody)) {
        throw new Error('The API returned an invalid flowsheet list.');
      }

      setSavedFlowsheets(responseBody);
    } catch (error) {
      setListError(
        error instanceof Error ? error.message : 'Could not load saved flowsheets'
      );
    } finally {
      setIsLoadingList(false);
    }
  }, []);

  useEffect(() => {
    void loadSavedFlowsheets();
  }, [loadSavedFlowsheets]);

  useEffect(() => {
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, theme);
    } catch {
      // Theme still works for this session if browser storage is unavailable.
    }
  }, [theme]);

  async function loadFlowsheet(idToLoad) {
    const requestedId = String(idToLoad ?? '').trim();
    if (
      !requestedId ||
      isLoading ||
      isSaving ||
      isUpdating ||
      isDeleting ||
      isSolving
    ) {
      return;
    }

    if (hasUnsavedChanges) {
      const confirmed = await requestConfirmation({
        eyebrow: 'Load saved flowsheet',
        title: 'Discard unsaved changes?',
        message:
          'Loading this saved flowsheet replaces the current canvas and discards its unsaved edits. The saved snapshot itself will remain unchanged.',
        confirmLabel: 'Discard and load',
        tone: 'warning'
      });

      if (!confirmed) return;
    }

    setIsLoading(true);
    setSaveError('');
    setSaveMessage('');

    try {
      const response = await fetch(
        `/api/flowsheets/${encodeURIComponent(requestedId)}`
      );

      const responseBody = await response.json().catch(() => null);

      if (!response.ok) {
        throw new Error(
          responseBody?.message ??
            responseBody?.error ??
            responseBody?.detail ??
            `Load failed (HTTP ${response.status})`
        );
      }

      const flowsheet = responseBody?.flowsheet;

      if (
        !flowsheet ||
        !Array.isArray(flowsheet.components) ||
        !Array.isArray(flowsheet.units) ||
        !Array.isArray(flowsheet.streams)
      ) {
        throw new Error('The API response is missing flowsheet data.');
      }

      const loadedComponents = flowsheet.components.map(
        ({ id, name }) => ({ id, name })
      );

      const columnCounts = [0, 0, 0];

      const loadedNodes = flowsheet.units.map((unit) => {
        const column =
          unit.type === 'FEED' ? 0 : unit.type === 'PRODUCT' ? 2 : 1;
        const row = columnCounts[column]++;
        const title =
          unitKinds.find((kind) => kind.type === unit.type)?.title ??
          unit.type;

        return {
          id: unit.id,
          position: {
            x: 100 + column * 320,
            y: 120 + row * 160
          },
          data: {
            label: `${title} ${unit.id}`,
            unitType: unit.type,
            params: unit.params ?? {}
          }
        };
      });

      const loadedEdges = flowsheet.streams.map((stream, index) => {
        const displayName = `S${index + 1}`;
        return {
          id: stream.id,
          source: stream.fromUnitId,
          target: stream.toUnitId,
          label: displayName,
          data: { displayName }
        };
      });

      const id = responseBody.id ?? requestedId;
      const loadedName =
        typeof responseBody.name === 'string' && responseBody.name.trim()
          ? responseBody.name.trim()
          : `Flowsheet ${id.slice(0, 8)}`;
      const loadedPayload = toFlowsheetPayload(
        loadedComponents,
        loadedNodes,
        loadedEdges
      );

      clearUndoHistory();
      setComponents(loadedComponents);
      setNodes(loadedNodes);
      setEdges(loadedEdges);
      setFlowsheetName(loadedName);
      setSavedPayloadKey(
        stableStringify({ name: loadedName, flowsheet: loadedPayload })
      );
      setSelectedNodeId(null);
      setSelectedEdgeId(null);
      setSavedId(id);
      setSavedIsExample(Boolean(responseBody.example));
      setIsPaletteOpen(false);
      setSolveResult(null);
      setSolveError('');
      setSaveMessage(`Loaded ${loadedName}`);

      requestAnimationFrame(() => fitView({ padding: 20 }));
    } catch (error) {
      setSaveError(
        error instanceof Error ? error.message : 'Load request failed'
      );
    } finally {
      setIsLoading(false);
    }
  }

  async function createBlankFlowsheet() {
    if (
      isLoading ||
      isSaving ||
      isUpdating ||
      isDeleting ||
      isSolving
    ) {
      return;
    }

    const hasDraftContent = currentPayloadKey !== blankDraftPayloadKey;
    const hasUnsavedSavedDraft = Boolean(savedId && hasUnsavedChanges);

    if (hasDraftContent || hasUnsavedSavedDraft) {
      const confirmed = await requestConfirmation({
        eyebrow: 'Start fresh',
        title: 'Create a blank flowsheet?',
        message:
          'This clears the current canvas and resets components to A and B. Saved snapshots stay in your library.',
        confirmLabel: 'Clear canvas',
        tone: 'warning'
      });

      if (!confirmed) return;
    }

    clearUndoHistory();
    setNodes([]);
    setEdges([]);
    setComponents(initialComponents.map((component) => ({ ...component })));
    setSelectedNodeId(null);
    setSelectedEdgeId(null);
    setSavedId('');
    setSavedIsExample(false);
    setSavedPayloadKey('');
    setFlowsheetName('');
    setSolveResult(null);
    setSolveError('');
    setSaveError('');
    setSaveMessage('Blank draft created. Add a unit operation to begin.');
    setViewport({ x: 0, y: 0, zoom: 1 });
  }

  async function createFlowsheet() {
    if (
      !flowsheetName.trim() ||
      validationErrors.length > 0 ||
      isLoading ||
      isSaving ||
      isUpdating ||
      isDeleting ||
      isSolving
    ) {
      return;
    }

    setIsSaving(true);
    setSaveMessage('');
    setSaveError('');

    const name = flowsheetName.trim();
    const payload = toFlowsheetPayload(components, nodes, edges);

    try {
      const response = await fetch('/api/flowsheets', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, flowsheet: payload })
      });

      const responseBody = await response.json().catch(() => null);

      if (!response.ok) {
        throw new Error(
          responseBody?.message ??
            responseBody?.error ??
            responseBody?.detail ??
            `Request failed (HTTP ${response.status})`
        );
      }

      const location = response.headers.get('Location');
      const idFromLocation = location?.split('/').filter(Boolean).pop();
      const id = idFromLocation ?? responseBody?.id;

      if (!id) {
        throw new Error(
          'Created the flowsheet, but the response contained no ID.'
        );
      }

      setSavedId(id);
      setSavedIsExample(false);
      setSavedPayloadKey(stableStringify({ name, flowsheet: payload }));
      setSolveResult(null);
      setSolveError('');
      setEdges((currentEdges) =>
        currentEdges.map((edge, index) => ({
          ...edge,
          label: displayNameForStream(edge, index)
        }))
      );
      setSaveMessage(`Saved “${name}”`);
      void loadSavedFlowsheets();
    } catch (error) {
      setSaveError(
        error instanceof Error ? error.message : 'Request failed'
      );
    } finally {
      setIsSaving(false);
    }
  }

  async function updateFlowsheet() {
    if (
      !savedId ||
      savedIsExample ||
      !hasUnsavedChanges ||
      validationErrors.length > 0 ||
      isLoading ||
      isSaving ||
      isUpdating ||
      isDeleting ||
      isSolving
    ) {
      return;
    }

    const idToUpdate = savedId;
    const name = flowsheetName.trim();
    const payload = toFlowsheetPayload(components, nodes, edges);

    setIsUpdating(true);
    setSaveMessage('');
    setSaveError('');

    try {
      const response = await fetch(
        `/api/flowsheets/${encodeURIComponent(idToUpdate)}`,
        {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ name, flowsheet: payload })
        }
      );

      const responseBody = await response.json().catch(() => null);

      if (!response.ok) {
        throw new Error(
          responseBody?.message ??
            responseBody?.error ??
            responseBody?.detail ??
            `Update failed (HTTP ${response.status})`
        );
      }

      const updatedId = responseBody?.id ?? idToUpdate;
      setSavedId(updatedId);
      setSavedPayloadKey(stableStringify({ name, flowsheet: payload }));
      setSolveResult(null);
      setSolveError('');
      setEdges((currentEdges) =>
        currentEdges.map((edge, index) => ({
          ...edge,
          label: displayNameForStream(edge, index)
        }))
      );
      setSaveMessage(`Updated “${name}”`);
      void loadSavedFlowsheets();
    } catch (error) {
      setSaveError(
        error instanceof Error ? error.message : 'Update request failed'
      );
    } finally {
      setIsUpdating(false);
    }
  }

  async function deleteSavedFlowsheet(id) {
    if (
      !id ||
      savedFlowsheets.some((flow) => flow.id === id && flow.example) ||
      isLoading ||
      isSaving ||
      isUpdating ||
      isDeleting ||
      isSolving
    ) {
      return;
    }

    const isCurrentFlowsheet = id === savedId;
    const targetName =
      savedFlowsheets.find((flow) => flow.id === id)?.name ?? 'this flowsheet';
    const confirmed = await requestConfirmation({
      eyebrow: 'Saved library',
      title: 'Delete this flowsheet?',
      message: isCurrentFlowsheet
        ? `“${targetName}” will be permanently removed. The current canvas will remain as an unsaved draft. This cannot be undone.`
        : `“${targetName}” will be permanently removed from the saved library. This cannot be undone.`,
      confirmLabel: 'Delete flowsheet',
      tone: 'danger'
    });

    if (!confirmed) return;

    setDeletingFlowsheetId(id);
    setSaveMessage('');
    setSaveError('');

    try {
      const response = await fetch(
        `/api/flowsheets/${encodeURIComponent(id)}`,
        { method: 'DELETE' }
      );

      const responseBody = await response.json().catch(() => null);

      if (!response.ok) {
        throw new Error(
          responseBody?.message ??
            responseBody?.error ??
            responseBody?.detail ??
            `Delete failed (HTTP ${response.status})`
        );
      }

      setSavedFlowsheets((currentFlowsheets) =>
        currentFlowsheets.filter((flow) => flow.id !== id)
      );

      if (id === savedId) {
        setSavedId('');
        setSavedIsExample(false);
        setSavedPayloadKey('');
        setSolveResult(null);
        setSolveError('');
        setEdges((currentEdges) =>
          currentEdges.map((edge, index) => ({
            ...edge,
            label: displayNameForStream(edge, index)
          }))
        );
      }

      setSaveMessage(
        id === savedId
          ? `Deleted “${targetName}”. The current canvas is now an unsaved draft.`
          : `Deleted “${targetName}”`
      );
    } catch (error) {
      setSaveError(
        error instanceof Error ? error.message : 'Delete request failed'
      );
    } finally {
      setDeletingFlowsheetId('');
    }
  }

  async function solveFlowsheet() {
    if (solveDisabled) return;

    setIsSolving(true);
    setSolveError('');
    setSolveResult(null);

    try {
      const response = await fetch(
        `/api/flowsheets/${encodeURIComponent(savedId)}/solve`,
        { method: 'POST' }
      );

      const responseBody = await response.json().catch(() => null);

      if (!response.ok) {
        throw new Error(
          responseBody?.message ??
            responseBody?.error ??
            responseBody?.detail ??
            `Solve failed (HTTP ${response.status})`
        );
      }

      setSolveResult(responseBody);
      setIsResultsVisible(true);

      const resultsById = new Map(
        (responseBody?.streams ?? []).map((stream) => [
          stream.id,
          stream
        ])
      );

      setEdges((currentEdges) =>
        currentEdges.map((edge, index) => {
          const result = resultsById.get(edge.id);
          if (!result) return edge;

          const flow = Number(result.totalFlow);
          const displayName = displayNameForStream(edge, index);

          return {
            ...edge,
            label: Number.isFinite(flow)
              ? `${displayName} · ${flow.toFixed(2)} kmol/h`
              : displayName
          };
        })
      );
    } catch (error) {
      setSolveError(
        error instanceof Error ? error.message : 'Solve request failed'
      );
    } finally {
      setIsSolving(false);
    }
  }

  function exportSolveResultsCsv() {
    if (!solveResult || !Array.isArray(solveResult.streams)) return;

    const headers = [
      'Stream',
      'From unit',
      'To unit',
      'Total flow (kmol/h)',
      ...components.map((component) => `${component.name} (kmol/h)`)
    ];

    const rows = solveResult.streams.map((stream, streamIndex) => {
      const totalFlow = Number(stream.totalFlow);
      const componentFlows = components.map((_, componentIndex) => {
        const fraction = stream.moleFractions?.[componentIndex];
        if (
          fraction !== null &&
          fraction !== undefined &&
          fraction !== '' &&
          Number.isFinite(Number(fraction))
        ) {
          return totalFlow * Number(fraction);
        }
        return totalFlow === 0 ? 0 : '';
      });

      return [
        streamDisplayNames.get(stream.id) ?? `S${streamIndex + 1}`,
        stream.fromUnitId,
        stream.toUnitId,
        totalFlow,
        ...componentFlows
      ];
    });

    const csv = [headers, ...rows]
      .map((row) => row.map(csvCell).join(','))
      .join('\r\n');
    const blob = new Blob([`\uFEFF${csv}`], {
      type: 'text/csv;charset=utf-8'
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `flowsheet-${savedId.slice(0, 8) || 'results'}-results.csv`;
    document.body.append(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 0);
  }

  return (
    <div className="app-shell" data-theme={theme}>
      <FlowTopbar
        theme={theme}
        onToggleTheme={() => setTheme((currentTheme) =>
          currentTheme === 'dark' ? 'light' : 'dark'
        )}
        isLoading={isLoading}
        isSaving={isSaving}
        isUpdating={isUpdating}
        isDeleting={isDeleting}
        isSolving={isSolving}
        onNewBlank={createBlankFlowsheet}
        flowsheetName={flowsheetName}
        onFlowsheetNameChange={handleFlowsheetNameChange}
        savedId={savedId}
        savedIsExample={savedIsExample}
        hasUnsavedChanges={hasUnsavedChanges}
        validationErrors={validationErrors}
        onCreateFlowsheet={createFlowsheet}
        onUpdateFlowsheet={updateFlowsheet}
        solveDisabled={solveDisabled}
        solveButtonTitle={solveButtonTitle}
        solveButtonHint={solveButtonHint}
        onSolve={solveFlowsheet}
      />

      <div
        className={[
          'workspace',
          !isPaletteVisible && 'is-palette-hidden',
          !isInspectorVisible && 'is-inspector-hidden',
          isResultsVisible && 'has-results'
        ].filter(Boolean).join(' ')}
        style={{
          '--palette-width': `${paletteWidth}px`,
          '--inspector-width': `${inspectorWidth}px`,
          '--results-height': `${resultsHeight}px`
        }}
      >
        {isPaletteOpen && (
          <button
            className="mobile-drawer-backdrop"
            type="button"
            aria-label="Close unit operations drawer"
            onClick={() => setIsPaletteOpen(false)}
          />
        )}

        <PalettePanel
          isMobileOpen={isPaletteOpen}
          onCloseMobile={() => setIsPaletteOpen(false)}
          onHidePanel={() => setIsPaletteVisible(false)}
          unitKinds={unitKinds}
          onAddUnit={(kind) => {
            addUnit(kind);
            setIsPaletteOpen(false);
          }}
          components={components}
          onAddComponent={addComponent}
          onRenameComponent={renameComponent}
          onRemoveComponent={removeComponent}
          isLoadingList={isLoadingList}
          listError={listError}
          savedFlowsheets={savedFlowsheets}
          onRefreshFlowsheets={loadSavedFlowsheets}
          isLoading={isLoading}
          isSaving={isSaving}
          isUpdating={isUpdating}
          isDeleting={isDeleting}
          isSolving={isSolving}
          savedId={savedId}
          hasUnsavedChanges={hasUnsavedChanges}
          onLoadFlowsheet={loadFlowsheet}
          deletingFlowsheetId={deletingFlowsheetId}
          onDeleteFlowsheet={deleteSavedFlowsheet}
        />

        {isPaletteVisible && (
          <WorkspaceResizeHandle
            orientation="vertical"
            side="left"
            label="Resize unit operations panel"
            controls="unit-palette-drawer"
            value={paletteWidth}
            minimum={200}
            maximum={420}
            onChange={setPaletteWidth}
          />
        )}

        <CanvasWorkspace
          canvasRef={canvasRef}
          heroImage={heroImage}
          nodes={nodes}
          edges={edges}
          onNodesChange={handleNodesChange}
          onNodeDragStart={handleNodeDragStart}
          onEdgesChange={handleEdgesChange}
          onConnect={onConnect}
          onNodeClick={(_, node) => {
            setSelectedEdgeId(null);
            setSelectedNodeId(node.id);
          }}
          onEdgeClick={(_, edge) => {
            setSelectedNodeId(null);
            setSelectedEdgeId(edge.id);
          }}
          onPaneClick={() => {
            setSelectedNodeId(null);
            setSelectedEdgeId(null);
          }}
          theme={theme}
          fitView={fitView}
          isPaletteOpen={isPaletteOpen}
          isPaletteVisible={isPaletteVisible}
          isInspectorVisible={isInspectorVisible}
          isResultsVisible={isResultsVisible}
          isWorkspaceSummaryVisible={isWorkspaceSummaryVisible}
          canUndo={!undoDisabled}
          onUndo={undoLastEdit}
          onToggleWorkspaceSummary={() =>
            setIsWorkspaceSummaryVisible((visible) => !visible)
          }
          onTogglePalettePanel={() => setIsPaletteVisible((visible) => !visible)}
          onToggleMobilePalette={() => setIsPaletteOpen((open) => !open)}
          onToggleInspector={() => setIsInspectorVisible((visible) => !visible)}
          onToggleResults={() => setIsResultsVisible((visible) => !visible)}
          onAddFeed={() => addUnit(unitKinds[0])}
        />

        {isInspectorVisible && (
          <WorkspaceResizeHandle
            orientation="vertical"
            side="right"
            label="Resize block properties panel"
            controls="property-inspector"
            value={inspectorWidth}
            minimum={220}
            maximum={420}
            sizeDirection={-1}
            onChange={setInspectorWidth}
          />
        )}

        {isInspectorVisible && (
          <PropertyInspector
            selectedNode={selectedNode}
            selectedEdge={selectedEdge}
            components={components}
            nodes={nodes}
            edges={edges}
            flowsheetName={flowsheetName}
            savedId={savedId}
            savedIsExample={savedIsExample}
            hasUnsavedChanges={hasUnsavedChanges}
            solveResult={solveResult}
            streamDisplayNames={streamDisplayNames}
            onUpdateSelectedLabel={updateSelectedLabel}
            onUpdateSelectedFeedParam={updateSelectedFeedParam}
            onUpdateSelectedSplitFraction={updateSelectedSplitFraction}
            onUpdateSelectedSeparatorRecovery={updateSelectedSeparatorRecovery}
            onUpdateSelectedReactorParam={updateSelectedReactorParam}
            onDeleteSelectedStream={deleteSelectedStream}
            onHidePanel={() => setIsInspectorVisible(false)}
            isLoading={isLoading}
            isSaving={isSaving}
            isUpdating={isUpdating}
            isDeleting={isDeleting}
            isSolving={isSolving}
            saveMessage={saveMessage}
            saveError={saveError}
            solveError={solveError}
            validationErrors={validationErrors}
          />
        )}

        {isResultsVisible && (
          <WorkspaceResizeHandle
            orientation="horizontal"
            label="Resize results panel"
            controls="results-panel"
            value={resultsHeight}
            minimum={160}
            maximum={500}
            sizeDirection={-1}
            onChange={setResultsHeight}
          />
        )}

        {isResultsVisible && (
          <ResultsPanel
            solveResult={solveResult}
            components={components}
            streamDisplayNames={streamDisplayNames}
            hasUnsavedChanges={hasUnsavedChanges}
            onExportCsv={exportSolveResultsCsv}
            onClose={() => setIsResultsVisible(false)}
          />
        )}
      </div>

      {confirmation && (
        <div
          className="confirmation-overlay"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) {
              settleConfirmation(false);
            }
          }}
        >
          <section
            className={`confirmation-dialog is-${confirmation.tone ?? 'warning'}`}
            ref={confirmationDialogRef}
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="confirmation-title"
            aria-describedby="confirmation-message"
          >
            <div className="confirmation-heading">
              <div
                className={`confirmation-icon is-${confirmation.tone ?? 'warning'}`}
                aria-hidden="true"
              >
                {confirmation.tone === 'danger' ? (
                  <svg viewBox="0 0 24 24">
                    <path d="M4 7h16M10 11v6m4-6v6M5 7l1 14h12l1-14M9 7V4h6v3" />
                  </svg>
                ) : (
                  <svg viewBox="0 0 24 24">
                    <path d="M12 9v4m0 4h.01M10.3 3.9 2.7 17a2 2 0 0 0 1.7 3h15.2a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z" />
                  </svg>
                )}
              </div>
              <div className="confirmation-copy">
                <span className="eyebrow">
                  {confirmation.eyebrow ?? 'Confirm action'}
                </span>
                <h2 id="confirmation-title">{confirmation.title}</h2>
              </div>
            </div>

            <p className="confirmation-message" id="confirmation-message">
              {confirmation.message}
            </p>

            <div className="confirmation-actions">
              <button
                className="confirmation-cancel"
                type="button"
                data-autofocus
                onClick={() => settleConfirmation(false)}
              >
                Cancel
              </button>
              <button
                className={`confirmation-confirm is-${confirmation.tone ?? 'warning'}`}
                type="button"
                onClick={() => settleConfirmation(true)}
              >
                {confirmation.confirmLabel ?? 'Continue'}
              </button>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}

function App() {
  return (
    <ReactFlowProvider>
      <FlowEditor />
    </ReactFlowProvider>
  );
}

export default App;
