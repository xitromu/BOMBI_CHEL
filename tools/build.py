from __future__ import annotations

import argparse
import base64
import json
import mimetypes
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
ENTRY = ROOT / 'src/client/js/main.js'
TEMPLATE = ROOT / 'src/client/index.html'
OUTPUT = ROOT / 'index.html'
IMPORT = re.compile(r"import\s+(.+?)\s+from\s+['\"](.+?)['\"]\s*;?", re.S)
EXPORT = re.compile(r"export\s+(?:const|let|var|function|class)\s+([A-Za-z_$][\w$]*)")


def bundle_modules(entry: Path) -> str:
    ordered: list[Path] = []
    visiting: set[Path] = set()
    visited: set[Path] = set()

    def visit(path: Path) -> None:
        path = path.resolve()
        if path in visited:
            return
        if path in visiting:
            raise ValueError(f'Циклический импорт: {path.relative_to(ROOT)}')
        visiting.add(path)
        source = path.read_text(encoding='utf-8')
        for match in IMPORT.finditer(source):
            visit((path.parent / match.group(2)).resolve())
        visiting.remove(path)
        visited.add(path)
        ordered.append(path)

    visit(entry)
    chunks = ['(() => {', '"use strict";', 'const __mods = Object.create(null);']
    for path in ordered:
        source = path.read_text(encoding='utf-8')
        module_id = path.relative_to(ROOT).as_posix()

        def replace_import(match: re.Match) -> str:
            clause, specifier = match.groups()
            dependency = (path.parent / specifier).resolve().relative_to(ROOT).as_posix()
            reference = f'__mods[{json.dumps(dependency)}]'
            clause = clause.strip()
            if clause.startswith('* as '):
                return f'const {clause[5:].strip()} = {reference};'
            if not (clause.startswith('{') and clause.endswith('}')):
                raise ValueError(f'Неподдерживаемый импорт в {module_id}: {clause}')
            names = []
            for item in clause[1:-1].split(','):
                item = item.strip()
                if not item:
                    continue
                parts = re.split(r'\s+as\s+', item)
                names.append(parts[0] if len(parts) == 1 else f'{parts[0]}: {parts[1]}')
            return f'const {{ {", ".join(names)} }} = {reference};'

        source = IMPORT.sub(replace_import, source)
        exports = EXPORT.findall(source)
        source = re.sub(r'\bexport\s+(?=(?:const|let|var|function|class)\b)', '', source)
        if 'export ' in source:
            raise ValueError(f'Остался неподдерживаемый экспорт в {module_id}')
        values = ', '.join(f'{name}: {name}' for name in exports)
        chunks.append(f'__mods[{json.dumps(module_id)}] = (() => {{')
        chunks.append(source)
        chunks.append(f'return {{ {values} }};')
        chunks.append('})();')
    chunks.append('})();')
    return '\n'.join(chunks)


def data_url(path: Path) -> str:
    mime = mimetypes.guess_type(path.name)[0] or 'application/octet-stream'
    return f'data:{mime};base64,' + base64.b64encode(path.read_bytes()).decode('ascii')


def build() -> str:
    client = ROOT / 'src/client'
    assets = {path.name: data_url(path) for path in sorted((client / 'assets').glob('*.png'))}
    voices = {path.stem: base64.b64encode(path.read_bytes()).decode('ascii')
              for path in sorted((client / 'sounds/voice').glob('*.ogg'))}
    asset_script = '<script>\nconst ASSETS = Object.freeze(' + json.dumps(assets, separators=(',', ':')) + ');\n'
    asset_script += 'const VOICE_DATA = Object.freeze(' + json.dumps(voices, separators=(',', ':')) + ');\n</script>'
    phaser = (client / 'vendor/phaser.min.js').read_text(encoding='utf-8')
    html = TEMPLATE.read_text(encoding='utf-8')
    html = html.replace('__ICON__', base64.b64encode((client / 'assets/icon.png').read_bytes()).decode('ascii'))
    html = html.replace('<!--ASSETS-->', asset_script)
    html = html.replace('<!--PHASER-->', '<script>\n' + phaser + '\n</script>')
    html = html.replace('<!--GAME-->', '<script>\n' + bundle_modules(ENTRY) + '\n</script>')
    return html


def main() -> None:
    parser = argparse.ArgumentParser(description='Собрать всю игру в один index.html')
    parser.add_argument('--check', action='store_true', help='Проверить, что index.html собран из текущих исходников')
    args = parser.parse_args()
    html = build()
    if args.check:
        if not OUTPUT.exists() or OUTPUT.read_text(encoding='utf-8') != html:
            raise SystemExit('index.html устарел: запустите python tools/build.py')
        print(f'index.html актуален: {OUTPUT.stat().st_size / 1024 / 1024:.1f} МиБ')
        return
    OUTPUT.write_text(html, encoding='utf-8')
    print(f'Собрано: {OUTPUT} ({OUTPUT.stat().st_size / 1024 / 1024:.1f} МиБ)')


if __name__ == '__main__':
    main()
