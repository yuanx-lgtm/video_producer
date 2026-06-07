export function createArenaBounds(options = {}) {
  return {
    left: options.left ?? 70,
    top: options.top ?? 170,
    right: options.right ?? 650,
    bottom: options.bottom ?? 1120,
    width: (options.right ?? 650) - (options.left ?? 70),
    height: (options.bottom ?? 1120) - (options.top ?? 170),
  };
}

export function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

export function distance(a, b) {
  return Math.hypot((a?.x ?? 0) - (b?.x ?? 0), (a?.y ?? 0) - (b?.y ?? 0));
}

export function normalizeVector(vector = {}) {
  const length = Math.hypot(vector.x ?? 0, vector.y ?? 0) || 1;
  return {
    x: (vector.x ?? 0) / length,
    y: (vector.y ?? 0) / length,
  };
}

export function createCrownPickup({ x = 360, y = 640, radius = 26 } = {}) {
  return {
    holderId: null,
    position: { x, y },
    velocity: { x: 0, y: 0 },
    radius,
    airborne: false,
    spin: 0,
    bob: 0,
  };
}

export function launchCrown(crown, origin, random, options = {}) {
  const angle = options.angle ?? random.range(0, Math.PI * 2);
  const speed = options.speed ?? random.range(250, 420);
  crown.holderId = null;
  crown.airborne = true;
  crown.position.x = origin.x;
  crown.position.y = origin.y;
  crown.velocity.x = Math.cos(angle) * speed;
  crown.velocity.y = Math.sin(angle) * speed - random.range(40, 120);
  return crown;
}

export function updateCrownPickup(crown, deltaSeconds, arena, options = {}) {
  crown.spin += deltaSeconds * (options.spinSpeed ?? 5.4);
  crown.bob += deltaSeconds * (options.bobSpeed ?? 4.2);

  if (crown.holderId) return [];

  crown.velocity.x *= options.friction ?? 0.988;
  crown.velocity.y = crown.velocity.y * (options.friction ?? 0.988) + (options.gravity ?? 80) * deltaSeconds;
  crown.position.x += crown.velocity.x * deltaSeconds;
  crown.position.y += crown.velocity.y * deltaSeconds;

  const events = [];
  const bounce = options.bounce ?? 0.72;

  if (crown.position.x - crown.radius < arena.left) {
    crown.position.x = arena.left + crown.radius;
    crown.velocity.x = Math.abs(crown.velocity.x) * bounce;
    events.push("left");
  } else if (crown.position.x + crown.radius > arena.right) {
    crown.position.x = arena.right - crown.radius;
    crown.velocity.x = -Math.abs(crown.velocity.x) * bounce;
    events.push("right");
  }

  if (crown.position.y - crown.radius < arena.top) {
    crown.position.y = arena.top + crown.radius;
    crown.velocity.y = Math.abs(crown.velocity.y) * bounce;
    events.push("top");
  } else if (crown.position.y + crown.radius > arena.bottom) {
    crown.position.y = arena.bottom - crown.radius;
    crown.velocity.y = -Math.abs(crown.velocity.y) * bounce;
    events.push("bottom");
  }

  crown.airborne = Math.hypot(crown.velocity.x, crown.velocity.y) > 28;
  return events;
}

export function createScoreTimer(durationSeconds) {
  return {
    duration: durationSeconds,
    elapsed: 0,
    remaining: durationSeconds,
    complete: false,
  };
}

export function updateScoreTimer(timer, deltaSeconds) {
  timer.elapsed = Math.min(timer.duration, timer.elapsed + Math.max(0, deltaSeconds));
  timer.remaining = Math.max(0, timer.duration - timer.elapsed);
  timer.complete = timer.elapsed >= timer.duration;
  return timer;
}

export function createMutationScheduler({ firstAt = 5, interval = 9 } = {}) {
  return {
    nextAt: firstAt,
    interval,
    count: 0,
  };
}

export function shouldTriggerMutation(scheduler, elapsed) {
  return elapsed >= scheduler.nextAt;
}

export function advanceMutationScheduler(scheduler, random) {
  scheduler.count += 1;
  scheduler.nextAt += scheduler.interval + random.range(-1.6, 2.2);
  return scheduler;
}
