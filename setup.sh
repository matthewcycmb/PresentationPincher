#!/usr/bin/env bash
set -euo pipefail

GESTURE_ARCADE="/Users/matthewchan/GestureArcade/GestureArcade"
EXT_DIR="$(cd "$(dirname "$0")" && pwd)"

echo "==> Setting up GestureSlides extension..."

# Create directories
mkdir -p "$EXT_DIR/lib" "$EXT_DIR/wasm" "$EXT_DIR/icons"

# 1. Copy gesture engine
echo "  Copying gesture-engine.js..."
cp "$GESTURE_ARCADE/packages/gesture-engine/dist/gesture-engine.js" "$EXT_DIR/lib/gesture-engine.js"

# 2. Patch CDN import to use bundled vision_bundle.mjs
echo "  Patching CDN references..."
sed -i '' \
  's|"https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.18/vision_bundle.mjs"|chrome.runtime.getURL("lib/vision_bundle.mjs")|g' \
  "$EXT_DIR/lib/gesture-engine.js"

# 3. Patch CDN WASM path default
sed -i '' \
  's|"https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.18/wasm"|chrome.runtime.getURL("wasm")|g' \
  "$EXT_DIR/lib/gesture-engine.js"

# 3b. Patch requestAnimationFrame -> setTimeout (offscreen docs don't support rAF)
sed -i '' \
  's|this._rafId = requestAnimationFrame(() => this._tick())|this._rafId = setTimeout(() => this._tick(), 33)|g' \
  "$EXT_DIR/lib/gesture-engine.js"
sed -i '' \
  's|cancelAnimationFrame(this._rafId)|clearTimeout(this._rafId)|g' \
  "$EXT_DIR/lib/gesture-engine.js"

# 4. Copy vision bundle
echo "  Copying vision_bundle.mjs..."
cp "$GESTURE_ARCADE/node_modules/@mediapipe/tasks-vision/vision_bundle.mjs" "$EXT_DIR/lib/"

# 5. Copy WASM files
echo "  Copying WASM files..."
cp "$GESTURE_ARCADE/node_modules/@mediapipe/tasks-vision/wasm/vision_wasm_internal.js" "$EXT_DIR/wasm/"
cp "$GESTURE_ARCADE/node_modules/@mediapipe/tasks-vision/wasm/vision_wasm_internal.wasm" "$EXT_DIR/wasm/"
cp "$GESTURE_ARCADE/node_modules/@mediapipe/tasks-vision/wasm/vision_wasm_nosimd_internal.js" "$EXT_DIR/wasm/"
cp "$GESTURE_ARCADE/node_modules/@mediapipe/tasks-vision/wasm/vision_wasm_nosimd_internal.wasm" "$EXT_DIR/wasm/"

# 6. Generate placeholder icons (purple #6C63FF = RGB 108, 99, 255)
echo "  Generating placeholder icons..."
EXT_DIR="$EXT_DIR" python3 - << 'PYEOF'
import struct, zlib, os

def create_png(width, height, r, g, b):
    def chunk(chunk_type, data):
        c = chunk_type + data
        return struct.pack('>I', len(data)) + c + struct.pack('>I', zlib.crc32(c) & 0xffffffff)

    header = b'\x89PNG\r\n\x1a\n'
    ihdr = chunk(b'IHDR', struct.pack('>IIBBBBB', width, height, 8, 2, 0, 0, 0))
    raw = b''
    for y in range(height):
        raw += b'\x00'  # filter none
        for x in range(width):
            # Simple circle-ish icon
            cx, cy = width / 2, height / 2
            dx, dy = x - cx, y - cy
            dist = (dx*dx + dy*dy) ** 0.5
            radius = min(width, height) * 0.4
            if dist < radius:
                raw += bytes([r, g, b])
            else:
                raw += bytes([240, 240, 240])
    idat = chunk(b'IDAT', zlib.compress(raw))
    iend = chunk(b'IEND', b'')
    return header + ihdr + idat + iend

ext_dir = os.environ.get('EXT_DIR', '.')
icons_dir = os.path.join(ext_dir, 'icons')

for size in [16, 48, 128]:
    png = create_png(size, size, 108, 99, 255)  # purple circle
    path = os.path.join(icons_dir, f'icon{size}.png')
    with open(path, 'wb') as f:
        f.write(png)
    print(f"    Created {path}")
PYEOF

echo "==> Setup complete!"
echo "    Load the extension from: $EXT_DIR"
