import { useRef, type KeyboardEvent, type PointerEvent } from 'react';
import { cx } from './cx';
import styles from './Slider.module.css';

export interface SliderProps {
  value: number;
  onChange: (value: number) => void;
  /** Fires once when a drag or key press finishes, for expensive commits. */
  onCommit?: (value: number) => void;
  min?: number;
  max?: number;
  step?: number;
  disabled?: boolean;
  id?: string;
  className?: string;
  /** Formats the value for assistive technology. */
  formatValue?: (value: number) => string;
  /** CSS background for the track, e.g. a hue gradient. */
  trackBackground?: string;
  'aria-label'?: string;
  'aria-describedby'?: string;
}

const snap = (value: number, min: number, max: number, step: number) =>
  Math.min(max, Math.max(min, Math.round((value - min) / step) * step + min));

export function Slider({
  value,
  onChange,
  onCommit,
  min = 0,
  max = 100,
  step = 1,
  disabled,
  id,
  className,
  formatValue,
  trackBackground,
  ...aria
}: SliderProps) {
  const trackRef = useRef<HTMLDivElement>(null);
  const latest = useRef(value);
  const percent = ((value - min) / (max - min)) * 100;

  const valueAt = (clientX: number) => {
    const rect = trackRef.current?.getBoundingClientRect();
    if (!rect || rect.width === 0) return value;
    return snap(min + ((clientX - rect.left) / rect.width) * (max - min), min, max, step);
  };

  const set = (next: number) => {
    if (next === latest.current) return;
    latest.current = next;
    onChange(next);
  };

  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (disabled || event.button !== 0) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    latest.current = value;
    set(valueAt(event.clientX));
  };

  const onKeyDown = (event: KeyboardEvent) => {
    const big = Math.max(step, (max - min) / 10);
    const delta: Record<string, number> = {
      ArrowRight: step,
      ArrowUp: step,
      ArrowLeft: -step,
      ArrowDown: -step,
      PageUp: big,
      PageDown: -big,
    };
    let next: number | null = null;
    if (event.key in delta) next = snap(value + delta[event.key], min, max, step);
    if (event.key === 'Home') next = min;
    if (event.key === 'End') next = max;
    if (next === null) return;
    event.preventDefault();
    latest.current = value;
    set(next);
    onCommit?.(next);
  };

  return (
    <div
      ref={trackRef}
      className={cx(styles.slider, disabled && styles.disabled, className)}
      onPointerDown={onPointerDown}
      onPointerMove={(event) => {
        if (event.currentTarget.hasPointerCapture(event.pointerId)) set(valueAt(event.clientX));
      }}
      onPointerUp={(event) => {
        if (event.currentTarget.hasPointerCapture(event.pointerId)) onCommit?.(latest.current);
      }}
    >
      <div
        className={styles.track}
        style={trackBackground ? { background: trackBackground } : undefined}
      >
        {!trackBackground && <div className={styles.fill} style={{ width: `${percent}%` }} />}
      </div>
      <div
        id={id}
        role="slider"
        tabIndex={disabled ? -1 : 0}
        aria-valuemin={min}
        aria-valuemax={max}
        aria-valuenow={value}
        aria-valuetext={formatValue?.(value)}
        aria-disabled={disabled || undefined}
        className={styles.thumb}
        style={{ left: `${percent}%` }}
        onKeyDown={onKeyDown}
        {...aria}
      />
    </div>
  );
}
