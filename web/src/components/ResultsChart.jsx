import { useMemo } from 'react';

const VIEW_WIDTH = 960;
const LABEL_WIDTH = 188;
const RIGHT_GUTTER = 124;
const PLOT_WIDTH = VIEW_WIDTH - LABEL_WIDTH - RIGHT_GUTTER;
const TOP = 28;
const ROW_HEIGHT = 31;
const BAR_HEIGHT = 15;
const BOTTOM = 48;

const COMPONENT_COLORS = [
  'var(--accent)',
  'var(--teal)',
  'var(--success)',
  'var(--warning)',
  'var(--danger)',
  'var(--edge)',
  '#78b8ff',
  '#e78bd8',
  '#a6d86f',
  '#ff9f6e'
];

function componentColor(index) {
  return COMPONENT_COLORS[index] ?? `hsl(${(index * 137.5 + 196) % 360} 68% 65%)`;
}

function finiteNonnegative(value) {
  const number = Number(value);
  return Number.isFinite(number) ? Math.max(0, number) : null;
}

function normalizeFractions(stream, componentCount) {
  const values = Array.from({ length: componentCount }, (_, index) => {
    const fraction = Number(stream.moleFractions?.[index]);
    return Number.isFinite(fraction) ? Math.max(0, fraction) : 0;
  });
  const total = values.reduce((sum, value) => sum + value, 0);

  return total > 0 ? values.map((value) => value / total) : values;
}

function niceMaximum(value) {
  if (!Number.isFinite(value) || value <= 0) return 1;
  const magnitude = 10 ** Math.floor(Math.log10(value));
  const normalized = value / magnitude;
  const step = normalized <= 1 ? 1 : normalized <= 2 ? 2 : normalized <= 5 ? 5 : 10;
  return step * magnitude;
}

function formatNumber(value) {
  if (!Number.isFinite(value)) return '—';
  const absolute = Math.abs(value);
  if (absolute > 0 && (absolute < 0.001 || absolute >= 1_000_000)) {
    return value.toExponential(2);
  }
  return value.toLocaleString(undefined, { maximumSignificantDigits: 4 });
}

function shortLabel(value, maxLength = 23) {
  const label = String(value ?? '');
  return label.length > maxLength ? `${label.slice(0, maxLength - 1)}…` : label;
}

function chartRows(streams, components, streamDisplayNames) {
  return streams.map((stream, index) => {
    const displayName =
      streamDisplayNames?.get?.(stream.id) ?? stream.id ?? `S${index + 1}`;
    const totalFlow = finiteNonnegative(stream.totalFlow);
    const fractions = normalizeFractions(stream, components.length);
    const componentFlows = fractions.map((fraction) =>
      totalFlow === null ? null : totalFlow * fraction
    );

    return {
      id: stream.id ?? `stream-${index}`,
      name: displayName,
      totalFlow,
      fractions,
      componentFlows
    };
  });
}

export default function ResultsChart({
  streams,
  components,
  streamDisplayNames,
  metric
}) {
  const rows = useMemo(
    () => chartRows(streams, components, streamDisplayNames),
    [streams, components, streamDisplayNames]
  );
  const isComposition = metric === 'composition';
  const isStacked = metric === 'components' || isComposition;
  const axisLabel = isComposition
    ? 'Mole fraction (%)'
    : metric === 'components'
      ? 'Component flow (kmol/h)'
      : 'Total flow (kmol/h)';
  const title = isComposition
    ? 'Stream mole fractions'
    : metric === 'components'
      ? 'Component flow by stream'
      : 'Total flow by stream';
  const valuesForRow = (row) =>
    isComposition ? row.fractions : row.componentFlows;
  const valueForRow = (row) => {
    if (metric === 'total') return row.totalFlow ?? 0;
    return valuesForRow(row).reduce(
      (sum, value) => sum + (Number.isFinite(value) ? value : 0),
      0
    );
  };

  const maxValue = isComposition
    ? 1
    : Math.max(0, ...rows.map(valueForRow));
  const axisMaximum = isComposition ? 1 : niceMaximum(maxValue);
  const ticks = Array.from({ length: 5 }, (_, index) =>
    (axisMaximum * index) / 4
  );
  const chartHeight = TOP + rows.length * ROW_HEIGHT + BOTTOM;
  const plotBottom = TOP + rows.length * ROW_HEIGHT;
  const componentNames = components.map((component, index) =>
    String(component.name ?? `Component ${index + 1}`)
  );
  const hasData = rows.some((row) =>
    metric === 'total'
      ? Number.isFinite(row.totalFlow)
      : valueForRow(row) > 0
  );

  if (rows.length === 0) {
    return (
      <div className="results-chart-empty">
        No stream results are available to plot.
      </div>
    );
  }

  if (isStacked && componentNames.length === 0) {
    return (
      <div className="results-chart-empty">
        Add components to the flowsheet to plot component results.
      </div>
    );
  }

  if (!hasData) {
    return (
      <div className="results-chart-empty">
        No finite values are available for this plot.
      </div>
    );
  }

  return (
    <div className="results-chart-content">
      {isStacked && (
        <ul className="results-chart-legend" aria-label="Component legend">
          {componentNames.map((name, index) => (
            <li className="results-chart-legend-item" key={`${name}-${index}`}>
              <span
                className="results-chart-legend-swatch"
                style={{ backgroundColor: componentColor(index) }}
                aria-hidden="true"
              />
              {name}
            </li>
          ))}
        </ul>
      )}

      <div
        className="results-chart-scroll"
        role="region"
        aria-label={`${title} chart; scroll to see all streams`}
        tabIndex={0}
      >
        <svg
          className="results-chart-svg"
          viewBox={`0 0 ${VIEW_WIDTH} ${chartHeight}`}
          role="img"
          aria-labelledby="results-chart-title results-chart-description"
        >
          <title id="results-chart-title">{title}</title>
          <desc id="results-chart-description">
            A horizontal chart comparing {axisLabel.toLowerCase()} for each solved stream.
          </desc>

          <text
            className="results-chart-column-heading"
            x={LABEL_WIDTH - 12}
            y={TOP - 10}
            textAnchor="end"
          >
            Stream
          </text>

          {ticks.map((tick, index) => {
            const x = LABEL_WIDTH + (tick / axisMaximum) * PLOT_WIDTH;
            return (
              <g key={`tick-${index}`}>
                <line
                  className="results-chart-grid-line"
                  x1={x}
                  x2={x}
                  y1={TOP - 6}
                  y2={plotBottom}
                />
                <text
                  className="results-chart-tick-label"
                  x={x}
                  y={plotBottom + 17}
                  textAnchor="middle"
                >
                  {isComposition
                    ? `${Math.round(tick * 100)}%`
                    : formatNumber(tick)}
                </text>
              </g>
            );
          })}

          <line
            className="results-chart-axis-line"
            x1={LABEL_WIDTH}
            x2={LABEL_WIDTH + PLOT_WIDTH}
            y1={plotBottom}
            y2={plotBottom}
          />

          {rows.map((row, rowIndex) => {
            const y = TOP + rowIndex * ROW_HEIGHT + (ROW_HEIGHT - BAR_HEIGHT) / 2;
            const labelY = y + BAR_HEIGHT / 2;
            const rowTotal = valueForRow(row);
            const barWidth = Math.max(
              0,
              Math.min(PLOT_WIDTH, (rowTotal / axisMaximum) * PLOT_WIDTH)
            );
            const labelX = LABEL_WIDTH + barWidth + 8;

            return (
              <g key={row.id}>
                <text
                  className="results-chart-stream-label"
                  x={LABEL_WIDTH - 12}
                  y={labelY}
                  textAnchor="end"
                  dominantBaseline="middle"
                >
                  <title>{row.name}</title>
                  {shortLabel(row.name)}
                </text>

                <rect
                  className="results-chart-track"
                  x={LABEL_WIDTH}
                  y={y}
                  width={PLOT_WIDTH}
                  height={BAR_HEIGHT}
                  rx={BAR_HEIGHT / 2}
                />

                {metric === 'total' && barWidth > 0 && (
                  <rect
                    className="results-chart-total-bar"
                    x={LABEL_WIDTH}
                    y={y}
                    width={barWidth}
                    height={BAR_HEIGHT}
                    rx={BAR_HEIGHT / 2}
                  >
                    <title>{`${row.name}: ${formatNumber(row.totalFlow)} kmol/h`}</title>
                  </rect>
                )}

                {isStacked &&
                  valuesForRow(row).map((value, componentIndex) => {
                    const segmentWidth =
                      Number.isFinite(value) && value > 0
                        ? (value / axisMaximum) * PLOT_WIDTH
                        : 0;
                    const offset = valuesForRow(row)
                      .slice(0, componentIndex)
                      .reduce(
                        (sum, previous) =>
                          sum +
                          (Number.isFinite(previous) && previous > 0
                            ? (previous / axisMaximum) * PLOT_WIDTH
                            : 0),
                        0
                      );

                    if (segmentWidth <= 0) return null;
                    const suffix = isComposition ? '%' : ' kmol/h';
                    const shownValue = isComposition ? value * 100 : value;
                    return (
                      <rect
                        key={`${row.id}-component-${componentIndex}`}
                        x={LABEL_WIDTH + offset}
                        y={y}
                        width={segmentWidth}
                        height={BAR_HEIGHT}
                        fill={componentColor(componentIndex)}
                        stroke="var(--panel)"
                        strokeWidth="0.8"
                      >
                        <title>{`${row.name} · ${componentNames[componentIndex]}: ${formatNumber(shownValue)}${suffix}`}</title>
                      </rect>
                    );
                  })}

                {!isComposition && rowTotal > 0 && (
                  <text
                    className="results-chart-value-label"
                    x={labelX}
                    y={labelY}
                    dominantBaseline="middle"
                  >
                    {formatNumber(rowTotal)}
                  </text>
                )}
              </g>
            );
          })}

          <text
            className="results-chart-axis-title"
            x={LABEL_WIDTH + PLOT_WIDTH / 2}
            y={chartHeight - 5}
            textAnchor="middle"
          >
            {axisLabel}
          </text>
        </svg>
      </div>

      <p className="results-chart-caption">
        One solved steady-state snapshot · one bar per stream · hover a bar segment for its value.
      </p>
    </div>
  );
}
