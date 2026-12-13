/**
 * Geometry for paths (rivers, roads, borders): smoothing into curves, tapering rivers, and distance
 * queries. Shared by the SVG overlay, thumbnails and image export. Client-safe.
 */

import type { MapPath } from "./model";

export type Point = [number, number];
/** A cubic Bézier segment: start, two control points, end. */
export type Segment = [Point, Point, Point, Point];

/** A path's points in cell units. */
export function pathPoints(path: MapPath, width: number, height: number): Point[] {
  const points: Point[] = [];
  for (let index = 0; index + 1 < path.points.length; index += 2) {
    points.push([path.points[index] * width, path.points[index + 1] * height]);
  }
  return points;
}

/** Catmull-Rom spline through the points, as Bézier segments. */
export function smoothSegments(points: Point[]): Segment[] {
  const segments: Segment[] = [];
  for (let index = 0; index + 1 < points.length; index++) {
    const p0 = points[index - 1] ?? points[index];
    const p1 = points[index];
    const p2 = points[index + 1];
    const p3 = points[index + 2] ?? p2;
    segments.push([
      p1,
      [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6],
      [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6],
      p2,
    ]);
  }
  return segments;
}

const fmt = (value: number) => (Math.round(value * 100) / 100).toString();

export function segmentsToD(segments: Segment[]): string {
  if (segments.length === 0) return "";
  let d = `M${fmt(segments[0][0][0])} ${fmt(segments[0][0][1])}`;
  for (const [, c1, c2, end] of segments) {
    d += `C${fmt(c1[0])} ${fmt(c1[1])} ${fmt(c2[0])} ${fmt(c2[1])} ${fmt(end[0])} ${fmt(end[1])}`;
  }
  return d;
}

/** An SVG path through the points, smoothed. */
export function smoothPathD(points: Point[]): string {
  if (points.length === 1) return `M${fmt(points[0][0])} ${fmt(points[0][1])}h0`;
  return segmentsToD(smoothSegments(points));
}

/**
 * Splits a river into consecutive pieces, each with its own stroke width, so it can widen from source to
 * mouth. (SVG and canvas strokes have one width per path.)
 */
export function taperedPieces(points: Point[], widths: [number, number], pieces = 6): { segments: Segment[]; width: number }[] {
  const segments = smoothSegments(points);
  if (segments.length === 0) return [];
  const lengths = segments.map(([a, , , b]) => Math.hypot(b[0] - a[0], b[1] - a[1]));
  const total = lengths.reduce((sum, length) => sum + length, 0) || 1;
  const count = Math.max(1, Math.min(pieces, segments.length));
  const result: { segments: Segment[]; width: number }[] = [];
  let travelled = 0;
  let current: Segment[] = [];
  let pieceStart = 0;
  for (let index = 0; index < segments.length; index++) {
    current.push(segments[index]);
    travelled += lengths[index];
    const boundary = ((result.length + 1) / count) * total;
    if (travelled >= boundary - 1e-9 || index === segments.length - 1) {
      const middle = (pieceStart + travelled) / 2 / total;
      result.push({ segments: current, width: widths[0] + (widths[1] - widths[0]) * middle });
      current = [];
      pieceStart = travelled;
    }
  }
  return result;
}

/** Shortest distance from (x, y) to the polyline, in the points' units. */
export function distanceToPolyline(points: Point[], x: number, y: number): number {
  if (points.length === 0) return Infinity;
  if (points.length === 1) return Math.hypot(points[0][0] - x, points[0][1] - y);
  let best = Infinity;
  for (let index = 0; index + 1 < points.length; index++) {
    const [ax, ay] = points[index];
    const [bx, by] = points[index + 1];
    const dx = bx - ax;
    const dy = by - ay;
    const length = dx * dx + dy * dy;
    let t = length > 0 ? ((x - ax) * dx + (y - ay) * dy) / length : 0;
    t = t < 0 ? 0 : t > 1 ? 1 : t;
    best = Math.min(best, Math.hypot(ax + t * dx - x, ay + t * dy - y));
  }
  return best;
}
