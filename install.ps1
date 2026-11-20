# ShapeCraft - Windows one-line install:
#
#   irm https://shapecraft.ai/install.ps1 | iex
#
# Downloads ShapeCraft, installs the engine (Python 3.13 + OpenCASCADE) into a
# private folder, adds a desktop icon, and opens the app. Nothing preinstalled,
# no admin. First run takes a few minutes; later launches are instant.

$ErrorActionPreference = "Stop"
$base = if ($env:SHAPECRAFT_BASE_URL) { $env:SHAPECRAFT_BASE_URL } else { "https://shapecraft.ai" }
$dir = "$env:LOCALAPPDATA\ShapeCraft"
$app = "$dir\app"
New-Item -ItemType Directory -Force -Path $dir | Out-Null

Write-Host "Downloading ShapeCraft..."
$zip = "$dir\shapecraft.zip"
Invoke-WebRequest -Uri "$base/shapecraft.zip" -OutFile $zip
if (Test-Path $app) { Remove-Item -Recurse -Force $app }
Expand-Archive -Force $zip $app
Remove-Item $zip

if (-not (Get-Command uv -ErrorAction SilentlyContinue)) {
    Write-Host "Installing uv..."
    powershell -ExecutionPolicy Bypass -c "irm https://astral.sh/uv/install.ps1 | iex"
    $env:Path = "$env:USERPROFILE\.local\bin;$env:Path"
}

Write-Host "Installing the engine + OpenCASCADE (a few minutes the first time)..."
uv venv --python 3.13 "$dir\.venv"
$py = "$dir\.venv\Scripts\python.exe"
uv pip install --python $py --find-links "$app\wheels" "cad[build123d]==0.11.9" "cad-server==0.11.9"
uv pip install --python $py -r "$app\studio\requirements.txt"

# Desktop + Start Menu shortcuts -> the launcher. Best-effort, and safe when the
# Desktop is redirected to OneDrive (GetFolderPath resolves the real location).
try {
    $ws = New-Object -ComObject WScript.Shell
    $locs = @(
        (Join-Path ([Environment]::GetFolderPath('Desktop')) 'ShapeCraft.lnk'),
        (Join-Path ([Environment]::GetFolderPath('Programs')) 'ShapeCraft.lnk')
    )
    foreach ($loc in $locs) {
        $lnk = $ws.CreateShortcut($loc)
        $lnk.TargetPath = $py
        $lnk.Arguments = "`"$app\packaging\launcher.py`""
        $lnk.WorkingDirectory = $app
        $lnk.Save()
    }
} catch {
    Write-Host "(Skipped the desktop shortcut; you can still launch from the installer.)"
}

Write-Host "Starting ShapeCraft..."
& $py "$app\packaging\launcher.py"
