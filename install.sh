#!/usr/bin/env bash
# ShapeCraft - macOS / Linux one-line install:
#
#   curl -fsSL https://shapecraft.ai/install.sh | bash
#
# Downloads ShapeCraft, installs the engine (Python 3.13 + OpenCASCADE) into a
# private folder, adds a launcher, and opens the app. Nothing preinstalled.
# First run takes a few minutes; later launches are instant.
set -euo pipefail

base="${SHAPECRAFT_BASE_URL:-https://shapecraft.ai}"
home="$HOME/.shapecraft"
app="$home/app"
mkdir -p "$home"

echo "Downloading ShapeCraft..."
curl -fsSL "$base/shapecraft.zip" -o "$home/shapecraft.zip"
rm -rf "$app"; mkdir -p "$app"
unzip -q -o "$home/shapecraft.zip" -d "$app"
rm -f "$home/shapecraft.zip"

if ! command -v uv >/dev/null 2>&1; then
  echo "Installing uv..."
  curl -LsSf https://astral.sh/uv/install.sh | sh
  export PATH="$HOME/.local/bin:$PATH"
fi

echo "Installing the engine + OpenCASCADE (a few minutes the first time)..."
uv venv --python 3.13 "$home/.venv"
py="$home/.venv/bin/python"
uv pip install --python "$py" --find-links "$app/wheels" "cad[build123d]==0.11.9" "cad-server==0.11.9"
uv pip install --python "$py" -r "$app/studio/requirements.txt"

# A double-clickable launcher on the Desktop for next time.
launcher="$HOME/Desktop/ShapeCraft.command"
if [ -d "$HOME/Desktop" ]; then
  cat > "$launcher" <<EOF
#!/usr/bin/env bash
exec "$py" "$app/packaging/launcher.py"
EOF
  chmod +x "$launcher"
fi

echo "Starting ShapeCraft..."
exec "$py" "$app/packaging/launcher.py"
