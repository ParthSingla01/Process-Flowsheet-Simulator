export default function FlowTopbar({
  theme,
  onToggleTheme,
  isLoading,
  isSaving,
  isUpdating,
  isDeleting,
  isSolving,
  onNewBlank,
  flowsheetName,
  onFlowsheetNameChange,
  savedId,
  savedIsExample,
  hasUnsavedChanges,
  validationErrors,
  onCreateFlowsheet,
  onUpdateFlowsheet,
  solveDisabled,
  solveButtonTitle,
  solveButtonHint,
  onSolve
}) {
  return (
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
          onClick={onNewBlank}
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


        <label className="flowsheet-name-control">
          <span className="visually-hidden">Flowsheet name</span>
          <input
            aria-label="Flowsheet name"
            maxLength={80}
            placeholder="Name this flowsheet"
            value={flowsheetName}
            onChange={(event) => onFlowsheetNameChange(event.target.value)}
            disabled={isLoading || isSaving || isUpdating || isSolving}
          />
        </label>

        <span
          className={`saved-label ${
            savedId && hasUnsavedChanges ? 'is-dirty' : ''
          }`}
          title={flowsheetName || 'Current canvas is not saved yet'}
        >
          {!savedId
            ? 'New draft'
            : savedIsExample
              ? 'Public example'
              : hasUnsavedChanges
                ? 'Unsaved changes'
                : 'Saved'}
        </span>

        <button
          className={`create-button ${isSaving ? 'is-busy' : ''}`}
          type="button"
          onClick={onCreateFlowsheet}
          disabled={
            !flowsheetName.trim() ||
            isSaving ||
            isUpdating ||
            isDeleting ||
            isLoading ||
            isSolving ||
            validationErrors.length > 0 ||
            Boolean(savedId && !hasUnsavedChanges)
          }
          title={
            !flowsheetName.trim()
              ? 'Enter a name before saving this flowsheet.'
              : savedId && !hasUnsavedChanges
                ? 'This snapshot is saved. Make an edit to create another snapshot.'
                : 'Create a named snapshot of the current flowsheet.'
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

        {savedId && !savedIsExample && hasUnsavedChanges && (
          <button
            className="update-button"
            type="button"
            onClick={onUpdateFlowsheet}
            disabled={
              !flowsheetName.trim() ||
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

        <div className="solve-action-wrap">
          <button
            className="solve-button"
            type="button"
            onClick={onSolve}
            disabled={solveDisabled}
            title={solveButtonTitle}
          >
            {isSolving ? 'Solving…' : 'Solve'}
          </button>
          <span
            className={`solve-button-hint ${solveDisabled ? '' : 'is-ready'}`}
            role="status"
          >
            {solveButtonHint}
          </span>
        </div>

        <span className="toolbar-divider" aria-hidden="true" />

        <button
          className="theme-toggle"
          type="button"
          onClick={onToggleTheme}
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
  );
}
