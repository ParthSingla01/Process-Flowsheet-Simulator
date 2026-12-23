export default function PropertyInspector({
  selectedNode,
  selectedEdge,
  components,
  nodes,
  edges,
  flowsheetName,
  savedId,
  savedIsExample,
  hasUnsavedChanges,
  solveResult,
  streamDisplayNames,
  onUpdateSelectedLabel,
  onUpdateSelectedFeedParam,
  onUpdateSelectedSplitFraction,
  onUpdateSelectedSeparatorRecovery,
  onUpdateSelectedReactorParam,
  onDeleteSelectedStream,
  onHidePanel,
  isLoading,
  isSaving,
  isUpdating,
  isDeleting,
  isSolving,
  saveMessage,
  saveError,
  solveError,
  validationErrors
}) {
  const rawMoleFractions = components.map(
    (_, index) => selectedNode?.data.params?.moleFractions?.[index] ?? ''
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
  const flowsheetStatus = !savedId
    ? 'Unsaved draft'
    : savedIsExample
      ? hasUnsavedChanges
        ? 'Example · local edits'
        : 'Read-only example'
      : hasUnsavedChanges
        ? 'Unsaved edits'
        : 'Saved snapshot';
  const resultStatus = !solveResult
    ? 'No solve results yet'
    : hasUnsavedChanges
      ? 'Results are for the saved snapshot'
      : 'Latest solution is available';

  return (
          <aside className="sidebar inspector" id="property-inspector">
            <div className="panel-heading">
              <span className="eyebrow">CONFIGURE</span>
              <h2>
                {selectedEdge && !selectedNode
                  ? 'Stream properties'
                  : selectedNode
                    ? 'Block properties'
                    : 'Flowsheet overview'}
              </h2>
              <button
                className="panel-collapse-button"
                type="button"
                aria-label="Hide block properties panel"
                title="Hide block properties"
                onClick={onHidePanel}
              >
                ›
              </button>
              <p>
                {selectedEdge && !selectedNode
                  ? 'Inspect or delete the selected stream.'
                  : selectedNode
                    ? 'Review and edit this unit operation.'
                    : 'Live counts and save status for this flowsheet.'}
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
                  onChange={(event) => onUpdateSelectedLabel(event.target.value)}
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
                          onUpdateSelectedFeedParam(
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
                              onUpdateSelectedFeedParam(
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
                                onUpdateSelectedSplitFraction(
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
                                      onUpdateSelectedSeparatorRecovery(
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
                          onUpdateSelectedReactorParam(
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
                          onUpdateSelectedReactorParam(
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
                              onUpdateSelectedReactorParam(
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
                    <strong>
                      {streamDisplayNames.get(selectedEdge.id) ?? selectedEdge.id}
                    </strong>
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
                  onClick={onDeleteSelectedStream}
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
              <div className="empty-inspector overview-panel">
                <div className="overview-heading">
                  <div className="empty-icon" aria-hidden="true">◇</div>
                  <div className="overview-heading-copy">
                    <span className="eyebrow">FLOWSHEET STATUS</span>
                    <strong title={flowsheetName || 'Untitled flowsheet'}>
                      {flowsheetName.trim() || 'Untitled flowsheet'}
                    </strong>
                    <span
                      className={`overview-save-status ${
                        hasUnsavedChanges
                          ? 'is-dirty'
                          : savedIsExample
                            ? 'is-example'
                            : 'is-saved'
                      }`}
                    >
                      {flowsheetStatus}
                    </span>
                  </div>
                </div>

                <div className="overview-stat-grid" aria-label="Flowsheet counts">
                  <div className="overview-stat is-purple">
                    <strong>{nodes.length}</strong>
                    <span>Units</span>
                  </div>
                  <div className="overview-stat is-teal">
                    <strong>{edges.length}</strong>
                    <span>Streams</span>
                  </div>
                  <div className="overview-stat is-amber">
                    <strong>{components.length}</strong>
                    <span>Components</span>
                  </div>
                </div>

                <div className={`overview-result-status ${solveResult ? 'is-ready' : ''}`}>
                  <span className="overview-result-dot" aria-hidden="true" />
                  <span>{resultStatus}</span>
                </div>

                <p className="overview-selection-hint">
                  Select a unit or stream on the canvas to inspect and edit it.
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
          </aside>
  );
}
