"use client";

interface DataPoint {
  label: string;
  value: number;
}

interface BarChartProps {
  data: DataPoint[];
  color?: string;
  height?: number;
  unit?: string;
  gridLines?: number;
}

export function BarChart({
  data,
  color = "#6366f1",
  height = 180,
  unit = "",
  gridLines = 4,
}: BarChartProps) {
  if (data.length === 0) return null;

  const paddingLeft = 48;
  const paddingRight = 12;
  const paddingTop = 12;
  const paddingBottom = 32;

  const vbWidth = 600;
  const vbHeight = height;

  const chartW = vbWidth - paddingLeft - paddingRight;
  const chartH = vbHeight - paddingTop - paddingBottom;

  const maxVal = Math.max(...data.map((d) => d.value), 1);

  const barCount = data.length;
  const barGap = Math.max(2, chartW / barCount * 0.2);
  const barWidth = (chartW - barGap * (barCount + 1)) / barCount;

  function xAt(i: number) {
    return paddingLeft + barGap + i * (barWidth + barGap);
  }
  function barHeight(v: number) {
    return (v / maxVal) * chartH;
  }
  function yAt(v: number) {
    return paddingTop + chartH - barHeight(v);
  }

  const yTicks = Array.from({ length: gridLines + 1 }, (_, i) => {
    const v = (i / gridLines) * maxVal;
    return { y: paddingTop + chartH - (v / maxVal) * chartH, label: unit ? `${Math.round(v)}${unit}` : Math.round(v).toLocaleString() };
  });

  const maxXLabels = 7;
  const xLabelStep = Math.ceil(data.length / maxXLabels);

  return (
    <svg
      viewBox={`0 0 ${vbWidth} ${vbHeight}`}
      role="img"
      aria-label="Bar chart"
      className="w-full overflow-visible"
      style={{ height }}
    >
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

      {/* Bars */}
      {data.map((d, i) => (
        <rect
          key={i}
          x={xAt(i)}
          y={yAt(d.value)}
          width={Math.max(barWidth, 1)}
          height={barHeight(d.value)}
          rx="2"
          fill={color}
          fillOpacity="0.85"
          className="hover:fill-opacity-100 transition-all"
        />
      ))}

      {/* X-axis labels */}
      {data.map((d, i) => {
        if (i % xLabelStep !== 0 && i !== data.length - 1) return null;
        return (
          <text
            key={i}
            x={xAt(i) + barWidth / 2}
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
