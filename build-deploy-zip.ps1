# Build a clean static deployment ZIP ready for Netlify Drop or Cloudflare Pages direct upload.
$ErrorActionPreference = "Stop"
$ProgressPreference = "SilentlyContinue"
Add-Type -AssemblyName System.IO.Compression.FileSystem
$Root = Split-Path -Parent $MyInvocation.MyCommand.Path
$OutZip = Join-Path $Root "geoscience-mineralogy-lab-deploy.zip"
$Staging = Join-Path ([System.IO.Path]::GetTempPath()) ("geolab-stage-" + [System.Guid]::NewGuid().ToString("N"))

try {
  New-Item -ItemType Directory -Path $Staging -Force | Out-Null

  # Copy only static web assets
  Copy-Item -Path (Join-Path $Root "index.html") -Destination $Staging -Force
  Copy-Item -Path (Join-Path $Root "config.js") -Destination $Staging -Force
  Copy-Item -Path (Join-Path $Root ".nojekyll") -Destination $Staging -Force
  Copy-Item -Path (Join-Path $Root "assets") -Destination (Join-Path $Staging "assets") -Recurse -Force
  Copy-Item -Path (Join-Path $Root "apps") -Destination (Join-Path $Staging "apps") -Recurse -Force

  if (Test-Path $OutZip) { Remove-Item $OutZip -Force }
  [System.IO.Compression.ZipFile]::CreateFromDirectory($Staging, $OutZip, [System.IO.Compression.CompressionLevel]::Optimal, $false)
  $ZipInfo = Get-Item $OutZip
  Write-Output ("Created deployment package: {0} ({1:N1} KB)" -f $ZipInfo.FullName, ($ZipInfo.Length / 1KB))
} finally {
  if (Test-Path $Staging) { Remove-Item $Staging -Recurse -Force -ErrorAction SilentlyContinue }
}
