# Runs every test in the repo: node-service (Jest) + frontend (type check, Jest) + python-rule-service (pytest).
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
# Starts the dev database if it is not already up - 40 of the Python tests are integration
# tests against real Postgres by design. The container is left running afterwards;
# stopping something the caller may have started themselves would be a surprise.
#
# Leaves the calling terminal as it found it. `.\scripts\test-all.ps1` runs in the
# caller's own process, so every variable Import-EnvFile sets would otherwise outlive the
# script - and a real env var beats both dotenv and pydantic-settings' env files, so a
# service started next in the same terminal with the .env.prod files would silently run
# with these dev values. The previous values and the current directory are restored in a
# `finally`, which also runs on Ctrl+C. The suites run inside Invoke-AllSuites so that
# no `exit` happens before that restore.

$ErrorActionPreference = 'Continue'   # a failing suite must not abort the run before the
                                      # others report; status is accumulated instead

$RepoRoot = Split-Path -Parent $PSScriptRoot
$ComposeArgs = @('compose', '--env-file', '.env.dev', '-f', 'docker-compose.dev.yml')
$Python = Join-Path $RepoRoot 'python-rule-service\venv\Scripts\python.exe'

# Name -> the value it had before this script, or $null if it was unset. Filled by
# Import-EnvFile on first touch of each name, replayed by Restore-Environment.
$script:SavedEnv = @{}
$script:ExitCode = 1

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

        if (-not $script:SavedEnv.ContainsKey($name)) {
            $script:SavedEnv[$name] = [Environment]::GetEnvironmentVariable($name, 'Process')
        }
        Set-Item -Path "Env:$name" -Value $value
    }
}

function Restore-Environment {
    <# Puts back every variable Import-EnvFile changed: the old value, or unset. #>
    foreach ($name in $script:SavedEnv.Keys) {
        $previous = $script:SavedEnv[$name]
        if ($null -eq $previous) {
            Remove-Item -Path "Env:$name" -ErrorAction SilentlyContinue
        } else {
            Set-Item -Path "Env:$name" -Value $previous
        }
    }
}

function Invoke-AllSuites {
    <# Runs everything and sets $script:ExitCode. Returns early instead of calling exit. #>
    Set-Location $RepoRoot

    if (-not (Test-Path $Python)) {
        Write-Host "Python venv not found at $Python" -ForegroundColor Red
        Write-Host "Create it with: python -m venv venv  (inside python-rule-service/)"
        return
    }

    # ---- Node: 652 tests, needs no database ------------------------------------------
    Write-Banner 'node-service (Jest)'
    Push-Location (Join-Path $RepoRoot 'node-service')
    npm test
    $NodeStatus = $LASTEXITCODE
    Pop-Location

    # ---- Front end: type check, then 497 tests; needs no database and no API ----------
    Write-Banner 'frontend (tsc, Jest)'
    Push-Location (Join-Path $RepoRoot 'frontend')
    npm run typecheck
    $FrontendStatus = $LASTEXITCODE
    if ($FrontendStatus -eq 0) {
        npm test
        $FrontendStatus = $LASTEXITCODE
    }
    Pop-Location

    # ---- Database: required by the 40 Python integration tests ------------------------
    Write-Banner 'dev database'
    $Running = & docker @ComposeArgs ps --status running --format '{{.Service}}'
    if ($Running -contains 'db') {
        Write-Host 'already running'
    } else {
        Write-Host 'not running - starting it'
        & docker @ComposeArgs up -d db
        if ($LASTEXITCODE -ne 0) {
            Write-Host 'could not start the database' -ForegroundColor Red
            return
        }
    }

    # pg_isready rather than a fixed sleep: the container reports "running" the moment
    # the process starts, well before Postgres accepts connections. Polling turns a
    # guessed delay into an observed condition.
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
        return
    }

    # ---- Python: 669 tests (629 unit + 40 integration) ----------------------------------
    Write-Banner 'python-rule-service (pytest)'
    Import-EnvFile (Join-Path $RepoRoot '.env.dev')                      # shared POSTGRES_*
    Import-EnvFile (Join-Path $RepoRoot 'python-rule-service\.env.dev')  # ENV/LOG_LEVEL/DB location

    # Compose publishes Postgres on the host at 5433; python-rule-service/.env.dev already
    # says localhost:5433 for exactly this case, so no override is needed here - unlike
    # inside the compose network, where DB_HOST becomes the `db` service name.
    Push-Location (Join-Path $RepoRoot 'python-rule-service')
    # Type gate first (Project 9, plan ruling 19): strict mypy over src/, needs no database.
    & $Python -m mypy src
    $PythonStatus = $LASTEXITCODE
    if ($PythonStatus -eq 0) {
        & $Python -m pytest
        $PythonStatus = $LASTEXITCODE
    }
    Pop-Location

    # ---- Summary ---------------------------------------------------------------------
    Write-Banner 'summary'
    if ($NodeStatus -eq 0) {
        Write-Host '  node-service          PASS' -ForegroundColor Green
    } else {
        Write-Host "  node-service          FAIL (exit $NodeStatus)" -ForegroundColor Red
    }
    if ($FrontendStatus -eq 0) {
        Write-Host '  frontend              PASS' -ForegroundColor Green
    } else {
        Write-Host "  frontend              FAIL (exit $FrontendStatus)" -ForegroundColor Red
    }
    if ($PythonStatus -eq 0) {
        Write-Host '  python-rule-service   PASS' -ForegroundColor Green
    } else {
        Write-Host "  python-rule-service   FAIL (exit $PythonStatus)" -ForegroundColor Red
    }

    Write-Host ''
    if ($NodeStatus -ne 0 -or $FrontendStatus -ne 0 -or $PythonStatus -ne 0) {
        Write-Host 'One or more suites failed.' -ForegroundColor Red
        return
    }
    Write-Host 'All suites passed.' -ForegroundColor Green
    $script:ExitCode = 0
}

$OriginalLocation = Get-Location
try {
    Invoke-AllSuites
} finally {
    Restore-Environment
    Set-Location $OriginalLocation
}
exit $script:ExitCode
