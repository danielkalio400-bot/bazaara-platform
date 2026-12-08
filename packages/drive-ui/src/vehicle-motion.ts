import { meters, type Point } from './model';

export type VehicleFix = Point & { recordedAt?: string };
type Pose = VehicleFix & { heading: number };

const MAX_GAP_MS = 15_000;
const MAX_GLIDE_METERS = 100;
const RADIANS_PER_DEGREE = Math.PI / 180;

function bearing(from: Point, to: Point) {
  const start = from.latitude * RADIANS_PER_DEGREE;
  const end = to.latitude * RADIANS_PER_DEGREE;
  const delta = (to.longitude - from.longitude) * RADIANS_PER_DEGREE;
  return Math.atan2(
    Math.sin(delta) * Math.cos(end),
    Math.cos(start) * Math.sin(end) - Math.sin(start) * Math.cos(end) * Math.cos(delta),
  ) / RADIANS_PER_DEGREE;
}

export function createVehicleMotion(render: (pose: Pose) => void, reducedMotion: () => boolean) {
  let previous: VehicleFix | undefined;
  let visible: Pose | undefined;
  let frame: number | undefined;

  function draw(pose: Pose) {
    visible = pose;
    render(pose);
  }

  function stop() {
    if (frame !== undefined) cancelAnimationFrame(frame);
    frame = undefined;
  }

  function update(fix: VehicleFix) {
    const timestamp = Date.parse(fix.recordedAt ?? '');
    const previousTime = Date.parse(previous?.recordedAt ?? '');
    if (Number.isFinite(timestamp) && timestamp <= previousTime) return;

    const gap = timestamp - previousTime;
    const distance = previous ? meters(previous, fix) : 0;
    const contiguous = gap > 0 && gap <= MAX_GAP_MS && distance <= MAX_GLIDE_METERS &&
      Math.abs(fix.longitude - (previous?.longitude ?? fix.longitude)) < 180;
    const heading = previous && contiguous && distance >= 2
      ? bearing(previous, fix)
      : visible?.heading ?? 0;
    previous = fix;
    stop();
    const target = { ...fix, heading };
    const origin = visible;
    if (!origin || !contiguous || distance < 2 || reducedMotion() ||
        Date.now() - timestamp > MAX_GAP_MS || meters(origin, target) > MAX_GLIDE_METERS) {
      draw(target);
      return;
    }

    const from = origin;
    const turn = (heading - from.heading + 540) % 360 - 180;
    const started = performance.now();
    const duration = Math.min(600, gap);
    function animate(now: number) {
      frame = undefined;
      const progress = Math.min(Math.max((now - started) / duration, 0), 1);
      if (progress === 1 || reducedMotion()) {
        draw(target);
        return;
      }
      draw({
        ...target,
        latitude: from.latitude + (target.latitude - from.latitude) * progress,
        longitude: from.longitude + (target.longitude - from.longitude) * progress,
        heading: from.heading + turn * progress,
      });
      frame = requestAnimationFrame(animate);
    }
    frame = requestAnimationFrame(animate);
  }

  return { update, stop };
}
