# AGENT ON DEAL — Local Service Health Probe
$ProgressPreference = 'SilentlyContinue'
$endpoints = @(
  @{ Name = 'API Health'; Url = 'http://localhost:4000/api/v1/health' },
  @{ Name = 'Swagger Docs'; Url = 'http://localhost:4000/api/docs' },
  @{ Name = 'Public Marketplace'; Url = 'http://localhost:3000' },
  @{ Name = 'Business Portal'; Url = 'http://localhost:3001' },
  @{ Name = 'Super Admin Portal'; Url = 'http://localhost:3002' },
  @{ Name = 'Mailpit Web UI'; Url = 'http://localhost:8025' }
)

foreach ($ep in $endpoints) {
  try {
    $res = Invoke-WebRequest -Uri $ep.Url -TimeoutSec 15 -UseBasicParsing
    Write-Host ("[OK]   {0,-22} {1} -> HTTP {2}" -f $ep.Name, $ep.Url, $res.StatusCode) -ForegroundColor Green
  } catch {
    Write-Host ("[DOWN] {0,-22} {1}" -f $ep.Name, $ep.Url) -ForegroundColor Red
  }
}

$tcpTargets = @(
  @{ Name = 'PostgreSQL'; Host = '127.0.0.1'; Port = 5432 },
  @{ Name = 'Redis'; Host = '127.0.0.1'; Port = 6379 },
  @{ Name = 'Mailpit SMTP'; Host = '127.0.0.1'; Port = 1025 }
)

foreach ($tcp in $tcpTargets) {
  $client = New-Object System.Net.Sockets.TcpClient
  try {
    $async = $client.BeginConnect($tcp.Host, $tcp.Port, $null, $null)
    $connected = $async.AsyncWaitHandle.WaitOne(1500, $false)
    if ($connected -and $client.Connected) {
      $client.EndConnect($async)
      Write-Host ("[OK]   {0,-22} {1}:{2}" -f $tcp.Name, $tcp.Host, $tcp.Port) -ForegroundColor Green
    } else {
      Write-Host ("[DOWN] {0,-22} {1}:{2}" -f $tcp.Name, $tcp.Host, $tcp.Port) -ForegroundColor Red
    }
  } catch {
    Write-Host ("[DOWN] {0,-22} {1}:{2}" -f $tcp.Name, $tcp.Host, $tcp.Port) -ForegroundColor Red
  } finally {
    $client.Dispose()
  }
}
