import {motionAllowed} from './motion-policy';

type Coordinate = [number, number];

/** Reveal only provider-supplied segments. The actual route remains the camera target. */
export function revealRoute(host: HTMLElement, points: Coordinate[], draw: (points: Coordinate[]) => void) {
  if (points.length < 3 || !host.clientWidth || !host.clientHeight || !motionAllowed(host)) {
    draw(points);
    return () => {};
  }
  const duration = 360;
  const started = performance.now();
  let frame = 0;
  let count = 2;
  let nextPaint = started;
  draw(points.slice(0, count));
  function tick(now: number) {
    if (!motionAllowed(host) || now - started >= duration) {
      draw(points);
      return;
    }
    if (now >= nextPaint) {
      const nextCount = Math.max(2, Math.ceil(points.length * (now - started) / duration));
      if (nextCount !== count) {
        count = nextCount;
        draw(points.slice(0, count));
      }
      nextPaint = now + 32;
    }
    frame = requestAnimationFrame(tick);
  }
  frame = requestAnimationFrame(tick);
  return () => cancelAnimationFrame(frame);
}
