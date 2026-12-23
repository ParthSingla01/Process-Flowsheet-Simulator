import { Handle, Position } from '@xyflow/react';
import unitKinds from './unitKinds.js';

export default function UnitNode({ data, selected }) {
  const unitType = data?.unitType ?? 'MIXER';
  const kind = unitKinds.find((item) => item.type === unitType) ?? {
    title: unitType,
    symbol: 'UNIT'
  };

  return (
    <div
      className={`process-unit-node process-unit-node--${unitType.toLowerCase()} ${
        selected ? 'is-selected' : ''
      }`}
    >
      {unitType !== 'FEED' && (
        <Handle
          className="process-unit-handle"
          id="inlet"
          type="target"
          position={Position.Left}
        />
      )}

      <span className="process-unit-accent" aria-hidden="true" />
      <span className="process-unit-symbol">{kind.symbol}</span>
      <span className="process-unit-copy">
        <small>{kind.title}</small>
        <strong>{data?.label ?? `${kind.title} unit`}</strong>
      </span>

      {unitType !== 'PRODUCT' && (
        <Handle
          className="process-unit-handle"
          id="outlet"
          type="source"
          position={Position.Right}
        />
      )}
    </div>
  );
}
