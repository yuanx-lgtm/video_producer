export function buildSummary(state) {
  const [red, blue] = state.fighters;
  if (state.status === "settled") {
    return `${state.winner?.label ?? "未知"}获胜，原因：${formatEndReason(state.endReason)}`;
  }
  return `红方 ${Math.round(red.hp)} 生命/${red.blades.length} 刃 对 蓝方 ${Math.round(blue.hp)} 生命/${blue.blades.length} 刃`;
}

function formatEndReason(reason) {
  if (reason === "rupture-ringout") return "崩界出场";
  if (reason === "hp-zero") return "生命归零";
  if (reason === "duration") return "时间优势";
  return reason ?? "未知";
}

export function buildTelemetry(state) {
  const [red, blue] = state.fighters;
  return {
    status: state.status,
    seed: state.seed,
    elapsed: Number(state.elapsed.toFixed(3)),
    duration: state.duration,
    endReason: state.endReason,
    winner: state.winner?.label ?? null,
    score: {
      redHp: Math.round(red.hp),
      blueHp: Math.round(blue.hp),
      redBlades: red.blades.length,
      blueBlades: blue.blades.length,
      neutralBlades: state.neutralBlades.length,
      projectiles: state.projectiles.length,
    },
    events: state.events.slice(),
    summary: buildSummary(state),
  };
}

export function updateTelemetry(state) {
  window.__GAME_TELEMETRY__ = buildTelemetry(state);
}

export function pushEvent(state, type, data = {}) {
  const event = { type, at: Number(state.elapsed.toFixed(3)), ...data };
  state.events.push(event);
  if (state.events.length > 80) state.events.shift();
  updateTelemetry(state);
}

export function installRecordingProtocol(state) {
  window.__GAME_READY__ = true;
  window.__GAME_COMPLETE__ = false;
  window.getGameSnapshot = () => JSON.parse(JSON.stringify(window.__GAME_TELEMETRY__));
  updateTelemetry(state);
}
