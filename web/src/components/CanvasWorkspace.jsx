import { useMemo } from 'react';
import {
  Background,
  Controls,
  MiniMap,
  Position,
  ReactFlow
} from '@xyflow/react';
import UnitNode from './UnitNode.jsx';

const nodeTypes = { processUnit: UnitNode };

export default function CanvasWorkspace({
  canvasRef,
  heroImage,
  nodes,
  edges,
  onNodesChange,
  onNodeDragStart,
  onEdgesChange,
  onConnect,
  onNodeClick,
  onEdgeClick,
  onPaneClick,
  theme,
  fitView,
  isPaletteOpen,
  isPaletteVisible,
  isInspectorVisible,
  isResultsVisible,
  isWorkspaceSummaryVisible,
  canUndo,
  onUndo,
  onToggleWorkspaceSummary,
  onTogglePalettePanel,
  onToggleMobilePalette,
  onToggleInspector,
  onToggleResults,
  onAddFeed
}) {
  const canvasNodes = useMemo(
    () => nodes.map((node) => ({
      ...node,
      type: 'processUnit',
      sourcePosition: Position.Right,
      targetPosition: Position.Left
    })),
    [nodes]
  );

  return (
    <main className="canvas" ref={canvasRef}>
      <ReactFlow
        nodes={canvasNodes}
        edges={edges}
        nodeTypes={nodeTypes}
        forceColorMode={theme}
        deleteKeyCode={['Backspace', 'Delete']}
        onNodesChange={onNodesChange}
        onNodeDragStart={onNodeDragStart}
        onEdgesChange={onEdgesChange}
        onConnect={onConnect}
        onNodeClick={onNodeClick}
        onEdgeClick={onEdgeClick}
        onPaneClick={onPaneClick}
        fitView
      >
        <Background gap={24} size={1} color="var(--canvas-dot)" />
        <MiniMap />
        <Controls />
      </ReactFlow>

      <div className="canvas-toolbar">
        <div
          className="canvas-workspace-title"
          id="workspace-summary"
          hidden={!isWorkspaceSummaryVisible}
        >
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
        <div className="canvas-toolbar-actions">
          <button
            className="workspace-undo-button"
            type="button"
            onClick={onUndo}
            disabled={!canUndo}
            aria-label="Undo last flowsheet edit"
            title={canUndo ? 'Undo last flowsheet edit' : 'Nothing to undo'}
          >
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M9 14 4 9l5-5M4 9h10a6 6 0 1 1 0 12h-2" />
            </svg>
            <span className="workspace-undo-label">Undo</span>
          </button>
          <div className="desktop-panel-toggles" role="group" aria-label="Workspace panels">
            <button
              className={`workspace-panel-toggle ${isPaletteVisible ? 'is-active' : ''}`}
              type="button"
              aria-label="Toggle unit operations panel"
              aria-pressed={isPaletteVisible}
              aria-controls="unit-palette-drawer"
              onClick={onTogglePalettePanel}
              title="Show or hide unit operations"
            >
              <span className="panel-toggle-short" aria-hidden="true">U</span>
              <span className="panel-toggle-label">Units</span>
            </button>
            <button
              className={`workspace-panel-toggle ${isInspectorVisible ? 'is-active' : ''}`}
              type="button"
              aria-label="Toggle block properties panel"
              aria-pressed={isInspectorVisible}
              aria-controls="property-inspector"
              onClick={onToggleInspector}
              title="Show or hide block properties"
            >
              <span className="panel-toggle-short" aria-hidden="true">P</span>
              <span className="panel-toggle-label">Properties</span>
            </button>
            <button
              className={`workspace-panel-toggle ${isResultsVisible ? 'is-active' : ''}`}
              type="button"
              aria-label="Toggle results panel"
              aria-pressed={isResultsVisible}
              aria-controls="results-panel"
              onClick={onToggleResults}
              title="Show or hide solve results"
            >
              <span className="panel-toggle-short" aria-hidden="true">R</span>
              <span className="panel-toggle-label">Results</span>
            </button>
          </div>
          <div className="mobile-panel-toggles" role="group" aria-label="Workspace panels">
            <button
              className={`workspace-panel-toggle ${isPaletteOpen ? 'is-active' : ''}`}
              type="button"
              aria-label="Toggle unit operations drawer"
              aria-expanded={isPaletteOpen}
              aria-controls="unit-palette-drawer"
              onClick={onToggleMobilePalette}
              title="Show or hide unit operations"
            >
              <span className="panel-toggle-short" aria-hidden="true">U</span>
              <span className="panel-toggle-label">Units</span>
            </button>
            <button
              className={`workspace-panel-toggle ${isInspectorVisible ? 'is-active' : ''}`}
              type="button"
              aria-label="Toggle block properties panel"
              aria-pressed={isInspectorVisible}
              aria-controls="property-inspector"
              onClick={onToggleInspector}
              title="Show or hide block properties"
            >
              <span className="panel-toggle-short" aria-hidden="true">P</span>
              <span className="panel-toggle-label">Props</span>
            </button>
            <button
              className={`workspace-panel-toggle ${isResultsVisible ? 'is-active' : ''}`}
              type="button"
              aria-label="Toggle results panel"
              aria-pressed={isResultsVisible}
              aria-controls="results-panel"
              onClick={onToggleResults}
              title="Show or hide solve results"
            >
              <span className="panel-toggle-short" aria-hidden="true">R</span>
              <span className="panel-toggle-label">Results</span>
            </button>
          </div>
          <button
            className="fit-view-button"
            type="button"
            onClick={() => fitView({ padding: 0.18, duration: 240 })}
            disabled={nodes.length === 0}
            aria-label="Fit all unit operations into view"
            title="Fit all unit operations into view"
          >
            <svg className="fit-view-icon" viewBox="0 0 24 24" aria-hidden="true">
              <path d="M8 4H4v4m12-4h4v4M4 16v4h4m12-4v4h-4M9 9h6v6H9z" />
            </svg>
            <span className="fit-view-label">Fit view</span>
          </button>
          <button
            className={`workspace-summary-toggle ${isWorkspaceSummaryVisible ? 'is-active' : ''}`}
            type="button"
            onClick={onToggleWorkspaceSummary}
            aria-label={`${isWorkspaceSummaryVisible ? 'Hide' : 'Show'} workspace summary`}
            aria-expanded={isWorkspaceSummaryVisible}
            aria-controls="workspace-summary"
            title={`${isWorkspaceSummaryVisible ? 'Hide' : 'Show'} unit and stream counts`}
          >
            <span className="workspace-summary-toggle-icon" aria-hidden="true">
              {isWorkspaceSummaryVisible ? '−' : '+'}
            </span>
            <span className="workspace-summary-toggle-label">Stats</span>
          </button>
        </div>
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
                Open Units to add process blocks, then connect their ports to
                build your flowsheet.
              </p>
              <button
                className="empty-add-feed-button"
                type="button"
                onClick={onAddFeed}
              >
                <span aria-hidden="true">+</span>
                Add a feed
              </button>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
