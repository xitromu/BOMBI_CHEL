"""Снимает настоящий сенсорный интерфейс BOMBERSYS для проморолика."""
from __future__ import annotations

import sys
import time
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent
sys.path.insert(0, str(ROOT / 'tools'))

from cdp import start_edge  # noqa: E402
from test import key, metrics, navigate, touch_end, touch_point, touch_start, wait_js  # noqa: E402


def main() -> None:
    output = HERE / 'work' / 'touch-tablet.png'
    output.parent.mkdir(parents=True, exist_ok=True)
    proc = page = None
    try:
        proc, page = start_edge()
        page.call('Runtime.enable')
        page.call('Page.enable')
        metrics(page, 1024, 768, True)
        navigate(page, (ROOT / 'index.html').as_uri())
        key(page, 'Digit2')
        wait_js(page, "bombersys.registry.get('net').game?.phase === 'playing' && document.querySelectorAll('.touch-controller').length === 2")
        first = touch_point(page, '.player-0 [data-action="bomb"]', 1)
        second = touch_point(page, '.player-1 [data-action="bomb"]', 2)
        touch_start(page, [first])
        touch_start(page, [first, second])
        touch_end(page)
        wait_js(page, "bombersys.registry.get('net').game.bombs.size === 2")
        time.sleep(2.0)
        output.write_bytes(page.shot('png'))
        print(output, flush=True)
    finally:
        if page:
            try:
                page.call('Browser.close')
            except (OSError, RuntimeError):
                pass
        if proc and proc.poll() is None:
            proc.terminate()
            proc.wait(timeout=10)


if __name__ == '__main__':
    main()
