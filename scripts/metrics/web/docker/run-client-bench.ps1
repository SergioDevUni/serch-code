[CmdletBinding()]
param(
  [string]$Repo = '',
  [string]$BaselineRef = '',
  [string]$CandidateRef = 'HEAD',
  [ValidateSet('iterate', 'renders', 'prod', 'custom')]
  [string]$Preset = 'iterate',
  [ValidatePattern('^[a-zA-Z0-9,_-]*$')]
  [string]$Cases = '',
  [ValidatePattern('^[a-zA-Z0-9,_-]*$')]
  [string]$Loads = '',
  [int]$Rounds = 0,
  [int]$SwitchRounds = 0,
  [switch]$Trace,
  [int]$Soak = -1,
  [switch]$Renders,
  [switch]$Unminified,
  [switch]$SkipBuild,
  [int]$Cpus = 0,
  [string]$Memory = '10g',
  [string]$ShmSize = '2g',
  [int]$NodeMaxOldSpaceMb = 6144,
  [string]$Image = '',
  [switch]$RebuildImage,
  [string]$ContainerName = '',
  [string]$OutDir = '',
  [switch]$DryRun
)

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

if (-not $Repo) {
  $Repo = (Resolve-Path (Join-Path $PSScriptRoot '..\..\..\..')).Path
} else {
  $Repo = (Resolve-Path $Repo).Path
}

if ($Cpus -le 0) {
  $Cpus = [Math]::Max(4, [Math]::Min(8, [Environment]::ProcessorCount - 4))
}

$rootPkg = Get-Content (Join-Path $Repo 'package.json') -Raw | ConvertFrom-Json
$scriptsPkg = Get-Content (Join-Path $Repo 'scripts\package.json') -Raw | ConvertFrom-Json
$nodeVersion = "$($rootPkg.engines.node)".Trim()
$pnpmVersion = ("$($rootPkg.packageManager)" -replace '^pnpm@', '').Trim()
$pwVersion = "$($scriptsPkg.dependencies.'playwright-core')".Trim()

if (-not $Image) {
  $Image = "t3code-bench:${nodeVersion}-${pnpmVersion}-${pwVersion}"
}

function Resolve-CommitSha([string]$RepoPath, [string]$Ref) {
  $sha = & git -C $RepoPath rev-parse --verify "$Ref^{commit}" 2>$null
  if ($LASTEXITCODE -ne 0 -or -not $sha) {
    throw "Failed to resolve ref '$Ref' in '$RepoPath'."
  }
  return $sha.Trim()
}

$candidateSha = Resolve-CommitSha $Repo $CandidateRef
$isAb = -not [string]::IsNullOrWhiteSpace($BaselineRef)
$baselineSha = if ($isAb) { Resolve-CommitSha $Repo $BaselineRef } else { '' }

switch ($Preset) {
  'iterate' {
    if (-not $Cases) { $Cases = 'short,long,diff' }
    if (-not $Loads) { $Loads = 'none' }
    if ($Rounds -le 0) { $Rounds = 1 }
    if ($SwitchRounds -le 0) { $SwitchRounds = 2 }
    if ($Soak -lt 0) { $Soak = 0 }
  }
  'renders' {
    if (-not $Loads) { $Loads = 'none' }
    if ($Rounds -le 0) { $Rounds = 2 }
    if ($SwitchRounds -le 0) { $SwitchRounds = 2 }
    if ($Soak -lt 0) { $Soak = 0 }
    if (-not $PSBoundParameters.ContainsKey('Renders')) { $Renders = $true }
    if (-not $PSBoundParameters.ContainsKey('Unminified')) { $Unminified = $true }
  }
  'prod' {
    if (-not $Loads) { $Loads = 'thread,welcome' }
    if ($Rounds -le 0) { $Rounds = 2 }
    if ($SwitchRounds -le 0) { $SwitchRounds = 3 }
    if ($Soak -lt 0) { $Soak = 5 }
    if (-not $PSBoundParameters.ContainsKey('Trace')) { $Trace = $true }
  }
  'custom' {
    if (-not $Loads) { $Loads = 'none' }
    if ($Rounds -le 0) { $Rounds = 1 }
    if ($SwitchRounds -le 0) { $SwitchRounds = 2 }
    if ($Soak -lt 0) { $Soak = 0 }
  }
}

if (-not $OutDir) {
  $stamp = Get-Date -Format 'yyyyMMdd-HHmmss'
  $OutDir = Join-Path $Repo ".t3\bench-runs\$stamp-$Preset"
}

$metricsArgs = @()
if ($isAb) {
  $metricsArgs += 'ab'
} else {
  $metricsArgs += 'run'
}
if ($Cases) { $metricsArgs += @('--cases', $Cases) }
if ($Loads) { $metricsArgs += @('--loads', $Loads) }
$metricsArgs += @('--switch-rounds', "$SwitchRounds")
if ($isAb) { $metricsArgs += @('--rounds', "$Rounds") }
if ($Trace) { $metricsArgs += '--trace' }
if ($Soak -gt 0) { $metricsArgs += @('--soak', "$Soak") }
if ($Renders) { $metricsArgs += '--renders' }
if ($Unminified) { $metricsArgs += '--unminified' }
if ($SkipBuild) { $metricsArgs += '--skip-build' }

if ($isAb) {
  $metricsArgs += @('--out-dir', '/tmp/bench-out', '/work-local/baseline', '/work-local/candidate')
} else {
  $metricsArgs += @('--out', '/tmp/bench-out/result.json', '--checkout', '/work-local/candidate')
}

$repoMount = ($Repo -replace '\\', '/')
$outMount = ($ExecutionContext.SessionState.Path.GetUnresolvedProviderPathFromPSPath($OutDir) -replace '\\', '/')

$commonDockerFlags = @(
  '--init',
  "--cpus=$Cpus",
  "--memory=$Memory",
  "--shm-size=$ShmSize",
  '-e', "RAYON_NUM_THREADS=$Cpus",
  '-e', "NODE_OPTIONS=--max-old-space-size=$NodeMaxOldSpaceMb",
  '-v', "${repoMount}:/repo:ro",
  '-v', 't3code-bench-pnpm-store:/pnpm-store'
)
if (-not $ContainerName) {
  $commonDockerFlags += @('-v', "${outMount}:/out")
}

$metricsCmd = $metricsArgs -join ' '
$buildKey = "$baselineSha-$candidateSha-$Unminified"

$containerScript = @"
set -eu
mkdir -p /tmp/bench-out /work-local
copy_out() {
  rc=`$?
  if [ -d /out ]; then cp -a /tmp/bench-out/. /out/; fi
  exit `$rc
}
trap copy_out EXIT
rm -rf /tmp/bench-out/*
if [ "$SkipBuild" = True ] && [ "`$(cat /tmp/bench-build 2>/dev/null || true)" != "$buildKey" ]; then
  echo 'No matching successful build. Run again without -SkipBuild.' >&2
  exit 1
fi
rm -f /tmp/bench-build

sync_checkout() {
  dir="`$1"
  sha="`$2"
  current=""
  if [ -d "`$dir/.git" ]; then
    current=`$(git -C "`$dir" rev-parse HEAD 2>/dev/null || true)
  fi
  if [ "`$current" != "`$sha" ]; then
    rm -rf "`$dir"
    mkdir -p "`$dir"
    git -C "`$dir" init -q
    git -C "`$dir" fetch -q --upload-pack="git -c uploadpack.allowAnySHA1InWant=true upload-pack" --depth=1 /repo "`$sha"
    git -C "`$dir" checkout -q -f FETCH_HEAD
  fi
  cd "`$dir"
  if [ ! -d node_modules ] || [ "`$current" != "`$sha" ]; then
    pnpm install --frozen-lockfile --prefer-offline --store-dir /pnpm-store
  fi
}

$(if ($isAb) { "sync_checkout /work-local/baseline $baselineSha" } else { "# single-checkout run" })
sync_checkout /work-local/candidate $candidateSha

cd /work-local/candidate
pnpm exec vp run report:client $metricsCmd
echo "$buildKey" > /tmp/bench-build
"@
$containerScriptUnix = $containerScript -replace "`r`n", "`n"

if ($DryRun) {
  Write-Host "Repo:          $Repo"
  Write-Host "Preset:        $Preset"
  Write-Host "Mode:          $(if ($isAb) { 'ab' } else { 'run' })"
  if ($isAb) { Write-Host "Baseline SHA:  $baselineSha ($BaselineRef)" }
  Write-Host "Candidate SHA: $candidateSha ($CandidateRef)"
  Write-Host "Toolchain:     node=$nodeVersion pnpm=$pnpmVersion playwright=$pwVersion"
  Write-Host "OutDir:        $OutDir"
  Write-Host "Image:         $Image"
  Write-Host "Container:     $(if ($ContainerName) { $ContainerName } else { '<ephemeral --rm>' })"
  Write-Host "Docker flags:  $($commonDockerFlags -join ' ')"
  Write-Host "Metrics cmd:   pnpm exec vp run report:client $metricsCmd"
  exit 0
}

$imgExists = & docker images -q $Image 2>$null
if ($RebuildImage -or -not $imgExists) {
  & docker build `
    --build-arg "NODE_VERSION=$nodeVersion" `
    --build-arg "PNPM_VERSION=$pnpmVersion" `
    --build-arg "PLAYWRIGHT_VERSION=$pwVersion" `
    -t $Image `
    $PSScriptRoot
  if ($LASTEXITCODE -ne 0) { throw "Failed to build Docker image '$Image'." }
}

New-Item -ItemType Directory -Force -Path $OutDir | Out-Null
$logPath = Join-Path $OutDir 'bench.log'

$scriptBytes = [System.Text.Encoding]::UTF8.GetBytes($containerScriptUnix)
$scriptB64 = [Convert]::ToBase64String($scriptBytes)
$execCmd = "echo $scriptB64 | base64 -d | sh"

if ($ContainerName) {
  $imageId = & docker image inspect --format '{{.Id}}' $Image
  if ($LASTEXITCODE -ne 0) { throw "Cannot inspect image '$Image'." }
  $config = "$imageId $($commonDockerFlags -join ' ')"
  $existing = & docker ps -a --filter "name=^/$([regex]::Escape($ContainerName))$" --format '{{.State}}'
  if ($LASTEXITCODE -ne 0) { throw "Cannot list containers." }
  if (-not $existing) {
    $createArgs = @('run', '-d', '--name', $ContainerName, '--label', "t3code.bench=$config") + $commonDockerFlags + @($Image, 'sleep', 'infinity')
    & docker @createArgs | Out-Null
    if ($LASTEXITCODE -ne 0) { throw "Failed to create persistent container '$ContainerName'." }
  } else {
    $saved = & docker inspect --format '{{index .Config.Labels "t3code.bench"}}' $ContainerName
    if ($LASTEXITCODE -ne 0 -or $saved -cne $config) {
      throw "Container '$ContainerName' has different settings. Choose another -ContainerName."
    }
    if ($existing.Trim() -ne 'running') {
      & docker start $ContainerName | Out-Null
      if ($LASTEXITCODE -ne 0) { throw "Failed to start persistent container '$ContainerName'." }
    }
  }
  & docker exec -i $ContainerName sh -c $execCmd 2>&1 | Tee-Object -FilePath $logPath
  $result = $LASTEXITCODE
  if ($result -ne 0) { exit $result }
  & docker cp "${ContainerName}:/tmp/bench-out/." $outMount
  exit $LASTEXITCODE
} else {
  $runArgs = @('run', '--rm') + $commonDockerFlags + @($Image, 'sh', '-c', $execCmd)
  & docker @runArgs 2>&1 | Tee-Object -FilePath $logPath
  exit $LASTEXITCODE
}
