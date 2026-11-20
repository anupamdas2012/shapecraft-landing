#!/usr/bin/env bash
# ShapeCraft - macOS / Linux installer:
#   curl -fsSL https://shapecraft.ai/install.sh | bash
#
# Asks where to install (native folder picker on macOS, with a good default),
# sets up the engine, adds a ShapeCraft launcher, and opens the control panel.
# Nothing preinstalled. First install downloads Python + OpenCASCADE (a few minutes).
set -euo pipefail

base="${SHAPECRAFT_BASE_URL:-https://shapecraft.ai}"
default="$HOME/Library/Application Support/ShapeCraft"
[ "$(uname -s)" = "Darwin" ] || default="$HOME/.shapecraft"

# Pick an install location (native folder dialog on macOS); fall back to default.
dir="$default"
if command -v osascript >/dev/null 2>&1; then
  chosen=$(osascript <<'OSA' 2>/dev/null || true
try
  set f to choose folder with prompt "Choose where to install ShapeCraft (a ShapeCraft folder is created here):"
  POSIX path of f
end try
OSA
)
  [ -n "$chosen" ] && dir="${chosen%/}/ShapeCraft"
fi

echo "Installing to: $dir"
app="$dir/app"
mkdir -p "$dir"
echo "Downloading ShapeCraft..."
curl -fsSL "$base/shapecraft.zip" -o "$dir/shapecraft.zip"
rm -rf "$app"; mkdir -p "$app"
unzip -q -o "$dir/shapecraft.zip" -d "$app"
rm -f "$dir/shapecraft.zip"

if ! command -v uv >/dev/null 2>&1; then
  echo "Installing uv..."
  curl -LsSf https://astral.sh/uv/install.sh | sh
  export PATH="$HOME/.local/bin:$PATH"
fi

echo "Installing the engine + OpenCASCADE (a few minutes the first time)..."
uv venv --python 3.13 "$dir/.venv"
py="$dir/.venv/bin/python"
uv pip install --python "$py" --find-links "$app/wheels" "cad[build123d]==0.11.9" "cad-server==0.11.9"
uv pip install --python "$py" -r "$app/studio/requirements.txt"

ctrl="$app/packaging/shapecraft.py"
if [ -d "$HOME/Desktop" ]; then
  launcher="$HOME/Desktop/ShapeCraft.command"
  cat > "$launcher" <<EOF
#!/usr/bin/env bash
exec "$py" "$ctrl" gui
EOF
  chmod +x "$launcher"
fi

echo "Opening ShapeCraft..."
exec "$py" "$ctrl" gui
