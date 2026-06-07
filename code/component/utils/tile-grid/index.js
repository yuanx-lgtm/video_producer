function resolveArenaRect(arena = {}) {
  const left = arena.left ?? arena.x ?? 0;
  const top = arena.top ?? arena.y ?? 0;
  const width = arena.width ?? Math.max(0, (arena.right ?? left) - left);
  const height = arena.height ?? Math.max(0, (arena.bottom ?? top) - top);

  return { left, top, width, height };
}

function clampInteger(value, fallback, min, max = Infinity) {
  const number = Number.isFinite(value) ? Math.floor(value) : fallback;
  return Math.max(min, Math.min(max, number));
}

function toTileIndex(tile) {
  return typeof tile === "number" ? tile : tile?.index;
}

function getRandomValue(random) {
  if (typeof random !== "function") return 0.5;
  return Math.max(0, Math.min(0.999999999, random()));
}

export function createTileGrid(arena, options = {}) {
  const cols = clampInteger(options.cols, 6, 1);
  const rows = clampInteger(options.rows, 8, 1);
  const rect = resolveArenaRect(arena);
  const tileWidth = rect.width / cols;
  const tileHeight = rect.height / rows;
  const tiles = [];

  for (let row = 0; row < rows; row += 1) {
    for (let col = 0; col < cols; col += 1) {
      const index = row * cols + col;
      const x = rect.left + col * tileWidth;
      const y = rect.top + row * tileHeight;

      tiles.push({
        index,
        col,
        row,
        x,
        y,
        width: tileWidth,
        height: tileHeight,
        cx: x + tileWidth / 2,
        cy: y + tileHeight / 2,
        mutation: null,
        active: false,
        intensity: 0,
      });
    }
  }

  return {
    cols,
    rows,
    x: rect.left,
    y: rect.top,
    width: rect.width,
    height: rect.height,
    tileWidth,
    tileHeight,
    tiles,
  };
}

export function pickMutationTiles(grid, random, options = {}) {
  const tiles = Array.isArray(grid?.tiles) ? grid.tiles : [];
  const count = clampInteger(options.count, 1, 0, tiles.length);
  const centerBias = Math.max(0, options.centerBias ?? 0);
  const asTiles = options.as === "tiles" || options.returnTiles === true;
  const available = tiles.map((tile) => tile.index);
  const picked = [];

  while (picked.length < count && available.length > 0) {
    let selectedOffset = 0;

    if (centerBias > 0) {
      const centerCol = (grid.cols - 1) / 2;
      const centerRow = (grid.rows - 1) / 2;
      const maxDistance = Math.hypot(centerCol, centerRow) || 1;
      const weights = available.map((index) => {
        const tile = tiles[index];
        const distanceFromCenter = Math.hypot(tile.col - centerCol, tile.row - centerRow);
        return 1 + centerBias * (1 - distanceFromCenter / maxDistance);
      });
      const totalWeight = weights.reduce((sum, weight) => sum + weight, 0);
      let cursor = getRandomValue(random) * totalWeight;

      for (let index = 0; index < weights.length; index += 1) {
        cursor -= weights[index];
        if (cursor <= 0) {
          selectedOffset = index;
          break;
        }
      }
    } else {
      selectedOffset = Math.floor(getRandomValue(random) * available.length);
    }

    picked.push(available.splice(selectedOffset, 1)[0]);
  }

  return asTiles ? picked.map((index) => tiles[index]) : picked;
}

export function clearTileMutations(grid) {
  if (!Array.isArray(grid?.tiles)) return grid;

  for (const tile of grid.tiles) {
    tile.mutation = null;
    tile.active = false;
    tile.intensity = 0;
    delete tile.until;
  }

  return grid;
}

export function applyTileMutation(grid, tileIndices, mutation, options = {}) {
  if (!Array.isArray(grid?.tiles)) return grid;

  const indices = Array.isArray(tileIndices) ? tileIndices : [tileIndices];
  const intensity = options.intensity ?? 1;

  for (const value of indices) {
    const index = toTileIndex(value);
    const tile = grid.tiles[index];
    if (!tile) continue;

    tile.mutation = mutation;
    tile.active = true;
    tile.intensity = intensity;

    if (options.until === undefined) {
      delete tile.until;
    } else {
      tile.until = options.until;
    }
  }

  return grid;
}

export function getTileAtPoint(grid, point) {
  if (!grid || !point) return null;

  const x = point.x ?? 0;
  const y = point.y ?? 0;

  if (x < grid.x || y < grid.y || x >= grid.x + grid.width || y >= grid.y + grid.height) {
    return null;
  }

  const col = clampInteger(Math.floor((x - grid.x) / grid.tileWidth), 0, 0, grid.cols - 1);
  const row = clampInteger(Math.floor((y - grid.y) / grid.tileHeight), 0, 0, grid.rows - 1);
  return grid.tiles[row * grid.cols + col] ?? null;
}
