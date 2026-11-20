# ShapeCraft - Windows installer (a small window: location, key, Install).
#   irm https://shapecraft.ai/install.ps1 | iex
# No admin, nothing preinstalled. Creates a ShapeCraft control-panel shortcut.

$ErrorActionPreference = "Stop"
Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing

$base = if ($env:SHAPECRAFT_BASE_URL) { $env:SHAPECRAFT_BASE_URL } else { "https://shapecraft.ai" }
$default = Join-Path $env:LOCALAPPDATA "ShapeCraft"

$form = New-Object System.Windows.Forms.Form
$form.Text = "Install ShapeCraft"
$form.Size = New-Object System.Drawing.Size(470, 320)
$form.StartPosition = "CenterScreen"
$form.FormBorderStyle = "FixedDialog"
$form.MaximizeBox = $false; $form.MinimizeBox = $false

function Label($text, $x, $y, $w) {
    $l = New-Object System.Windows.Forms.Label
    $l.Text = $text; $l.Location = New-Object System.Drawing.Point($x, $y)
    if ($w) { $l.Size = New-Object System.Drawing.Size($w, 20) } else { $l.AutoSize = $true }
    $form.Controls.Add($l); return $l
}

$title = Label "ShapeCraft" 24 18
$title.Font = New-Object System.Drawing.Font("Segoe UI", 15, [System.Drawing.FontStyle]::Bold)

Label "Install location:" 24 62 | Out-Null
$box = New-Object System.Windows.Forms.TextBox
$box.Text = $default; $box.Location = New-Object System.Drawing.Point(24, 84); $box.Size = New-Object System.Drawing.Size(330, 24)
$form.Controls.Add($box)

$browse = New-Object System.Windows.Forms.Button
$browse.Text = "Browse..."; $browse.Location = New-Object System.Drawing.Point(360, 83); $browse.Size = New-Object System.Drawing.Size(84, 26)
$browse.Add_Click({
    $dlg = New-Object System.Windows.Forms.FolderBrowserDialog
    if ($dlg.ShowDialog() -eq [System.Windows.Forms.DialogResult]::OK) { $box.Text = (Join-Path $dlg.SelectedPath "ShapeCraft") }
})
$form.Controls.Add($browse)

Label "OpenAI API key (optional - you can add it later):" 24 122 420 | Out-Null
$keyBox = New-Object System.Windows.Forms.TextBox
$keyBox.Location = New-Object System.Drawing.Point(24, 144); $keyBox.Size = New-Object System.Drawing.Size(420, 24)
$keyBox.UseSystemPasswordChar = $true
$form.Controls.Add($keyBox)

$status = Label "This is a per-user install - no admin needed." 24 182 420
$status.ForeColor = 'DimGray'; $status.Size = New-Object System.Drawing.Size(420, 40)

$install = New-Object System.Windows.Forms.Button
$install.Text = "Install"; $install.Location = New-Object System.Drawing.Point(356, 238); $install.Size = New-Object System.Drawing.Size(88, 32)
$form.Controls.Add($install)
$form.AcceptButton = $install

$install.Add_Click({
    $install.Enabled = $false; $browse.Enabled = $false; $box.Enabled = $false; $keyBox.Enabled = $false
    $status.ForeColor = 'DimGray'
    $dir = $box.Text
    function S($t) { $status.Text = $t; [System.Windows.Forms.Application]::DoEvents() }
    function Run($file, $arglist) { & $file @arglist; if ($LASTEXITCODE -ne 0) { throw "$file exited $LASTEXITCODE" } }
    try {
        $venv = Join-Path $dir ".venv"
        # Stop a previous instance so its files aren't locked ("access denied").
        $oldpy = Join-Path $venv "Scripts\python.exe"
        $oldctrl = Join-Path $dir "app\packaging\shapecraft.py"
        if ((Test-Path $oldpy) -and (Test-Path $oldctrl)) { S("Stopping the running ShapeCraft..."); try { & $oldpy $oldctrl stop 2>$null | Out-Null } catch { } }
        Get-Process -Name python, pythonw -ErrorAction SilentlyContinue |
            Where-Object { $_.Path -and $_.Path.ToLower().StartsWith($venv.ToLower()) } |
            ForEach-Object { try { $_.Kill() } catch { } }
        Start-Sleep -Milliseconds 800

        S("Downloading ShapeCraft...")
        New-Item -ItemType Directory -Force -Path $dir | Out-Null
        $zip = Join-Path $dir "shapecraft.zip"
        Invoke-WebRequest -Uri "$base/shapecraft.zip" -OutFile $zip
        $app = Join-Path $dir "app"
        if (Test-Path $app) { Remove-Item -Recurse -Force $app }
        Expand-Archive -Force $zip $app
        Remove-Item $zip

        if (-not (Get-Command uv -ErrorAction SilentlyContinue)) {
            S("Installing uv...")
            powershell -ExecutionPolicy Bypass -NoProfile -WindowStyle Hidden -Command "irm https://astral.sh/uv/install.ps1 | iex" | Out-Null
            $env:Path = "$env:USERPROFILE\.local\bin;$env:Path"
        }

        S("Installing the engine + OpenCASCADE (a few minutes)...")
        if (-not (Test-Path (Join-Path $venv "Scripts\python.exe"))) { Run "uv" @("venv", "--python", "3.13", $venv) }
        $py = Join-Path $venv "Scripts\python.exe"
        $pyw = Join-Path $venv "Scripts\pythonw.exe"
        if (-not (Test-Path $pyw)) { $pyw = $py }
        Run "uv" @("pip", "install", "--python", $py, "--find-links", (Join-Path $app "wheels"), "cad[build123d]==0.11.9", "cad-server==0.11.9")
        Run "uv" @("pip", "install", "--python", $py, "-r", (Join-Path $app "studio\requirements.txt"))

        # Save the key (entered here, so no prompt later).
        if ($keyBox.Text.Trim().Length -gt 0) {
            $cfgDir = Join-Path $env:APPDATA "ShapeCraft"
            New-Item -ItemType Directory -Force -Path $cfgDir | Out-Null
            (@{ openai_api_key = $keyBox.Text.Trim() } | ConvertTo-Json) | Set-Content -Path (Join-Path $cfgDir "config.json") -Encoding UTF8
        }

        S("Creating shortcuts...")
        $ctrl = Join-Path $app "packaging\shapecraft.py"
        $ws = New-Object -ComObject WScript.Shell
        foreach ($loc in @([Environment]::GetFolderPath('Desktop'), [Environment]::GetFolderPath('Programs'))) {
            try {
                $lnk = $ws.CreateShortcut((Join-Path $loc "ShapeCraft.lnk"))
                $lnk.TargetPath = $pyw; $lnk.Arguments = "`"$ctrl`" gui"; $lnk.WorkingDirectory = $app; $lnk.Save()
            } catch { }
        }

        S("Done. Opening ShapeCraft...")
        Start-Process $pyw -ArgumentList "`"$ctrl`" gui" -WorkingDirectory $app
        Start-Sleep -Milliseconds 600
        $form.Close()
    } catch {
        $status.ForeColor = 'Firebrick'
        $status.Text = "Failed: " + $_.Exception.Message
        $install.Enabled = $true; $browse.Enabled = $true; $box.Enabled = $true; $keyBox.Enabled = $true
    }
})

[void]$form.ShowDialog()
