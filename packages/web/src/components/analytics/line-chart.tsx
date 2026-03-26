"use client";

interface DataPoint {
  label: string;
  value: number;
}

interface LineChartProps {
  data: DataPoint[];
  /** Colour of the line and fill gradient */
  color?: string;
  /** Whether to fill the area under the line */
  area?: boolean;
  /** Height of the SVG canvas in px */
  height?: number;
  /** Unit suffix shown in the tooltip, e.g. "ms" */
  unit?: string;
  /** Number of Y-axis grid lines */
  gridLines?: number;
}

export function LineChart({
  data,
  color = "#6366f1",
  area = true,
  height = 180,
  unit = "",
  gridLines = 4,
}: LineChartProps) {
  if (data.length === 0) return null;

  const paddingLeft = 48;
  const paddingRight = 12;
  const paddingTop = 12;
  const paddingBottom = 32;

  // Use a stable viewBox width so the chart is always responsive
  const vbWidth = 600;
  const vbHeight = height;

  const chartW = vbWidth - paddingLeft - paddingRight;
  const chartH = vbHeight - paddingTop - paddingBottom;

  const minVal = Math.min(...data.map((d) => d.value));
  const maxVal = Math.max(...data.map((d) => d.value));
  const range = maxVal - minVal || 1;

  const xStep = chartW / Math.max(data.length - 1, 1);

  function xAt(i: number) {
    return paddingLeft + i * xStep;
  }
  function yAt(v: number) {
    return paddingTop + chartH - ((v - minVal) / range) * chartH;
  }

  // Build the polyline points
  const points = data.map((d, i) => `${xAt(i)},${yAt(d.value)}`).join(" ");

  // Area path: go down to baseline and back
  const firstX = xAt(0);
  const lastX = xAt(data.length - 1);
  const baselineY = paddingTop + chartH;
  const areaPath = `M${firstX},${baselineY} L${points
    .split(" ")
    .map((p) => `L${p}`)
    .join(" ")} L${lastX},${baselineY} Z`;

  // Y-axis labels
  const yTicks = Array.from({ length: gridLines + 1 }, (_, i) => {
    const fraction = i / gridLines;
    const v = minVal + fraction * range;
    return { y: yAt(v), label: unit ? `${Math.round(v)}${unit}` : Math.round(v).toLocaleString() };
  });

  // X-axis labels — show only every Nth label to prevent crowding
  const maxXLabels = 7;
  const xLabelStep = Math.ceil(data.length / maxXLabels);

  const gradientId = `lg-${color.replace("#", "")}`;

  return (
    <svg
      viewBox={`0 0 ${vbWidth} ${vbHeight}`}
      role="img"
      aria-label="Line chart"
      className="w-full overflow-visible"
      style={{ height }}
    >
      <defs>
        <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={color} stopOpacity="0.25" />
          <stop offset="100%" stopColor={color} stopOpacity="0.02" />
        </linearGradient>
      </defs>

      {/* Grid lines */}
      {yTicks.map((tick) => (
        <g key={tick.y}>
          <line
            x1={paddingLeft}
            y1={tick.y}
            x2={vbWidth - paddingRight}
            y2={tick.y}
            stroke="currentColor"
            strokeOpacity="0.08"
            strokeWidth="1"
          />
          <text
            x={paddingLeft - 6}
            y={tick.y + 4}
            textAnchor="end"
            fontSize="10"
            fill="currentColor"
            opacity="0.45"
          >
            {tick.label}
          </text>
        </g>
      ))}

      {/* Area fill */}
      {area && (
        <path d={areaPath} fill={`url(#${gradientId})`} />
      )}

      {/* Line */}
      <polyline
        points={points}
        fill="none"
        stroke={color}
        strokeWidth="2"
        strokeLinejoin="round"
        strokeLinecap="round"
      />

      {/* Data dots */}
      {data.map((d, i) => (
        <circle
          key={i}
          cx={xAt(i)}
          cy={yAt(d.value)}
          r="3"
          fill={color}
          className="opacity-0 hover:opacity-100 transition-opacity"
        />
      ))}

      {/* X-axis labels */}
      {data.map((d, i) => {
        if (i % xLabelStep !== 0 && i !== data.length - 1) return null;
        return (
          <text
            key={i}
            x={xAt(i)}
            y={vbHeight - 6}
            textAnchor="middle"
            fontSize="10"
            fill="currentColor"
            opacity="0.45"
          >
            {d.label}
          </text>
        );
      })}
    </svg>
  );
}
