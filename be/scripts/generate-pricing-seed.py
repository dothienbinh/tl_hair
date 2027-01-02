#!/usr/bin/env python3
"""Convert the reviewed JSON product and THDE tables into build-safe TS data."""
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SEED = ROOT / 'src' / 'pricing' / 'seed'

def encode(name: str, path: Path) -> str:
    value = json.loads(path.read_text(encoding='utf-8'))
    encoded = json.dumps(json.dumps(value, ensure_ascii=False, separators=(',', ':')), ensure_ascii=False)
    return f'export const {name}: any = JSON.parse({encoded});\n'

out = '/* Generated from pricing/seed/*.json by scripts/generate-pricing-seed.py. */\n'
out += encode('PRODUCT_SEED', SEED / 'products.json')
out += encode('SHIPPING_SEED', SEED / 'shipping.json')
(ROOT / 'src' / 'pricing' / 'verified-seed.ts').write_text(out, encoding='utf-8')
print('Generated src/pricing/verified-seed.ts')
