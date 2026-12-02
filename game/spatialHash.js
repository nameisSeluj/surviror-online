class SpatialHash {
  constructor(cellSize = 120) {
    this.cellSize = cellSize;
    this.invSize = 1 / cellSize;
    this.grid = new Map();
    this._queryResult = [];
    this._seenStamp = 0;
  }

  _key(cx, cy) {
    // Encode deux entiers signés 16-bit dans un seul nombre (zéro allocation de string)
    return ((cx + 32768) << 16) | ((cy + 32768) & 0xffff);
  }

  clear() {
    for (const bucket of this.grid.values()) {
      bucket.length = 0;
    }
  }

  insert(item, x, y, radius = 0) {
    const minX = Math.floor((x - radius) * this.invSize);
    const maxX = Math.floor((x + radius) * this.invSize);
    const minY = Math.floor((y - radius) * this.invSize);
    const maxY = Math.floor((y + radius) * this.invSize);

    for (let cx = minX; cx <= maxX; cx++) {
      for (let cy = minY; cy <= maxY; cy++) {
        const k = this._key(cx, cy);
        let bucket = this.grid.get(k);
        if (!bucket) {
          bucket = [];
          this.grid.set(k, bucket);
        }
        bucket.push(item);
      }
    }
  }

  // Requête circulaire (idéal pour répulsion ennemis, projectiles, zones d'explosion)
  query(x, y, radius) {
    const out = this._queryResult;
    out.length = 0;
    const stamp = ++this._seenStamp;

    const minX = Math.floor((x - radius) * this.invSize);
    const maxX = Math.floor((x + radius) * this.invSize);
    const minY = Math.floor((y - radius) * this.invSize);
    const maxY = Math.floor((y + radius) * this.invSize);

    for (let cx = minX; cx <= maxX; cx++) {
      for (let cy = minY; cy <= maxY; cy++) {
        const bucket = this.grid.get(this._key(cx, cy));
        if (!bucket) continue;
        for (let i = 0; i < bucket.length; i++) {
          const item = bucket[i];
          if (item._shStamp !== stamp) {
            item._shStamp = stamp;
            out.push(item);
          }
        }
      }
    }
    return out;
  }
}

module.exports = { SpatialHash };