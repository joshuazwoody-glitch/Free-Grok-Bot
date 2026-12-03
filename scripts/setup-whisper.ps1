$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
$root = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
Set-Location $root

$python = Get-Command py.exe -ErrorAction SilentlyContinue
if (-not $python) {
  if (-not (Get-Command winget.exe -ErrorAction SilentlyContinue)) { throw 'Python 3.11 is required. Install Python 3.11 and rerun this script.' }
  Write-Host 'Installing Python 3.11 for offline dictation...'
  & winget install --id Python.Python.3.11 -e --source winget --accept-package-agreements --accept-source-agreements
  if ($LASTEXITCODE -ne 0) { throw 'Python 3.11 installation failed.' }
  $python = Get-Command py.exe -ErrorAction SilentlyContinue
}
if (-not $python) { throw 'Python launcher py.exe was not found after installation. Open a new terminal and retry.' }
& $python.Source -3.11 --version
if ($LASTEXITCODE -ne 0) { throw 'Python 3.11 is not available through the Python launcher.' }

$venvPython = Join-Path $root '.venv-whisper\Scripts\python.exe'
if (-not (Test-Path $venvPython)) {
  Write-Host 'Creating the isolated offline dictation environment...'
  & $python.Source -3.11 -m venv (Join-Path $root '.venv-whisper')
  if ($LASTEXITCODE -ne 0) { throw 'Could not create the Whisper virtual environment.' }
}
Write-Host 'Installing offline speech recognition...'
& $venvPython -m pip install --disable-pip-version-check --upgrade 'faster-whisper==1.2.1' 'av<19'
if ($LASTEXITCODE -ne 0) { throw 'Offline speech recognition dependencies failed to install.' }

$env:HF_HUB_ETAG_TIMEOUT = '30'
$env:HF_HUB_DOWNLOAD_TIMEOUT = '180'
$env:WHISPER_MODEL = if ($env:WHISPER_MODEL) { $env:WHISPER_MODEL } else { 'base' }
Write-Host "Downloading the Whisper $env:WHISPER_MODEL model for offline use..."
& $venvPython (Join-Path $root 'scripts\local-whisper.py') --warmup
if ($LASTEXITCODE -ne 0) { throw 'Whisper model download failed. Check your connection and rerun this script; partial downloads will be reused.' }
Write-Host 'Offline dictation is ready.'
