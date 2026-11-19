param([Parameter(Mandatory=$true)][string]$OutputPath)
$ErrorActionPreference='Stop'
Add-Type -AssemblyName System.IO.Compression
$source=Join-Path (Split-Path $PSScriptRoot -Parent) 'src'
$target=[IO.Path]::GetFullPath($OutputPath)
[IO.Directory]::CreateDirectory([IO.Path]::GetDirectoryName($target)) | Out-Null
$files=@(Get-ChildItem -LiteralPath $source -Recurse -File | Sort-Object FullName)
foreach($file in $files) {
 if($file.Name -match '^(author-signature|signature\d+)\.xml$' -or $file.Extension -match '^\.(p12|pfx|pem|key)$') { throw "Signing material is not allowed in src: $($file.Name)" }
}
$stream=[IO.File]::Open($target,[IO.FileMode]::Create)
$zip=[IO.Compression.ZipArchive]::new($stream,[IO.Compression.ZipArchiveMode]::Create)
try {
 foreach($file in $files) {
  $name=$file.FullName.Substring($source.Length+1).Replace('\','/')
  $entry=$zip.CreateEntry($name,[IO.Compression.CompressionLevel]::Optimal)
  $entry.LastWriteTime=[DateTimeOffset]::new(1980,1,1,0,0,0,[TimeSpan]::Zero)
  $input=[IO.File]::OpenRead($file.FullName); $output=$entry.Open()
  try {$input.CopyTo($output)} finally {$input.Dispose();$output.Dispose()}
 }
} finally {$zip.Dispose();$stream.Dispose()}
Get-FileHash -LiteralPath $target -Algorithm SHA256
