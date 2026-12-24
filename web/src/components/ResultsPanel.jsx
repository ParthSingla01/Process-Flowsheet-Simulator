import { useState } from 'react';

import ResultsChart from './ResultsChart.jsx';

function formatFlow(value) {
  return Number.isFinite(value) ? value.toFixed(3) : '—';
}

function componentFlow(stream, totalFlow, componentIndex) {
  const fraction = stream.moleFractions?.[componentIndex];
  if (
    fraction !== null &&
    fraction !== undefined &&
    fraction !== '' &&
    Number.isFinite(Number(fraction))
  ) {
    return totalFlow * Number(fraction);
  }
  return totalFlow === 0 ? 0 : NaN;
}

export default function ResultsPanel({
  solveResult,
  components,
  streamDisplayNames,
  hasUnsavedChanges,
  onExportCsv,
  onClose
}) {
  const [activeView, setActiveView] = useState('chart');
  const [chartMetric, setChartMetric] = useState('total');
  const streams = Array.isArray(solveResult?.streams)
    ? solveResult.streams
    : [];
  const iterationCount = Number(solveResult?.iterations);
  const residual = Number(solveResult?.residual);
  const summary = Number.isFinite(iterationCount)
    ? iterationCount === 0
      ? 'Direct solve · no recycle iterations'
      : `Converged in ${iterationCount} recycle iteration${iterationCount === 1 ? '' : 's'}`
    : 'Solve complete';

  return (
    <section className="results-panel" id="results-panel" aria-labelledby="results-panel-title">
      <header className="results-panel-header">
        <div>
          <span className="eyebrow">SOLVE OUTPUT</span>
          <h2 id="results-panel-title">Stream results</h2>
          <p className="results-summary-line">
            <span className={`results-status-pill ${solveResult ? 'is-solved' : 'is-idle'}`}>
              <span className="results-status-dot" aria-hidden="true" />
              {solveResult ? 'Solved' : 'Awaiting solve'}
            </span>
            <span className="results-summary-copy">
              {solveResult
                ? summary
                : 'Run a solve to see stream totals and component flows.'}
            </span>
            {solveResult && Number.isFinite(residual) && (
              <span className="results-residual">
                Residual {residual.toExponential(2)}
              </span>
            )}
          </p>
        </div>
        <div className="results-header-actions">
          {solveResult && (
            <div className="results-view-switcher" role="group" aria-label="Results display">
              <button
                className="results-view-button"
                type="button"
                aria-pressed={activeView === 'chart'}
                onClick={() => setActiveView('chart')}
              >
                Graph
              </button>
              <button
                className="results-view-button"
                type="button"
                aria-pressed={activeView === 'table'}
                onClick={() => setActiveView('table')}
              >
                Table
              </button>
            </div>
          )}
          {solveResult && (
            <button
              className="csv-export-button"
              type="button"
              onClick={onExportCsv}
              disabled={streams.length === 0}
            >
              Export CSV
            </button>
          )}
          <button
            className="panel-close-button"
            type="button"
            onClick={onClose}
            aria-label="Hide results panel"
            title="Hide results"
          >
            ×
          </button>
        </div>
      </header>

      {!solveResult ? (
        <div className="results-empty-state">
          Solve a saved flowsheet to see stream totals and component flow rates.
        </div>
      ) : (
        <>
          {hasUnsavedChanges && (
            <div className="stale-results-note">
              These results are for the previously saved snapshot. Save your edits
              before solving again.
            </div>
          )}

          {activeView === 'chart' ? (
            <div className="results-chart-section">
              <div className="results-chart-toolbar">
                <label className="results-chart-metric-control" htmlFor="results-chart-metric">
                  <span>Plot</span>
                  <select
                    id="results-chart-metric"
                    value={chartMetric}
                    onChange={(event) => setChartMetric(event.target.value)}
                  >
                    <option value="total">Total flow</option>
                    <option value="components">Component flow</option>
                    <option value="composition">Mole fraction</option>
                  </select>
                </label>
                <span className="results-chart-stream-count">
                  {streams.length} stream{streams.length === 1 ? '' : 's'}
                </span>
              </div>
              <ResultsChart
                streams={streams}
                components={components}
                streamDisplayNames={streamDisplayNames}
                metric={chartMetric}
              />
            </div>
          ) : (
            <div className="results-table-scroll">
              <table className="results-table">
                <thead>
                  <tr>
                    <th scope="col">Stream</th>
                    <th scope="col">From</th>
                    <th scope="col">To</th>
                    <th scope="col" className="numeric-cell">Total kmol/h</th>
                    {components.map((component) => (
                      <th scope="col" className="numeric-cell" key={component.id}>
                        {component.name} kmol/h
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {streams.map((stream, index) => {
                    const totalFlow = Number(stream.totalFlow);
                    const displayName =
                      streamDisplayNames.get(stream.id) ?? `S${index + 1}`;

                    return (
                      <tr key={stream.id}>
                        <th scope="row" className="stream-name-cell">
                          {displayName}
                        </th>
                        <td>{stream.fromUnitId}</td>
                        <td>{stream.toUnitId}</td>
                        <td className="numeric-cell">{formatFlow(totalFlow)}</td>
                        {components.map((component, componentIndex) => (
                          <td className="numeric-cell" key={component.id}>
                            {formatFlow(
                              componentFlow(stream, totalFlow, componentIndex)
                            )}
                          </td>
                        ))}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

          <details className="results-raw-response">
            <summary>Raw solve response</summary>
            <pre>{JSON.stringify(solveResult, null, 2)}</pre>
          </details>
        </>
      )}
    </section>
  );
}
