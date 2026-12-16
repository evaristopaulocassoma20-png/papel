import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { ProbPoint } from '../types/blochen';

interface ProbabilityChartProps {
  history: ProbPoint[];
  currentProbA: number;
  optionALabel: string;
  optionBLabel: string;
  height?: number;
  compact?: boolean;
  showOptionB?: boolean;
  onHoverPoint?: (point: ProbPoint | null) => void;
}

export const ProbabilityChart: React.FC<ProbabilityChartProps> = ({
  history,
  currentProbA,
  optionALabel,
  optionBLabel,
  height = 196,
  compact = false,
  showOptionB = true,
  onHoverPoint,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [size, setSize] = useState<{ width: number; height: number }>({
    width: 560,
    height,
  });
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const updateSize = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 40) {
        setSize({ width: Math.round(rect.width), height });
      }
    };
    updateSize();

    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(updateSize);
      ro.observe(el);
      return () => ro.disconnect();
    }
    window.addEventListener('resize', updateSize);
    return () => window.removeEventListener('resize', updateSize);
  }, [height]);

  const points: ProbPoint[] = useMemo(() => {
    if (!history || history.length === 0) {
      const t = Date.now();
      return [
        { timestamp: t - 3600000, probA: currentProbA },
        { timestamp: t, probA: currentProbA },
      ];
    }
    if (history.length === 1) {
      return [
        { timestamp: history[0].timestamp - 3600000, probA: history[0].probA },
        history[0],
      ];
    }
    return history;
  }, [history, currentProbA]);

  const padLeft = compact ? 6 : 8;
  const padRight = compact ? 8 : 38;
  const padTop = compact ? 10 : 14;
  const padBottom = compact ? 10 : 22;

  const plotW = Math.max(80, size.width - padLeft - padRight);
  const plotH = Math.max(50, size.height - padTop - padBottom);

  const coords = useMemo(() => {
    return points.map((pt, idx) => {
      const x =
        points.length <= 1
          ? padLeft + plotW / 2
          : padLeft + (idx / (points.length - 1)) * plotW;
      const clampedA = Math.min(0.99, Math.max(0.01, pt.probA));
      const clampedB = 1 - clampedA;
      const yA = padTop + (1 - clampedA) * plotH;
      const yB = padTop + (1 - clampedB) * plotH;
      return { x, yA, yB, pt, pctA: Math.round(clampedA * 100), pctB: Math.round(clampedB * 100) };
    });
  }, [points, padLeft, padTop, plotW, plotH]);

  const linePathA = useMemo(
    () =>
      coords
        .map((c, idx) => `${idx === 0 ? 'M' : 'L'} ${c.x.toFixed(1)} ${c.yA.toFixed(1)}`)
        .join(' '),
    [coords]
  );

  const linePathB = useMemo(
    () =>
      coords
        .map((c, idx) => `${idx === 0 ? 'M' : 'L'} ${c.x.toFixed(1)} ${c.yB.toFixed(1)}`)
        .join(' '),
    [coords]
  );

  const areaPathA = useMemo(() => {
    if (coords.length < 2) return '';
    const baseLine = padTop + plotH;
    return `${linePathA} L ${coords[coords.length - 1].x.toFixed(1)} ${baseLine.toFixed(
      1
    )} L ${coords[0].x.toFixed(1)} ${baseLine.toFixed(1)} Z`;
  }, [coords, linePathA, padTop, plotH]);

  const handlePointerMove = (e: React.MouseEvent<SVGSVGElement>) => {
    if (coords.length === 0) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const relX = e.clientX - rect.left;
    let nearestIdx = 0;
    let bestDist = Infinity;
    for (let i = 0; i < coords.length; i++) {
      const d = Math.abs(coords[i].x - relX);
      if (d < bestDist) {
        bestDist = d;
        nearestIdx = i;
      }
    }
    setHoveredIdx(nearestIdx);
    onHoverPoint?.(coords[nearestIdx].pt);
  };

  const handlePointerLeave = () => {
    setHoveredIdx(null);
    onHoverPoint?.(null);
  };

  const activePoint = hoveredIdx !== null ? coords[hoveredIdx] : null;
  const lastPoint = coords[coords.length - 1];
  const yTicks = compact ? [0.75, 0.5, 0.25] : [1, 0.75, 0.5, 0.25, 0];

  return (
    <div
      ref={containerRef}
      style={{ height }}
      className="relative w-full rounded-xl bg-market-bg border border-market-border overflow-hidden select-none"
    >
      <svg
        width={size.width}
        height={size.height}
        viewBox={`0 0 ${size.width} ${size.height}`}
        className="block w-full h-full cursor-crosshair"
        onMouseMove={handlePointerMove}
        onMouseLeave={handlePointerLeave}
      >
        <defs>
          <linearGradient id="probChartEmeraldArea" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#00c853" stopOpacity="0.24" />
            <stop offset="100%" stopColor="#00c853" stopOpacity="0.01" />
          </linearGradient>
        </defs>

        {yTicks.map((ratio) => {
          const y = padTop + (1 - ratio) * plotH;
          return (
            <g key={ratio}>
              <line
                x1={padLeft}
                y1={y}
                x2={padLeft + plotW}
                y2={y}
                stroke={ratio === 0.5 ? '#2d3745' : '#21262d'}
                strokeDasharray={ratio === 0.5 ? '4 4' : '2 4'}
              />
              {!compact && (
                <text
                  x={padLeft + plotW + 6}
                  y={y + 3}
                  fill="#8b949e"
                  fontSize="10"
                  fontFamily="JetBrains Mono, monospace"
                >
                  {Math.round(ratio * 100)}%
                </text>
              )}
            </g>
          );
        })}

        {areaPathA && <path d={areaPathA} fill="url(#probChartEmeraldArea)" />}

        {showOptionB && linePathB && (
          <path
            d={linePathB}
            fill="none"
            stroke="#ff3d00"
            strokeWidth={compact ? 1.6 : 2}
            strokeOpacity={0.82}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        )}

        {linePathA && (
          <path
            d={linePathA}
            fill="none"
            stroke="#00c853"
            strokeWidth={compact ? 2 : 2.4}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        )}

        {activePoint && (
          <line
            x1={activePoint.x}
            y1={padTop}
            x2={activePoint.x}
            y2={padTop + plotH}
            stroke="#8b949e"
            strokeOpacity={0.45}
            strokeDasharray="3 3"
          />
        )}

        {!compact &&
          coords.map((c, idx) => {
            const isHovered = hoveredIdx === idx;
            const isLast = idx === coords.length - 1;
            return (
              <g key={idx}>
                {showOptionB && (
                  <circle
                    cx={c.x}
                    cy={c.yB}
                    r={isHovered ? 4.5 : isLast ? 3 : 2}
                    fill={isHovered ? '#f0f6fc' : '#ff3d00'}
                    stroke="#0b0e11"
                    strokeWidth="1.2"
                  />
                )}
                <circle
                  cx={c.x}
                  cy={c.yA}
                  r={isHovered ? 5 : isLast ? 3.5 : 2.2}
                  fill={isHovered ? '#f0f6fc' : '#00c853'}
                  stroke="#0b0e11"
                  strokeWidth="1.3"
                />
              </g>
            );
          })}

        {compact && lastPoint && (
          <circle
            cx={lastPoint.x}
            cy={lastPoint.yA}
            r={3.5}
            fill="#00c853"
            stroke="#f0f6fc"
            strokeWidth="1.5"
          />
        )}

        {!compact && coords.length >= 2 && (
          <>
            <text
              x={padLeft}
              y={size.height - 5}
              fill="#8b949e"
              fontSize="10"
              fontFamily="JetBrains Mono, monospace"
            >
              {new Date(coords[0].pt.timestamp).toLocaleDateString('pt-AO', {
                day: '2-digit',
                month: 'short',
              })}
            </text>
            <text
              x={padLeft + plotW}
              y={size.height - 5}
              textAnchor="end"
              fill="#8b949e"
              fontSize="10"
              fontFamily="JetBrains Mono, monospace"
            >
              Agora
            </text>
          </>
        )}
      </svg>

      {!compact && activePoint && (
        <div
          style={{
            left: Math.min(Math.max(8, activePoint.x - 76), Math.max(8, size.width - 172)),
          }}
          className="pointer-events-none absolute top-2 px-2.5 py-1.5 rounded-lg bg-market-card border border-market-border shadow-xl text-[10px] font-mono-kz space-y-0.5"
        >
          <div className="text-market-text-muted">
            {new Date(activePoint.pt.timestamp).toLocaleString('pt-AO', {
              day: '2-digit',
              month: 'short',
              hour: '2-digit',
              minute: '2-digit',
            })}
          </div>
          <div className="flex items-center gap-2.5">
            <span className="text-market-green font-bold">
              {optionALabel}: {activePoint.pctA}%
            </span>
            {showOptionB && (
              <span className="text-market-red font-bold">
                {optionBLabel}: {activePoint.pctB}%
              </span>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
