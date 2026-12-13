[CmdletBinding(DefaultParameterSetName = 'Start')]
param(
    [Parameter(Mandatory, ParameterSetName = 'Child', DontShow)]
    [string]$Component,

    [Parameter(Mandatory, ParameterSetName = 'Child', DontShow)]
    [guid]$RunId,

    [Parameter(Mandatory, ParameterSetName = 'Stop', DontShow)]
    [switch]$Stop
)

$ErrorActionPreference = 'Stop'
if ([Environment]::OSVersion.Platform -ne 'Win32NT') { throw 'This script requires Windows.' }
$root = (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '..')).Path
$components = [ordered]@{
    'identity-service' = 5001
    'cart-service'     = 5007
    'payment-service'  = 5008
    'review-service'   = 5009
    'order-service'    = 5006
    'catalog-service'  = 5002
    'return-service'    = 5003
    'policy-service'            = 5005
    'ceramic-assistant-service' = 5010
    'marketing-service'         = 5011
    'api-gateway'               = 5000
    'frontend'         = 5173
}

function Get-ComponentDirectory($Name) {
    if ($Name.EndsWith('-service')) { return (Join-Path $root "services/$Name") }
    return (Join-Path $root $Name)
}

if ($Component) {
    if (-not $components.Contains($Component)) { throw 'Unknown local component.' }
    $Host.UI.RawUI.WindowTitle = "Ceramic Shop - $Component"
    Set-Location -LiteralPath (Get-ComponentDirectory $Component)
    if ($Component -eq 'frontend') {
        & npm.cmd --ignore-scripts run dev -- --host 127.0.0.1 --strictPort
    } else {
        # Isolate service settings from variables inherited from the launching shell.
        $serviceSettings = '^(PORT|BIND_HOST|DATABASE_URL|DIRECT_URL|INTERNAL_SERVICE_KEY|NODE_ENV|TRUST_PROXY|[A-Z_]+_SERVICE_URL|JWT_.*|VNPAY_.*|RESEND_API_KEY|EMAIL_FROM|AI_.*|FRONTEND_URL|RETURN_WINDOW_DAYS|WEBAR_BASE_URL|CHATBOT_INTERNAL_SECRET|CHATBOT_REQUEST_TIMEOUT_MS|DOTENV_CONFIG_.*)$'
        Get-ChildItem Env: | Where-Object Name -Match $serviceSettings | ForEach-Object {
            [Environment]::SetEnvironmentVariable($_.Name, $null, 'Process')
        }
        & npm.cmd --ignore-scripts run start
    }
    exit $LASTEXITCODE
}

$hash = [Security.Cryptography.SHA256]::Create()
try {
    $rootKey = ([BitConverter]::ToString($hash.ComputeHash([Text.Encoding]::UTF8.GetBytes($root.ToUpperInvariant())))).Replace('-', '').Substring(0, 24)
} finally {
    $hash.Dispose()
}
$statePath = Join-Path ([IO.Path]::GetTempPath()) "ceramic-shop-$rootKey.json"
$mutex = [Threading.Mutex]::new($false, "Local\CeramicShop-$rootKey")

function Get-OwnedProcess($Entry, $SessionId) {
    if ($null -eq $Entry -or -not $components.Contains([string]$Entry.Name)) { return }
    $process = Get-Process -Id $Entry.Pid -ErrorAction SilentlyContinue
    if (-not $process -or [string]$process.StartTime.ToFileTimeUtc() -ne $Entry.Started) { return }
    $actual = Get-CimInstance Win32_Process -Filter "ProcessId=$($process.Id)"
    if ($actual.CommandLine -and
        $actual.CommandLine.IndexOf($PSCommandPath, [StringComparison]::OrdinalIgnoreCase) -ge 0 -and
        $actual.CommandLine.TrimEnd().EndsWith("-Component $($Entry.Name) -RunId $SessionId", [StringComparison]::OrdinalIgnoreCase)) {
        return $process
    }
}

function Stop-OwnedProcesses($Entries, $SessionId) {
    $remaining = @()
    for ($i = $Entries.Count - 1; $i -ge 0; $i--) {
        $entry = $Entries[$i]
        $process = Get-OwnedProcess $entry $SessionId
        if (-not $process) { continue }
        & taskkill.exe /PID $process.Id /T /F | Out-Null
        if ($LASTEXITCODE -ne 0 -and (Get-OwnedProcess $entry $SessionId)) {
            Write-Warning "Could not stop $($entry.Name) (PID $($entry.Pid))."
            $remaining += $entry
        } else {
            Write-Host "Stopped $($entry.Name) (PID $($entry.Pid))."
        }
    }
    return $remaining
}

function Save-Session($Entries, $SessionId) {
    if ($Entries.Count -eq 0) {
        if (Test-Path -LiteralPath $statePath) { Remove-Item -LiteralPath $statePath }
        return
    }
    @{ RunId = [string]$SessionId; Entries = @($Entries) } | ConvertTo-Json -Depth 3 |
        Set-Content -LiteralPath $statePath -Encoding UTF8
}

function Get-StartupConfiguration {
    # Use the installed dotenv parser so validation follows the same rules as Node.
    $check = @'
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const root = process.argv[2];
const components = JSON.parse(Buffer.from(process.argv[3], 'base64').toString('utf8'));
const errors = [];
const warnings = [];
const result = {};
const envs = {};
const seenDatabases = new Set();
const bindingAware = new Set(['cart-service', 'order-service', 'catalog-service', 'review-service']);
let frontendProxy;
async function main() {
  const [major, minor] = process.versions.node.split('.').map(Number);
  if (!((major === 20 && minor >= 19) || (major === 22 && minor >= 12) || major > 22)) {
    errors.push('Vite requires Node.js 20.19+ (20.x) or 22.12+.');
  }
  for (const [name, defaultPort] of Object.entries(components)) {
    const service = name.endsWith('-service');
    const frontend = name === 'frontend';
    const dir = path.join(root, service ? 'services' : '', name);
    const fail = (message) => errors.push(name + ': ' + message);
    try {
      const pkg = JSON.parse(fs.readFileSync(path.join(dir, 'package.json'), 'utf8'));
      if (!pkg.scripts?.[frontend ? 'dev' : 'start']) fail('missing npm script.');
      const dependencies = { ...pkg.dependencies, ...(frontend ? pkg.devDependencies : {}) };
      const missing = Object.keys(dependencies).filter(dep => !fs.existsSync(path.join(dir, 'node_modules', dep, 'package.json')));
      if (missing.length) { fail('run npm ci (missing ' + missing.join(', ') + ').'); continue; }
      if (service) {
        try {
          const client = require(path.join(dir, 'node_modules', '@prisma/client'));
          if (!client.Prisma?.prismaVersion || !client.Prisma.dmmf) throw new Error();
        } catch { fail('missing generated Prisma Client; run npm run prisma:generate.'); }
      }
      if (frontend) {
        const { loadConfigFromFile } = await import(pathToFileURL(require.resolve('vite', { paths: [dir] })).href);
        const loaded = await loadConfigFromFile({ command: 'serve', mode: 'development' },
          path.join(dir, 'vite.config.js'), dir, 'silent', undefined, 'runner');
        const server = loaded?.config.server;
        const port = server?.port ?? defaultPort;
        if (!Number.isInteger(port) || port < 1 || port > 65535) fail('invalid Vite server port.');
        result[name] = { port, host: '127.0.0.1' };
        const proxy = server?.proxy?.['/api'];
        frontendProxy = typeof proxy === 'string' ? proxy : proxy?.target;
        continue;
      }
      const filename = path.join(dir, '.env');
      if (!fs.existsSync(filename)) { fail('missing .env.'); continue; }
      const parsed = require(path.join(dir, 'node_modules', 'dotenv')).parse(fs.readFileSync(filename));
      const env = envs[name] = parsed;
      const port = Number(env.PORT || defaultPort);
      if (!Number.isInteger(port) || port < 1 || port > 65535) fail('invalid PORT.');
      const bind = bindingAware.has(name) ? env.BIND_HOST : undefined;
      const host = ['0.0.0.0', '::', undefined, ''].includes(bind) ? '127.0.0.1' : bind;
      result[name] = { port, host };
      const fields = ['INTERNAL_SERVICE_KEY'];
      if (service) fields.push('DATABASE_URL');
      if (name === 'identity-service') fields.push('JWT_ACCESS_SECRET', 'JWT_REFRESH_SECRET');
      for (const field of fields) if (!parsed[field]?.trim()) fail('missing ' + field + ' in .env.');
      if (service && env.DATABASE_URL) {
        try {
          const url = new URL(env.DATABASE_URL);
          if (!['postgres:', 'postgresql:'].includes(url.protocol) || !url.hostname || url.pathname.length < 2) throw new Error();
          const identity = url.hostname.replace('-pooler.', '.') + ':' + (url.port || '5432') + decodeURIComponent(url.pathname);
          if (seenDatabases.has(identity)) fail('DATABASE_URL points to a database shared with another service.');
          seenDatabases.add(identity);
        } catch { fail('invalid PostgreSQL DATABASE_URL.'); }
      }
      if (name === 'payment-service') {
        const missingVnpay = ['VNPAY_TMN_CODE', 'VNPAY_HASH_SECRET', 'VNPAY_PAYMENT_URL', 'VNPAY_RETURN_URL']
          .filter(key => !env[key]?.trim());
        if (missingVnpay.length) warnings.push('payment-service: VNPay checkout config missing ' + missingVnpay.join(', ') + '.');
      }
    } catch { fail('cannot read package configuration or dependencies.'); }
  }
  const links = {
    'identity-service': ['ORDER', 'REVIEW'],
    'cart-service': ['IDENTITY', 'CATALOG', 'ORDER'],
    'payment-service': ['IDENTITY', 'ORDER'],
    'review-service': ['IDENTITY', 'ORDER'],
    'order-service': ['IDENTITY', 'CATALOG', 'CART', 'PAYMENT', 'ORDER_REVIEW', 'ORDER_RETURNS'],
    'catalog-service': ['IDENTITY', 'ORDER', 'REVIEW', 'CATALOG_REVIEW'],
    'return-service': ['IDENTITY', 'ORDER'],
    'policy-service': ['IDENTITY'],
    'ceramic-assistant-service': ['IDENTITY'],
    'marketing-service': ['IDENTITY', 'CATALOG'],
    'api-gateway': ['IDENTITY', 'CART', 'PAYMENT', 'REVIEW', 'ORDER', 'CATALOG', 'RETURN', 'POLICY', 'CERAMIC_ASSISTANT', 'MARKETING'],
  };
  function pointsToLocalService(value, service) {
    const url = new URL(value);
    const { host, port } = result[service];
    return url.protocol === 'http:' && !url.username && !url.password && !url.search && !url.hash &&
      url.pathname === '/' && ['localhost', '127.0.0.1', '[::1]', host].includes(url.hostname) &&
      Number(url.port || 80) === port;
  }
  for (const [name, targets] of Object.entries(links)) {
    const env = envs[name];
    if (!env) continue;
    if (envs['api-gateway'] && env.INTERNAL_SERVICE_KEY?.trim() !== envs['api-gateway'].INTERNAL_SERVICE_KEY?.trim()) {
      errors.push(name + ': INTERNAL_SERVICE_KEY differs from Gateway.');
    }
    for (const target of targets) {
      const service = ({ ORDER_REVIEW: 'REVIEW', ORDER_RETURNS: 'RETURN', CATALOG_REVIEW: 'REVIEW', CERAMIC_ASSISTANT: 'CERAMIC-ASSISTANT' }[target] || target).toLowerCase() + '-service';
      if (!result[service]) continue;
      const key = target + '_SERVICE_URL';
      if (target === 'CATALOG_REVIEW' && !env[key]) continue;
      try {
        if (!pointsToLocalService(env[key] || 'http://127.0.0.1:' + components[service], service)) throw new Error();
      } catch { errors.push(name + ': ' + key + ' must point to local ' + service + ' port ' + result[service].port + '.'); }
    }
  }
  if (result.frontend && result['api-gateway']) {
    try {
      if (!pointsToLocalService(frontendProxy, 'api-gateway')) throw new Error();
    } catch { errors.push('frontend: Vite /api proxy must point to local Gateway port ' + result['api-gateway'].port + '.'); }
  }
  console.log(JSON.stringify({ errors, warnings, components: result,
    expiryEnabled: envs['order-service']?.VNPAY_EXPIRY_WORKER_ENABLED === 'true' }));
}
main().catch(() => {
  console.error('Unable to validate stack settings.');
  process.exitCode = 1;
});
'@
    $json = $components | ConvertTo-Json -Compress
    $encoded = [Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes($json))
    $reply = $check | & node.exe - $root $encoded
    if ($LASTEXITCODE -ne 0) { throw 'Unable to validate local configuration.' }
    $config = $reply | ConvertFrom-Json
    foreach ($warning in $config.warnings) { Write-Warning $warning }
    if ($config.errors.Count -gt 0) { throw ($config.errors -join [Environment]::NewLine) }
    return $config
}

function Test-OwnedListener($Port, $RootPid) {
    foreach ($listener in @(Get-NetTCPConnection -State Listen -LocalPort $Port -ErrorAction SilentlyContinue)) {
        $owner = $listener.OwningProcess
        while ($owner -gt 0) {
            if ($owner -eq $RootPid) { return $true }
            $parent = Get-CimInstance Win32_Process -Filter "ProcessId=$owner"
            if (-not $parent -or $parent.ParentProcessId -eq $owner) { break }
            $owner = $parent.ParentProcessId
        }
    }
    return $false
}

function Wait-Component($Entry, $Settings) {
    $address = $Settings.host
    if ($address.Contains(':') -and -not $address.StartsWith('[')) { $address = "[$address]" }
    $url = "http://${address}:$($Settings.port)"
    $frontend = $Entry.Name -eq 'frontend'
    $probe = if ($frontend) { "$url/" } else { "$url/health" }
    $deadline = [DateTime]::UtcNow.AddSeconds(60)
    do {
        if (-not (Get-Process -Id $Entry.Pid -ErrorAction SilentlyContinue)) {
            throw "$($Entry.Name) exited before becoming ready."
        }
        $ready = $false
        try {
            $response = Invoke-WebRequest -UseBasicParsing -Uri $probe -TimeoutSec 2 -MaximumRedirection 0
            $ready = $response.StatusCode -eq 200
            if ($ready -and -not $frontend) {
                $health = $response.Content | ConvertFrom-Json
                $ready = $health.success -eq $true -and $health.status -eq 'ok' -and $health.service -eq $Entry.Name
            }
        } catch { $ready = $false }
        if ($ready -and (Test-OwnedListener $Settings.port $Entry.Pid)) { return $url }
        Start-Sleep -Milliseconds 400
    } while ([DateTime]::UtcNow -lt $deadline)
    throw "$($Entry.Name) did not become ready at $probe within 60 seconds."
}

$locked = $false
try {
    try { $locked = $mutex.WaitOne(0) } catch [Threading.AbandonedMutexException] { $locked = $true }
    if (-not $locked) { throw 'A start or stop command is already running for this checkout.' }
    $session = if (Test-Path -LiteralPath $statePath) { Get-Content -LiteralPath $statePath -Raw | ConvertFrom-Json }
    if ($Stop) {
        if (-not $session) { Write-Host 'No stack started by start-all.ps1 for this checkout.'; return }
        $left = @(Stop-OwnedProcesses @($session.Entries) $session.RunId)
        Save-Session $left $session.RunId
        if ($left.Count) { throw 'Some components are still running. Retry stop-all.ps1.' }
        Write-Host 'Local stack stopped.'
        return
    }

    if ($session) {
        foreach ($entry in $session.Entries) {
            if (Get-OwnedProcess $entry $session.RunId) { throw 'This checkout is already running. Use scripts/stop-all.ps1 first.' }
        }
    }
    Get-Command node.exe, npm.cmd | Out-Null
    $config = Get-StartupConfiguration
    $listeners = Get-NetTCPConnection -State Listen
    $used = @{}
    $portErrors = @()
    foreach ($name in $components.Keys) {
        $port = $config.components.$name.port
        if ($used.ContainsKey($port)) { $portErrors += "$name and $($used[$port]) both use port $port." }
        $used[$port] = $name
        foreach ($listener in @($listeners | Where-Object LocalPort -eq $port | Sort-Object OwningProcess -Unique)) {
            $process = Get-Process -Id $listener.OwningProcess -ErrorAction SilentlyContinue
            $portErrors += "$name port $port is in use (PID $($listener.OwningProcess), $($process.ProcessName))."
        }
    }
    if ($portErrors.Count) { throw ($portErrors -join [Environment]::NewLine) }

    Write-Host 'Workers: Order cart finalization retries ON (normal npm start).'
    Write-Host 'RabbitMQ inventory publisher/consumer are started separately (see README).'
    $expiry = if ($config.expiryEnabled) { 'ON' } else { 'OFF' }
    Write-Host "Workers: Order VNPay expiration $expiry (VNPAY_EXPIRY_WORKER_ENABLED); no external Outbox consumer started."
    $sessionId = [guid]::NewGuid()
    $started = @()
    $urls = @{}
    $shell = (Get-Command powershell.exe).Source
    try {
        foreach ($name in $components.Keys) {
            $arguments = '-NoLogo -NoProfile -ExecutionPolicy Bypass -File "{0}" -Component {1} -RunId {2}' -f $PSCommandPath, $name, $sessionId
            $process = Start-Process -FilePath $shell -ArgumentList $arguments -WorkingDirectory (Get-ComponentDirectory $name) -PassThru
            $started += @{ Name = $name; Pid = $process.Id; Started = [string]$process.StartTime.ToFileTimeUtc() }
            Save-Session $started $sessionId
            $urls[$name] = Wait-Component $started[-1] $config.components.$name
            Write-Host "[ready] $name $($urls[$name])"
        }
    } catch {
        $left = @(Stop-OwnedProcesses $started $sessionId)
        Save-Session $left $sessionId
        throw
    }
    Write-Host "Frontend: $($urls.frontend)"
    Write-Host "API Gateway: $($urls['api-gateway'])"
    Write-Host 'Health checks confirm HTTP readiness. Use scripts/stop-all.ps1 to close this stack.'
} finally {
    if ($locked) { $mutex.ReleaseMutex() }
    $mutex.Dispose()
}
