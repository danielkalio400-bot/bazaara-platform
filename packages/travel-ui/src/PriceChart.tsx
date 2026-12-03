"use client";
import { priceText } from "./model.mjs";
type Point = { label: string; value: number | null; currency: string };
export default function PriceChart({
  points,
  label,
}: {
  points: Point[];
  label: string;
}) {
  const valid = points.filter(
      (p) => Number.isSafeInteger(p.value) && p.value! > 0,
    ),
    currency = valid[0]?.currency;
  if (valid.length < 2 || valid.some((p) => p.currency !== currency))
    return null;
  const values = valid.map((p) => p.value!),
    low = Math.min(...values),
    high = Math.max(...values),
    spread = Math.max(high - low, 1);
  const x = (i: number) => 45 + (i * 610) / Math.max(points.length - 1, 1),
    y = (v: number) => 160 - ((v - low) * 115) / spread;
  const runs: Point[][] = [];
  let run: Point[] = [];
  for (const p of points) {
    if (p.value == null) {
      if (run.length) runs.push(run);
      run = [];
    } else run.push(p);
  }
  if (run.length) runs.push(run);
  return (
    <figure className="trv-chart">
      <figcaption>
        {label}
        <span>
          {priceText(low, currency)} – {priceText(high, currency)}
        </span>
      </figcaption>
      <svg
        viewBox="0 0 700 200"
        role="img"
        aria-label={
          label +
          ". " +
          valid
            .map((p) => p.label + ": " + priceText(p.value!, p.currency))
            .join("; ")
        }
      >
        <path
          d="M40 25V165H670"
          fill="none"
          stroke="currentColor"
          opacity=".2"
        />
        {runs.map((r, i) => (
          <polyline
            key={i}
            fill="none"
            stroke="#3062e8"
            strokeWidth="3"
            points={r
              .map((p) => x(points.indexOf(p)) + "," + y(p.value!))
              .join(" ")}
          />
        ))}
        {points.map((p, i) => (
          <g key={i}>
            {p.value != null && (
              <circle cx={x(i)} cy={y(p.value)} r="5" fill="#3062e8">
                <title>{p.label + ": " + priceText(p.value, p.currency)}</title>
              </circle>
            )}
            {(points.length < 10 || i === 0 || i === points.length - 1) && (
              <text
                x={x(i)}
                y="190"
                textAnchor="middle"
                fill="currentColor"
                fontSize="12"
              >
                {p.label}
              </text>
            )}
          </g>
        ))}
      </svg>
    </figure>
  );
}
