import { useId, useState } from "react";
import {
  getCapturedPhenomenaCount,
  getDiscoveredPhenomenaCount,
  getPhenomenon,
  PHENOMENA,
  type PhenomenonId,
  type PhenomenonRecord,
} from "../data/phenomena";
import { tr, type Lang } from "../i18n";

function PhenomenonArt({
  id,
  locked,
  compact = false,
}: {
  id: PhenomenonId;
  locked: boolean;
  compact?: boolean;
}) {
  const uid = useId().replace(/:/g, "");
  const def = getPhenomenon(id);

  if (locked) {
    return (
      <svg
        viewBox="0 0 320 200"
        className={`phenom-art${compact ? " compact" : ""} locked`}
        aria-hidden="true"
      >
        <defs>
          <radialGradient id={`${uid}-bg`} cx="50%" cy="48%" r="65%">
            <stop offset="0%" stopColor="#162134" />
            <stop offset="100%" stopColor="#090e18" />
          </radialGradient>
        </defs>
        <rect width="320" height="200" fill={`url(#${uid}-bg)`} />
        {/* Faint astronomical observatory chart coordinates */}
        <circle cx="160" cy="100" r="56" fill="none" stroke="rgba(196,214,238,0.12)" strokeDasharray="3 5" />
        <circle cx="160" cy="100" r="28" fill="none" stroke="rgba(196,214,238,0.14)" />
        <line x1="88" y1="100" x2="232" y2="100" stroke="rgba(196,214,238,0.1)" />
        <line x1="160" y1="36" x2="160" y2="164" stroke="rgba(196,214,238,0.1)" />
        {/* Subtle phenomenon silhouette cue */}
        {id === "splitting_bolide" && (
          <g stroke="rgba(220,232,248,0.24)" strokeWidth="1.2" fill="none">
            <line x1="86" y1="68" x2="206" y2="122" />
            <line x1="176" y1="108" x2="226" y2="98" strokeDasharray="3 4" />
            <line x1="184" y1="112" x2="222" y2="140" strokeDasharray="3 4" />
          </g>
        )}
        {id === "aurora_curtain" && (
          <path
            d="M 66 122 C 110 72, 162 134, 212 82 C 234 62, 250 74, 260 88"
            fill="none"
            stroke="rgba(202,232,236,0.22)"
            strokeWidth="2.2"
          />
        )}
        {id === "singularity_lens" && (
          <g fill="none" stroke="rgba(224,206,246,0.24)">
            <circle cx="160" cy="100" r="18" fill="#060910" />
            <ellipse cx="160" cy="100" rx="48" ry="11" transform="rotate(-14 160 100)" />
            <line x1="160" y1="42" x2="160" y2="158" strokeDasharray="2 4" />
          </g>
        )}
        {id === "freighter_convoy" && (
          <g fill="rgba(218,224,238,0.2)">
            <polygon points="104,76 132,76 138,79 132,82 104,82" />
            <polygon points="146,98 184,98 192,102 184,106 146,106" />
            <polygon points="118,122 146,122 152,125 146,128 118,128" />
          </g>
        )}
        {id === "resonant_pulsar" && (
          <g fill="none" stroke="rgba(186,222,252,0.24)">
            <circle cx="160" cy="100" r="5" fill="rgba(210,234,255,0.26)" />
            <polygon points="160,100 102,44 122,36" opacity="0.5" />
            <polygon points="160,100 218,156 198,164" opacity="0.5" />
          </g>
        )}
        <text
          x="160"
          y="182"
          textAnchor="middle"
          fill="rgba(186,204,228,0.34)"
          fontSize="9"
          letterSpacing="2.4"
          fontFamily="var(--mono)"
        >
          {def.code} · UNCHARTED
        </text>
      </svg>
    );
  }

  return (
    <svg
      viewBox="0 0 320 200"
      className={`phenom-art${compact ? " compact" : ""}`}
      aria-hidden="true"
    >
      <defs>
        <radialGradient id={`${uid}-sky`} cx="50%" cy="46%" r="74%">
          <stop offset="0%" stopColor="#162238" />
          <stop offset="60%" stopColor="#0d1424" />
          <stop offset="100%" stopColor="#070b14" />
        </radialGradient>
        <radialGradient id={`${uid}-glow`} cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor={def.accent} stopOpacity="0.42" />
          <stop offset="55%" stopColor={def.secondary} stopOpacity="0.14" />
          <stop offset="100%" stopColor={def.secondary} stopOpacity="0" />
        </radialGradient>
      </defs>

      <rect width="320" height="200" fill={`url(#${uid}-sky)`} />
      <circle cx="160" cy="98" r="108" fill={`url(#${uid}-glow)`} />

      {/* Crisp background starfield */}
      <g fill="#f3f7ff">
        <circle cx="34" cy="36" r="1.1" opacity="0.7" />
        <circle cx="72" cy="24" r="0.8" opacity="0.5" />
        <circle cx="118" cy="42" r="1.2" opacity="0.65" />
        <circle cx="242" cy="30" r="1.3" opacity="0.8" />
        <circle cx="284" cy="54" r="0.9" opacity="0.55" />
        <circle cx="48" cy="158" r="1.0" opacity="0.52" />
        <circle cx="268" cy="152" r="1.2" opacity="0.72" />
        <circle cx="204" cy="168" r="0.8" opacity="0.46" />
        <circle cx="94" cy="172" r="1.1" opacity="0.58" />
      </g>

      {/* 1. SPLITTING BOLIDE PLATE */}
      {id === "splitting_bolide" && (
        <g>
          <defs>
            <linearGradient id={`${uid}-ion`} x1="0%" y1="0%" x2="100%" y2="42%">
              <stop offset="0%" stopColor="#79d4e8" stopOpacity="0" />
              <stop offset="65%" stopColor="#79d4e8" stopOpacity="0.42" />
              <stop offset="100%" stopColor="#fff8e8" stopOpacity="0.92" />
            </linearGradient>
            <linearGradient id={`${uid}-tail`} x1="0%" y1="0%" x2="100%" y2="42%">
              <stop offset="0%" stopColor="#f4b56a" stopOpacity="0" />
              <stop offset="58%" stopColor="#f4b56a" stopOpacity="0.65" />
              <stop offset="100%" stopColor="#fffdf6" stopOpacity="1" />
            </linearGradient>
          </defs>
          {/* Pale cyan ion wake */}
          <path d="M 38 42 L 222 114 L 214 126 L 34 52 Z" fill={`url(#${uid}-ion)`} opacity="0.55" />
          {/* Main fiery comet streak */}
          <path d="M 52 50 L 226 116 L 221 122 L 49 54 Z" fill={`url(#${uid}-tail)`} />
          {/* Four diverging splinter shards */}
          <line x1="176" y1="99" x2="254" y2="96" stroke="#f7cf8e" strokeWidth="1.9" strokeLinecap="round" opacity="0.88" />
          <line x1="184" y1="103" x2="262" y2="122" stroke="#90def0" strokeWidth="1.6" strokeLinecap="round" opacity="0.82" />
          <line x1="168" y1="96" x2="236" y2="146" stroke="#f4b56a" strokeWidth="1.4" strokeLinecap="round" opacity="0.72" />
          <line x1="194" y1="106" x2="246" y2="76" stroke="#fff2d2" strokeWidth="1.2" strokeLinecap="round" opacity="0.76" />
          {/* Radiant split-core star */}
          <circle cx="222" cy="118" r="14" fill="#f7c87e" opacity="0.28" />
          <circle cx="222" cy="118" r="5" fill="#fffdf6" />
          <path d="M 222 100 L 224 116 L 240 118 L 224 120 L 222 136 L 220 120 L 204 118 L 220 116 Z" fill="#fffdf6" opacity="0.92" />
          <circle cx="254" cy="96" r="2.2" fill="#fff6df" />
          <circle cx="262" cy="122" r="2" fill="#d8f8ff" />
          <circle cx="236" cy="146" r="1.7" fill="#f7cf8e" />
        </g>
      )}

      {/* 2. SOLAR-WIND AURORA CURTAIN PLATE */}
      {id === "aurora_curtain" && (
        <g>
          <defs>
            <linearGradient id={`${uid}-a1`} x1="0%" y1="100%" x2="0%" y2="0%">
              <stop offset="0%" stopColor="#6ee7c8" stopOpacity="0.82" />
              <stop offset="48%" stopColor="#6aa8f8" stopOpacity="0.46" />
              <stop offset="100%" stopColor="#c58bf2" stopOpacity="0" />
            </linearGradient>
            <linearGradient id={`${uid}-a2`} x1="0%" y1="100%" x2="0%" y2="0%">
              <stop offset="0%" stopColor="#82f2d2" stopOpacity="0.62" />
              <stop offset="56%" stopColor="#8a9ef8" stopOpacity="0.34" />
              <stop offset="100%" stopColor="#d8a2f8" stopOpacity="0" />
            </linearGradient>
          </defs>
          <path
            d="M 24 146 C 84 102, 134 152, 198 106 C 242 74, 276 92, 302 104 L 302 42 C 266 36, 232 22, 194 46 C 134 86, 86 42, 24 84 Z"
            fill={`url(#${uid}-a2)`}
          />
          <path
            d="M 18 158 C 76 112, 140 162, 206 118 C 248 90, 278 104, 304 114 L 304 58 C 268 50, 236 42, 198 68 C 142 104, 84 62, 18 106 Z"
            fill={`url(#${uid}-a1)`}
          />
          {/* Silky luminous lower curtain spine */}
          <path
            d="M 20 156 C 78 110, 140 160, 206 116 C 248 88, 278 102, 302 112"
            fill="none"
            stroke="#d8fff4"
            strokeWidth="2.1"
            opacity="0.85"
          />
          <path
            d="M 32 140 C 90 98, 136 144, 200 100 C 242 72, 272 88, 296 98"
            fill="none"
            stroke="#9ee2ff"
            strokeWidth="1.2"
            opacity="0.65"
          />
        </g>
      )}

      {/* 3. ROGUE SINGULARITY PLATE */}
      {id === "singularity_lens" && (
        <g transform="translate(160, 100) rotate(-14)">
          <defs>
            <linearGradient id={`${uid}-jet`} x1="0%" y1="100%" x2="0%" y2="0%">
              <stop offset="0%" stopColor="#fff6e6" stopOpacity="0.88" />
              <stop offset="40%" stopColor="#a8d8ff" stopOpacity="0.46" />
              <stop offset="100%" stopColor="#9b88f2" stopOpacity="0" />
            </linearGradient>
            <linearGradient id={`${uid}-disk`} x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor="#9b88f2" stopOpacity="0.2" />
              <stop offset="28%" stopColor="#f3b169" stopOpacity="0.92" />
              <stop offset="50%" stopColor="#fff7e2" stopOpacity="1" />
              <stop offset="72%" stopColor="#f3b169" stopOpacity="0.85" />
              <stop offset="100%" stopColor="#9b88f2" stopOpacity="0.2" />
            </linearGradient>
          </defs>
          {/* Twin polar jets */}
          <polygon points="-2,-18 2,-18 11,-84 -11,-84" fill={`url(#${uid}-jet)`} />
          <polygon points="-2,18 2,18 11,84 -11,84" fill={`url(#${uid}-jet)`} />
          {/* Expanding Einstein shock rings */}
          <circle cx="0" cy="0" r="46" fill="none" stroke="rgba(220,186,255,0.34)" strokeWidth="1" />
          <circle cx="0" cy="0" r="64" fill="none" stroke="rgba(243,177,105,0.22)" strokeWidth="0.9" strokeDasharray="4 6" />
          {/* Lensed upper & lower arches */}
          <path d="M -34 0 A 34 32 0 0 1 34 0" fill="none" stroke="#f5c68a" strokeWidth="4.5" opacity="0.65" />
          <path d="M -29 0 A 29 27 0 0 0 29 0" fill="none" stroke="#c09ef8" strokeWidth="3.2" opacity="0.45" />
          {/* Obsidian event horizon */}
          <circle cx="0" cy="0" r="24" fill="#03050b" stroke="#fff1d6" strokeWidth="1.6" />
          {/* Front equatorial accretion plasma */}
          <ellipse cx="0" cy="1" rx="76" ry="13" fill="none" stroke={`url(#${uid}-disk)`} strokeWidth="6.5" />
          <ellipse cx="0" cy="1" rx="60" ry="8.5" fill="none" stroke="#fff7e6" strokeWidth="1.8" opacity="0.85" />
        </g>
      )}

      {/* 4. DEEP-SPACE FREIGHTER CONVOY PLATE */}
      {id === "freighter_convoy" && (
        <g>
          <defs>
            <linearGradient id={`${uid}-wake`} x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor="#74d4be" stopOpacity="0" />
              <stop offset="65%" stopColor="#92d6e8" stopOpacity="0.34" />
              <stop offset="100%" stopColor="#ffe4b5" stopOpacity="0.84" />
            </linearGradient>
          </defs>
          {/* Subtle flight lane coordinates */}
          <line x1="22" y1="100" x2="298" y2="100" stroke="rgba(235,193,132,0.12)" strokeDasharray="3 6" />
          {/* Upper rear ship */}
          <g transform="translate(32, 54)">
            <rect x="0" y="9" width="76" height="2.4" fill={`url(#${uid}-wake)`} />
            <path d="M 76 6 L 116 6 L 128 10 L 116 14 L 76 14 Z" fill="#233146" stroke="#dfc6a0" strokeWidth="0.9" />
            <rect x="88" y="3" width="12" height="3.2" rx="0.8" fill="#32445e" />
            <circle cx="94" cy="10" r="1.2" fill="#ffe2a8" />
            <circle cx="102" cy="10" r="1.2" fill="#ffe2a8" />
            <circle cx="76" cy="10" r="2.2" fill="#74d4be" />
          </g>
          {/* Lead freighter */}
          <g transform="translate(64, 88)">
            <rect x="0" y="11" width="98" height="3.6" fill={`url(#${uid}-wake)`} />
            <path d="M 98 7 L 154 7 L 172 12.5 L 154 18 L 98 18 Z" fill="#27364c" stroke="#f0d3a6" strokeWidth="1.1" />
            <rect x="112" y="3.2" width="16" height="4" rx="1" fill="#3b506e" />
            <rect x="134" y="4" width="12" height="3.2" rx="0.8" fill="#31425b" />
            <rect x="110" y="11.2" width="3.5" height="2" rx="0.5" fill="#ffe4ad" />
            <rect x="119" y="11.2" width="3.5" height="2" rx="0.5" fill="#ffe4ad" />
            <rect x="128" y="11.2" width="3.5" height="2" rx="0.5" fill="#ffe4ad" />
            <rect x="137" y="11.2" width="3.5" height="2" rx="0.5" fill="#ffe4ad" />
            <rect x="146" y="11.2" width="3.8" height="2" rx="0.5" fill="#fff4d6" />
            {/* Warm brass salute lamp */}
            <circle cx="150" cy="5.2" r="9" fill="#ffe3a2" opacity="0.28" />
            <circle cx="150" cy="5.2" r="2.4" fill="#fff8e0" />
            <circle cx="98" cy="12.5" r="2.6" fill="#f6c478" />
          </g>
          {/* Lower rear ship */}
          <g transform="translate(48, 128)">
            <rect x="0" y="8" width="66" height="2.2" fill={`url(#${uid}-wake)`} />
            <path d="M 66 5.5 L 102 5.5 L 113 9 L 102 12.5 L 66 12.5 Z" fill="#1e2a3d" stroke="#d4bc98" strokeWidth="0.85" />
            <circle cx="80" cy="9" r="1.1" fill="#ffe2a8" />
            <circle cx="88" cy="9" r="1.1" fill="#ffe2a8" />
            <circle cx="66" cy="9" r="2" fill="#f6c478" />
          </g>
        </g>
      )}

      {/* 5. RESONANT PULSAR PLATE */}
      {id === "resonant_pulsar" && (
        <g transform="translate(160, 100)">
          <defs>
            <linearGradient id={`${uid}-beam`} x1="0%" y1="100%" x2="0%" y2="0%">
              <stop offset="0%" stopColor="#ffffff" stopOpacity="0.92" />
              <stop offset="38%" stopColor="#7fd1ff" stopOpacity="0.52" />
              <stop offset="100%" stopColor="#5c8be8" stopOpacity="0" />
            </linearGradient>
          </defs>
          {/* Concentric harmonic radio pulse rings */}
          <circle cx="0" cy="0" r="34" fill="none" stroke="rgba(164,226,255,0.48)" strokeWidth="1.2" />
          <circle cx="0" cy="0" r="56" fill="none" stroke="rgba(127,209,255,0.3)" strokeWidth="1" />
          <circle cx="0" cy="0" r="78" fill="none" stroke="rgba(92,139,232,0.18)" strokeWidth="0.9" strokeDasharray="5 7" />
          {/* Tilted twin lighthouse fan beams */}
          <g transform="rotate(-32)">
            <polygon points="-2,0 2,0 24,-92 -24,-92" fill={`url(#${uid}-beam)`} />
            <polygon points="-2,0 2,0 24,92 -24,92" fill={`url(#${uid}-beam)`} />
            <line x1="0" y1="-84" x2="0" y2="84" stroke="#e6f7ff" strokeWidth="1.4" opacity="0.82" />
          </g>
          {/* Crystalline neutron star core */}
          <circle cx="0" cy="0" r="16" fill="#7fd1ff" opacity="0.32" />
          <circle cx="0" cy="0" r="6.5" fill="#ffffff" />
          <path d="M 0 -17 L 2.2 -2.2 L 17 0 L 2.2 2.2 L 0 17 L -2.2 2.2 L -17 0 L -2.2 -2.2 Z" fill="#ffffff" opacity="0.92" />
        </g>
      )}

      {/* Subtle brass observatory corner ticks */}
      <g stroke="rgba(240,218,184,0.3)" strokeWidth="1" fill="none">
        <path d="M 10 20 L 10 10 L 20 10" />
        <path d="M 300 10 L 310 10 L 310 20" />
        <path d="M 10 180 L 10 190 L 20 190" />
        <path d="M 300 190 L 310 190 L 310 180" />
      </g>
    </svg>
  );
}

interface GalleryProps {
  lang: Lang;
  phenomena: Partial<Record<PhenomenonId, PhenomenonRecord>>;
  cosmicDew: number;
  activeAuraId: PhenomenonId | null;
}

export function PhenomenonGallery({ lang, phenomena, cosmicDew, activeAuraId }: GalleryProps) {
  const t = tr(lang);
  const [selectedId, setSelectedId] = useState<PhenomenonId | null>(null);

  const discoveredCount = getDiscoveredPhenomenaCount(phenomena);
  const capturedCount = getCapturedPhenomenaCount(phenomena);

  const fmtDate = (ts: number) =>
    new Date(ts).toLocaleDateString(lang === "zh" ? "zh-CN" : "en-US", {
      year: "numeric",
      month: "short",
      day: "numeric",
    });

  if (selectedId) {
    const def = getPhenomenon(selectedId);
    const rec = phenomena[selectedId];
    const discovered = !!rec && (rec.sighted > 0 || rec.captured > 0);
    const captured = !!rec && rec.captured > 0;
    const text = def.text[lang];
    const isAuraActive = activeAuraId === selectedId;

    return (
      <div className="phenom-detail">
        <button type="button" className="btn ghost" onClick={() => setSelectedId(null)}>
          {t.back}
        </button>

        <article className={`phenom-plate${captured ? " is-captured" : ""}`}>
          <div className="phenom-plate-frame">
            <PhenomenonArt id={selectedId} locked={!discovered} />
            <span className="phenom-code">{def.code}</span>
            {captured ? (
              <span className="phenom-seal is-gold">{t.phenomCapturedSeal}</span>
            ) : discovered ? (
              <span className="phenom-seal is-silver">{t.phenomSightedSeal}</span>
            ) : null}
          </div>

          <div className="phenom-plate-body">
            <div className="phenom-plate-head">
              <div>
                <h3 className="phenom-plate-title">
                  {discovered ? text.name : t.phenomUndiscovered}
                </h3>
                <div className="phenom-plate-sub">
                  {discovered ? text.classLabel : `${def.code} · ${t.phenomUnchartedClass}`}
                </div>
              </div>
              <div className="phenom-spectrum" aria-label={t.phenomSpectrum}>
                {def.palette.map((hex, i) => (
                  <span
                    key={i}
                    className="phenom-swatch"
                    style={{ backgroundColor: discovered ? hex : "rgba(180,198,224,0.22)" }}
                  />
                ))}
              </div>
            </div>

            <p className="phenom-plate-note">{discovered ? text.note : text.hint}</p>

            <div className="phenom-plate-meta">
              {discovered && rec ? (
                <>
                  <span>
                    {t.phenomSightedCount(rec.sighted)} · {t.phenomCapturedCount(rec.captured)}
                  </span>
                  <span>
                    {t.phenomFirstObserved}: {fmtDate(rec.firstSeenAt)}
                  </span>
                </>
              ) : (
                <span>{t.phenomCaptureTip}</span>
              )}
            </div>

            <div className="phenom-plate-perk">
              <span
                className="phenom-perk-dot"
                style={{ backgroundColor: def.accent }}
                aria-hidden="true"
              />
              <span>
                {t.phenomAuraReward}: {text.auraLabel}
                {isAuraActive ? ` · ${t.phenomAuraActiveNow}` : ""}
              </span>
            </div>
          </div>
        </article>
      </div>
    );
  }

  return (
    <div className="phenom-gallery">
      <div className="phenom-summary">
        <span>
          {t.phenomSummary(discoveredCount, PHENOMENA.length, capturedCount, cosmicDew)}
        </span>
      </div>
      <p className="phenom-lead">{t.phenomGalleryLead}</p>

      <div className="phenom-grid">
        {PHENOMENA.map((def) => {
          const rec = phenomena[def.id];
          const discovered = !!rec && (rec.sighted > 0 || rec.captured > 0);
          const captured = !!rec && rec.captured > 0;
          const text = def.text[lang];
          const isAuraActive = activeAuraId === def.id;

          return (
            <button
              key={def.id}
              type="button"
              className={`phenom-card${discovered ? "" : " is-locked"}${
                captured ? " is-captured" : ""
              }`}
              onClick={() => setSelectedId(def.id)}
            >
              <div className="phenom-card-art">
                <PhenomenonArt id={def.id} locked={!discovered} compact />
                {captured ? (
                  <span className="phenom-seal is-gold">{t.phenomCapturedSeal}</span>
                ) : discovered ? (
                  <span className="phenom-seal is-silver">{t.phenomSightedSeal}</span>
                ) : null}
              </div>
              <div className="phenom-card-foot">
                <div className="phenom-card-name">
                  {discovered ? text.name : t.phenomUndiscovered}
                </div>
                <div className="phenom-card-meta">
                  {discovered && rec
                    ? `${def.code} · ${
                        captured
                          ? t.phenomCapturedCount(rec.captured)
                          : t.phenomSightedCount(rec.sighted)
                      }${isAuraActive ? ` · ${t.phenomAuraActiveNow}` : ""}`
                    : `${def.code} · ${t.phenomAwaitSpotting}`}
                </div>
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
}
