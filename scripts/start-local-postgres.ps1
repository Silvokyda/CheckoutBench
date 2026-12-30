# A dedicated local PostgreSQL cluster for the synthetic benchmark on Windows.
# Requires PostgreSQL CLI tools in PATH. Never points at an existing database.
$ErrorActionPreference = 'Stop'
$root = Split-Path $PSScriptRoot -Parent
$data = Join-Path $root '.local-pg'
$log = Join-Path $root '.local-pg.log'
foreach ($name in @('initdb','pg_ctl','psql','createdb','pg_isready')) { Get-Command $name -ErrorAction Stop | Out-Null }
if (-not (Test-Path (Join-Path $data 'PG_VERSION'))) {
    Write-Host 'Initializing dedicated local synthetic database (this can take several minutes)...'
    & initdb -D $data -U checkoutbench -A trust --no-locale -E UTF8
    if ($LASTEXITCODE -ne 0) { throw 'initdb failed' }
}
& pg_ctl -D $data status
if ($LASTEXITCODE -ne 0) {
    & pg_isready -h 127.0.0.1 -p 5433 | Out-Null
    if ($LASTEXITCODE -eq 0) { throw 'Port 5433 is already in use. Stop the conflicting service or use Docker configuration instead.' }
    & pg_ctl -D $data -l $log -o '-p 5433 -h 127.0.0.1' -w -t 60 start
    if ($LASTEXITCODE -ne 0) { throw 'Could not start local PostgreSQL' }
}
$exists = & psql -h 127.0.0.1 -p 5433 -U checkoutbench -d postgres -tA -c "SELECT 1 FROM pg_database WHERE datname='checkoutbench'"
if ($LASTEXITCODE -ne 0) { throw 'Could not query dedicated database' }
if ($exists -ne '1') {
    & createdb -h 127.0.0.1 -p 5433 -U checkoutbench checkoutbench
    if ($LASTEXITCODE -ne 0) { throw 'Could not create benchmark database' }
}
Write-Host 'Dedicated synthetic PostgreSQL ready on 127.0.0.1:5433.'
Write-Host 'Set DATABASE_URL=postgresql://checkoutbench@127.0.0.1:5433/checkoutbench'
Write-Host 'Stop with: pg_ctl -D .local-pg -m fast stop'
