import React, { useEffect, useRef, useState } from 'react';
import { animate } from 'motion/react';
import { formatKz } from '../domain/ammEngine';

interface AnimatedKzProps {
  value: number;
  className?: string;
  prefix?: string;
}

export const AnimatedKz: React.FC<AnimatedKzProps> = ({
  value,
  className = '',
  prefix = '',
}) => {
  const [displayValue, setDisplayValue] = useState(value);
  const prevRef = useRef(value);

  useEffect(() => {
    const from = prevRef.current;
    if (from === value) return;

    const controls = animate(from, value, {
      duration: 0.55,
      ease: [0.16, 1, 0.3, 1],
      onUpdate: (latest) => setDisplayValue(Math.round(latest)),
    });

    prevRef.current = value;
    return () => controls.stop();
  }, [value]);

  return (
    <span className={`font-mono-kz ${className}`}>
      {prefix}
      {formatKz(displayValue)}
    </span>
  );
};

interface AnimatedPercentProps {
  value: number;
  className?: string;
}

export const AnimatedPercent: React.FC<AnimatedPercentProps> = ({
  value,
  className = '',
}) => {
  const [display, setDisplay] = useState(value);
  const prevRef = useRef(value);

  useEffect(() => {
    const from = prevRef.current;
    if (from === value) return;
    const isFractional = Math.abs(value % 1) > 0.01;
    const controls = animate(from, value, {
      duration: 0.45,
      ease: [0.16, 1, 0.3, 1],
      onUpdate: (latest) =>
        setDisplay(isFractional ? Number(latest.toFixed(1)) : Math.round(latest)),
      onComplete: () => setDisplay(isFractional ? Number(value.toFixed(1)) : Math.round(value)),
    });
    prevRef.current = value;
    return () => controls.stop();
  }, [value]);

  const formatted = Number.isInteger(display) ? String(display) : display.toFixed(1);
  return <span className={`font-mono-kz ${className}`}>{formatted}%</span>;
};
