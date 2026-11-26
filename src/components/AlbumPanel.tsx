import { useEffect, useState } from "react";
import { BODIES, N } from "../data/bodies";
import { updateSave, useSave } from "../game/save";
import { BODY_TEXT, UI, fmtKmLocalized } from "../i18n";
import { Drawer } from "./Panels";
import { PostcardArt, PostcardStamp } from "./Postcard";

export function AlbumPanel({ onClose, focusId }: { onClose: () => void; focusId?: string | null }) {
  const unlockedAt = useSave((s) => s.unlockedAt);
  const lang = useSave((s) => s.lang);
  const t = UI[lang];
  const [openId, setOpenId] = useState<string | null>(focusId ?? null);
  const [flipped, setFlipped] = useState(false);
  const unlockedBodies = BODIES.filter((b) => !!unlockedAt[b.id]);
  const count = Math.min(N, unlockedBodies.length);

  useEffect(() => {
    updateSave({ seenCards: count });
  }, [count]);

  useEffect(() => {
    if (focusId) {
      setOpenId(focusId);
      setFlipped(false);
    }
  }, [focusId]);

  const open = BODIES.find((b) => b.id === openId);
  const idxOf = (id: string) => BODIES.findIndex((b) => b.id === id);

  if (open && unlockedAt[open.id]) {
    const bt = BODY_TEXT[open.id][lang];
    const date = new Date(unlockedAt[open.id]).toLocaleDateString(lang === "en" ? "en-US" : "zh-CN", {
      year: "numeric",
      month: "long",
      day: "numeric",
    });
    const shortDate = new Date(unlockedAt[open.id]).toLocaleDateString(lang === "en" ? "en-US" : "zh-CN", {
      month: "2-digit",
      day: "2-digit",
    });
    const i = idxOf(open.id);
    const cum = BODIES.slice(1, i + 1).reduce((a, b) => a + b.legKm, 0);
    const unlockedPos = unlockedBodies.findIndex((b) => b.id === open.id);
    const canCycle = unlockedBodies.length > 1;
    const stepCard = (dir: -1 | 1) => {
      if (!canCycle) return;
      const next = unlockedBodies[(unlockedPos + dir + unlockedBodies.length) % unlockedBodies.length];
      setOpenId(next.id);
      setFlipped(false);
    };

    return (
      <Drawer title={t.postcardTitle} wide onClose={onClose}>
        <div className="mb-3 flex items-center justify-between gap-2">
          <button
            onClick={() => {
              setOpenId(null);
              setFlipped(false);
            }}
            className="text-[12px] text-[#8795a3] transition hover:text-[#cfd8e0]"
          >
            {t.backToAlbum}
          </button>
          {canCycle && (
            <div className="flex items-center gap-1.5 text-[11.5px] tabular-nums text-[#76848f]">
              <button
                onClick={() => stepCard(-1)}
                aria-label={lang === "en" ? "Previous postcard" : "上一张明信片"}
                className="flex h-6 w-6 items-center justify-center rounded-full border border-white/10 text-[#9aa7b4] transition hover:border-white/20 hover:bg-white/5 hover:text-[#dce4ec]"
              >
                ‹
              </button>
              <span className="min-w-[34px] text-center">
                {unlockedPos + 1} / {unlockedBodies.length}
              </span>
              <button
                onClick={() => stepCard(1)}
                aria-label={lang === "en" ? "Next postcard" : "下一张明信片"}
                className="flex h-6 w-6 items-center justify-center rounded-full border border-white/10 text-[#9aa7b4] transition hover:border-white/20 hover:bg-white/5 hover:text-[#dce4ec]"
              >
                ›
              </button>
            </div>
          )}
        </div>

        <div className="flip-wrap">
          <button
            className={`flip ${flipped ? "is-flipped" : ""}`}
            onClick={() => setFlipped((f) => !f)}
            aria-label={flipped ? t.flipToFront : t.flipToBack}
          >
            <div className="flip-face">
              <PostcardArt kind={open.id} />
              <div className="absolute inset-x-0 bottom-0 flex items-end justify-between gap-2 bg-gradient-to-t from-[#05080f]/85 via-[#05080f]/35 to-transparent px-3.5 pb-2.5 pt-10 text-left">
                <span className="shrink-0 text-[14px] font-medium tracking-[0.16em] text-[#eef3f8] drop-shadow-[0_1px_4px_rgba(0,0,0,0.8)]">
                  {bt.name}
                </span>
                <span className="text-right text-[11px] leading-tight text-[#c4d0dc] drop-shadow-[0_1px_4px_rgba(0,0,0,0.85)]">
                  {bt.tagline}
                </span>
              </div>
            </div>

            <div className="flip-face flip-back">
              {/* Vintage airmail parchment layout */}
              <div className="relative flex h-full w-full p-3.5 text-left">
                {/* Subtle archival inner border */}
                <div className="pointer-events-none absolute inset-2 rounded-[6px] border border-[#b59c79]/20" />

                {/* Left column: postcard message & arrival metadata */}
                <div className="flex min-w-0 flex-[1.35] flex-col justify-between pr-3">
                  <div className="flex items-center gap-1.5 text-[9px] tracking-[0.16em] text-[#a08d74]">
                    <span>{t.postcardHeader}</span>
                  </div>

                  <p className="my-auto py-1 text-[12px] leading-[1.65] text-[#e2d7c5]">
                    {bt.blurb}
                  </p>

                  <div className="space-y-0.5 text-[10px] leading-snug tabular-nums text-[#9a8870]">
                    <div>{t.arrivedOn(date)}</div>
                    <div>{t.routeDist(i === 0 ? t.originLabel : fmtKmLocalized(cum, lang))}</div>
                  </div>
                </div>

                {/* Classic vertical postcard divider */}
                <div className="my-1.5 w-px shrink-0 bg-gradient-to-b from-transparent via-[#b59c79]/30 to-transparent" />

                {/* Right column: destination stamp, postmark cancellation & address lines */}
                <div className="relative flex flex-[0.92] flex-col justify-between pl-3">
                  {/* Top-right stamp + overlapping wavy postmark */}
                  <div className="relative flex justify-end">
                    <svg
                      viewBox="0 0 86 42"
                      className="pointer-events-none absolute -left-2 top-3 h-10 w-20 opacity-50"
                      fill="none"
                      stroke="#b89f7c"
                      aria-hidden="true"
                    >
                      <circle cx="20" cy="21" r="15" strokeWidth=".9" />
                      <circle cx="20" cy="21" r="12" strokeWidth=".5" strokeDasharray="1.5 2" />
                      <text
                        x="20"
                        y="20"
                        textAnchor="middle"
                        fontSize="5.2"
                        letterSpacing=".6"
                        fill="#b89f7c"
                        stroke="none"
                        fontFamily="ui-monospace, SFMono-Regular, monospace"
                      >
                        SOL-{String(i).padStart(2, "0")}
                      </text>
                      <text
                        x="20"
                        y="26.5"
                        textAnchor="middle"
                        fontSize="4.8"
                        fill="#b89f7c"
                        stroke="none"
                        fontFamily="ui-monospace, SFMono-Regular, monospace"
                      >
                        {shortDate}
                      </text>
                      <path d="M36 14 Q45 10 54 14 T72 14" strokeWidth=".75" />
                      <path d="M36 20 Q45 16 54 20 T72 20" strokeWidth=".75" />
                      <path d="M36 26 Q45 22 54 26 T72 26" strokeWidth=".75" />
                    </svg>
                    <PostcardStamp kind={open.id} />
                  </div>

                  {/* Classic lined postal destination block */}
                  <div className="space-y-2 pb-0.5">
                    <div className="border-b border-[#b59c79]/25 pb-0.5 text-[11px] font-medium tracking-[0.06em] text-[#dfd1bc]">
                      {bt.station}
                    </div>
                    <div className="border-b border-[#b59c79]/20 pb-0.5 text-[10px] text-[#a7957d]">
                      {bt.name} · {bt.tagline}
                    </div>
                    <div className="border-b border-[#b59c79]/15 pb-0.5 font-mono text-[9px] tracking-[0.14em] text-[#867661]">
                      VIA FREIGHTER · SOL-{String(i).padStart(2, "0")}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </button>
        </div>

        <p className="mt-3 text-center text-[11.5px] text-[#73828f]">{t.flipHint}</p>
      </Drawer>
    );
  }

  return (
    <Drawer title={t.albumTitle} wide onClose={onClose}>
      <p className="mb-3.5 text-[12px] leading-relaxed text-[#7e8d9a]">
        {t.albumDesc(count, N)}
      </p>
      <div className="grid grid-cols-2 gap-3">
        {BODIES.map((b, idx) => {
          const got = !!unlockedAt[b.id];
          const bt = BODY_TEXT[b.id][lang];
          const stopCode = String(idx).padStart(2, "0");
          return (
            <button
              key={b.id}
              disabled={!got}
              onClick={() => {
                setOpenId(b.id);
                setFlipped(false);
              }}
              className="group text-left disabled:cursor-default"
              aria-label={got ? t.viewPostcardAria(bt.name) : t.lockedAria}
            >
              <div
                className={`relative aspect-[8/5] overflow-hidden rounded-lg border transition duration-200 ${
                  got
                    ? "border-white/12 shadow-[0_4px_14px_rgba(0,0,0,0.35)] group-hover:-translate-y-0.5 group-hover:border-[#d8b88a]/45 group-hover:shadow-[0_8px_20px_rgba(0,0,0,0.48)]"
                    : "border-white/[0.06] opacity-85"
                }`}
              >
                <PostcardArt kind={b.id} locked={!got} compact />
              </div>
              <div className="mt-1.5 flex items-baseline justify-between gap-1 px-0.5">
                <span className={`truncate text-[12px] ${got ? "text-[#cfd9e3] group-hover:text-[#ece0cc]" : "text-[#53606d]"}`}>
                  {got ? bt.name : t.lockedLabel}
                </span>
                <span className="shrink-0 font-mono text-[9.5px] tabular-nums tracking-[0.08em] text-[#5c6a77]">
                  {stopCode}
                </span>
              </div>
              {got && (
                <div className="truncate px-0.5 text-[10.5px] text-[#6d7c8a]">
                  {bt.station}
                </div>
              )}
            </button>
          );
        })}
      </div>
    </Drawer>
  );
}
