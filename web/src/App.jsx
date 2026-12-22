import { useCallback, useEffect, useRef, useState } from 'react';
import {
  addEdge,
  Background,
  Controls,
  EdgeChangeset,
  MiniMap,
  ReactFlow,
  ReactFlowProvider,
  useEdgesState,
  useNodesState,
  useReactFlow
} from '@xyflow/react';

import '@xyflow/react/style.css';
import './App.css';
import heroImage from './hero.png';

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
  { id: 'S_F1_M1', source: 'F1', target: 'M1', label: 'S_F1_M1' },
  { id: 'S_F2_M1', source: 'F2', target: 'M1', label: 'S_F2_M1' },
  { id: 'S_M1_P1', source: 'M1', target: 'P1', label: 'S_M1_P1' }
];

const unitKinds = [
  { type: 'FEED', title: 'Feed', prefix: 'F', symbol: 'IN', hint: 'Material source' },
  { type: 'MIXER', title: 'Mixer', prefix: 'M', symbol: 'MX', hint: 'Combine streams' },
  { type: 'SPLITTER', title: 'Splitter', prefix: 'SP', symbol: 'SP', hint: 'Divide a stream' },
  { type: 'SEPARATOR', title: 'Separator', prefix: 'SEP', symbol: 'SEP', hint: 'Separate components' },
  { type: 'REACTOR', title: 'Reactor', prefix: 'R', symbol: 'RX', hint: 'React components' },
  { type: 'PRODUCT', title: 'Product', prefix: 'P', symbol: 'OUT', hint: 'Material destination' }
];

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

  const [loadId, setLoadId] = useState('');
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

  const selectedNode = nodes.find((node) => node.id === selectedNodeId);
  const selectedEdge = edges.find((edge) => edge.id === selectedEdgeId);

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

  const currentPayloadKey = stableStringify(
    toFlowsheetPayload(components, nodes, edges)
  );
  const blankDraftPayloadKey = stableStringify(
    toFlowsheetPayload(initialComponents, [], [])
  );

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

  const solveButtonTitle = isSolving
    ? 'Solving the saved snapshot.'
    : !savedId
      ? 'Create or load a flowsheet before solving.'
      : hasUnsavedChanges
        ? 'Create a new snapshot before solving these edits.'
        : validationErrors.length > 0
          ? 'Fix the validation errors before solving.'
          : isLoading || isSaving || isUpdating || isDeleting
            ? 'Wait for the current operation to finish.'
            : 'Solve this saved snapshot.';

  const rawMoleFractions = components.map(
    (_, index) =>
      selectedNode?.data.params?.moleFractions?.[index] ?? ''
  );

  const selectedMoleFractions = rawMoleFractions.map((value) =>
    value === '' ? NaN : Number(value)
  );

  const fractionTotal = selectedMoleFractions.reduce(
    (total, fraction) => total + fraction,
    0
  );

  const compositionIsValid =
    rawMoleFractions.length > 0 &&
    rawMoleFractions.every(
      (value, index) =>
        value !== '' &&
        Number.isFinite(selectedMoleFractions[index]) &&
        selectedMoleFractions[index] >= 0 &&
        selectedMoleFractions[index] <= 1
    ) &&
    Math.abs(fractionTotal - 1) <= 1e-9;

  const selectedSplitterOutputs =
    selectedNode?.data.unitType === 'SPLITTER'
      ? edges.filter((edge) => edge.source === selectedNode.id)
      : [];

  const selectedSplitFractions =
    selectedNode?.data.params?.splitFractions ?? {};

  const rawSplitFractions = selectedSplitterOutputs.map(
    (edge) => selectedSplitFractions[edge.id] ?? ''
  );

  const splitFractionValues = rawSplitFractions.map((value) =>
    value === '' ? NaN : Number(value)
  );

  const splitFractionTotal = splitFractionValues.reduce(
    (sum, fraction) => sum + fraction,
    0
  );

  const splitterIsValid =
    selectedSplitterOutputs.length >= 2 &&
    rawSplitFractions.every(
      (value, index) =>
        value !== '' &&
        Number.isFinite(splitFractionValues[index]) &&
        splitFractionValues[index] >= 0 &&
        splitFractionValues[index] <= 1
    ) &&
    Math.abs(splitFractionTotal - 1) <= 1e-9;

  const selectedSeparatorOutputs =
    selectedNode?.data.unitType === 'SEPARATOR'
      ? edges.filter((edge) => edge.source === selectedNode.id)
      : [];

  const selectedComponentRecovery =
    selectedNode?.data.params?.componentRecoveryByOutlet ?? {};

  const recoveryMatrix = components.map((_, componentIndex) =>
    selectedSeparatorOutputs.map(
      (edge) =>
        selectedComponentRecovery[edge.id]?.[componentIndex] ?? ''
    )
  );

  const numericRecoveryMatrix = recoveryMatrix.map((row) =>
    row.map((value) => (value === '' ? NaN : Number(value)))
  );

  const recoveryTotals = numericRecoveryMatrix.map((row) =>
    row.reduce((sum, recovery) => sum + recovery, 0)
  );

  const separatorIsValid =
    selectedSeparatorOutputs.length >= 2 &&
    recoveryMatrix.every((row, componentIndex) =>
      row.every(
        (value, outletIndex) =>
          value !== '' &&
          Number.isFinite(
            numericRecoveryMatrix[componentIndex][outletIndex]
          ) &&
          numericRecoveryMatrix[componentIndex][outletIndex] >= 0 &&
          numericRecoveryMatrix[componentIndex][outletIndex] <= 1
      )
    ) &&
    recoveryTotals.every((total) => Math.abs(total - 1) <= 1e-9);

  const separatorRecoverySummary = components
    .map((component, index) => {
      const total = recoveryTotals[index];
      return `${component.name}: ${
        Number.isFinite(total) ? total.toFixed(3) : '—'
      }`;
    })
    .join(' · ');

  const reactorParams = selectedNode?.data.params ?? {};
  const storedReactorStoichiometry = Array.isArray(
    reactorParams.stoichiometry
  )
    ? reactorParams.stoichiometry
    : [];

  const reactorCoefficientValues = components.map(
    (_, index) => storedReactorStoichiometry[index] ?? ''
  );

  const reactorCoefficientNumbers = reactorCoefficientValues.map((value) =>
    value === '' ? NaN : Number(value)
  );

  const reactorBasisIndex = components.findIndex(
    (component) => component.id === reactorParams.basisComponent
  );

  const reactorBasisCoefficient =
    reactorBasisIndex >= 0
      ? reactorCoefficientNumbers[reactorBasisIndex]
      : NaN;

  const reactorConversion =
    reactorParams.conversion === '' || reactorParams.conversion == null
      ? NaN
      : Number(reactorParams.conversion);

  const reactorIsValid =
    selectedNode?.data.unitType === 'REACTOR' &&
    reactorBasisIndex >= 0 &&
    storedReactorStoichiometry.length === components.length &&
    reactorCoefficientValues.every(
      (value, index) =>
        value !== '' && Number.isFinite(reactorCoefficientNumbers[index])
    ) &&
    Number.isFinite(reactorBasisCoefficient) &&
    reactorBasisCoefficient < 0 &&
    Number.isFinite(reactorConversion) &&
    reactorConversion >= 0 &&
    reactorConversion <= 1;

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

      let suffix = edges.length + 1;
      let streamId =
        `S_${connection.source}_${connection.target}_${suffix}`;

      while (edges.some((edge) => edge.id === streamId)) {
        suffix += 1;
        streamId =
          `S_${connection.source}_${connection.target}_${suffix}`;
      }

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
          { ...connection, id: streamId, label: streamId },
          currentEdges
        )
      );
    },
    [components, edges, nodes, setEdges, setNodes]
  );

  function handleEdgesChange(changes) {
    onEdgesChange(changes);

    const removedIds = changes
      .getByType('remove')
      .map((change) => change.id);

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
    setSaveMessage(`Deleted stream ${streamId}. Save as a new snapshot to keep this change.`);
  }

  function updateUnitParams(unitId, updateParams) {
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

    setNodes((currentNodes) => [...currentNodes, newNode]);
    setSelectedEdgeId(null);
    setSelectedNodeId(id);
  }

  function updateSelectedLabel(label) {
    if (!selectedNode) return;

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
    });
  }

  function updateSelectedSplitFraction(streamId, value) {
    if (!selectedNode) return;

    updateUnitParams(selectedNode.id, (params) => ({
      ...params,
      splitFractions: {
        ...(params.splitFractions ?? {}),
        [streamId]: value
      }
    }));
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
    });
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
    });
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

  async function loadFlowsheet(idToLoad = loadId) {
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

      const loadedEdges = flowsheet.streams.map((stream) => ({
        id: stream.id,
        source: stream.fromUnitId,
        target: stream.toUnitId,
        label: stream.id
      }));

      const id = responseBody.id ?? requestedId;

      setComponents(loadedComponents);
      setNodes(loadedNodes);
      setEdges(loadedEdges);
      setSavedPayloadKey(
        stableStringify(
          toFlowsheetPayload(loadedComponents, loadedNodes, loadedEdges)
        )
      );
      setSelectedNodeId(null);
      setSelectedEdgeId(null);
      setSavedId(id);
      setLoadId(id);
      setSolveResult(null);
      setSolveError('');
      setSaveMessage(`Loaded flowsheet ${id}`);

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

    setNodes([]);
    setEdges([]);
    setComponents(initialComponents.map((component) => ({ ...component })));
    setSelectedNodeId(null);
    setSelectedEdgeId(null);
    setSavedId('');
    setSavedPayloadKey('');
    setLoadId('');
    setSolveResult(null);
    setSolveError('');
    setSaveError('');
    setSaveMessage('Blank draft created. Add a unit operation to begin.');
    setViewport({ x: 0, y: 0, zoom: 1 });
  }

  async function createFlowsheet() {
    if (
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

    const payload = toFlowsheetPayload(components, nodes, edges);

    try {
      const response = await fetch('/api/flowsheets', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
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
      setLoadId(id);
      setSavedPayloadKey(stableStringify(payload));
      setSolveResult(null);
      setSolveError('');
      setEdges((currentEdges) =>
        currentEdges.map((edge) => ({ ...edge, label: edge.id }))
      );
      setSaveMessage(`Created flowsheet ${id}`);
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
          body: JSON.stringify(payload)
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
      setLoadId(updatedId);
      setSavedPayloadKey(stableStringify(payload));
      setSolveResult(null);
      setSolveError('');
      setEdges((currentEdges) =>
        currentEdges.map((edge) => ({ ...edge, label: edge.id }))
      );
      setSaveMessage(`Updated flowsheet ${updatedId}`);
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
      isLoading ||
      isSaving ||
      isUpdating ||
      isDeleting ||
      isSolving
    ) {
      return;
    }

    const isCurrentFlowsheet = id === savedId;
    const confirmed = await requestConfirmation({
      eyebrow: 'Saved library',
      title: 'Delete this flowsheet?',
      message: isCurrentFlowsheet
        ? `Flowsheet ${id} will be permanently removed. The current canvas will remain as an unsaved draft. This cannot be undone.`
        : `Flowsheet ${id} will be permanently removed from the saved library. This cannot be undone.`,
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
        setLoadId('');
        setSavedPayloadKey('');
        setSolveResult(null);
        setSolveError('');
        setEdges((currentEdges) =>
          currentEdges.map((edge) => ({ ...edge, label: edge.id }))
        );
      }

      setSaveMessage(
        id === savedId
          ? `Deleted flowsheet ${id}. The current canvas is now an unsaved draft.`
          : `Deleted flowsheet ${id}`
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

      const resultsById = new Map(
        (responseBody?.streams ?? []).map((stream) => [
          stream.id,
          stream
        ])
      );

      setEdges((currentEdges) =>
        currentEdges.map((edge) => {
          const result = resultsById.get(edge.id);
          if (!result) return edge;

          const flow = Number(result.totalFlow);

          return {
            ...edge,
            label: Number.isFinite(flow)
              ? `${flow.toFixed(2)} kmol/h`
              : edge.id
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

  return (
    <div className="app-shell" data-theme={theme}>
      <header className="topbar">
        <div className="brand">
          <div className="brand-mark" aria-hidden="true">FS</div>
          <div>
            <strong>Process Flowsheet Simulator</strong>
            <span>Steady-state material balances</span>
          </div>
        </div>

        <div className="topbar-actions">
          <button
            className="blank-button"
            type="button"
            onClick={createBlankFlowsheet}
            disabled={
              isLoading ||
              isSaving ||
              isUpdating ||
              isDeleting ||
              isSolving
            }
            title="Start a new blank flowsheet draft."
          >
            <span className="button-icon" aria-hidden="true">+</span>
            <span>New blank</span>
          </button>

          <form
            className="load-control"
            onSubmit={(event) => {
              event.preventDefault();
              loadFlowsheet();
            }}
          >
            <input
              aria-label="Flowsheet ID to load"
              placeholder="Load by flowsheet ID"
              value={loadId}
              onChange={(event) => setLoadId(event.target.value)}
            />
            <button
              type="submit"
              disabled={
                !loadId.trim() ||
                isLoading ||
                isSaving ||
                isUpdating ||
                isDeleting ||
                isSolving
              }
            >
              {isLoading ? 'Loading…' : 'Load'}
            </button>
          </form>

          <span
            className={`saved-label ${
              savedId && hasUnsavedChanges ? 'is-dirty' : ''
            }`}
            title={savedId || 'Current canvas is not saved yet'}
          >
            {!savedId
              ? 'New draft'
              : hasUnsavedChanges
                ? 'Unsaved changes'
                : `Saved · ${savedId.slice(0, 8)}`}
          </span>

          <button
            className={`create-button ${isSaving ? 'is-busy' : ''}`}
            type="button"
            onClick={createFlowsheet}
            disabled={
              isSaving ||
              isUpdating ||
              isDeleting ||
              isLoading ||
              isSolving ||
              validationErrors.length > 0 ||
              Boolean(savedId && !hasUnsavedChanges)
            }
            title={
              savedId && !hasUnsavedChanges
                ? 'This snapshot is saved. Make an edit to create another snapshot.'
                : 'Create a saved snapshot of the current flowsheet.'
            }
          >
            {isSaving
              ? 'Saving…'
              : !savedId
                ? 'Create snapshot'
                : hasUnsavedChanges
                  ? 'Save as new'
                  : 'Saved'}
          </button>

          {savedId && hasUnsavedChanges && (
            <button
              className="update-button"
              type="button"
              onClick={updateFlowsheet}
              disabled={
                isSaving ||
                isUpdating ||
                isDeleting ||
                isLoading ||
                isSolving ||
                validationErrors.length > 0
              }
              title={
                validationErrors.length > 0
                  ? 'Fix validation errors before updating this saved flowsheet.'
                  : 'Replace the currently saved flowsheet in place.'
              }
            >
              {isUpdating ? 'Updating…' : 'Update saved'}
            </button>
          )}

          <button
            className="solve-button"
            type="button"
            onClick={solveFlowsheet}
            disabled={solveDisabled}
            title={solveButtonTitle}
          >
            {isSolving ? 'Solving…' : 'Solve'}
          </button>

          <span className="toolbar-divider" aria-hidden="true" />

          <button
            className="theme-toggle"
            type="button"
            onClick={() => setTheme((currentTheme) =>
              currentTheme === 'dark' ? 'light' : 'dark'
            )}
            aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`}
            title={`Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`}
          >
            {theme === 'dark' ? (
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <circle cx="12" cy="12" r="4" />
                <path d="M12 2v2m0 16v2M4.93 4.93l1.42 1.42m11.3 11.3 1.42 1.42M2 12h2m16 0h2M4.93 19.07l1.42-1.42m11.3-11.3 1.42-1.42" />
              </svg>
            ) : (
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d="M20.2 15.3A8.6 8.6 0 0 1 8.7 3.8 8.7 8.7 0 1 0 20.2 15.3Z" />
              </svg>
            )}
            <span>{theme === 'dark' ? 'Light' : 'Dark'}</span>
          </button>
        </div>
      </header>

      <div className="workspace">
        <aside className="sidebar palette">
          <div className="panel-heading">
            <span className="eyebrow">BUILD</span>
            <h2>Unit operations</h2>
            <p>Click a unit to add it to the canvas.</p>
          </div>

          <div className="unit-list">
            {unitKinds.map((kind) => (
              <button
                className="unit-button"
                key={kind.type}
                type="button"
                onClick={() => addUnit(kind)}
              >
                <span
                  className={`unit-symbol symbol-${kind.type.toLowerCase()}`}
                >
                  {kind.symbol}
                </span>
                <span className="unit-copy">
                  <strong>{kind.title}</strong>
                  <small>{kind.hint}</small>
                </span>
                <span className="unit-add">+</span>
              </button>
            ))}
          </div>

          <section className="components-panel">
            <div className="components-panel-heading">
              <div>
                <span className="eyebrow">FLOWSHEET</span>
                <h3>Components</h3>
              </div>
              <button
                className="add-component-button"
                type="button"
                onClick={addComponent}
              >
                + Add
              </button>
            </div>

            <p className="components-help">
              Add, rename, or remove compounds. Removing one also updates the
              related feed, reactor, and separator data.
            </p>

            <div className="component-list">
              {components.map((component, index) => (
                <div className="component-row" key={component.id}>
                  <span className="component-code">{component.id}</span>
                  <input
                    value={component.name}
                    aria-label={`Name for component ${component.id}`}
                    onChange={(event) =>
                      renameComponent(component.id, event.target.value)
                    }
                  />
                  <button
                    className="remove-component-button"
                    type="button"
                    title={`Delete component ${component.id}`}
                    aria-label={`Delete component ${component.id}`}
                    disabled={components.length <= 1}
                    onClick={() => removeComponent(index)}
                  >
                    ×
                  </button>
                </div>
              ))}
            </div>
          </section>

          <section className="saved-flowsheets-panel">
            <div className="saved-flowsheets-heading">
              <div>
                <span className="eyebrow">LIBRARY</span>
                <h3>Saved flowsheets</h3>
              </div>

              <button
                className="refresh-flowsheets-button"
                type="button"
                onClick={loadSavedFlowsheets}
                disabled={isLoadingList}
                aria-label="Refresh saved flowsheets"
                title="Refresh"
              >
                {isLoadingList ? '…' : '↻'}
              </button>
            </div>

            {listError && (
              <p className="saved-flowsheets-error" role="alert">
                {listError}
              </p>
            )}

            {isLoadingList && savedFlowsheets.length === 0 ? (
              <p className="saved-flowsheets-empty">Loading…</p>
            ) : savedFlowsheets.length === 0 ? (
              <p className="saved-flowsheets-empty">No saved flowsheets yet.</p>
            ) : (
              <div className="saved-flowsheet-list">
                {savedFlowsheets.map((flow) => (
                  <div className="saved-flowsheet-row" key={flow.id}>
                    <button
                      className={`saved-flowsheet-item ${
                        flow.id === savedId ? 'is-current' : ''
                      }`}
                      type="button"
                      title={flow.id}
                      disabled={
                        isLoading ||
                        isSaving ||
                        isUpdating ||
                        isDeleting ||
                        isSolving
                      }
                      onClick={() => loadFlowsheet(flow.id)}
                    >
                      <strong>{flow.id.slice(0, 8)}</strong>
                      <small>
                        {flow.createdAt
                          ? new Date(flow.createdAt).toLocaleString()
                          : 'Date unavailable'}
                      </small>
                      {flow.id === savedId && (
                        <span className="current-flow-tag">
                          {hasUnsavedChanges ? 'Edited' : 'Current'}
                        </span>
                      )}
                    </button>
                    <button
                      className="delete-saved-flowsheet-button"
                      type="button"
                      aria-label={`Delete saved flowsheet ${flow.id}`}
                      title={`Delete saved flowsheet ${flow.id}`}
                      disabled={
                        isLoading ||
                        isSaving ||
                        isUpdating ||
                        isDeleting ||
                        isSolving
                      }
                      onClick={() => deleteSavedFlowsheet(flow.id)}
                    >
                      {deletingFlowsheetId === flow.id ? '…' : '×'}
                    </button>
                  </div>
                ))}
              </div>
            )}
          </section>
        </aside>

        <main className="canvas" ref={canvasRef}>
          <ReactFlow
            nodes={nodes}
            edges={edges}
            forceColorMode={theme}
            deleteKeyCode={['Backspace', 'Delete']}
            onNodesChange={onNodesChange}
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
            fitView
          >
            <Background gap={24} size={1} color="var(--canvas-dot)" />
            <MiniMap />
            <Controls />
          </ReactFlow>

          <div className="canvas-toolbar">
            <div className="canvas-workspace-title">
              <span className="canvas-status-dot" aria-hidden="true" />
              <div className="canvas-title-copy">
                <strong>Flowsheet workspace</strong>
                <small>
                  {nodes.length} unit{nodes.length === 1 ? '' : 's'}
                  {' · '}
                  {edges.length} stream{edges.length === 1 ? '' : 's'}
                </small>
              </div>
            </div>
            <button
              className="fit-view-button"
              type="button"
              onClick={() => fitView({ padding: 0.18, duration: 240 })}
              disabled={nodes.length === 0}
              title="Fit all unit operations into view"
            >
              Fit view
            </button>
          </div>

          {nodes.length === 0 && (
            <div className="empty-canvas-state">
              <div className="empty-canvas-card">
                <div className="empty-canvas-art">
                  <img src={heroImage} alt="" />
                </div>
                <div className="empty-canvas-copy">
                  <span className="eyebrow">NEW DRAFT</span>
                  <h2>Start with a blank slate</h2>
                  <p>
                    Add unit operations from the left panel, then connect their
                    ports to build your process.
                  </p>
                  <button
                    className="empty-add-feed-button"
                    type="button"
                    onClick={() => addUnit(unitKinds[0])}
                  >
                    <span aria-hidden="true">+</span>
                    Add a feed
                  </button>
                </div>
              </div>
            </div>
          )}
        </main>

        <aside className="sidebar inspector">
          <div className="panel-heading">
            <span className="eyebrow">CONFIGURE</span>
            <h2>
              {selectedEdge && !selectedNode
                ? 'Stream properties'
                : 'Block properties'}
            </h2>
            <p>
              {selectedEdge && !selectedNode
                ? 'Inspect or delete the selected stream.'
                : 'Select a block or stream on the canvas.'}
            </p>
          </div>

          {selectedNode ? (
            <div className="property-form">
              <div className="selected-block">
                <span className="selected-dot" />
                <div>
                  <strong>{selectedNode.id}</strong>
                  <small>Selected block</small>
                </div>
              </div>

              <label className="field-label" htmlFor="node-label">
                Display label
              </label>
              <input
                className="text-input"
                id="node-label"
                value={selectedNode.data.label ?? ''}
                onChange={(event) => updateSelectedLabel(event.target.value)}
              />

              <div className="read-only-field">
                <span>Unit type</span>
                <code>{selectedNode.data.unitType ?? 'CUSTOM'}</code>
              </div>

              <div className="read-only-field">
                <span>Node ID</span>
                <code>{selectedNode.id}</code>
              </div>

              {selectedNode.data.unitType === 'FEED' && (
                <div className="feed-fields">
                  <div className="feed-heading">
                    <strong>Feed conditions</strong>
                    <span>
                      {components.length} component
                      {components.length === 1 ? '' : 's'} · edit in the left
                      panel
                    </span>
                  </div>

                  <label
                    className="feed-field"
                    htmlFor={`flow-${selectedNode.id}`}
                  >
                    <span>Total flow (kmol/h)</span>
                    <input
                      className="feed-number-input"
                      id={`flow-${selectedNode.id}`}
                      type="number"
                      min="0"
                      step="any"
                      value={selectedNode.data.params?.totalFlow ?? ''}
                      onChange={(event) => {
                        const rawValue = event.target.value;
                        updateSelectedFeedParam(
                          'totalFlow',
                          rawValue === '' ? '' : Number(rawValue)
                        );
                      }}
                    />
                  </label>

                  <div className="feed-composition">
                    {components.map((component, index) => (
                      <label
                        className="feed-field"
                        htmlFor={`fraction-${selectedNode.id}-${component.id}`}
                        key={component.id}
                      >
                        <span>{component.name} fraction</span>
                        <input
                          className="feed-number-input"
                          id={`fraction-${selectedNode.id}-${component.id}`}
                          type="number"
                          min="0"
                          max="1"
                          step="any"
                          value={
                            selectedNode.data.params?.moleFractions?.[index] ??
                            ''
                          }
                          onChange={(event) => {
                            const rawValue = event.target.value;
                            updateSelectedFeedParam(
                              'moleFractions',
                              rawValue === '' ? '' : Number(rawValue),
                              index
                            );
                          }}
                        />
                      </label>
                    ))}
                  </div>

                  <div
                    className={`composition-status ${
                      compositionIsValid ? 'is-valid' : 'is-invalid'
                    }`}
                  >
                    {compositionIsValid
                      ? `Fractions sum to ${fractionTotal.toFixed(3)}`
                      : `Fractions sum to ${fractionTotal.toFixed(3)}; values must be between 0 and 1 and sum to 1.`}
                  </div>
                </div>
              )}

              {selectedNode.data.unitType === 'SPLITTER' && (
                <div className="splitter-fields">
                  <div className="feed-heading">
                    <strong>Outlet split fractions</strong>
                    <span>Each fraction is part of the inlet flow.</span>
                  </div>

                  {selectedSplitterOutputs.length > 0 && (
                    <div className="splitter-output-list">
                      {selectedSplitterOutputs.map((edge) => (
                        <label className="splitter-output-row" key={edge.id}>
                          <span>{edge.id}</span>
                          <input
                            className="feed-number-input"
                            type="number"
                            min="0"
                            max="1"
                            step="any"
                            value={selectedSplitFractions[edge.id] ?? ''}
                            onChange={(event) => {
                              const rawValue = event.target.value;
                              updateSelectedSplitFraction(
                                edge.id,
                                rawValue === '' ? '' : Number(rawValue)
                              );
                            }}
                          />
                        </label>
                      ))}
                    </div>
                  )}

                  <div
                    className={`composition-status ${
                      splitterIsValid ? 'is-valid' : 'is-invalid'
                    }`}
                  >
                    {selectedSplitterOutputs.length < 2
                      ? `Connect at least 2 outlet streams (${selectedSplitterOutputs.length} connected).`
                      : splitterIsValid
                        ? `Fractions sum to ${splitFractionTotal.toFixed(6)}`
                        : `Fractions sum to ${splitFractionTotal.toFixed(6)}; they must be between 0 and 1 and sum to 1.`}
                  </div>
                </div>
              )}

              {selectedNode.data.unitType === 'SEPARATOR' && (
                <div className="separator-fields">
                  <div className="feed-heading">
                    <strong>Component recovery by outlet</strong>
                    <span>
                      Each component’s recoveries across outlets must sum to 1.
                    </span>
                  </div>

                  {selectedSeparatorOutputs.length > 0 && (
                    <div className="separator-output-list">
                      {selectedSeparatorOutputs.map((edge) => (
                        <div
                          className="separator-output-card"
                          key={edge.id}
                        >
                          <strong>{edge.id}</strong>

                          <div className="separator-recovery-list">
                            {components.map((component, index) => (
                              <label
                                className="separator-recovery-row"
                                htmlFor={`recovery-${selectedNode.id}-${edge.id}-${component.id}`}
                                key={component.id}
                              >
                                <span>{component.name}</span>
                                <input
                                  className="feed-number-input"
                                  id={`recovery-${selectedNode.id}-${edge.id}-${component.id}`}
                                  type="number"
                                  min="0"
                                  max="1"
                                  step="any"
                                  value={
                                    selectedComponentRecovery[edge.id]?.[
                                      index
                                    ] ?? ''
                                  }
                                  onChange={(event) => {
                                    const rawValue = event.target.value;
                                    updateSelectedSeparatorRecovery(
                                      edge.id,
                                      index,
                                      rawValue === ''
                                        ? ''
                                        : Number(rawValue)
                                    );
                                  }}
                                />
                              </label>
                            ))}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}

                  <div
                    className={`composition-status ${
                      separatorIsValid ? 'is-valid' : 'is-invalid'
                    }`}
                  >
                    {selectedSeparatorOutputs.length < 2
                      ? `Connect at least 2 outlet streams (${selectedSeparatorOutputs.length} connected).`
                      : separatorIsValid
                        ? 'Recoveries sum to 1 for every component.'
                        : `Recovery totals — ${separatorRecoverySummary}. Each must equal 1.`}
                  </div>
                </div>
              )}

              {selectedNode.data.unitType === 'REACTOR' && (
                <div className="reactor-fields">
                  <div className="feed-heading">
                    <strong>Reaction configuration</strong>
                    <span>
                      Reactants use negative coefficients; products use
                      positive ones.
                    </span>
                  </div>

                  <label
                    className="feed-field"
                    htmlFor={`basis-${selectedNode.id}`}
                  >
                    <span>Basis reactant</span>
                    <select
                      className="text-input"
                      id={`basis-${selectedNode.id}`}
                      value={
                        selectedNode.data.params?.basisComponent ?? ''
                      }
                      onChange={(event) =>
                        updateSelectedReactorParam(
                          'basisComponent',
                          event.target.value
                        )
                      }
                    >
                      <option value="">Select component</option>
                      {components.map((component) => (
                        <option key={component.id} value={component.id}>
                          {component.name} ({component.id})
                        </option>
                      ))}
                    </select>
                  </label>

                  <label
                    className="feed-field"
                    htmlFor={`conversion-${selectedNode.id}`}
                  >
                    <span>Conversion (%)</span>
                    <input
                      className="feed-number-input"
                      id={`conversion-${selectedNode.id}`}
                      type="number"
                      min="0"
                      max="100"
                      step="any"
                      value={
                        selectedNode.data.params?.conversion == null ||
                        selectedNode.data.params?.conversion === ''
                          ? ''
                          : Number(
                              selectedNode.data.params.conversion
                            ) * 100
                      }
                      onChange={(event) => {
                        const rawValue = event.target.value;
                        updateSelectedReactorParam(
                          'conversion',
                          rawValue === ''
                            ? ''
                            : Number(rawValue) / 100
                        );
                      }}
                    />
                  </label>

                  <div className="reactor-stoichiometry-list">
                    {components.map((component, index) => (
                      <label
                        className="feed-field"
                        htmlFor={`stoich-${selectedNode.id}-${component.id}`}
                        key={component.id}
                      >
                        <span>{component.name} coefficient</span>
                        <input
                          className="feed-number-input"
                          id={`stoich-${selectedNode.id}-${component.id}`}
                          type="number"
                          step="any"
                          value={reactorCoefficientValues[index] ?? ''}
                          onChange={(event) => {
                            const rawValue = event.target.value;
                            updateSelectedReactorParam(
                              'stoichiometry',
                              rawValue === '' ? '' : Number(rawValue),
                              index
                            );
                          }}
                        />
                      </label>
                    ))}
                  </div>

                  <div
                    className={`composition-status ${
                      reactorIsValid ? 'is-valid' : 'is-invalid'
                    }`}
                  >
                    {reactorIsValid
                      ? `Basis coefficient is negative; conversion is ${(reactorConversion * 100).toFixed(1)}%.`
                      : 'Choose a basis component with a negative coefficient, and enter a conversion from 0 to 100%.'}
                  </div>
                </div>
              )}

              <div className="inspector-note">
                Model changes require a new snapshot before solving. Canvas
                positions and display labels are local to this editor.
              </div>
            </div>
          ) : selectedEdge ? (
            <div className="property-form">
              <div className="selected-block">
                <span className="selected-dot stream-dot" />
                <div>
                  <strong>{selectedEdge.id}</strong>
                  <small>Selected stream</small>
                </div>
              </div>

              <div className="read-only-field">
                <span>From unit</span>
                <code>{selectedEdge.source}</code>
              </div>

              <div className="read-only-field">
                <span>To unit</span>
                <code>{selectedEdge.target}</code>
              </div>

              <button
                className="danger-button"
                type="button"
                onClick={deleteSelectedStream}
                disabled={
                  isLoading ||
                  isSaving ||
                  isUpdating ||
                  isDeleting ||
                  isSolving
                }
              >
                Delete stream
              </button>

              <div className="inspector-note">
                You can also select a stream and press Delete or Backspace.
                Removing a stream updates splitter or separator outlet settings.
                Save as a new snapshot to keep this change.
              </div>
            </div>
          ) : (
            <div className="empty-inspector">
              <div className="empty-icon">◇</div>
              <strong>Nothing selected</strong>
              <p>
                Select a block to edit it, or click a stream line to inspect
                and delete that stream.
              </p>
            </div>
          )}

          {(saveMessage || saveError) && (
            <div
              className={`api-feedback ${saveError ? 'is-error' : ''}`}
              role={saveError ? 'alert' : 'status'}
            >
              {saveError || saveMessage}
            </div>
          )}

          {solveError && (
            <div className="api-feedback is-error" role="alert">
              {solveError}
            </div>
          )}

          {validationErrors.length > 0 && (
            <div className="validation-summary" role="alert">
              <strong>Fix the flowsheet structure before saving</strong>
              <ul>
                {validationErrors.map((error, index) => (
                  <li key={`${index}-${error}`}>{error}</li>
                ))}
              </ul>
            </div>
          )}

          {solveResult && (
            <section className="solve-results">
              <div className="solve-results-heading">
                <h3>Latest solve result</h3>
                <span className="solve-status">{solveResult.status}</span>
              </div>

              {hasUnsavedChanges && (
                <div className="stale-results-note">
                  These results are from the previous saved snapshot. Save the
                  edits before solving again.
                </div>
              )}

              <div className="stream-result-list">
                {Array.isArray(solveResult.streams) &&
                  solveResult.streams.map((stream) => (
                    <article className="stream-result-card" key={stream.id}>
                      <div className="stream-result-top">
                        <strong>{stream.id}</strong>
                        <span>
                          {stream.fromUnitId} → {stream.toUnitId}
                        </span>
                      </div>

                      <div className="stream-result-flow">
                        {Number(stream.totalFlow).toFixed(2)}
                        <span> kmol/h</span>
                      </div>

                      {Array.isArray(stream.moleFractions) ? (
                        <div className="stream-fractions">
                          {stream.moleFractions.map((fraction, index) => (
                            <span
                              className="fraction-chip"
                              key={`${stream.id}-${index}`}
                            >
                              {components[index]?.name ?? `x${index + 1}`}:{' '}
                              {Number(fraction).toFixed(3)}
                            </span>
                          ))}
                        </div>
                      ) : (
                        <div className="composition-empty">
                          Composition unavailable for zero flow.
                        </div>
                      )}
                    </article>
                  ))}
              </div>

              <details className="raw-response">
                <summary>Show raw response</summary>
                <pre>{JSON.stringify(solveResult, null, 2)}</pre>
              </details>
            </section>
          )}
        </aside>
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
