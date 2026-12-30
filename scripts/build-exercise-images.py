#!/usr/bin/env python3
"""Genera app/public/ejercicios/ a partir de las colecciones con licencia libre que usa la app.

Qué dibujo lleva cada ejercicio se decide en shared/exercise-images.ts. Orígenes (solo los repositorios oficiales):
- robinjue: zips naranja de la versión v0.3 de RobinJue/free-exercise-animations (CC BY 4.0).
- everkinetic: everkinetic/data (CC BY-SA 4.0), en el commit EK_REF. Los de EK_AI no están en dist/: salen de
  src/images-ai, que son los originales de Adobe Illustrator («.ai») pasados a PNG.

Uso: uv run --no-project --with pillow python scripts/build-exercise-images.py --cache CARPETA_NUEVA
Salida, por dibujo de origen:
- robinjue:     <id>-{dark,light}.webp (animación), -pasos-{dark,light}.webp (inicio y fin) y -mini-{dark,light}.webp
- everkinetic:  <id>-1.webp y <id>-2.webp (inicio y fin): solo el trazo, sobre transparente
"""
import argparse, io, json, re, urllib.request, zipfile
from concurrent.futures import ProcessPoolExecutor, ThreadPoolExecutor
from pathlib import Path
from PIL import Image, ImageOps, ImageSequence

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / 'app/public/ejercicios'
RJ = 'https://github.com/RobinJue/free-exercise-animations/releases/download/v0.3/'
RJ_INDEX = 'https://raw.githubusercontent.com/RobinJue/free-exercise-animations/c63cf492301936317d1870cf301bfce5f0e5a61b/exercises'
EK_REF = '446bb9a3d0c3beb6b84f7c9d77dfc8af707a2ab6'
EK = f'https://raw.githubusercontent.com/everkinetic/data/{EK_REF}'
EK_AI = {'0003', '0084', '0089'}
THEMES = ('dark', 'light')
FPS, SIZE = 12, 320


class HttpFile(io.RawIOBase):
    """Lee un zip remoto por trozos: los zips pesan 2 GB y solo hacen falta unos megas."""

    def __init__(self, url):
        self.url = urllib.request.urlopen(urllib.request.Request(url, method='HEAD')).geturl()
        self.pos = 0
        with self._get('0-0') as r:
            self.size = int(r.headers['Content-Range'].split('/')[1])

    def _get(self, span):
        return urllib.request.urlopen(urllib.request.Request(self.url, headers={'Range': f'bytes={span}'}), timeout=60)

    def readable(self):
        return True

    def seekable(self):
        return True

    def tell(self):
        return self.pos

    def seek(self, off, whence=0):
        self.pos = off + (0, self.pos, self.size)[whence]
        return self.pos

    def readinto(self, b):
        if self.pos >= self.size:
            return 0
        with self._get(f'{self.pos}-{min(self.pos + len(b), self.size) - 1}') as r:
            data = r.read()
        b[: len(data)] = data
        self.pos += len(data)
        return len(data)


def save(url, path):
    if not path.exists():
        with urllib.request.urlopen(url, timeout=60) as r:
            path.write_bytes(r.read())


def fetch_rj(keys, cache):
    zips = {}
    for k in keys:
        if all((cache / f'{k}-{t}{e}').exists() for t in THEMES for e in ('.gif', '_strip.png', '_thumb.png')):
            continue
        with urllib.request.urlopen(f"{RJ_INDEX}/{k.split('_')[0]}/{k}/exercise.json", timeout=60) as r:
            zips.setdefault(json.load(r)['zip']['name'], set()).add(k)

    def one(name):
        z = zipfile.ZipFile(io.BufferedReader(HttpFile(RJ + name), 1 << 20))
        for i in z.infolist():
            m = re.fullmatch(r'(.+)_man_orange_(dark|light)_[\d-]+(\.gif|_strip\.png|_thumb\.png)', i.filename.split('/')[-1])
            if m and m[1] in zips[name]:
                (cache / f'{m[1]}-{m[2]}{m[3]}').write_bytes(z.read(i))

    with ThreadPoolExecutor(4) as ex:
        list(ex.map(one, zips))


def build_rj(job):
    key, cache = job
    for t in THEMES:
        src = Image.open(cache / f'{key}-{t}.gif')
        frames, times = [], []
        elapsed = nxt = 0.0
        for f in ImageSequence.Iterator(src):
            d = f.info.get('duration', 42)
            if elapsed >= nxt:
                frames.append(f.convert('RGB').resize((SIZE, SIZE), Image.LANCZOS))
                times.append(0)
                nxt += 1000 / FPS
            times[-1] += d
            elapsed += d
        frames[0].save(OUT / f'{key}-{t}.webp', save_all=True, append_images=frames[1:], duration=times, loop=0, quality=55, method=4)
        strip = Image.open(cache / f'{key}-{t}_strip.png').convert('RGB')
        h = strip.height
        two = Image.new('RGB', (2 * h, h))
        two.paste(strip.crop((0, 0, h, h)), (0, 0))
        two.paste(strip.crop((strip.width - h, 0, strip.width, h)), (h, 0))
        two.save(OUT / f'{key}-pasos-{t}.webp', quality=70, method=6)
        Image.open(cache / f'{key}-{t}_thumb.png').convert('RGB').save(OUT / f'{key}-mini-{t}.webp', quality=80, method=6)


def build_ek(job):
    key, cache = job
    ia = key in EK_AI
    names = (f'{key}-S.ai.png', f'{key}-F.ai.png') if ia else (f'{key}-relaxation.png', f'{key}-tension.png')
    for n, name in enumerate(names, 1):
        src = cache / name
        save(f"{EK}/{'src/images-ai' if ia else 'dist/png'}/{name}", src)
        img = Image.open(src).convert('RGBA')
        flat = Image.new('RGBA', img.size, 'white')
        flat.alpha_composite(img)
        ink = ImageOps.invert(flat.convert('L'))  # el trazo pasa a ser la transparencia: vale en claro y en oscuro
        ink = ink.crop(ink.point(lambda v: 255 if v > 40 else 0).getbbox())
        ink.thumbnail((360, 480), Image.LANCZOS)
        out = Image.new('RGBA', ink.size, (17, 17, 17, 0))
        out.putalpha(ink)
        out.save(OUT / f'{key}-{n}.webp', quality=60, alpha_quality=70, method=6)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--cache', required=True, type=Path)
    cache = ap.parse_args().cache.resolve()
    cache.mkdir(parents=True, exist_ok=True)
    OUT.mkdir(parents=True, exist_ok=True)
    refs = set(re.findall(r"'(robinjue|everkinetic):([\w-]+)'", (ROOT / 'shared/exercise-images.ts').read_text('utf8')))
    rj = sorted(k for s, k in refs if s == 'robinjue')
    fetch_rj(rj, cache)
    for old in OUT.glob('*.webp'):
        old.unlink()
    with ProcessPoolExecutor(4) as ex:
        list(ex.map(build_rj, [(k, cache) for k in rj]))
        list(ex.map(build_ek, [(k, cache) for s, k in sorted(refs) if s != 'robinjue']))
    files = list(OUT.glob('*.webp'))
    print(f'{len(refs)} dibujos, {len(files)} ficheros, {sum(f.stat().st_size for f in files) / 1048576:.1f} MB')


if __name__ == '__main__':
    main()
