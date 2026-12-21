import { useCallback, useRef, useState } from 'react';
import {
  addEdge,
  Background,
  Controls,
  MiniMap,
  ReactFlow,
  ReactFlowProvider,
  useEdgesState,
  useNodesState,
  useReactFlow
} from '@xyflow/react';

import '@xyflow/react/dist/style.css';
import './App.css';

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

function FlowEditor() {
  const [nodes, setNodes, onNodesChange] = useNodesState(initialNodes);
  const [edges, setEdges, onEdgesChange] = useEdgesState(initialEdges);
  const [components, setComponents] = useState(initialComponents);
  const [selectedNodeId, setSelectedNodeId] = useState(null);

  const [loadId, setLoadId] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [isSolving, setIsSolving] = useState(false);

  const [savedId, setSavedId] = useState('');
  const [savedPayloadKey, setSavedPayloadKey] = useState('');
  const [saveMessage, setSaveMessage] = useState('');
  const [saveError, setSaveError] = useState('');

  const [solveError, setSolveError] = useState('');
  const [solveResult, setSolveResult] = useState(null);

  const canvasRef = useRef(null);
  const { screenToFlowPosition, fitView } = useReactFlow();

  const selectedNode = nodes.find((node) => node.id === selectedNodeId);

  const currentPayloadKey = stableStringify(
    toFlowsheetPayload(components, nodes, edges)
  );

  const hasUnsavedChanges =
    !savedId || currentPayloadKey !== savedPayloadKey;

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
    Math.abs(fractionTotal - 1) < 0.001;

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

      setEdges((currentEdges) =>
        addEdge(
          { ...connection, id: streamId, label: streamId },
          currentEdges
        )
      );
    },
    [edges, nodes, setEdges, setNodes]
  );

  function handleEdgesChange(changes) {
    onEdgesChange(changes);

    const removedIds = changes
      .filter((change) => change.type === 'remove')
      .map((change) => change.id);

    if (removedIds.length === 0) return;

    setNodes((currentNodes) =>
      currentNodes.map((node) => {
        const isAffectedSplitter =
          node.data.unitType === 'SPLITTER' &&
          edges.some(
            (edge) =>
              edge.source === node.id && removedIds.includes(edge.id)
          );

        if (!isAffectedSplitter) return node;

        const remainingEdges = edges.filter(
          (edge) =>
            edge.source === node.id && !removedIds.includes(edge.id)
        );

        const oldFractions = node.data.params?.splitFractions ?? {};
        const weights = remainingEdges.map((edge) => {
          const fraction = Number(oldFractions[edge.id] ?? 0);
          return Number.isFinite(fraction) && fraction > 0 ? fraction : 0;
        });

        const total = weights.reduce((sum, fraction) => sum + fraction, 0);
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
      })
    );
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

        return node;
      })
    );
  }

  async function loadFlowsheet() {
    const requestedId = loadId.trim();
    if (!requestedId) return;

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
      setSavedId(id);
      setLoadId(id);
      setSolveResult(null);
      setSolveError('');
      setSaveMessage(`Loaded flowsheet ${id}`);

      requestAnimationFrame(() => fitView({ padding: 0.2 }));
    } catch (error) {
      setSaveError(
        error instanceof Error ? error.message : 'Load request failed'
      );
    } finally {
      setIsLoading(false);
    }
  }

  async function createFlowsheet() {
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
    } catch (error) {
      setSaveError(
        error instanceof Error ? error.message : 'Request failed'
      );
    } finally {
      setIsSaving(false);
    }
  }

  async function solveFlowsheet() {
    if (!savedId || hasUnsavedChanges) return;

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
    <div className="app-shell">
      <header className="topbar">
        <div className="brand">
          <div className="brand-mark">FS</div>
          <div>
            <strong>Process Flowsheet Simulator</strong>
            <span>Steady-state material balances</span>
          </div>
        </div>

        <div className="topbar-actions">
          <form
            className="load-control"
            onSubmit={(event) => {
              event.preventDefault();
              loadFlowsheet();
            }}
          >
            <input
              aria-label="Flowsheet ID to load"
              placeholder="Flowsheet ID"
              value={loadId}
              onChange={(event) => setLoadId(event.target.value)}
            />
            <button
              type="submit"
              disabled={!loadId.trim() || isLoading || isSaving || isSolving}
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
              ? 'New flowsheet'
              : hasUnsavedChanges
                ? 'Unsaved changes'
                : `Saved · ${savedId.slice(0, 8)}`}
          </span>

          <button
            className="create-button"
            type="button"
            onClick={createFlowsheet}
            disabled={
              isSaving ||
              isLoading ||
              isSolving ||
              Boolean(savedId && !hasUnsavedChanges)
            }
          >
            {isSaving
              ? 'Saving…'
              : !savedId
                ? 'Create flowsheet'
                : hasUnsavedChanges
                  ? 'Save as new snapshot'
                  : 'Saved'}
          </button>

          <button
            className="solve-button"
            type="button"
            onClick={solveFlowsheet}
            disabled={
              !savedId ||
              hasUnsavedChanges ||
              isSaving ||
              isSolving ||
              isLoading
            }
          >
            {isSolving ? 'Solving…' : 'Solve'}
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
              Feed fractions and reactor coefficients follow this list’s order.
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
                    title="Remove component"
                    aria-label={`Remove component ${component.id}`}
                    disabled={components.length <= 1}
                    onClick={() => removeComponent(index)}
                  >
                    ×
                  </button>
                </div>
              ))}
            </div>
          </section>
        </aside>

        <main className="canvas" ref={canvasRef}>
          <ReactFlow
            nodes={nodes}
            edges={edges}
            onNodesChange={onNodesChange}
            onEdgesChange={handleEdgesChange}
            onConnect={onConnect}
            onNodeClick={(_, node) => setSelectedNodeId(node.id)}
            onPaneClick={() => setSelectedNodeId(null)}
            fitView
          >
            <Background gap={24} size={1} />
            <MiniMap />
            <Controls />
          </ReactFlow>
        </main>

        <aside className="sidebar inspector">
          <div className="panel-heading">
            <span className="eyebrow">CONFIGURE</span>
            <h2>Block properties</h2>
            <p>Choose a block to inspect it.</p>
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
          ) : (
            <div className="empty-inspector">
              <div className="empty-icon">◇</div>
              <strong>Nothing selected</strong>
              <p>Select a block on the canvas to edit its properties.</p>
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