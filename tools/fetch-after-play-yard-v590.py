"""Verified CC0 Poly Haven assets for the brutal-mode yard, After Play 5.9.0.

The parking lot, the station platform and the fairground around the Ferris
wheel: an abandoned covered car, street lamps, platform seating, a chain-link
fence, security floodlights and road barriers, plus ground materials
(asphalt, track ballast, grass, concrete walls, platform paving, corrugated
iron). Models and textures at 1k: the yard is seen at night and from a
distance, and the download stays small.

Run: python tools/fetch-after-play-yard-v590.py [--sizes]
"""
import importlib.util
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
A = ROOT / 'games/kinderparadies/assets'
spec = importlib.util.spec_from_file_location('art', Path(__file__).with_name('fetch-nachtwache-art.py'))
art = importlib.util.module_from_spec(spec)
spec.loader.exec_module(art)

MODELS = ['covered_car', 'street_lamp_02', 'modular_street_seating', 'modular_chainlink_fence',
          'security_light', 'concrete_road_barrier']
MATERIALS = ['asphalt_02', 'gravel_stones', 'leafy_grass', 'concrete_wall_006',
             'hexagonal_concrete_paving', 'corrugated_iron_02']
RES = '1k'


def fetch(kind, asset_id):
    metadata = json.loads(art.get('https://api.polyhaven.com/files/' + asset_id))
    files = []
    if kind == 'model':
        root = A / 'models' / asset_id
        spec = metadata['gltf'][RES]['gltf']
        files.append(art.download(spec, root / (asset_id + '.gltf')))
        for name, include in spec['include'].items():
            target = root / name
            if not target.resolve().is_relative_to(root.resolve()):
                raise ValueError('Invalid model dependency path')
            files.append(art.download(include, target))
    else:
        root = A / 'pbr' / asset_id
        for channel, output in [('Diffuse' if 'Diffuse' in metadata else 'col_1', 'albedo'), ('nor_gl', 'normal'), ('Rough', 'roughness')]:
            formats = metadata[channel][RES]
            fmt = 'jpg' if 'jpg' in formats else 'png'
            files.append(art.download(formats[fmt], root / (output + '.' + fmt)))
    print('Verified', asset_id, sum(f['bytes'] for f in files), flush=True)
    return {'id': asset_id, 'kind': kind, 'license': 'CC0-1.0', 'source': 'https://polyhaven.com/a/' + asset_id, 'files': files}


def sizes():
    for kind, ids in [('model', MODELS), ('material', MATERIALS)]:
        for asset_id in ids:
            metadata = json.loads(art.get('https://api.polyhaven.com/files/' + asset_id))
            if kind == 'model':
                spec = metadata['gltf'][RES]['gltf']
                total = spec['size'] + sum(i['size'] for i in spec['include'].values())
            else:
                total = 0
                for channel in ['Diffuse' if 'Diffuse' in metadata else 'col_1', 'nor_gl', 'Rough']:
                    formats = metadata[channel][RES]
                    total += formats['jpg' if 'jpg' in formats else 'png']['size']
            print(f'{asset_id:28s} {total/1e6:7.2f} MB')


if __name__ == '__main__':
    if '--sizes' in sys.argv:
        sizes()
        sys.exit()
    manifest = json.loads((A / 'polyhaven-provenance.json').read_text('utf-8'))
    for kind, ids in [('model', MODELS), ('material', MATERIALS)]:
        for asset_id in ids:
            entry = fetch(kind, asset_id)
            manifest = [x for x in manifest if x['id'] != asset_id] + [entry]
    (A / 'polyhaven-provenance.json').write_text(json.dumps(manifest, indent=2) + '\n', encoding='utf-8')
