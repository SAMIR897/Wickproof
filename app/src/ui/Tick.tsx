// A number that flashes green or red each time it changes.
import { useEffect, useRef } from "react";

export function Tick({ value, digits }: { value: number; digits: number }) {
  const before = useRef(value);
  const way = value > before.current ? "up" : value < before.current ? "down" : "";
  useEffect(() => void (before.current = value), [value]);
  // a new key restarts the CSS animation
  return (
    <span key={value.toFixed(digits)} className={`tick ${way}`}>
      {value ? value.toFixed(digits) : "–"}
    </span>
  );
}
