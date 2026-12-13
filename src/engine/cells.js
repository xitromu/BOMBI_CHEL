export const cellKey = (cell) => `${cell[0]},${cell[1]}`;
export const sameCell = (a, b) => a !== null && a !== undefined && b !== null && b !== undefined && a[0] === b[0] && a[1] === b[1];
export const hasCell = (cells, cell) => cells.has(cellKey(cell));
export const addCell = (cells, cell) => cells.add(cellKey(cell));
export const deleteCell = (cells, cell) => cells.delete(cellKey(cell));
export const uniqueCells = (cells) => {
  const seen = new Set();
  return cells.filter((cell) => {
    const key = cellKey(cell);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
};
export const compareCells = (a, b) => a[0] - b[0] || a[1] - b[1];
export const values = (map) => [...map.values()];
export const pyRound = (value, digits = 0) => {
  if (!Number.isFinite(value)) return value;
  const factor = 10 ** digits;
  const scaled = value * factor;
  const floor = Math.floor(scaled);
  const fraction = scaled - floor;
  let result;
  if (Math.abs(fraction - 0.5) < 1e-10) result = floor % 2 === 0 ? floor : floor + 1;
  else result = Math.round(scaled);
  return result / factor;
};
