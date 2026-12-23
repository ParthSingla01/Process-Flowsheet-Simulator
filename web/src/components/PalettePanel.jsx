export default function PalettePanel({
  isMobileOpen,
  onCloseMobile,
  onHidePanel,
  unitKinds,
  onAddUnit,
  components,
  onAddComponent,
  onRenameComponent,
  onRemoveComponent,
  isLoadingList,
  listError,
  savedFlowsheets,
  onRefreshFlowsheets,
  isLoading,
  isSaving,
  isUpdating,
  isDeleting,
  isSolving,
  savedId,
  hasUnsavedChanges,
  onLoadFlowsheet,
  deletingFlowsheetId,
  onDeleteFlowsheet
}) {
  return (
    <aside
      className={`sidebar palette ${isMobileOpen ? 'is-mobile-open' : ''}`}
      id="unit-palette-drawer"
    >
      <div className="panel-heading">
        <span className="eyebrow">BUILD</span>
        <h2>Unit operations</h2>
        <button
          className="panel-collapse-button"
          type="button"
          aria-label="Hide unit operations panel"
          title="Hide unit operations"
          onClick={onHidePanel}
        >
          ‹
        </button>
        <button
          className="mobile-drawer-close"
          type="button"
          aria-label="Close unit operations drawer"
          onClick={onCloseMobile}
        >
          ×
        </button>
        <p>Click a unit to add it to the canvas.</p>
      </div>

      <div className="unit-list">
        {unitKinds.map((kind) => (
          <button
            className="unit-button"
            key={kind.type}
            type="button"
            onClick={() => onAddUnit(kind)}
          >
            <span className={`unit-symbol symbol-${kind.type.toLowerCase()}`}>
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
            onClick={onAddComponent}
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
                  onRenameComponent(component.id, event.target.value)
                }
              />
              <button
                className="remove-component-button"
                type="button"
                title={`Delete component ${component.id}`}
                aria-label={`Delete component ${component.id}`}
                disabled={components.length <= 1}
                onClick={() => onRemoveComponent(index)}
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
            <span className="eyebrow">PUBLIC LIBRARY</span>
            <h3>Flowsheets</h3>
          </div>

          <button
            className="refresh-flowsheets-button"
            type="button"
            onClick={onRefreshFlowsheets}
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
              <div
                className={`saved-flowsheet-row ${
                  flow.example ? 'is-example' : ''
                }`}
                key={flow.id}
              >
                <button
                  className={`saved-flowsheet-item ${
                    flow.id === savedId ? 'is-current' : ''
                  }`}
                  type="button"
                  title={`${flow.name}${flow.example ? ' · public example' : ''}`}
                  disabled={
                    isLoading ||
                    isSaving ||
                    isUpdating ||
                    isDeleting ||
                    isSolving
                  }
                  onClick={() => onLoadFlowsheet(flow.id)}
                >
                  <strong>{flow.name}</strong>
                  <small>
                    {flow.example
                      ? 'Public example · read-only'
                      : flow.createdAt
                        ? new Date(flow.createdAt).toLocaleString()
                        : 'Date unavailable'}
                  </small>
                  {flow.example ? (
                    <span className="current-flow-tag example-flow-tag">
                      Example
                    </span>
                  ) : flow.id === savedId ? (
                    <span className="current-flow-tag">
                      {hasUnsavedChanges ? 'Edited' : 'Current'}
                    </span>
                  ) : null}
                </button>
                {!flow.example && (
                  <button
                    className="delete-saved-flowsheet-button"
                    type="button"
                    aria-label={`Delete saved flowsheet ${flow.name}`}
                    title={`Delete ${flow.name}`}
                    disabled={
                      isLoading ||
                      isSaving ||
                      isUpdating ||
                      isDeleting ||
                      isSolving
                    }
                    onClick={() => onDeleteFlowsheet(flow.id)}
                  >
                    {deletingFlowsheetId === flow.id ? '…' : '×'}
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
      </section>
    </aside>
  );
}
