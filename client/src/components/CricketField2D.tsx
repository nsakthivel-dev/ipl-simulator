import React, { useRef, useState } from 'react';
import type { FielderPosition } from '@shared/types';

interface CricketField2DProps {
  positions: FielderPosition[];
  editable?: boolean;
  onChange?: (next: FielderPosition[]) => void;
  currentOver?: number;
  lastShot?: { angleDeg?: number; distance?: number; isFour?: boolean; isSix?: boolean; isWicket?: boolean } | null;
  className?: string;
  svgClassName?: string;
}

export function CricketField2D({
  positions,
  editable = false,
  onChange,
  currentOver = 0,
  lastShot,
  className = '',
  svgClassName = '',
}: CricketField2DProps) {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const cx = 180;
  const cy = 180;
  const maxR = 160;
  const circleR = maxR * 0.56;

  const isPowerplay = currentOver < 6;
  const outsideCount = positions.filter(
    (p) => !p.isWicketkeeper && !p.isBowler && p.distance > 0.56
  ).length;
  const maxOutside = isPowerplay ? 2 : 5;
  const restrictionOk = outsideCount <= maxOutside;

  const toXY = (angleDeg: number, distance: number) => {
    const rad = ((angleDeg - 90) * Math.PI) / 180;
    const r = distance * maxR;
    return { x: cx + r * Math.cos(rad), y: cy + r * Math.sin(rad) };
  };

  const handleSvgClick = (e: React.MouseEvent<SVGSVGElement>) => {
    if (!editable || !selectedId || !svgRef.current || !onChange) return;
    const rect = svgRef.current.getBoundingClientRect();
    const scaleX = 360 / rect.width;
    const scaleY = 360 / rect.height;
    const x = (e.clientX - rect.left) * scaleX - cx;
    const y = (e.clientY - rect.top) * scaleY - cy;

    const dist = Math.max(0.18, Math.min(0.95, Math.sqrt(x * x + y * y) / maxR));
    let angleDeg = (Math.atan2(y, x) * 180) / Math.PI + 90;
    if (angleDeg < 0) angleDeg += 360;

    const next = positions.map((p) =>
      p.id === selectedId
        ? { ...p, angleDeg: Math.round(angleDeg), distance: Number(dist.toFixed(2)) }
        : p
    );
    onChange(next);
    setSelectedId(null);
  };

  const shotTarget =
    lastShot?.angleDeg !== undefined && lastShot?.distance !== undefined
      ? toXY(lastShot.angleDeg, Math.min(1.02, lastShot.distance))
      : null;

  return (
    <div className={`w-full flex flex-col items-center justify-center min-h-0 ${className}`}>
      <svg
        ref={svgRef}
        viewBox="0 0 360 360"
        onClick={handleSvgClick}
        className={`w-full max-w-[280px] sm:max-w-[320px] lg:max-w-[min(34dvh,320px)] xl:max-w-[min(42dvh,380px)] aspect-square rounded-full select-none ${
          editable && selectedId ? 'cursor-crosshair' : ''
        } ${svgClassName}`}
      >
        {/* Outfield */}
        <circle cx={cx} cy={cy} r={maxR + 12} fill="#14532D" stroke="#22C55E" strokeWidth="2" strokeOpacity="0.4" />
        <circle cx={cx} cy={cy} r={maxR} fill="#166534" stroke="#E2E8F0" strokeWidth="2" strokeDasharray="4 3" />

        {/* 30-yard circle */}
        <circle
          cx={cx}
          cy={cy}
          r={circleR}
          fill="#15803D"
          fillOpacity="0.55"
          stroke="#F8FAFC"
          strokeWidth="1.5"
          strokeOpacity="0.6"
        />

        {/* Pitch */}
        <rect x={cx - 10} y={cy - 34} width={20} height={68} rx={2} fill="#D6B88D" stroke="#A16207" strokeWidth="1" />
        <line x1={cx - 12} y1={cy - 24} x2={cx + 12} y2={cy - 24} stroke="#F8FAFC" strokeWidth="1.5" />
        <line x1={cx - 12} y1={cy + 24} x2={cx + 12} y2={cy + 24} stroke="#F8FAFC" strokeWidth="1.5" />

        {/* Striker & Non-Striker */}
        <circle cx={cx} cy={cy + 20} r={4.5} fill="#FACC15" stroke="#0F172A" strokeWidth="1.2" />
        <circle cx={cx + 5} cy={cy - 20} r={4} fill="#FDE047" stroke="#0F172A" strokeWidth="1" />

        {/* Shot trajectory */}
        {shotTarget && (
          <line
            x1={cx}
            y1={cy + 20}
            x2={shotTarget.x}
            y2={shotTarget.y}
            stroke={lastShot?.isWicket ? '#EF4444' : lastShot?.isSix ? '#A855F7' : lastShot?.isFour ? '#38BDF8' : '#FACC15'}
            strokeWidth={lastShot?.isFour || lastShot?.isSix ? 3 : 2}
            strokeDasharray={lastShot?.isSix ? '6 3' : undefined}
          />
        )}

        {/* Fielders */}
        {positions.map((f) => {
          const pos = toXY(f.angleDeg, f.distance);
          const isMovable = editable && !f.isWicketkeeper && !f.isBowler;
          const isSelected = selectedId === f.id;
          return (
            <g
              key={f.id}
              onClick={(e) => {
                if (!isMovable) return;
                e.stopPropagation();
                setSelectedId(isSelected ? null : f.id);
              }}
              className={isMovable ? 'cursor-pointer' : ''}
            >
              <circle
                cx={pos.x}
                cy={pos.y}
                r={isSelected ? 9 : 7}
                fill={f.isWicketkeeper ? '#F97316' : f.isBowler ? '#EF4444' : isSelected ? '#FACC15' : '#38BDF8'}
                stroke="#090D16"
                strokeWidth="1.5"
              />
              <text
                x={pos.x}
                y={pos.y + 16}
                textAnchor="middle"
                fontSize="8.5"
                fontWeight="700"
                fill="#E2E8F0"
              >
                {f.label}
              </text>
            </g>
          );
        })}
      </svg>

      <div className="mt-1.5 flex flex-wrap items-center justify-center gap-2 text-[11px]">
        <span className={`px-2 py-0.5 rounded font-medium ${restrictionOk ? 'bg-emerald-500/15 text-emerald-400' : 'bg-rose-500/20 text-rose-400'}`}>
          Outside Circle: {outsideCount}/{maxOutside} {isPowerplay ? '(Powerplay)' : ''}
        </span>
        {editable && (
          <span className="text-slate-400">
            {selectedId ? 'Click anywhere on field to move fielder' : 'Click a blue fielder to reposition'}
          </span>
        )}
      </div>
    </div>
  );
}
