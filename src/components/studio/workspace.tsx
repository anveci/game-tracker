import { useRef, useState, type PointerEvent, type RefObject } from "react";
import type { Art } from "@/lib/art";
import { fill, render, type Box, type Point } from "./paint";

export type Tool = "Brush" | "Pencil" | "Eraser" | "Fill" | "Eyedropper" | "Select" | "Pan";
export type Brush = { color: string; size: number; opacity: number; pressure: boolean };
type Gesture = {
  id: number; start: Point; last: Point; tool: Tool;
  clientX: number; clientY: number; left: number; top: number;
};

export function Workspace({ canvas, layers, art, active, tool, brush, pick, commit, zoom, rotation, selection, select, locked, drawingRef }: {
  canvas: RefObject<HTMLCanvasElement | null>; layers: RefObject<HTMLCanvasElement[]>;
  art: Art; active: number; tool: Tool; brush: Brush; pick: (color: string) => void;
  commit: (png: string) => void; zoom: number; rotation: number; selection: Box | null;
  select: (box: Box | null) => void; locked: boolean; drawingRef: RefObject<boolean>;
}) {
  const gesture = useRef<Gesture | null>(null);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const { width, height } = art;
  const angle = rotation * Math.PI / 180;
  function point(event: globalThis.PointerEvent): Point {
    const bounds = canvas.current!.getBoundingClientRect();
    const dx = event.clientX - bounds.left - bounds.width / 2;
    const dy = event.clientY - bounds.top - bounds.height / 2;
    const scale = width / (rotation % 180 ? bounds.height : bounds.width);
    return {
      x: width / 2 + (dx * Math.cos(angle) + dy * Math.sin(angle)) * scale,
      y: height / 2 + (dy * Math.cos(angle) - dx * Math.sin(angle)) * scale,
      pressure: event.pointerType === "pen" && brush.pressure ? Math.max(.08, event.pressure) : 1,
    };
  }

  function paint(g: Gesture, next: Point) {
    const ctx = layers.current[active].getContext("2d")!;
    const area = selection ?? { x: 0, y: 0, w: width, h: height };
    ctx.save();
    ctx.fillStyle = ctx.strokeStyle = brush.color;
    ctx.globalAlpha = brush.opacity / 100;
    if (g.tool === "Fill") fill(ctx, next, area);
    else {
      ctx.beginPath();
      ctx.rect(area.x, area.y, area.w, area.h);
      ctx.clip();
      if (g.tool === "Eraser") ctx.globalCompositeOperation = "destination-out";
      ctx.lineWidth = Math.max(.5, brush.size * next.pressure * (g.tool === "Pencil" ? .22 : 1));
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(g.last.x, g.last.y);
      ctx.lineTo(next.x, next.y);
      ctx.stroke();
    }
    ctx.restore();
    g.last = next;
  }

  function start(event: PointerEvent<HTMLCanvasElement>) {
    if (locked || gesture.current || (event.button !== 0 && event.button !== 5 && event.button !== 1)) return;
    const at = point(event.nativeEvent);
    const mode = event.button === 1 ? "Pan" : event.button === 5 ? "Eraser" : tool;
    if (mode === "Eyedropper") {
      const rgb = event.currentTarget.getContext("2d")!.getImageData(at.x, at.y, 1, 1).data.slice(0, 3);
      pick("#" + Array.from(rgb, n => n.toString(16).padStart(2, "0")).join(""));
      return;
    }
    if (!art.layers[active].visible && mode !== "Pan" && mode !== "Select") return;
    event.currentTarget.setPointerCapture(event.pointerId);
    drawingRef.current = true;
    const g = gesture.current = { id: event.pointerId, start: at, last: at, tool: mode,
      clientX: event.clientX, clientY: event.clientY, left: offset.x, top: offset.y };
    if (mode === "Select") select(null);
    else if (mode !== "Pan") {
      paint(g, at);
      render(event.currentTarget, layers.current, art);
    }
  }

  function move(event: PointerEvent<HTMLCanvasElement>) {
    const g = gesture.current;
    if (!g || g.id !== event.pointerId || g.tool === "Fill") return;
    if (g.tool === "Pan") {
      setOffset({ x: g.left + event.clientX - g.clientX, y: g.top + event.clientY - g.clientY });
    } else if (g.tool === "Select") {
      const p = point(event.nativeEvent);
      const x = Math.max(0, Math.floor(Math.min(g.start.x, p.x)));
      const y = Math.max(0, Math.floor(Math.min(g.start.y, p.y)));
      const w = Math.min(width, Math.ceil(Math.max(g.start.x, p.x))) - x;
      const h = Math.min(height, Math.ceil(Math.max(g.start.y, p.y))) - y;
      select(w && h ? { x, y, w, h } : null);
    } else {
      const samples = event.nativeEvent.getCoalescedEvents?.();
      for (const sample of samples?.length ? samples : [event.nativeEvent]) paint(g, point(sample));
      render(event.currentTarget, layers.current, art);
    }
  }

  function end(event: PointerEvent<HTMLCanvasElement>) {
    const g = gesture.current;
    if (!g || g.id !== event.pointerId) return;
    gesture.current = null;
    drawingRef.current = false;
    if (g.tool !== "Pan" && g.tool !== "Select") commit(layers.current[active].toDataURL());
  }

  return (
    <div className="relative grid min-h-0 min-w-0 flex-1 place-items-center overflow-hidden bg-muted/70 [container-type:size]">
      <div className="relative shadow-xl" style={{
        width: `min(90cqw, ${90 * width / height}cqh)`, aspectRatio: width / height,
        transform: `translate(${offset.x}px,${offset.y}px) rotate(${rotation}deg) scale(${zoom})`,
        background: "repeating-conic-gradient(#d0d0d0 0 25%, #eee 0 50%) 0 / 24px 24px",
      }}>
        <canvas ref={canvas} width={width} height={height} aria-label="Drawing canvas"
          className="block size-full touch-none select-none" style={{ cursor: tool === "Pan" ? "grab" : "crosshair" }}
          onPointerDown={start} onPointerMove={move} onPointerUp={end} onPointerCancel={end} onLostPointerCapture={end}
          onContextMenu={e => e.preventDefault()} />
        {selection && <div className="pointer-events-none absolute border border-dashed border-black ring-1 ring-white"
          style={{ left: selection.x / width * 100 + "%", top: selection.y / height * 100 + "%",
            width: selection.w / width * 100 + "%", height: selection.h / height * 100 + "%" }} />}
      </div>
      {(offset.x !== 0 || offset.y !== 0) && <button className="absolute right-3 bottom-3 rounded-lg bg-background px-3 py-2 text-xs"
        onClick={() => setOffset({ x: 0, y: 0 })}>Recenter</button>}
      {!art.layers[active].visible && <span className="pointer-events-none absolute top-3 rounded-lg bg-background px-3 py-2 text-xs">Selected layer is hidden</span>}
    </div>
  );
}
