"use client";
import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from "react";
import type { OpenSheetMusicDisplay as OSMD } from "opensheetmusicdisplay";

export type ScoreHandle = { seek: (q: number) => void; hideCursor: () => void };

type Props = {
  xml: string | null;
  /** index of the part to show, or -1 for all parts */
  visiblePart: number;
};

export const Score = forwardRef<ScoreHandle, Props>(function Score({ xml, visiblePart }, ref) {
  const host = useRef<HTMLDivElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const osmd = useRef<OSMD | null>(null);
  const steps = useRef<number[]>([]);
  const cur = useRef(0);
  const loadedXml = useRef<string | null>(null);
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");

  useEffect(() => {
    let cancelled = false;
    (async () => {
      if (!xml || !host.current) return;
      setStatus("loading");
      try {
        const { OpenSheetMusicDisplay } = await import("opensheetmusicdisplay");
        if (!osmd.current) {
          osmd.current = new OpenSheetMusicDisplay(host.current, {
            autoResize: true,
            backend: "svg",
            drawTitle: false,
            drawSubtitle: false,
            drawComposer: false,
            drawLyricist: false,
            drawCredits: false,
            drawPartNames: true,
            drawPartAbbreviations: true,
            drawMeasureNumbers: true,
            defaultColorMusic: "#13213f",
            followCursor: false,
            cursorsOptions: [{ type: 0, color: "#d4a94f", alpha: 0.45, follow: false }],
          });
        }
        const o = osmd.current;
        if (loadedXml.current !== xml) {
          await o.load(xml);
          loadedXml.current = xml;
        }
        if (cancelled) return;
        o.Sheet.Instruments.forEach((ins, i) => {
          ins.Visible = visiblePart < 0 || i === visiblePart;
        });
        o.zoom = window.innerWidth < 700 ? 0.72 : 0.95;
        o.render();
        // collect cursor timestamps (in quarter notes)
        const c = o.cursor;
        c.reset();
        const ts: number[] = [];
        let guard = 0;
        while (!c.iterator.EndReached && guard++ < 5000) {
          ts.push(c.iterator.currentTimeStamp.RealValue * 4);
          c.next();
        }
        steps.current = ts;
        c.reset();
        c.hide();
        cur.current = 0;
        setStatus("ready");
      } catch (e) {
        console.error(e);
        if (!cancelled) setStatus("error");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [xml, visiblePart]);

  useImperativeHandle(ref, () => ({
    seek(q: number) {
      const o = osmd.current;
      if (!o || status !== "ready") return;
      const s = steps.current;
      let target = 0;
      for (let i = 0; i < s.length; i++) {
        if (s[i] <= q + 1e-6) target = i;
        else break;
      }
      const c = o.cursor;
      if (c.hidden) c.show();
      if (target < cur.current) {
        c.reset();
        cur.current = 0;
      }
      let moved = false;
      while (cur.current < target) {
        c.next();
        cur.current++;
        moved = true;
      }
      if (moved || target === 0) {
        const el = c.cursorElement as HTMLElement | undefined;
        const b = box.current;
        if (el && b) {
          const er = el.getBoundingClientRect();
          const br = b.getBoundingClientRect();
          if (er.top < br.top + 10 || er.bottom > br.bottom - 10) {
            b.scrollTo({ top: b.scrollTop + (er.top - br.top) - 40, behavior: "smooth" });
          }
        }
      }
    },
    hideCursor() {
      osmd.current?.cursor?.hide();
    },
  }));

  return (
    <div className="score-box" ref={box}>
      {status === "loading" && <p className="score-status">Engraving the score…</p>}
      {status === "error" && <p className="score-status">The score couldn’t be drawn in this browser.</p>}
      <div ref={host} className="score-host" />
    </div>
  );
});
