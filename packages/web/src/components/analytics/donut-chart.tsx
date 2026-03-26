"use client";

interface Segment {
  label: string;
  value: number;
  color: string;
}

interface DonutChartProps {
  segments: Segment[];
  size?: number;
  thickness?: number;
}

export function DonutChart({ segments, size = 160, thickness = 32 }: DonutChartProps) {
  const total = segments.reduce((s, d) => s + d.value, 0) || 1;
  const cx = size / 2;
  const cy = size / 2;
  const r = (size - thickness) / 2;
  const circumference = 2 * Math.PI * r;

  // Build arc segments using stroke-dasharray
  let cumulativePercent = 0;
  const arcs = segments.map((seg) => {
    const percent = seg.value / total;
    const dashLength = percent * circumference;
    const offset = -cumulativePercent * circumference - circumference * 0.25; // start at 12 o'clock
    cumulativePercent += percent;
    return { ...seg, dashLength, offset };
  });

  return (
    <div className="flex items-center gap-6">
      <svg
        width={size}
        height={size}
        viewBox={`0 0 ${size} ${size}`}
        role="img"
        aria-label="Donut chart"
        className="shrink-0"
      >
        {/* Background ring */}
        <circle
          cx={cx}
          cy={cy}
          r={r}
          fill="none"
          stroke="currentColor"
          strokeOpacity="0.08"
          strokeWidth={thickness}
        />
        {/* Segments */}
        {arcs.map((arc, i) => (
          <circle
            key={i}
            cx={cx}
            cy={cy}
            r={r}
            fill="none"
            stroke={arc.color}
            strokeWidth={thickness}
            strokeDasharray={`${arc.dashLength} ${circumference - arc.dashLength}`}
            strokeDashoffset={arc.offset}
            strokeLinecap="butt"
          />
        ))}
        {/* Centre total */}
        <text
          x={cx}
          y={cy - 6}
          textAnchor="middle"
          fontSize="18"
          fontWeight="700"
          fill="currentColor"
        >
          {total.toLocaleString()}
        </text>
        <text
          x={cx}
          y={cy + 14}
          textAnchor="middle"
          fontSize="10"
          fill="currentColor"
          opacity="0.5"
        >
          total
        </text>
      </svg>

      {/* Legend */}
      <ul className="space-y-2" role="list" aria-label="Chart legend">
        {segments.map((seg) => {
          const pct = ((seg.value / total) * 100).toFixed(1);
          return (
            <li key={seg.label} className="flex items-center gap-2 text-sm">
              <span
                className="h-2.5 w-2.5 shrink-0 rounded-full"
                style={{ backgroundColor: seg.color }}
                aria-hidden="true"
              />
              <span className="text-foreground font-medium">{seg.label}</span>
              <span className="text-muted-foreground ml-auto pl-4 tabular-nums">
                {seg.value.toLocaleString()} ({pct}%)
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
