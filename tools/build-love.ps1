# Build products are kept outside Git. Build dependencies do not ship as runtime tools.
param(
    [Parameter(Mandatory)][string]$Kit,
    [Parameter(Mandatory)][string]$Source,
    [Parameter(Mandatory)][string]$Out
)
$ErrorActionPreference = 'Stop'
$PSNativeCommandUseErrorActionPreference = $true
$Kit = (Resolve-Path -LiteralPath $Kit).Path
$Source = (Resolve-Path -LiteralPath $Source).Path
$Out = (New-Item -ItemType Directory -Path $Out -Force).FullName
$suffix = if ($IsWindows) { '.exe' } else { '' }
$compiler = Join-Path $Kit "bin/lovec$suffix"
$env:BLOOD_STD_STORE = Join-Path $Kit 'std-store'
$work = Join-Path ([IO.Path]::GetTempPath()) ("wayz-" + [guid]::NewGuid())
$env:BLOOD_DB = Join-Path $work 'db'
$workspace = (New-Item -Path "$work/app" -ItemType Directory).FullName
$packages = New-Item -Path "$workspace/pkg" -ItemType Directory
$base = Join-Path $PSScriptRoot '../native'
Copy-Item -Path "$base/window/*" -Destination $workspace -Recurse
Copy-Item -Path "$base/snapshot" -Destination $workspace -Recurse
Copy-Item -Path "$base/render" -Destination $workspace -Recurse
foreach ($pkg in 'verify','abi','color','gpu','motion','ui','image') {
    Copy-Item -LiteralPath "$Source/pkg/$pkg" -Destination $packages.FullName -Recurse
}
Push-Location $workspace
try {
    & $compiler load --stage-only .
    foreach ($entry in 'render','viewer') {
        & $compiler test $entry
        & $compiler lint $entry
        if ($entry -eq "render") { $entry = "snapshot"; & $compiler lint $entry }
        $file = if ($entry -eq 'viewer') { 'wayz-window' } else { 'wayz-render' }
        & $compiler build $entry --release -o "$Out/$file$suffix"
        if (!(Test-Path "$Out/$file$suffix")) { throw "Missing $file" }
    }
} finally {
    Pop-Location
    if ($work -and (Split-Path $work -Leaf) -match '^wayz-[a-f0-9-]{36}$') {
        [IO.Directory]::Delete($work, $true)
    }
}
