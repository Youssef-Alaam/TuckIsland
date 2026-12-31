# Builds dist\Tuck-Setup.exe and its checksum. Usage: scripts\release.ps1
$ErrorActionPreference = 'Stop'
$root = Split-Path $PSScriptRoot
Push-Location $root
try {
    New-Item -ItemType Directory -Force dist | Out-Null
    cargo build --release --bin tuck-guard; if ($LASTEXITCODE) { throw 'the guard did not build' }
    Copy-Item target\release\tuck-guard.exe dist\tuck-guard.exe -Force
    cargo build --release --bin tuck; if ($LASTEXITCODE) { throw 'tuck.exe did not build' }
    $env:TUCK_EXE = "$root\target\release\tuck.exe"
    cargo build --release --bin tuck-setup --features setup; if ($LASTEXITCODE) { throw 'the installer did not build' }
    Copy-Item target\release\tuck-setup.exe dist\Tuck-Setup.exe -Force
    $h = (Get-FileHash dist\Tuck-Setup.exe -Algorithm SHA256).Hash.ToLower()
    Set-Content dist\checksums.txt "$h  Tuck-Setup.exe" -Encoding ascii
    Get-Item dist\Tuck-Setup.exe | Select-Object Name, Length
} finally { Pop-Location }
