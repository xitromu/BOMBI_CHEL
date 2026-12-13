import { SNAKE_LENGTH } from './config.js';

const EPS = 1e-6;
const sign = (value) => Number(value > EPS) - Number(value < -EPS);

export function snakePath(snake, length = SNAKE_LENGTH) {
  const points = [[snake.x, snake.y]];
  let left = length;
  for (const nxt of snake.trail) {
    const [px, py] = points.at(-1);
    const segment = Math.hypot(nxt[0] - px, nxt[1] - py);
    if (segment <= EPS) continue;
    if (segment >= left) {
      const k = left / segment;
      points.push([px + (nxt[0] - px) * k, py + (nxt[1] - py) * k]);
      break;
    }
    points.push([...nxt]);
    left -= segment;
  }
  return points;
}

export function snakeBody(snake, step) {
  const line = snakePath(snake);
  const result = [];
  let index = 0, start = 0;
  for (let i = 0; i < Math.round(SNAKE_LENGTH / step) + 1; i++) {
    const s = i * step;
    let found = false;
    while (index < line.length - 1) {
      const [ax, ay] = line[index], [bx, by] = line[index + 1];
      const segment = Math.hypot(bx - ax, by - ay);
      if (s <= start + segment) {
        const k = (s - start) / segment;
        result.push([ax + (bx - ax) * k, ay + (by - ay) * k]);
        found = true;
        break;
      }
      start += segment;
      index++;
    }
    if (!found) result.push([...line.at(-1)]);
  }
  return result;
}

export function snakeBehind(snake) {
  for (const [px, py] of snake.trail) {
    const dx = px - snake.x, dy = py - snake.y;
    if (Math.abs(dx) > EPS || Math.abs(dy) > EPS) {
      const here = snake.cell;
      return [here[0] + sign(dx), here[1] + sign(dy)];
    }
  }
  return null;
}

export function leaveCell(snake, cell) {
  snake.trail.unshift([cell[0], cell[1]]);
  let total = 0, previous = [snake.x, snake.y];
  for (let i = 0; i < snake.trail.length; i++) {
    const point = snake.trail[i];
    total += Math.hypot(point[0] - previous[0], point[1] - previous[1]);
    previous = point;
    if (total > SNAKE_LENGTH + 1) {
      snake.trail.length = i + 1;
      break;
    }
  }
}

export function foldSnake(snake) {
  snake.trail.unshift([snake.x, snake.y]);
  snake.heading = [-snake.heading[0], -snake.heading[1]];
}
