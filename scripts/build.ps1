param(
  [Parameter(Mandatory=$true)][string]$CertificateProfile,
  [string]$TizenCli = 'tizen'
)
$ErrorActionPreference = 'Stop'
$repo = Split-Path $PSScriptRoot -Parent
$stage = Join-Path $repo ('build/usb-drive-build-' + [Guid]::NewGuid().ToString('N'))
$out = Join-Path $repo 'build/package'
New-Item -ItemType Directory -Force $stage,$out | Out-Null
try {
  Copy-Item -Path (Join-Path $repo 'src/*') -Destination $stage -Recurse
  Push-Location $stage
  try {
    & $TizenCli package -t wgt -s $CertificateProfile -o $stage -- $stage
    if ($LASTEXITCODE -ne 0) { throw 'Tizen packaging failed' }
  } finally { Pop-Location }
  $package = Join-Path $stage 'USB Drive.wgt'
  if (!(Test-Path -LiteralPath $package)) { throw 'WGT was not generated' }
  Copy-Item -LiteralPath $package -Destination $out -Force
  Get-FileHash -LiteralPath (Join-Path $out 'USB Drive.wgt') -Algorithm SHA256
} finally {
  $resolved = [IO.Path]::GetFullPath($stage)
  $tempRoot = [IO.Path]::GetFullPath((Join-Path $repo 'build')).TrimEnd('\') + '\'
  if ($resolved.StartsWith($tempRoot, [StringComparison]::OrdinalIgnoreCase) -and (Split-Path $resolved -Leaf) -like 'usb-drive-build-*') {
    Remove-Item -LiteralPath $resolved -Recurse -Force
  }
}
