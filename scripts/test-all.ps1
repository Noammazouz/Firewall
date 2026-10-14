# Runs every test in the repo: node-service (Jest) + python-rule-service (pytest).
#
#   .\scripts\test-all.ps1
#
# PowerShell twin of test-all.sh, for running from a normal Windows shell without
# switching to Git Bash. Kept deliberately literal rather than shelling out to bash, so
# it works on a machine with no Git Bash at all.
#
# Written for Windows PowerShell 5.1: no `&&`, no `||`, no ternary, no `??`. Those are
# PowerShell 7+ and are parser errors here, which is exactly the trip-up that motivated
# this file.
#
# Starts the dev database if it is not already up - 6 of the Python tests are integration
# tests against real Postgres by design. The container is left running afterwards;
# stopping something the caller may have started themselves would be a surprise.

$ErrorActionPreference = 'Continue'   # a failing suite must not abort the run before the
                                      # other one reports; status is accumulated instead

$RepoRoot = Split-Path -Parent $PSScriptRoot
Set-Location $RepoRoot

$ComposeArgs = @('compose', '--env-file', '.env.dev', '-f', 'docker-compose.dev.yml')

$Python = Join-Path $RepoRoot 'python-rule-service\venv\Scripts\python.exe'
if (-not (Test-Path $Python)) {
    Write-Host "Python venv not found at $Python" -ForegroundColor Red
    Write-Host "Create it with: python -m venv venv  (inside python-rule-service/)"
    exit 1
}

function Write-Banner {
    param([string]$Text)
    Write-Host ""
    Write-Host "=== $Text ===" -ForegroundColor Cyan
}

function Import-EnvFile {
    <#
        Sets process environment variables from a KEY=VALUE file.

        PowerShell has no `source`, and python-rule-service/src/main/settings.py reads
        os.environ with its model_config pointing at a literal .env that does not exist
        here. Without this the integration tests fail on configuration validation, which
        looks nothing like the database problem a reader would assume.
    #>
    param([string]$Path)

    if (-not (Test-Path $Path)) {
        Write-Host "  missing env file: $Path" -ForegroundColor Yellow
        return
    }

    Get-Content $Path | ForEach-Object {
        $line = $_.Trim()
        if ($line -eq '') { return }
        if ($line.StartsWith('#')) { return }

        $split = $line.IndexOf('=')
        if ($split -lt 1) { return }

        $name = $line.Substring(0, $split).Trim()
        $value = $line.Substring($split + 1).Trim()

        # Strip one layer of surrounding quotes, which .env files often carry and which
        # would otherwise become part of the value (a quoted password would not match).
        if ($value.Length -ge 2) {
            $quoted = ($value.StartsWith('"') -and $value.EndsWith('"')) -or
                      ($value.StartsWith("'") -and $value.EndsWith("'"))
            if ($quoted) { $value = $value.Substring(1, $value.Length - 2) }
        }

        Set-Item -Path "Env:$name" -Value $value
    }
}

# ---- Node: 159 tests, needs no database ----------------------------------------------
Write-Banner 'node-service (Jest)'
Push-Location (Join-Path $RepoRoot 'node-service')
npm test
$NodeStatus = $LASTEXITCODE
Pop-Location

# ---- Database: required by the 6 Python integration tests ----------------------------
Write-Banner 'dev database'
$Running = & docker @ComposeArgs ps --status running --format '{{.Service}}'
if ($Running -contains 'db') {
    Write-Host 'already running'
} else {
    Write-Host 'not running - starting it'
    & docker @ComposeArgs up -d db
    if ($LASTEXITCODE -ne 0) {
        Write-Host 'could not start the database' -ForegroundColor Red
        exit 1
    }
}

# pg_isready rather than a fixed sleep: the container reports "running" the moment the
# process starts, well before Postgres accepts connections. Polling turns a guessed
# delay into an observed condition.
Write-Host -NoNewline 'waiting for postgres'
$Ready = $false
foreach ($attempt in 1..30) {
    & docker @ComposeArgs exec -T db pg_isready -q
    if ($LASTEXITCODE -eq 0) { $Ready = $true; break }
    Write-Host -NoNewline '.'
    Start-Sleep -Seconds 1
}
if ($Ready) {
    Write-Host ' - ready'
} else {
    Write-Host ' - TIMED OUT' -ForegroundColor Red
    Write-Host 'Postgres did not accept connections in 30s. Integration tests would hang, not fail.'
    exit 1
}

# ---- Python: 111 tests (105 unit + 6 integration) --------------------------------------
Write-Banner 'python-rule-service (pytest)'
Import-EnvFile (Join-Path $RepoRoot '.env.dev')                      # shared POSTGRES_*
Import-EnvFile (Join-Path $RepoRoot 'python-rule-service\.env.dev')  # ENV/LOG_LEVEL/DB location

# Compose publishes Postgres on the host at 5433; python-rule-service/.env.dev already
# says localhost:5433 for exactly this case, so no override is needed here - unlike
# inside the compose network, where DB_HOST becomes the `db` service name.
Push-Location (Join-Path $RepoRoot 'python-rule-service')
& $Python -m pytest
$PythonStatus = $LASTEXITCODE
Pop-Location

# ---- Summary -------------------------------------------------------------------------
Write-Banner 'summary'
if ($NodeStatus -eq 0) {
    Write-Host '  node-service          PASS' -ForegroundColor Green
} else {
    Write-Host "  node-service          FAIL (exit $NodeStatus)" -ForegroundColor Red
}
if ($PythonStatus -eq 0) {
    Write-Host '  python-rule-service   PASS' -ForegroundColor Green
} else {
    Write-Host "  python-rule-service   FAIL (exit $PythonStatus)" -ForegroundColor Red
}

Write-Host ''
if ($NodeStatus -ne 0 -or $PythonStatus -ne 0) {
    Write-Host 'One or more suites failed.' -ForegroundColor Red
    exit 1
}
Write-Host 'All suites passed.' -ForegroundColor Green
exit 0
