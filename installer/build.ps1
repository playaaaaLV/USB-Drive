$ErrorActionPreference='Stop'
$repo=Split-Path $PSScriptRoot -Parent
$out=Join-Path $repo 'build/installer-win-x64'
$backend=Get-Content (Join-Path $PSScriptRoot 'backend.json') -Raw | ConvertFrom-Json
$stage=Join-Path $repo ('build/staging-'+[Guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Force $stage,$out,"$out/backend","$out/payload","$out/licenses" | Out-Null
try {
 $archive=Join-Path $PSScriptRoot $backend.archive
 if((Get-FileHash $archive).Hash -ne $backend.sha256){throw 'Backend checksum mismatch'}
 $payload=Join-Path $out 'payload/USB-Drive-1.0.0.wgt'
 & "$repo/scripts/package-unsigned.ps1" -OutputPath $payload | Out-Null
 $hash=(Get-FileHash $payload -Algorithm SHA256).Hash.ToLowerInvariant()
 [IO.File]::WriteAllText((Join-Path $PSScriptRoot 'PackageHash.cs'),"internal static class PackageHash { internal const string Sha256 = `"$hash`"; }`n")
 dotnet publish (Join-Path $PSScriptRoot 'Installer.csproj') -c Release -r win-x64 --self-contained true -p:PublishSingleFile=true -p:DebugType=None -p:DebugSymbols=false -o $out
 if($LASTEXITCODE -ne 0){throw 'Installer build failed'}
 $backendSource=Join-Path $stage 'source'
 Expand-Archive $archive $backendSource -Force
 dotnet publish "$backendSource/Apps2Samsung.Cli/Apps2Samsung.Cli.csproj" -c Release -r win-x64 --self-contained true -p:PublishSingleFile=true -p:DebugType=None -p:DebugSymbols=false -p:Version=3.3.1-usbdrive -o "$out/backend"
 if($LASTEXITCODE -ne 0){throw 'Backend build failed'}
 Copy-Item "$PSScriptRoot/licenses/*" "$out/licenses" -Recurse -Force
 Copy-Item "$PSScriptRoot/LICENSE" "$out/licenses/Installer-GPL-3.0.txt" -Force
 Copy-Item "$repo/LICENSE" "$out/licenses/USB-Drive-GPL-2.0.txt" -Force
 Copy-Item "$repo/src/vendor/licenses" "$out/licenses/decoder" -Recurse -Force
 Copy-Item "$repo/src/vendor/COPYING.LGPLv2.1","$repo/src/vendor/NOTICE.txt" "$out/licenses" -Force
 Write-Output $out
} finally {
 $full=[IO.Path]::GetFullPath($stage)
 $buildRoot=[IO.Path]::GetFullPath((Join-Path $repo 'build')).TrimEnd('\')+'\'
 if($full.StartsWith($buildRoot,[StringComparison]::OrdinalIgnoreCase) -and (Split-Path $full -Leaf) -like 'staging-*'){Remove-Item -LiteralPath $full -Recurse -Force}
}
