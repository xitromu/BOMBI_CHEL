from __future__ import annotations

import functools
import http.server
import json
import sys
import threading
import time
from pathlib import Path

from build import ROOT, build, bundle_modules
from cdp import Page, start_edge


class Handler(http.server.SimpleHTTPRequestHandler):
    def log_message(self, format, *args):
        pass


def wait_js(page: Page, expression: str, timeout: float = 20):
    deadline = time.time() + timeout
    value = None
    while time.time() < deadline:
        value = page.js(expression)
        if value:
            return value
        time.sleep(0.05)
    raise AssertionError(f'Не выполнено условие за {timeout} с: {expression}\nПоследнее значение: {value!r}')


def key(page: Page, code: str, down: bool = True, up: bool = True) -> None:
    keys = {
        'Space': (' ', 32), 'Enter': ('Enter', 13), 'Escape': ('Escape', 27),
        'ArrowLeft': ('ArrowLeft', 37), 'ArrowUp': ('ArrowUp', 38),
        'ArrowRight': ('ArrowRight', 39), 'ArrowDown': ('ArrowDown', 40),
        'Digit1': ('1', 49), 'Digit2': ('2', 50), 'KeyD': ('d', 68), 'KeyP': ('p', 80),
    }
    label, virtual = keys.get(code, (code[-1].lower(), 0))
    if down:
        page.call('Input.dispatchKeyEvent', type='keyDown', code=code, key=label, windowsVirtualKeyCode=virtual,
                  nativeVirtualKeyCode=virtual, autoRepeat=False)
    if down and up:
        time.sleep(0.04)
    if up:
        page.call('Input.dispatchKeyEvent', type='keyUp', code=code, key=label, windowsVirtualKeyCode=virtual,
                  nativeVirtualKeyCode=virtual)


def metrics(page: Page, width: int, height: int, touch: bool = False) -> None:
    page.call('Emulation.setDeviceMetricsOverride', width=width, height=height, deviceScaleFactor=1, mobile=touch)
    page.call('Emulation.setTouchEmulationEnabled', enabled=touch, maxTouchPoints=5 if touch else 1)
    page.call('Emulation.setEmulatedMedia', features=[{'name': 'pointer', 'value': 'coarse' if touch else 'fine'}])


def navigate(page: Page, url: str) -> None:
    page.call('Page.navigate', url=url)
    wait_js(page, "globalThis.bombersys?.scene.isActive('menu') === true", 40)


def game_state(page: Page):
    return page.js("(() => { const g = bombersys.registry.get('net').game; return g ? { phase: g.phase, level: g.level, players: g.players.map(p => ({ x: p.x, y: p.y, wanted: p.wanted })), bombs: [...g.bombs.values()].map(b => ({ owner: b.owner, cell: b.cell })) } : null; })()")


def clear_enemies(page: Page) -> None:
    page.js("(() => { const g = bombersys.registry.get('net').game; if (g) g.enemies.clear(); return true; })()")


def touch_start(page: Page, points: list[dict]) -> None:
    page.call('Input.dispatchTouchEvent', type='touchStart', touchPoints=points)


def touch_end(page: Page) -> None:
    page.call('Input.dispatchTouchEvent', type='touchEnd', touchPoints=[])


def touch_point(page: Page, selector: str, ident: int) -> dict:
    rect = wait_js(page, f"(() => {{ const e = document.querySelector({json.dumps(selector)}); if (!e) return null; const r = e.getBoundingClientRect(); return {{ x: r.x + r.width / 2, y: r.y + r.height / 2, width: r.width, height: r.height }}; }})()")
    assert rect['width'] > 0 and rect['height'] > 0, selector
    return {'x': rect['x'], 'y': rect['y'], 'id': ident}


def run_engine(page: Page) -> list[dict]:
    output = ROOT / 'tests/.engine.html'
    source = bundle_modules(ROOT / 'tests/browser-entry.js')
    output.write_text('<!doctype html><meta charset="utf-8"><script>' + source + '</script>', encoding='utf-8')
    try:
        page.call('Page.navigate', url=output.as_uri())
        return wait_js(page, 'globalThis.__engineTestResults ?? null', 30)
    finally:
        output.unlink(missing_ok=True)


def test_desktop(page: Page, url: str) -> None:
    metrics(page, 1200, 900)
    navigate(page, url)
    key(page, 'Digit1')
    wait_js(page, "bombersys.registry.get('net').game?.players.length === 1")
    wait_js(page, "bombersys.registry.get('net').game?.phase === 'playing'")
    clear_enemies(page)
    key(page, 'KeyD', up=False)
    wait_js(page, "bombersys.registry.get('net').game.players[0].x > 0.25")
    key(page, 'KeyD', down=False)
    key(page, 'Space')
    wait_js(page, "bombersys.registry.get('net').game.bombs.size === 1")
    time.sleep(0.1)
    key(page, 'KeyP')
    wait_js(page, "bombersys.registry.get('net').game.phase === 'paused'")
    key(page, 'KeyP')
    wait_js(page, "bombersys.registry.get('net').game.phase === 'playing'")
    key(page, 'Escape')
    wait_js(page, "bombersys.scene.isActive('menu') && !bombersys.registry.get('net').game")
    key(page, 'Digit2')
    wait_js(page, "bombersys.registry.get('net').game?.players.length === 2")
    wait_js(page, "bombersys.registry.get('net').game?.phase === 'playing'")
    clear_enemies(page)
    key(page, 'ArrowLeft', up=False)
    wait_js(page, "bombersys.registry.get('net').game.players[1].x < 13.75")
    key(page, 'ArrowLeft', down=False)
    key(page, 'Space')
    key(page, 'Enter')
    wait_js(page, "(() => { const g = bombersys.registry.get('net').game; return [0, 1].every(owner => [...g.bombs.values()].some(b => b.owner === owner)); })()")
    key(page, 'Escape')
    wait_js(page, "bombersys.scene.isActive('menu')")


def test_phone(page: Page, url: str) -> None:
    metrics(page, 390, 844, True)
    navigate(page, url)
    key(page, 'Digit2')
    time.sleep(0.2)
    assert page.js("bombersys.scene.isActive('menu') && !bombersys.registry.get('net').game"), 'Телефон запустил двух игроков'
    key(page, 'Digit1')
    wait_js(page, "bombersys.registry.get('net').game?.players.length === 1")
    wait_js(page, "bombersys.registry.get('net').game?.phase === 'playing'")
    clear_enemies(page)
    assert page.js("document.body.classList.contains('touch-phone')")
    assert page.js("document.querySelector('#game canvas').getBoundingClientRect().top < 100"), 'Поле телефона смещено вниз'
    right = touch_point(page, '.player-0 [data-dir="right"]', 1)
    touch_start(page, [right])
    wait_js(page, "bombersys.registry.get('net').game.players[0].wanted === 'right'")
    touch_end(page)
    wait_js(page, "bombersys.registry.get('net').game.players[0].wanted === null")
    bomb = touch_point(page, '.player-0 [data-action="bomb"]', 2)
    touch_start(page, [bomb])
    touch_end(page)
    wait_js(page, "bombersys.registry.get('net').game.bombs.size === 1")
    assert page.js("document.querySelectorAll('.touch-controller').length === 1")


def test_tablet(page: Page, url: str) -> None:
    metrics(page, 1024, 768, True)
    navigate(page, url)
    key(page, 'Digit2')
    wait_js(page, "bombersys.registry.get('net').game?.players.length === 2")
    wait_js(page, "bombersys.registry.get('net').game?.phase === 'playing'")
    clear_enemies(page)
    assert page.js("document.body.classList.contains('touch-tablet')")
    assert page.js("document.querySelectorAll('.touch-controller').length === 2")
    hud_buttons = page.js("(() => { const hud = document.querySelector('.hud-p1').getBoundingClientRect(); const buttons = document.querySelector('#buttons').getBoundingClientRect(); return { hudRight: hud.right, buttonsLeft: buttons.left }; })()")
    assert hud_buttons['hudRight'] <= hud_buttons['buttonsLeft'], f'Счёт Игоря перекрыт кнопками: {hud_buttons}'
    tablet_box = page.js("(() => { const r = document.querySelector('#game canvas').getBoundingClientRect(); return { left: r.left, right: r.right, top: r.top, bottom: r.bottom, width: innerWidth }; })()")
    assert tablet_box['left'] >= 195 and tablet_box['right'] <= tablet_box['width'] - 195, f'Поле планшета налезает на контроллеры: {tablet_box}'
    first = touch_point(page, '.player-0 [data-dir="right"]', 1)
    second = touch_point(page, '.player-1 [data-dir="left"]', 2)
    touch_start(page, [first])
    touch_start(page, [first, second])
    wait_js(page, "(() => { const p = bombersys.registry.get('net').game.players; return p[0].wanted === 'right' && p[1].wanted === 'left'; })()")
    touch_end(page)
    wait_js(page, "(() => { const p = bombersys.registry.get('net').game.players; return p[0].wanted === null && p[1].wanted === null; })()")
    first = touch_point(page, '.player-0 [data-action="bomb"]', 3)
    second = touch_point(page, '.player-1 [data-action="bomb"]', 4)
    touch_start(page, [first])
    touch_start(page, [first, second])
    touch_end(page)
    wait_js(page, "(() => { const g = bombersys.registry.get('net').game; return [0, 1].every(owner => [...g.bombs.values()].some(b => b.owner === owner)); })()")
    key(page, 'Escape')
    wait_js(page, "bombersys.scene.isActive('menu')")
    metrics(page, 768, 1024, True)
    key(page, 'Digit2')
    wait_js(page, "bombersys.registry.get('net').game?.players.length === 2")
    wait_js(page, "document.querySelector('#rotate-device.visible') && bombersys.registry.get('net').game?.phase === 'paused'", 10)
    metrics(page, 1024, 768, True)
    wait_js(page, "!document.querySelector('#rotate-device.visible') && bombersys.registry.get('net').game?.phase === 'playing'", 10)
    key(page, 'Escape')
    wait_js(page, "bombersys.scene.isActive('menu')")


def test_records(page: Page) -> None:
    key(page, 'Digit1')
    wait_js(page, "bombersys.registry.get('net').game?.phase === 'playing'")
    page.js("(() => { const g = bombersys.registry.get('net').game; g.players[0].lives = 1; g.kill(g.players[0], false, 'enemy'); for (let i = 0; i < 120; i++) g.update(1 / 30); bombersys.registry.get('net').tick(); return true; })()")
    records = wait_js(page, "JSON.parse(localStorage.getItem('bombi_chel.records') || '[]')")
    assert len(records) == 1 and records[0]['names'] == 'Иван' and records[0]['level'] == 1
    wait_js(page, "bombersys.scene.isActive('gameover')")
    time.sleep(1.3)
    key(page, 'Space')
    wait_js(page, "bombersys.scene.isActive('menu')")


def test_offline_and_file(page: Page, url: str) -> None:
    metrics(page, 1200, 900)
    navigate(page, url)
    wait_js(page, "navigator.serviceWorker.ready.then(() => true)", 20)
    wait_js(page, "navigator.serviceWorker.controller !== null", 20)
    navigate(page, url)
    wait_js(page, "navigator.serviceWorker.controller !== null")
    page.call('Network.enable')
    page.call('Network.emulateNetworkConditions', offline=True, latency=0, downloadThroughput=0, uploadThroughput=0)
    navigate(page, url)
    key(page, 'Digit1')
    wait_js(page, "bombersys.registry.get('net').game?.players.length === 1")
    page.call('Network.emulateNetworkConditions', offline=False, latency=0, downloadThroughput=-1, uploadThroughput=-1)
    navigate(page, (ROOT / 'index.html').as_uri())
    key(page, 'Digit1')
    wait_js(page, "bombersys.registry.get('net').game?.players.length === 1")


def browser_errors(page: Page) -> list[str]:
    errors = []
    for event in page.events:
        method = event.get('method')
        params = event.get('params', {})
        if method == 'Runtime.exceptionThrown':
            detail = params.get('exceptionDetails', {})
            errors.append(detail.get('exception', {}).get('description') or detail.get('text', str(detail)))
        elif method == 'Runtime.consoleAPICalled' and params.get('type') == 'error':
            errors.append(' '.join(str(arg.get('value', arg.get('description', ''))) for arg in params.get('args', [])))
    return errors


def main() -> None:
    proc = page = None
    server = http.server.ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(Handler, directory=str(ROOT)))
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()
    url = f'http://127.0.0.1:{server.server_port}/index.html'
    try:
        proc, page = start_edge()
        page.call('Runtime.enable')
        page.call('Page.enable')
        results = run_engine(page)
        failures = [result for result in results if not result['ok']]
        for result in failures:
            print(f"FAIL {result['name']}\n{result['error']}", file=sys.stderr)
        print(f'Движок: {len(results) - len(failures)}/{len(results)} проверок прошло')
        if failures:
            raise SystemExit(1)
        if build() != (ROOT / 'index.html').read_text(encoding='utf-8'):
            raise SystemExit('index.html устарел: запустите python tools/build.py')
        test_desktop(page, url)
        print('Браузер: клавиатура, один и два игрока — OK')
        test_phone(page, url)
        print('Браузер: телефон, один игрок и касания — OK')
        test_tablet(page, url)
        print('Браузер: планшет, мультитач и поворот — OK')
        test_records(page)
        print('Браузер: GAME OVER и локальные рекорды — OK')
        test_offline_and_file(page, url)
        print('Браузер: service worker, offline и file:// — OK')
        errors = browser_errors(page)
        if errors:
            raise AssertionError('Ошибки браузера:\n' + '\n'.join(errors))
    finally:
        server.shutdown()
        server.server_close()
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
