import { CORNER_ASSIST } from './config.js';
import { cellKey } from './cells.js';

export const DIRECTIONS = { left: [-1, 0], right: [1, 0], up: [0, -1], down: [0, 1] };
const EPS = 1e-6;
export const cellOf = (x, y) => [Math.floor(x + 0.5), Math.floor(y + 0.5)];

export function touchedCells(x, y, half) {
  const xs = [...new Set([Math.floor(x - half + 0.5), Math.floor(x + half + 0.5)])];
  const ys = [...new Set([Math.floor(y - half + 0.5), Math.floor(y + half + 0.5)])];
  const result = new Set();
  for (const cx of xs) for (const cy of ys) result.add(cellKey([cx, cy]));
  return result;
}

export function moveOnGrid(x, y, direction, distance, passable) {
  const [dx, dy] = DIRECTIONS[direction];
  const horizontal = dx !== 0;
  const sign = horizontal ? dx : dy;
  let along = horizontal ? x : y;
  let across = horizontal ? y : x;
  const cell = (a, c) => horizontal ? [a, c] : [c, a];
  const result = (a, c) => horizontal ? [a, c] : [c, a];
  const lane = Math.floor(across + 0.5);
  const offset = across - lane;
  const here = Math.floor(along + 0.5);
  if (Math.abs(offset) > EPS) {
    const otherLane = lane + (offset > 0 ? 1 : -1);
    let goal;
    if (passable(cell(here + sign, lane))) goal = lane;
    else if (1 - Math.abs(offset) <= CORNER_ASSIST && passable(cell(here + sign, otherLane))) goal = otherLane;
    else return [x, y];
    const step = Math.min(distance, Math.abs(goal - across));
    across += goal > across ? step : -step;
    if (Math.abs(across - goal) < EPS) across = goal;
    return result(along, across);
  }
  const target = along + sign * distance;
  if ((target - here) * sign <= 0 || passable(cell(here + sign, lane))) along = target;
  else if ((along - here) * sign < 0) along = here;
  return result(along, lane);
}
