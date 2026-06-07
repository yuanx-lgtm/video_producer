function resolveArenaRect(arena = {}) {
  const left = arena.left ?? arena.x ?? 0;
  const top = arena.top ?? arena.y ?? 0;
  const width = arena.width ?? Math.max(0, (arena.right ?? left) - left);
  const height = arena.height ?? Math.max(0, (arena.bottom ?? top) - top);

  return {
    left,
    top,
    right: left + width,
    bottom: top + height,
    width,
    height,
  };
}

function resolvePadding(padding = 0) {
  if (typeof padding === "number") {
    return {
      left: padding,
      top: padding,
      right: padding,
      bottom: padding,
    };
  }

  return {
    left: padding.left ?? padding.x ?? 0,
    top: padding.top ?? padding.y ?? 0,
    right: padding.right ?? padding.x ?? 0,
    bottom: padding.bottom ?? padding.y ?? 0,
  };
}

function clampNumber(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function clampInteger(value, fallback, min, max = Infinity) {
  const number = Number.isFinite(value) ? Math.floor(value) : fallback;
  return Math.max(min, Math.min(max, number));
}

export function createLaneTrack(arena, options = {}) {
  const laneCount = clampInteger(options.laneCount ?? options.lanes, 3, 1);
  const rect = resolveArenaRect(arena);
  const padding = resolvePadding(options.padding ?? 0);
  const left = clampNumber(rect.left + padding.left, rect.left, rect.right);
  const top = clampNumber(rect.top + padding.top, rect.top, rect.bottom);
  const right = clampNumber(rect.right - padding.right, left, rect.right);
  const bottom = clampNumber(rect.bottom - padding.bottom, top, rect.bottom);
  const width = right - left;
  const height = bottom - top;
  const laneWidth = width / laneCount;
  const laneCenters = [];
  const lanes = [];

  for (let index = 0; index < laneCount; index += 1) {
    const laneLeft = left + laneWidth * index;
    const laneRight = index === laneCount - 1 ? right : laneLeft + laneWidth;
    const center = laneLeft + (laneRight - laneLeft) / 2;

    laneCenters.push(center);
    lanes.push({
      index,
      center,
      cx: center,
      left: laneLeft,
      right: laneRight,
      top,
      bottom,
      width: laneRight - laneLeft,
      height,
      bounds: {
        left: laneLeft,
        right: laneRight,
        top,
        bottom,
        width: laneRight - laneLeft,
        height,
      },
    });
  }

  return {
    laneCount,
    left,
    top,
    right,
    bottom,
    width,
    height,
    laneWidth,
    laneCenters,
    lanes,
    bounds: {
      left,
      top,
      right,
      bottom,
      width,
      height,
    },
  };
}

export function clampLaneIndex(track, laneIndex) {
  const laneCount = clampInteger(track?.laneCount ?? track?.lanes?.length, 1, 1);
  const index = clampInteger(laneIndex, 0, 0, laneCount - 1);
  return index;
}

export function getLaneCenter(track, laneIndex) {
  if (!track) return 0;
  return track.laneCenters?.[clampLaneIndex(track, laneIndex)] ?? 0;
}

export function approachValue(current, target, maxDelta) {
  if (!Number.isFinite(current) || !Number.isFinite(target)) return current;

  const delta = target - current;
  const step = Math.max(0, Number.isFinite(maxDelta) ? Math.abs(maxDelta) : 0);

  if (Math.abs(delta) <= step) return target;
  return current + Math.sign(delta) * step;
}
