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
            <line x1="78" y1="62" x2="212" y2="118" />
            <path d="M 86 78 Q 148 94 212 118" strokeOpacity="0.65" />
            <line x1="178" y1="106" x2="232" y2="96" strokeDasharray="3 4" />
            <line x1="186" y1="110" x2="226" y2="140" strokeDasharray="3 4" />
            <circle cx="212" cy="118" r="3" fill="rgba(232,240,252,0.32)" />
          </g>
        )}
        {id === "aurora_curtain" && (
          <g fill="none" stroke="rgba(202,232,236,0.24)">
            <path
              d="M 64 126 C 110 76, 162 136, 212 84 C 236 62, 252 74, 262 88"
              strokeWidth="2.1"
            />
            <path
              d="M 74 108 C 118 66, 166 118, 214 70 C 234 52, 248 62, 258 72"
              strokeWidth="1.1"
              strokeDasharray="3 4"
            />
            <line x1="118" y1="74" x2="118" y2="108" strokeWidth="0.9" strokeOpacity="0.6" />
            <line x1="168" y1="88" x2="168" y2="122" strokeWidth="0.9" strokeOpacity="0.6" />
            <line x1="216" y1="58" x2="216" y2="90" strokeWidth="0.9" strokeOpacity="0.6" />
          </g>
        )}
        {id === "singularity_lens" && (
          <g fill="none" stroke="rgba(224,206,246,0.25)">
            <circle cx="160" cy="100" r="18" fill="#060910" />
            <ellipse cx="160" cy="100" rx="52" ry="12" transform="rotate(-14 160 100)" />
            <circle cx="160" cy="100" r="34" strokeDasharray="2 5" strokeOpacity="0.65" />
            <line x1="160" y1="40" x2="160" y2="160" strokeDasharray="2 4" />
          </g>
        )}
        {id === "freighter_convoy" && (
          <g fill="rgba(218,224,238,0.22)">
            <line x1="68" y1="102" x2="252" y2="102" stroke="rgba(218,224,238,0.12)" strokeDasharray="3 5" />
            <polygon points="104,74 132,74 138,77 132,80 104,80" />
            <polygon points="146,98 186,98 194,102 186,106 146,106" />
            <polygon points="118,124 146,124 152,127 146,130 118,130" />
          </g>
        )}
        {id === "resonant_pulsar" && (
          <g fill="none" stroke="rgba(186,222,252,0.25)">
            <circle cx="160" cy="100" r="5" fill="rgba(210,234,255,0.28)" />
            <polygon points="160,100 100,42 122,34" opacity="0.55" />
            <polygon points="160,100 220,158 198,166" opacity="0.55" />
            <ellipse cx="160" cy="100" rx="34" ry="14" transform="rotate(42 160 100)" strokeDasharray="3 4" opacity="0.55" />
          </g>
        )}
        {id === "supernova_remnant" && (
          <g fill="none" stroke="rgba(232,196,174,0.26)">
            <circle cx="160" cy="100" r="44" strokeDasharray="6 4 2 4" strokeWidth="1.3" />
            <circle cx="160" cy="100" r="24" strokeDasharray="4 4" strokeOpacity="0.7" />
            <path d="M 116 86 Q 134 62 160 60" strokeWidth="1.2" />
            <path d="M 204 114 Q 186 138 160 140" strokeWidth="1.2" />
            <circle cx="160" cy="100" r="3.2" fill="rgba(238,214,196,0.34)" />
          </g>
        )}
        {id === "eclipse_transit" && (
          <g fill="none" stroke="rgba(240,214,170,0.26)">
            <circle cx="160" cy="100" r="30" strokeWidth="1.3" />
            <circle cx="164" cy="99" r="27" fill="#060910" stroke="rgba(240,214,170,0.18)" />
            <line x1="112" y1="100" x2="126" y2="100" strokeDasharray="2 3" />
            <line x1="194" y1="100" x2="208" y2="100" strokeDasharray="2 3" />
            <circle cx="131" cy="106" r="3.5" fill="rgba(255,232,190,0.36)" />
          </g>
        )}
        {id === "meteor_shower" && (
          <g fill="none" stroke="rgba(196,228,248,0.26)" strokeWidth="1.2">
            <circle cx="106" cy="58" r="4" strokeDasharray="2 2" />
            <line x1="116" y1="64" x2="176" y2="96" />
            <line x1="128" y1="54" x2="218" y2="80" strokeDasharray="4 3" />
            <line x1="98" y1="74" x2="132" y2="144" strokeDasharray="4 3" />
            <line x1="114" y1="76" x2="188" y2="138" />
            <line x1="142" y1="74" x2="238" y2="122" strokeOpacity="0.65" />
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
          <stop offset="0%" stopColor={def.accent} stopOpacity="0.38" />
          <stop offset="55%" stopColor={def.secondary} stopOpacity="0.13" />
          <stop offset="100%" stopColor={def.secondary} stopOpacity="0" />
        </radialGradient>
      </defs>

      <rect width="320" height="200" fill={`url(#${uid}-sky)`} />
      <circle cx="160" cy="98" r="108" fill={`url(#${uid}-glow)`} />

      {/* Crisp background starfield */}
      <g fill="#f3f7ff">
        <circle cx="34" cy="36" r="1.1" opacity="0.7" />
        <circle cx="72" cy="24" r="0.8" opacity="0.5" />
        <circle cx="118" cy="42" r="1.1" opacity="0.6" />
        <circle cx="242" cy="30" r="1.2" opacity="0.78" />
        <circle cx="284" cy="54" r="0.9" opacity="0.55" />
        <circle cx="48" cy="158" r="1.0" opacity="0.52" />
        <circle cx="268" cy="152" r="1.1" opacity="0.7" />
        <circle cx="204" cy="168" r="0.8" opacity="0.46" />
        <circle cx="94" cy="172" r="1.0" opacity="0.56" />
      </g>

      {/* 1. SPLITTING BOLIDE PLATE (dual straight ion + curving dust fan + fragments) */}
      {id === "splitting_bolide" && (
        <g>
          <defs>
            <linearGradient id={`${uid}-ion`} x1="0%" y1="0%" x2="100%" y2="42%">
              <stop offset="0%" stopColor="#72d2eb" stopOpacity="0" />
              <stop offset="60%" stopColor="#72d2eb" stopOpacity="0.48" />
              <stop offset="100%" stopColor="#e8fbff" stopOpacity="0.94" />
            </linearGradient>
            <linearGradient id={`${uid}-dust`} x1="0%" y1="0%" x2="100%" y2="42%">
              <stop offset="0%" stopColor="#f2ae62" stopOpacity="0" />
              <stop offset="52%" stopColor="#f4be7a" stopOpacity="0.52" />
              <stop offset="100%" stopColor="#fff7e2" stopOpacity="0.96" />
            </linearGradient>
            <radialGradient id={`${uid}-coma`} cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor="#fffdf6" stopOpacity="0.96" />
              <stop offset="38%" stopColor="#f9d292" stopOpacity="0.48" />
              <stop offset="100%" stopColor="#79d4e8" stopOpacity="0" />
            </radialGradient>
          </defs>
          {/* Curved warm dust tail fan */}
          <path
            d="M 38 74 Q 134 88 222 117 L 216 125 Q 124 106 30 92 Z"
            fill={`url(#${uid}-dust)`}
            opacity="0.72"
          />
          {/* Straight blue-cyan striated ion tail */}
          <path d="M 36 40 L 224 114 L 219 122 L 32 48 Z" fill={`url(#${uid}-ion)`} opacity="0.76" />
          <line x1="68" y1="54" x2="220" y2="116" stroke="#c8f6ff" strokeWidth="0.9" opacity="0.7" />
          <line x1="88" y1="67" x2="218" y2="119" stroke="#f7cf8e" strokeWidth="1.2" opacity="0.6" />
          {/* Diverging fragment shards with ember wakes */}
          <line x1="176" y1="99" x2="256" y2="95" stroke="#f7cf8e" strokeWidth="1.9" strokeLinecap="round" opacity="0.88" />
          <line x1="184" y1="103" x2="264" y2="122" stroke="#90def0" strokeWidth="1.5" strokeLinecap="round" opacity="0.82" />
          <line x1="168" y1="96" x2="238" y2="146" stroke="#f4b56a" strokeWidth="1.35" strokeLinecap="round" opacity="0.74" />
          <line x1="194" y1="106" x2="248" y2="75" stroke="#fff2d2" strokeWidth="1.15" strokeLinecap="round" opacity="0.76" />
          {/* Double coma + 4-point diffraction star */}
          <circle cx="222" cy="118" r="22" fill={`url(#${uid}-coma)`} />
          <circle cx="222" cy="118" r="5" fill="#fffdf6" />
          <path
            d="M 222 97 L 223.8 116.2 L 243 118 L 223.8 119.8 L 222 139 L 220.2 119.8 L 201 118 L 220.2 116.2 Z"
            fill="#fffdf6"
            opacity="0.9"
          />
          <circle cx="256" cy="95" r="2.2" fill="#fff6df" />
          <circle cx="264" cy="122" r="2" fill="#d8f8ff" />
          <circle cx="238" cy="146" r="1.7" fill="#f7cf8e" />
          <circle cx="144" cy="96" r="1.2" fill="#ffe6ba" opacity="0.7" />
          <circle cx="118" cy="84" r="1.0" fill="#a8ecfa" opacity="0.65" />
        </g>
      )}

      {/* 2. SOLAR-WIND AURORA CURTAIN PLATE (multi-fold ribbons + vertical field rays) */}
      {id === "aurora_curtain" && (
        <g>
          <defs>
            <linearGradient id={`${uid}-a1`} x1="0%" y1="100%" x2="0%" y2="0%">
              <stop offset="0%" stopColor="#6ee7c8" stopOpacity="0.85" />
              <stop offset="44%" stopColor="#58b2ec" stopOpacity="0.44" />
              <stop offset="78%" stopColor="#a78bf2" stopOpacity="0.22" />
              <stop offset="100%" stopColor="#c58bf2" stopOpacity="0" />
            </linearGradient>
            <linearGradient id={`${uid}-a2`} x1="0%" y1="100%" x2="0%" y2="0%">
              <stop offset="0%" stopColor="#7cf0cf" stopOpacity="0.6" />
              <stop offset="52%" stopColor="#7c9ef8" stopOpacity="0.34" />
              <stop offset="100%" stopColor="#d89cf8" stopOpacity="0" />
            </linearGradient>
            <linearGradient id={`${uid}-ray`} x1="0%" y1="100%" x2="0%" y2="0%">
              <stop offset="0%" stopColor="#c2fff0" stopOpacity="0.52" />
              <stop offset="100%" stopColor="#c2fff0" stopOpacity="0" />
            </linearGradient>
          </defs>
          {/* Rear translucent ribbon */}
          <path
            d="M 24 144 C 84 100, 134 148, 198 102 C 242 70, 276 88, 302 100 L 302 36 C 266 30, 232 18, 194 42 C 134 82, 86 38, 24 80 Z"
            fill={`url(#${uid}-a2)`}
          />
          {/* Vertical magnetic curtain striations */}
          <g stroke={`url(#${uid}-ray)`} strokeWidth="2.4" opacity="0.45">
            <line x1="62" y1="138" x2="66" y2="74" />
            <line x1="102" y1="126" x2="106" y2="62" />
            <line x1="146" y1="140" x2="148" y2="76" />
            <line x1="186" y1="126" x2="188" y2="58" />
            <line x1="226" y1="104" x2="228" y2="44" />
            <line x1="266" y1="100" x2="268" y2="48" />
          </g>
          {/* Foreground luminous curtain fold */}
          <path
            d="M 18 158 C 76 112, 140 162, 206 118 C 248 90, 278 104, 304 114 L 304 58 C 268 50, 236 42, 198 68 C 142 104, 84 62, 18 106 Z"
            fill={`url(#${uid}-a1)`}
          />
          {/* Silky luminous lower curtain spines */}
          <path
            d="M 20 156 C 78 110, 140 160, 206 116 C 248 88, 278 102, 302 112"
            fill="none"
            stroke="#dcfff6"
            strokeWidth="2.1"
            opacity="0.88"
          />
          <path
            d="M 32 140 C 90 98, 136 144, 200 100 C 242 72, 272 88, 296 98"
            fill="none"
            stroke="#9ee2ff"
            strokeWidth="1.2"
            opacity="0.66"
          />
        </g>
      )}

      {/* 3. ROGUE SINGULARITY PLATE (Doppler-beamed disk + chromatic Einstein arcs) */}
      {id === "singularity_lens" && (
        <g transform="translate(160, 100) rotate(-14)">
          <defs>
            <linearGradient id={`${uid}-jet`} x1="0%" y1="100%" x2="0%" y2="0%">
              <stop offset="0%" stopColor="#fff6e6" stopOpacity="0.88" />
              <stop offset="38%" stopColor="#a8d8ff" stopOpacity="0.44" />
              <stop offset="100%" stopColor="#9b88f2" stopOpacity="0" />
            </linearGradient>
            <linearGradient id={`${uid}-disk`} x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor="#9b88f2" stopOpacity="0.18" />
              <stop offset="22%" stopColor="#ffdfa8" stopOpacity="1" />
              <stop offset="44%" stopColor="#fff8e8" stopOpacity="0.96" />
              <stop offset="72%" stopColor="#e89c54" stopOpacity="0.72" />
              <stop offset="100%" stopColor="#8f78e8" stopOpacity="0.14" />
            </linearGradient>
          </defs>
          {/* Twin polar jets */}
          <polygon points="-1.8,-18 1.8,-18 10,-84 -10,-84" fill={`url(#${uid}-jet)`} />
          <polygon points="-1.8,18 1.8,18 10,84 -10,84" fill={`url(#${uid}-jet)`} />
          {/* Chromatic gravitational lensing arcs */}
          <circle cx="0" cy="0" r="46" fill="none" stroke="rgba(164,210,255,0.3)" strokeWidth="1" />
          <circle cx="0" cy="0" r="50" fill="none" stroke="rgba(244,186,120,0.22)" strokeWidth="0.9" />
          <circle cx="0" cy="0" r="66" fill="none" stroke="rgba(220,186,255,0.2)" strokeWidth="0.9" strokeDasharray="4 6" />
          {/* Lensed upper & lower arches */}
          <path d="M -34 0 A 34 32 0 0 1 34 0" fill="none" stroke="#f6c78c" strokeWidth="4.6" opacity="0.7" />
          <path d="M -29 0 A 29 27 0 0 0 29 0" fill="none" stroke="#c09ef8" strokeWidth="3.2" opacity="0.46" />
          {/* Obsidian event horizon & razor photon ring */}
          <circle cx="0" cy="0" r="24" fill="#03050b" stroke="#fff2d8" strokeWidth="1.5" />
          <circle cx="-2" cy="0" r="25.5" fill="none" stroke="#ffdfa8" strokeWidth="0.8" opacity="0.6" />
          {/* Front Doppler-asymmetric equatorial accretion plasma */}
          <ellipse cx="0" cy="1" rx="78" ry="13.5" fill="none" stroke={`url(#${uid}-disk)`} strokeWidth="6.8" />
          <ellipse cx="-4" cy="1" rx="60" ry="8.5" fill="none" stroke="#fff8e8" strokeWidth="1.8" opacity="0.88" />
        </g>
      )}

      {/* 4. DEEP-SPACE FREIGHTER CONVOY PLATE (armored hull panels + dorsal glint + ion plumes) */}
      {id === "freighter_convoy" && (
        <g>
          <defs>
            <linearGradient id={`${uid}-wake`} x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor="#74d4be" stopOpacity="0" />
              <stop offset="65%" stopColor="#92d6e8" stopOpacity="0.34" />
              <stop offset="100%" stopColor="#ffe4b5" stopOpacity="0.86" />
            </linearGradient>
          </defs>
          {/* Transit lane chart line */}
          <line x1="22" y1="100" x2="298" y2="100" stroke="rgba(235,193,132,0.12)" strokeDasharray="3 6" />
          {/* Upper rear escort */}
          <g transform="translate(32, 54)">
            <rect x="0" y="9" width="76" height="2.4" fill={`url(#${uid}-wake)`} />
            <path d="M 76 6 L 116 6 L 128 10 L 116 14 L 76 14 Z" fill="#233146" stroke="#dfc6a0" strokeWidth="0.9" />
            <line x1="80" y1="7.2" x2="116" y2="7.2" stroke="rgba(255,244,218,0.45)" strokeWidth="0.8" />
            <rect x="88" y="3" width="12" height="3.2" rx="0.8" fill="#32445e" />
            <circle cx="94" cy="10" r="1.2" fill="#ffe2a8" />
            <circle cx="102" cy="10" r="1.2" fill="#ffe2a8" />
            <circle cx="76" cy="10" r="2.2" fill="#74d4be" />
          </g>
          {/* Lead deep-space cargo cruiser */}
          <g transform="translate(64, 88)">
            <rect x="0" y="10.8" width="98" height="3.6" fill={`url(#${uid}-wake)`} />
            <path d="M 98 7 L 154 7 L 173 12.5 L 154 18 L 98 18 Z" fill="#27364c" stroke="#f0d3a6" strokeWidth="1.1" />
            {/* Dorsal spine highlight & armored bulkhead seams */}
            <line x1="102" y1="8.3" x2="154" y2="8.3" stroke="rgba(255,246,224,0.52)" strokeWidth="0.9" />
            <line x1="118" y1="7.5" x2="118" y2="17.5" stroke="rgba(16,24,38,0.6)" strokeWidth="0.8" />
            <line x1="138" y1="7.5" x2="138" y2="17.5" stroke="rgba(16,24,38,0.6)" strokeWidth="0.8" />
            <rect x="112" y="3.2" width="16" height="4" rx="1" fill="#3b506e" />
            <rect x="134" y="4" width="12" height="3.2" rx="0.8" fill="#31425b" />
            <rect x="110" y="11.2" width="3.5" height="2" rx="0.5" fill="#ffe4ad" />
            <rect x="119" y="11.2" width="3.5" height="2" rx="0.5" fill="#ffe4ad" />
            <rect x="128" y="11.2" width="3.5" height="2" rx="0.5" fill="#ffe4ad" />
            <rect x="137" y="11.2" width="3.5" height="2" rx="0.5" fill="#ffe4ad" />
            <rect x="146" y="11.2" width="3.8" height="2" rx="0.5" fill="#fff4d6" />
            {/* Warm brass salute lamp */}
            <circle cx="150" cy="5.2" r="10" fill="#ffe3a2" opacity="0.28" />
            <circle cx="150" cy="5.2" r="2.4" fill="#fff8e0" />
            <circle cx="98" cy="12.5" r="2.8" fill="#f6c478" />
          </g>
          {/* Lower rear escort */}
          <g transform="translate(48, 128)">
            <rect x="0" y="8" width="66" height="2.2" fill={`url(#${uid}-wake)`} />
            <path d="M 66 5.5 L 102 5.5 L 113 9 L 102 12.5 L 66 12.5 Z" fill="#1e2a3d" stroke="#d4bc98" strokeWidth="0.85" />
            <line x1="70" y1="6.7" x2="102" y2="6.7" stroke="rgba(255,244,218,0.4)" strokeWidth="0.7" />
            <circle cx="80" cy="9" r="1.1" fill="#ffe2a8" />
            <circle cx="88" cy="9" r="1.1" fill="#ffe2a8" />
            <circle cx="66" cy="9" r="2" fill="#f6c478" />
          </g>
        </g>
      )}

      {/* 5. RESONANT PULSAR PLATE (magnetosphere loops + feathered jets + diffraction core) */}
      {id === "resonant_pulsar" && (
        <g transform="translate(160, 100)">
          <defs>
            <linearGradient id={`${uid}-beam`} x1="0%" y1="100%" x2="0%" y2="0%">
              <stop offset="0%" stopColor="#ffffff" stopOpacity="0.92" />
              <stop offset="38%" stopColor="#7fd1ff" stopOpacity="0.48" />
              <stop offset="100%" stopColor="#5c8be8" stopOpacity="0" />
            </linearGradient>
          </defs>
          {/* Concentric harmonic radio pulse rings */}
          <circle cx="0" cy="0" r="34" fill="none" stroke="rgba(164,226,255,0.46)" strokeWidth="1.2" />
          <circle cx="0" cy="0" r="56" fill="none" stroke="rgba(127,209,255,0.28)" strokeWidth="1" />
          <circle cx="0" cy="0" r="78" fill="none" stroke="rgba(92,139,232,0.18)" strokeWidth="0.9" strokeDasharray="5 7" />
          {/* Curved dipole magnetosphere field loops */}
          <g transform="rotate(-32)" fill="none" stroke="rgba(148,214,255,0.34)" strokeWidth="1">
            <ellipse cx="-20" cy="0" rx="20" ry="30" />
            <ellipse cx="20" cy="0" rx="20" ry="30" />
          </g>
          {/* Tilted twin lighthouse fan beams */}
          <g transform="rotate(-32)">
            <polygon points="-2,0 2,0 24,-92 -24,-92" fill={`url(#${uid}-beam)`} />
            <polygon points="-2,0 2,0 24,92 -24,92" fill={`url(#${uid}-beam)`} />
            <line x1="0" y1="-84" x2="0" y2="84" stroke="#e6f7ff" strokeWidth="1.4" opacity="0.82" />
          </g>
          {/* Crystalline neutron star core */}
          <circle cx="0" cy="0" r="18" fill="#7fd1ff" opacity="0.3" />
          <circle cx="0" cy="0" r="6" fill="#ffffff" />
          <path
            d="M 0 -19 L 2 -2 L 19 0 L 2 2 L 0 19 L -2 2 L -19 0 L -2 -2 Z"
            fill="#ffffff"
            opacity="0.92"
          />
        </g>
      )}

      {/* 6. SUPERNOVA REMNANT PLATE (expanding filament shells + teal nebula core + pulsar ember) */}
      {id === "supernova_remnant" && (
        <g transform="translate(160, 100)">
          <defs>
            <radialGradient id={`${uid}-sn-core`} cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor="#e8f9ff" stopOpacity="0.9" />
              <stop offset="28%" stopColor="#72d2de" stopOpacity="0.52" />
              <stop offset="68%" stopColor="#d97b6c" stopOpacity="0.24" />
              <stop offset="100%" stopColor="#d97b6c" stopOpacity="0" />
            </radialGradient>
            <radialGradient id={`${uid}-sn-shell`} cx="50%" cy="50%" r="50%">
              <stop offset="62%" stopColor="#f3a67a" stopOpacity="0" />
              <stop offset="82%" stopColor="#f09b78" stopOpacity="0.46" />
              <stop offset="93%" stopColor="#80d4e2" stopOpacity="0.28" />
              <stop offset="100%" stopColor="#80d4e2" stopOpacity="0" />
            </radialGradient>
          </defs>
          {/* Soft expanding shockwave cloud */}
          <circle cx="0" cy="0" r="76" fill={`url(#${uid}-sn-shell)`} />
          <circle cx="0" cy="0" r="52" fill={`url(#${uid}-sn-core)`} />
          {/* Filamentary shockwave arcs (warm terracotta + ionized cyan) */}
          <path
            d="M -62 -16 C -48 -56, 4 -68, 46 -46"
            fill="none"
            stroke="#f5ad82"
            strokeWidth="2.4"
            strokeLinecap="round"
            opacity="0.78"
          />
          <path
            d="M 62 18 C 46 58, -8 68, -48 44"
            fill="none"
            stroke="#e88776"
            strokeWidth="2.2"
            strokeLinecap="round"
            opacity="0.72"
          />
          <path
            d="M -52 26 C -58 -10, -34 -46, 8 -54"
            fill="none"
            stroke="#7fd8e4"
            strokeWidth="1.5"
            strokeLinecap="round"
            opacity="0.68"
          />
          <path
            d="M 54 -22 C 62 14, 34 48, -10 54"
            fill="none"
            stroke="#9ae6ef"
            strokeWidth="1.4"
            strokeLinecap="round"
            opacity="0.64"
          />
          {/* Inner web wisps */}
          <path
            d="M -32 -18 Q -6 -34 26 -14 Q 38 14 14 30 Q -18 34 -32 -18 Z"
            fill="none"
            stroke="#c6f5ff"
            strokeWidth="1.1"
            opacity="0.45"
          />
          {/* Ejecta ember knots */}
          <circle cx="-42" cy="-34" r="1.7" fill="#ffd9bc" opacity="0.86" />
          <circle cx="48" cy="-26" r="1.4" fill="#b4f2fa" opacity="0.82" />
          <circle cx="38" cy="40" r="1.8" fill="#f7b58c" opacity="0.84" />
          <circle cx="-36" cy="36" r="1.3" fill="#9ee6ef" opacity="0.78" />
          {/* Central newborn pulsar ember */}
          <circle cx="0" cy="0" r="5" fill="#fffdf6" />
          <path
            d="M 0 -17 L 1.8 -1.8 L 17 0 L 1.8 1.8 L 0 17 L -1.8 1.8 L -17 0 L -1.8 -1.8 Z"
            fill="#fff9ec"
            opacity="0.9"
          />
        </g>
      )}

      {/* 7. EXOPLANET ECLIPSE PLATE (radial pearlescent corona + obsidian occultation + diamond ring) */}
      {id === "eclipse_transit" && (
        <g transform="translate(160, 100)">
          <defs>
            <radialGradient id={`${uid}-cor`} cx="50%" cy="50%" r="50%">
              <stop offset="42%" stopColor="#fff3d4" stopOpacity="0.72" />
              <stop offset="64%" stopColor="#f2c47d" stopOpacity="0.28" />
              <stop offset="100%" stopColor="#8caad8" stopOpacity="0" />
            </radialGradient>
            <linearGradient id={`${uid}-cray`} x1="0%" y1="50%" x2="100%" y2="50%">
              <stop offset="0%" stopColor="#e8f0ff" stopOpacity="0" />
              <stop offset="50%" stopColor="#fff4dc" stopOpacity="0.42" />
              <stop offset="100%" stopColor="#e8f0ff" stopOpacity="0" />
            </linearGradient>
          </defs>
          {/* Equatorial coronal streamers */}
          <ellipse cx="0" cy="0" rx="112" ry="18" transform="rotate(-12)" fill={`url(#${uid}-cray)`} opacity="0.7" />
          <ellipse cx="0" cy="0" rx="86" ry="12" transform="rotate(24)" fill={`url(#${uid}-cray)`} opacity="0.45" />
          {/* Inner pearlescent-gold corona halo */}
          <circle cx="0" cy="0" r="68" fill={`url(#${uid}-cor)`} />
          {/* Grazing chromosphere rim */}
          <circle cx="0" cy="0" r="35" fill="none" stroke="#ffdfa8" strokeWidth="2.4" opacity="0.9" />
          {/* Obsidian exoplanet silhouette */}
          <circle cx="3" cy="-1.5" r="33.5" fill="#050811" stroke="rgba(255,224,174,0.28)" strokeWidth="0.9" />
          {/* Intense diamond-ring bead at lower-left grazing limb */}
          <g transform="translate(-31, 12)">
            <circle cx="0" cy="0" r="15" fill="#ffe0a3" opacity="0.42" />
            <circle cx="0" cy="0" r="4.6" fill="#fffef8" />
            <path
              d="M 0 -22 L 1.8 -1.8 L 22 0 L 1.8 1.8 L 0 22 L -1.8 1.8 L -22 0 L -1.8 -1.8 Z"
              fill="#fffef8"
              opacity="0.95"
            />
            <line x1="-14" y1="-14" x2="14" y2="14" stroke="#d8ecff" strokeWidth="1" opacity="0.65" />
          </g>
        </g>
      )}

      {/* 8. RADIANT METEOR SHOWER PLATE (perspective radiant fan + cool/warm tapered streaks) */}
      {id === "meteor_shower" && (
        <g>
          <defs>
            <radialGradient id={`${uid}-rad`} cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor="#d8f2ff" stopOpacity="0.52" />
              <stop offset="45%" stopColor="#88c2f4" stopOpacity="0.16" />
              <stop offset="100%" stopColor="#88c2f4" stopOpacity="0" />
            </radialGradient>
            <linearGradient id={`${uid}-mcool`} x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#84d2fa" stopOpacity="0" />
              <stop offset="68%" stopColor="#9ee0ff" stopOpacity="0.64" />
              <stop offset="100%" stopColor="#ffffff" stopOpacity="0.98" />
            </linearGradient>
            <linearGradient id={`${uid}-mwarm`} x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#f2c480" stopOpacity="0" />
              <stop offset="68%" stopColor="#f8d89e" stopOpacity="0.64" />
              <stop offset="100%" stopColor="#fffdf4" stopOpacity="0.98" />
            </linearGradient>
          </defs>
          {/* Radiant glow in upper-left sky */}
          <circle cx="88" cy="48" r="44" fill={`url(#${uid}-rad)`} />
          <circle cx="88" cy="48" r="2.2" fill="#e8f7ff" opacity="0.72" />
          {/* Perspective-fanned multi-wave streaks */}
          <g strokeLinecap="round">
            <line x1="118" y1="54" x2="254" y2="86" stroke={`url(#${uid}-mcool)`} strokeWidth="2.4" />
            <circle cx="254" cy="86" r="2.8" fill="#ffffff" />

            <line x1="108" y1="66" x2="218" y2="132" stroke={`url(#${uid}-mwarm)`} strokeWidth="2.6" />
            <circle cx="218" cy="132" r="3.1" fill="#fffdf2" />

            <line x1="138" y1="42" x2="282" y2="62" stroke={`url(#${uid}-mcool)`} strokeWidth="1.6" opacity="0.82" />
            <circle cx="282" cy="62" r="1.9" fill="#e8f9ff" />

            <line x1="94" y1="74" x2="152" y2="162" stroke={`url(#${uid}-mcool)`} strokeWidth="1.9" opacity="0.88" />
            <circle cx="152" cy="162" r="2.2" fill="#f0fbff" />

            <line x1="154" y1="78" x2="274" y2="138" stroke={`url(#${uid}-mwarm)`} strokeWidth="1.8" opacity="0.85" />
            <circle cx="274" cy="138" r="2.1" fill="#fff6de" />

            <line x1="74" y1="72" x2="88" y2="146" stroke={`url(#${uid}-mcool)`} strokeWidth="1.4" opacity="0.68" />
            <line x1="168" y1="108" x2="242" y2="164" stroke={`url(#${uid}-mcool)`} strokeWidth="1.5" opacity="0.72" />
            <line x1="186" y1="62" x2="262" y2="82" stroke={`url(#${uid}-mwarm)`} strokeWidth="1.3" opacity="0.64" />
            <line x1="112" y1="92" x2="176" y2="144" stroke={`url(#${uid}-mwarm)`} strokeWidth="1.3" opacity="0.66" />
          </g>
          {/* Delicate ionized sparks along leading wish streak */}
          <circle cx="192" cy="116" r="1.2" fill="#ffe8be" opacity="0.76" />
          <circle cx="232" cy="80" r="1.1" fill="#c8f2ff" opacity="0.74" />
          <circle cx="136" cy="138" r="1.0" fill="#d8f4ff" opacity="0.68" />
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
