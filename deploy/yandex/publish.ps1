param(
  [Parameter(Mandatory)] [string] $Yc,
  [Parameter(Mandatory)] [string] $KeyDirectory
)
$ErrorActionPreference = 'Stop'
Set-Location (Join-Path $PSScriptRoot '../..')
npm run build
if ($LASTEXITCODE) { exit $LASTEXITCODE }

$stage = Join-Path $env:TEMP ('life-galaxy-cloud-' + [guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory $stage | Out-Null
& node_modules/.bin/esbuild.cmd deploy/yandex/cloud.ts --bundle --platform=node --format=cjs --packages=external "--outfile=$stage/cloud.cjs"
if ($LASTEXITCODE) { exit $LASTEXITCODE }
Copy-Item deploy/yandex/index.cjs (Join-Path $stage 'index.js')
Copy-Item deploy/yandex/package.json,deploy/yandex/package-lock.json $stage
Copy-Item dist (Join-Path $stage 'web') -Recurse
Compress-Archive -Path "$stage/*" -DestinationPath ($stage + '.zip')

$access = [IO.File]::ReadAllText((Join-Path $KeyDirectory 'cloud-access-key.txt')).Trim()
$worker = [IO.File]::ReadAllText((Join-Path $KeyDirectory 'cloud-worker-key.txt')).Trim()
if ($access -notmatch '^[a-f0-9]{64}$' -or $worker -notmatch '^[a-f0-9]{64}$' -or $worker -eq $access) {
  throw 'Separate 32-byte hexadecimal keys are required.'
}
$database = & $Yc ydb database get --id etnul6ejjgk6rphndt5o --format json | ConvertFrom-Json
if (!$database.endpoint) { throw 'Life Galaxy YDB address is unavailable.' }
$origin = 'https://d5dtkmg37pom11uf1gg7.pzzsjmlr.apigw.yandexcloud.net'
$config = "YDB_CONNECTION_STRING=$($database.endpoint),LIFE_GALAXY_ACCESS_KEY=$access,LIFE_GALAXY_WORKER_KEY=$worker,LIFE_GALAXY_ORIGIN=$origin"
$output = & $Yc serverless function version create --function-id d4en7odado6magd31jvm --runtime nodejs22 --entrypoint index.handler --memory 256MB --execution-timeout 25s --service-account-id aje0la2hjk6pp70gq37v --source-path ($stage + '.zip') --environment $config --format json 2>&1
$code = $LASTEXITCODE
if ($code) {
  $output | ForEach-Object { "$_".Replace($access,'[redacted]').Replace($worker,'[redacted]') }
  exit $code
}
($output | ConvertFrom-Json) | Select-Object id,status
