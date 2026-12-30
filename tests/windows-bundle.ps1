# Exercise a freshly extracted copy under a synthetic profile, without a system Python or Node.
param([Parameter(Mandatory)][string]$App)
$ErrorActionPreference = 'Stop'
$PSNativeCommandUseErrorActionPreference = $true
$OutputEncoding = [Console]::OutputEncoding = [Text.UTF8Encoding]::new($false)
$env:PATH = "$env:SystemRoot\System32"
$env:AGENTWAYZ_HOME = Join-Path $env:RUNNER_TEMP 'Wayz scratch profile'
$env:PYTHON = Join-Path $App '.runtime\python\python.exe'
$env:CHROME = Join-Path $env:ProgramFiles 'Google\Chrome\Application\chrome.exe'
$env:PYTHONUTF8 = '1'
foreach ($key in @('PYTHONHOME','PYTHONPATH','NODE_PATH','NODE_OPTIONS','CODEX_THREAD_ID','CLAUDE_CODE_SESSION_ID','PLAYWRIGHT_CORE')) {
    Remove-Item "env:$key" -ErrorAction SilentlyContinue
}
Set-Location -LiteralPath $App
if (Get-Command py.exe, node.exe, python.exe -ErrorAction SilentlyContinue) {
    throw 'Unexpected system runtime on the restricted PATH'
}
$hashes = Get-Content -LiteralPath SHA256SUMS
foreach ($entry in $hashes) {
    $expected, $file = $entry -split '  ', 2
    if ((Get-FileHash -LiteralPath $file -Algorithm SHA256).Hash -ne $expected) {
        throw "Invalid bundle file $file"
    }
}
Write-Host "Verified $($hashes.Count) files"
$mid = 'שלום — route 1' | .\Wayz.cmd init
if ($mid -notmatch '^own-[0-9a-f]{20}$') { throw 'Could not initialize a UTF-8 map' }
$source = .\Wayz.cmd phrases $mid
if (($source -join ' ') -notmatch 'שלום') { throw 'Unicode request did not survive' }
$first = .\Wayz.cmd start --request 'Prepare a fresh map' --no-open --json | ConvertFrom-Json
if ($first.map -notmatch '^own-[0-9a-f]{20}$') { throw 'Missing map ID' }
try {
    if ($first.url -notmatch '^http://127\.0\.0\.1:\d+/') { throw 'Missing loopback endpoint' }
    if ((Invoke-WebRequest -NoProxy -Uri $first.url -TimeoutSec 10).StatusCode -ne 200) {
        throw 'The server did not survive the initial command'
    }
    $live = .\Wayz.cmd check $first.map --json | ConvertFrom-Json
    if ($live.map -ne $first.map -or $live.url -ne $first.url) { throw 'Wrong live map' }
    if (!$live.registered -or !$live.server -or $live.visible) { throw 'Wrong first-run state' }
    try {
        $snapshot = .\Wayz.cmd snapshot $first.map --web --json | ConvertFrom-Json
    } catch {
        .\Wayz.cmd diagnose $first.map
        throw
    }
    if (!$snapshot.snapshot -or !(Test-Path -LiteralPath $snapshot.snapshot -PathType Leaf)) {
        throw "Missing agent preview. $($snapshot.warning)"
    }
    $image = [IO.File]::ReadAllBytes($snapshot.snapshot)
    if ($image.Length -lt 4096 -or [BitConverter]::ToString($image,0,8) -ne '89-50-4E-47-0D-0A-1A-0A') {
        throw 'Invalid PNG from the headless map'
    }
    $after = .\Wayz.cmd check $first.map --json | ConvertFrom-Json
    if (!$after.server -or $snapshot.visible -or $after.visible) {
        throw 'The snapshot must never count as a visible tab'
    }
    Write-Host 'Agent PNG verified independently of visible-tab receipts'
    if (Test-Path 'native/bin/wayz-render.exe') {
        $env:PLAYWRIGHT_CORE = 'no-browser-for-this-test'
        try {
            $native = .\Wayz.cmd snapshot $first.map --native --json | ConvertFrom-Json
            if ($native.visible -or $native.snapshot_engine -ne 'native' -or $native.snapshot_revision -ne $native.guide.revision) {
                throw 'Native frame did not correspond to journal'
            }
            $journal = Join-Path $env:AGENTWAYZ_HOME "following/$($first.map)/maps/$($first.map).jsonl"
            $target = Join-Path $env:RUNNER_TEMP 'native direct.png'
            .\native\bin\wayz-render.exe $journal $target
            if ((Get-FileHash $target).Hash -ne (Get-FileHash $native.snapshot).Hash) { throw 'PNG mismatch' }
            Write-Host 'Direct Love renderer and packaged CLI agree without browser or installed runtimes'
        } finally { Remove-Item Env:PLAYWRIGHT_CORE }
    }
    $again = .\Wayz.cmd start $first.map --no-open --json | ConvertFrom-Json
    if ($again.url -ne $first.url) { throw 'Reconnecting started another map server' }
    Write-Host 'First command, registration, server persistence and reconnection passed'

    # Use a separate, disposable Chrome profile and the normal browser handoff.
    # Chrome runs with its own user agent, a real window and no debugging port.
    $profileDir = Join-Path $env:RUNNER_TEMP ("wayz-live-" + [guid]::NewGuid())
    $env:BROWSER = '"{0}" --user-data-dir="{1}" --no-first-run --no-default-browser-check --new-window %s' -f $env:CHROME.Replace('\','/'), $profileDir.Replace('\','/')
    try {
        $open = .\Wayz.cmd start $first.map --json | ConvertFrom-Json
        if ($open.browser_request -ne 'requested' -or !$open.snapshot) { throw 'Startup failed to request Chrome and produce a preview' }
        $view = .\Wayz.cmd check $first.map --require-view --json | ConvertFrom-Json
        if ($view.view -ne 'current' -or $view.view_revision -ne $view.guide.revision) { throw 'No visible running map' }
        $stopId = $view.guide.stops[0].id
        .\Wayz.cmd plan $first.map $stopId --area 'Journey' --title 'Connect' --done 'The map is current' | Out-Null
        $next = .\Wayz.cmd check $first.map --require-view --json | ConvertFrom-Json
        if ($next.view_revision -le $view.view_revision -or $next.view_revision -ne $next.guide.revision) { throw 'Live map did not follow the plan' }
        Write-Host "Visible Chrome followed the guide from revision $($view.view_revision) to $($next.view_revision)"
    } finally {
        Remove-Item Env:BROWSER -ErrorAction SilentlyContinue
        $marker = Split-Path $profileDir -Leaf
        Get-CimInstance Win32_Process -Filter "Name = 'chrome.exe'" |
            Where-Object { $_.CommandLine -like "*$marker*" } |
            ForEach-Object { (Get-Process -Id $_.ProcessId -ErrorAction SilentlyContinue) } |
            Where-Object { $_.MainWindowHandle } |
            ForEach-Object { [void]$_.CloseMainWindow() }
    }
} finally {
    .\Wayz.cmd stop $first.map --json | Out-Null
}
# Browser integration intentionally uses the embedded runtimes rather than setup-* on the runner.
$env:PATH = "$App\.runtime\node;$App\.runtime\python;$env:PATH"
& '.\.runtime\node\node.exe' tests/browser.cjs
