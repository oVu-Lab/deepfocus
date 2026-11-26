import { useId } from "react";
import type { ConstellationDef, ConstellationProgress } from "../data/constellations";

const STAR_HEX: readonly string[] = ["#bad0ff", "#e8f0ff", "#ffeed4", "#ffc49e"];

interface ConstellationGlyphProps {
  constellation: ConstellationDef;
  progress: ConstellationProgress;
  resonanceTier?: 0 | 1 | 2 | 3;
  size?: "sm" | "lg";
  className?: string;
}

/** Deterministic micro-field stars per constellation so renders stay pure & zero-allocation */
function fieldStarsFor(id: string, count: number, w: number, h: number) {
  let seed = 2166136261;
  for (let i = 0; i < id.length; i++) {
    seed ^= id.charCodeAt(i);
    seed = Math.imul(seed, 16777619);
  }
  const out: { x: number; y: number; r: number; op: number }[] = [];
  for (let i = 0; i < count; i++) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    const fx = (seed & 0xffff) / 0xffff;
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    const fy = (seed & 0xffff) / 0xffff;
    out.push({
      x: 6 + fx * (w - 12),
      y: 6 + fy * (h - 12),
      r: 0.45 + ((seed >>> 16) % 5) * 0.12,
      op: 0.14 + ((seed >>> 20) % 5) * 0.06,
    });
  }
  return out;
}

/**
 * Pure SVG astronomical plate diagram of a constellation's true isotropic star pattern.
 * Features per-constellation nebula wash, micro-starfield, diffraction spikes on lit alpha stars,
 * and a luminous celestial-blueprint rendering for kindling/uncharted plates.
 */
export function ConstellationGlyph({
  constellation,
  progress,
  resonanceTier = 0,
  size = "sm",
  className = "",
}: ConstellationGlyphProps) {
  const uid = useId().replace(/:/g, "");
  const w = size === "lg" ? 280 : 164;
  const h = size === "lg" ? 132 : 84;
  const padX = size === "lg" ? 32 : 20;
  const padY = size === "lg" ? 22 : 15;

  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const s of constellation.stars) {
    if (s.x < minX) minX = s.x;
    if (s.x > maxX) maxX = s.x;
    if (s.y < minY) minY = s.y;
    if (s.y > maxY) maxY = s.y;
  }

  const spanX = Math.max(0.4, maxX - minX);
  const spanY = Math.max(0.4, maxY - minY);
  const scale = Math.min((w - padX * 2) / spanX, (h - padY * 2) / spanY);
  const midX = (minX + maxX) * 0.5;
  const midY = (minY + maxY) * 0.5;

  const pts = constellation.stars.map((s) => ({
    x: w * 0.5 + (s.x - midX) * scale,
    y: h * 0.5 + (s.y - midY) * scale,
    mag: s.mag,
    c: s.c,
    alpha: !!s.alpha,
  }));

  const bgStars = fieldStarsFor(constellation.id, size === "lg" ? 16 : 9, w, h);
  const isLitAll = progress.state === "lit";
  const isKindling = progress.state === "kindling";
  const warmLine = resonanceTier >= 2;
  const litStroke = warmLine ? "rgba(238,208,162,0.68)" : "rgba(198,220,248,0.62)";
  const litGlow = warmLine ? "rgba(232,196,136,0.22)" : "rgba(156,196,242,0.2)";
  const blueprintStroke = isKindling ? "rgba(152,192,232,0.34)" : "rgba(134,162,194,0.24)";
  const rScale = size === "lg" ? 1 : 0.8;
  const nebulaOp = isLitAll ? 0.24 : isKindling ? 0.16 : 0.1;

  return (
    <svg
      viewBox={`0 0 ${w} ${h}`}
      className={className}
      fill="none"
      aria-hidden="true"
    >
      <defs>
        <radialGradient id={`neb-${uid}`} cx="50%" cy="48%" r="64%">
          <stop offset="0%" stopColor={constellation.palette.core} stopOpacity={nebulaOp} />
          <stop offset="52%" stopColor={constellation.palette.mid} stopOpacity={nebulaOp * 0.72} />
          <stop offset="100%" stopColor="#050811" stopOpacity="0" />
        </radialGradient>
      </defs>

      {/* Deep-sky nebula wash */}
      <rect width={w} height={h} fill={`url(#neb-${uid})`} />

      {/* Subtle astronomical plate hairlines */}
      <line x1={w * 0.5} y1={4} x2={w * 0.5} y2={h - 4} stroke="rgba(164,192,226,0.06)" strokeWidth="0.6" />
      <line x1={6} y1={h * 0.5} x2={w - 6} y2={h * 0.5} stroke="rgba(164,192,226,0.06)" strokeWidth="0.6" />

      {/* Background field stars */}
      {bgStars.map((st, idx) => (
        <circle
          key={idx}
          cx={st.x}
          cy={st.y}
          r={st.r}
          fill="#c4d8f2"
          fillOpacity={st.op}
        />
      ))}

      {/* Edges with trimmed star gaps */}
      {constellation.edges.map(([a, b], idx) => {
        const pa = pts[a];
        const pb = pts[b];
        const dx = pb.x - pa.x;
        const dy = pb.y - pa.y;
        const len = Math.hypot(dx, dy);
        if (len < 1) return null;
        const gapA = (3.3 + pa.mag * 2.0) * rScale;
        const gapB = (3.3 + pb.mag * 2.0) * rScale;
        if (len <= gapA + gapB + 1) return null;
        const inv = 1 / len;
        const x1 = pa.x + dx * inv * gapA;
        const y1 = pa.y + dy * inv * gapA;
        const x2 = pb.x - dx * inv * gapB;
        const y2 = pb.y - dy * inv * gapB;
        const isLitEdge = a < progress.litStars && b < progress.litStars;
        return (
          <g key={idx}>
            {isLitEdge && (
              <line
                x1={x1}
                y1={y1}
                x2={x2}
                y2={y2}
                stroke={litGlow}
                strokeWidth={size === "lg" ? 3.2 : 2.4}
                strokeLinecap="round"
              />
            )}
            <line
              x1={x1}
              y1={y1}
              x2={x2}
              y2={y2}
              stroke={isLitEdge ? litStroke : blueprintStroke}
              strokeWidth={isLitEdge ? (size === "lg" ? 1.15 : 0.95) : 0.8}
              strokeDasharray={isLitEdge ? undefined : "2.2 3"}
              strokeLinecap="round"
            />
          </g>
        );
      })}

      {/* Stars */}
      {pts.map((p, idx) => {
        const isLit = idx < progress.litStars;
        const isNextToKindle = isKindling && idx === progress.litStars;
        const r = (1.15 + p.mag * 1.6) * rScale;
        const col = STAR_HEX[p.c];
        const spike = r * (p.alpha ? 3.2 : 2.1);

        return (
          <g key={idx}>
            {isLit ? (
              <>
                <circle
                  cx={p.x}
                  cy={p.y}
                  r={r * 3.1}
                  fill={col}
                  fillOpacity={0.14 + p.mag * 0.11}
                />
                {(p.alpha || p.mag >= 0.88) && (
                  <path
                    d={`M${p.x - spike} ${p.y} L${p.x + spike} ${p.y} M${p.x} ${p.y - spike} L${p.x} ${p.y + spike}`}
                    stroke={col}
                    strokeOpacity={0.5}
                    strokeWidth={0.65}
                    strokeLinecap="round"
                  />
                )}
                <circle cx={p.x} cy={p.y} r={r} fill={col} fillOpacity={0.96} />
                <circle cx={p.x} cy={p.y} r={r * 0.45} fill="#ffffff" fillOpacity={0.88} />
                {p.alpha && size === "lg" && (
                  <circle
                    cx={p.x}
                    cy={p.y}
                    r={r + 4.8}
                    stroke={warmLine ? "rgba(232,208,170,0.48)" : "rgba(186,208,240,0.4)"}
                    strokeWidth={0.75}
                    strokeDasharray="3 4"
                  />
                )}
              </>
            ) : (
              <>
                {isNextToKindle && (
                  <circle
                    cx={p.x}
                    cy={p.y}
                    r={r + 4.2}
                    stroke="rgba(224,192,138,0.6)"
                    strokeWidth={0.85}
                    strokeDasharray="2.5 2.5"
                    className="atlas-beacon"
                  />
                )}
                <circle
                  cx={p.x}
                  cy={p.y}
                  r={r * 1.55}
                  stroke={isKindling ? "rgba(158,196,232,0.4)" : "rgba(142,166,196,0.28)"}
                  strokeWidth={0.7}
                  fill="rgba(12,20,34,0.65)"
                />
                <circle
                  cx={p.x}
                  cy={p.y}
                  r={Math.max(0.85, r * 0.58)}
                  fill={col}
                  fillOpacity={isKindling ? 0.62 : 0.44}
                />
              </>
            )}
          </g>
        );
      })}
    </svg>
  );
}
