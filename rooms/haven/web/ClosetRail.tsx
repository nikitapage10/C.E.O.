import { useEffect, useMemo, useRef, useState } from "react";
import { useRoomShown } from "@ceo/engine/web/roomReady.ts";
import { swatch, type ClosetItem } from "./closet.ts";
import { Index, Title, calm, showRun } from "./closetParts.tsx";
import { ClosetScene, type Hooks } from "./closetScene.ts";

/**
 * The hanging rail inside the desktop shop (#1348; Nikita, 2026-12-23: flicking through clothes "as if it's like hanging
 * on stuff", on the main version too). The phone's own stage, holding whatever the shop is showing. Drag it, run the
 * mouse along it, swipe sideways or use the arrows; clicking the piece in front opens its page. An up-and-down wheel
 * still scrolls the page. It starts when it's first scrolled to and rests whenever it's out of sight.
 */
export function ClosetRail({
  items,
  srcOf,
  line,
  onOpen,
  hidden,
}: {
  items: ClosetItem[];
  srcOf: (i: ClosetItem) => string;
  line: (i: ClosetItem) => string;
  onOpen: (id: string) => void;
  hidden: boolean;
}) {
  const room = useRoomShown();
  const root = useRef<HTMLElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const bead = useRef<HTMLSpanElement>(null);
  const scene = useRef<ClosetScene | null>(null);
  const hooks = useRef<Hooks | null>(null);
  const [gl, setGl] = useState<"wait" | "on" | "off">("wait");
  const [near, setNear] = useState(false);
  const [met, setMet] = useState(false);
  const [front, setFront] = useState({ id: "", i: 0 });
  const here = items.find((i) => i.id === front.id) ?? items[0];
  const at = Math.max(0, here ? items.indexOf(here) : 0);

  useEffect(() => {
    const io = new IntersectionObserver(([e]) => {
      setNear(!!e?.isIntersecting);
      if (e?.isIntersecting) setMet(true);
    });
    io.observe(root.current!);
    return () => io.disconnect();
  }, []);
  useEffect(() => {
    hooks.current = {
      onFocus: (id, i) => setFront({ id, i }),
      onSwipe: () => {},
      onTap: onOpen,
      onRun: (speed, to) =>
        root.current && showRun(root.current, bead.current, speed, to),
      onReady: () => setGl("on"),
    };
  });
  useEffect(() => {
    if (!met || !canvas.current) return;
    try {
      scene.current = new ClosetScene(
        canvas.current,
        {
          onFocus: (...a) => hooks.current?.onFocus(...a),
          onTap: (...a) => hooks.current?.onTap(...a),
          onSwipe: (...a) => hooks.current?.onSwipe(...a),
          onRun: (...a) => hooks.current?.onRun(...a),
          onReady: () => hooks.current?.onReady(),
        },
        calm(),
        true,
      );
    } catch {
      setGl("off");
      return;
    }
    return () => {
      scene.current?.dispose();
      scene.current = null;
    };
  }, [met]);
  const pieces = useMemo(
    () => items.map((i) => ({ id: i.id, src: srcOf(i), category: i.category })),
    [items, srcOf],
  );
  useEffect(() => {
    scene.current?.setPieces(pieces);
    scene.current?.setOrder(
      pieces.map((p) => p.id),
      front.id,
    );
    // `front` only says where to stay when the rail changes; following it here would re-hang on every flick.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pieces, met]);
  useEffect(
    () => scene.current?.setShown(room && near && !hidden),
    [room, near, hidden, met],
  );

  return (
    <section
      className="cl-rail"
      ref={root}
      hidden={hidden || gl === "off"}
      data-gl={gl}
      aria-label="The rail"
    >
      <canvas
        ref={canvas}
        className="cl-stage"
        role="img"
        aria-label="These clothes on a rail. Drag, or use the arrow keys."
      />
      <div className="cl-under">
        {here && <Title id={here.id} text={here.name} />}
        {here && <p className="cl-line">{line(here)}</p>}
        <Index
          colors={items.map((i) => swatch(i.colors[0] ?? "grey"))}
          at={at}
          mark={bead}
          onPick={(i) => scene.current?.focus(i)}
        />
      </div>
    </section>
  );
}
