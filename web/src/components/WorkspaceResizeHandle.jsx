function clamp(value, minimum, maximum) {
  return Math.min(maximum, Math.max(minimum, value));
}

export default function WorkspaceResizeHandle({
  orientation,
  side,
  label,
  value,
  minimum,
  maximum,
  sizeDirection = 1,
  onChange,
  controls
}) {
  const isVertical = orientation === 'vertical';

  function handlePointerDown(event) {
    if (event.button !== 0) return;

    event.preventDefault();
    const startPosition = isVertical ? event.clientX : event.clientY;
    const startValue = value;
    const previousCursor = document.body.style.cursor;
    const previousUserSelect = document.body.style.userSelect;
    document.body.style.cursor = isVertical ? 'col-resize' : 'row-resize';
    document.body.style.userSelect = 'none';

    const cleanup = () => {
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', cleanup);
      window.removeEventListener('pointercancel', cleanup);
      document.body.style.cursor = previousCursor;
      document.body.style.userSelect = previousUserSelect;
    };

    const handlePointerMove = (moveEvent) => {
      const position = isVertical ? moveEvent.clientX : moveEvent.clientY;
      const delta = (position - startPosition) * sizeDirection;
      onChange(clamp(startValue + delta, minimum, maximum));
    };

    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', cleanup, { once: true });
    window.addEventListener('pointercancel', cleanup, { once: true });
  }

  function handleKeyDown(event) {
    const negativeKey = isVertical ? 'ArrowLeft' : 'ArrowUp';
    const positiveKey = isVertical ? 'ArrowRight' : 'ArrowDown';
    let delta = 0;

    if (event.key === negativeKey) delta = -12;
    if (event.key === positiveKey) delta = 12;
    if (delta === 0) return;

    event.preventDefault();
    onChange(clamp(value + delta * sizeDirection, minimum, maximum));
  }

  return (
    <div
      className={`workspace-resize-handle is-${orientation} ${side ? `is-${side}` : ''}`}
      role="separator"
      aria-orientation={orientation}
      aria-label={label}
      aria-valuenow={Math.round(value)}
      aria-valuemin={minimum}
      aria-valuemax={maximum}
      aria-controls={controls}
      tabIndex={0}
      title={`${label} — drag or use arrow keys`}
      onPointerDown={handlePointerDown}
      onKeyDown={handleKeyDown}
    />
  );
}
