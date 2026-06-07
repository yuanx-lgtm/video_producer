export function createBurst(state, random, x, y, color, count = 8, speed = 220) {
  for (let i = 0; i < count; i += 1) {
    const angle = random.range(0, Math.PI * 2);
    state.particles.push({
      x,
      y,
      vx: Math.cos(angle) * random.range(speed * 0.35, speed),
      vy: Math.sin(angle) * random.range(speed * 0.35, speed),
      life: random.range(0.22, 0.48),
      maxLife: 0.48,
      color,
      width: random.range(2, 5),
    });
  }
}

export function createShatter(state, random, audio, x, y, color, count = 7) {
  createBurst(state, random, x, y, color, count, 260);
  audio.playSfx("shatter", { minGap: 0.08 });
}

export function addEffect(state, type, x, y, color, radius = 70, angle = 0, empowered = false) {
  state.effects.push({ type, x, y, color, radius, angle, empowered, age: 0, duration: 0.38 });
}

export function updateEffects(state, deltaSeconds) {
  for (const effect of state.effects) effect.age += deltaSeconds;
  state.effects = state.effects.filter((effect) => effect.age < effect.duration);
}

export function updateParticles(state, deltaSeconds) {
  for (const particle of state.particles) {
    particle.life -= deltaSeconds;
    particle.x += particle.vx * deltaSeconds;
    particle.y += particle.vy * deltaSeconds;
    particle.vx *= 0.97;
    particle.vy *= 0.97;
  }
  state.particles = state.particles.filter((particle) => particle.life > 0);
}
