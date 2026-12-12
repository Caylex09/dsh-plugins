# Run with PowerShell 7 after pnpm check.
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$artifacts = Join-Path $root '.artifacts'
$plugin = Join-Path $root 'plugins/dsh-prompt-supervisor'
$manifest = Get-Content -LiteralPath (Join-Path $plugin 'package.json') -Raw | ConvertFrom-Json
$version = $manifest.version
if ($version -notmatch '^\d+\.\d+\.\d+(-[a-z0-9.-]+)?$') { throw 'Invalid version' }
$slug = 'dsh-prompt-supervisor'
$zip = Join-Path $artifacts "$slug-$version.zip"
# Use a unique staging directory with no workspace modules in its parent.
$work = [IO.Directory]::CreateDirectory((Join-Path ([IO.Path]::GetTempPath()) ([IO.Path]::GetRandomFileName()))).FullName
$bundle = [IO.Directory]::CreateDirectory((Join-Path $work $slug)).FullName
$dist = [IO.Directory]::CreateDirectory((Join-Path $bundle 'dist')).FullName
foreach ($file in 'README.md','README.zh-CN.md','CHANGELOG.md','LICENSE','icon.svg','cordis.patch.yml') {
    Copy-Item -LiteralPath (Join-Path $plugin $file) -Destination $bundle
}
$locale = [IO.Directory]::CreateDirectory((Join-Path $bundle 'locale')).FullName
foreach ($file in 'zh.json','en.json') {
    Copy-Item -LiteralPath (Join-Path $plugin "locale/$file") -Destination $locale
}
Copy-Item -LiteralPath (Join-Path $plugin 'node_modules/zod/LICENSE') -Destination (Join-Path $bundle 'LICENSE.zod')
Copy-Item -LiteralPath (Join-Path $plugin 'dist/client.js') -Destination $dist
Push-Location -LiteralPath $plugin
try {
    pnpm exec esbuild src/index.ts --platform=node --target=node24 --format=esm --bundle --minify "--outfile=$dist/index.js"
    if ($LASTEXITCODE -ne 0) { throw 'Host bundling failed' }
} finally { Pop-Location }
foreach ($key in 'scripts','devDependencies','dependencies','publishConfig','files') {
    $manifest.PSObject.Properties.Remove($key)
}
$manifest | Add-Member -NotePropertyName private -NotePropertyValue $true
$manifest | ConvertTo-Json -Depth 20 | Set-Content -LiteralPath (Join-Path $bundle 'package.json') -Encoding utf8NoBOM
[IO.Compression.ZipFile]::CreateFromDirectory($bundle, (Join-Path $work 'bundle.zip'), [IO.Compression.CompressionLevel]::Optimal, $true)
Copy-Item -LiteralPath (Join-Path $work 'bundle.zip') -Destination $zip -Force
$unpacked = Join-Path $work 'extracted'
[IO.Compression.ZipFile]::ExtractToDirectory($zip, $unpacked)
$target = Join-Path $unpacked $slug
Push-Location -LiteralPath $root
try {
    node --input-type=module -e "import { scan } from './scripts/scan.mjs'; import {readdirSync,statSync} from 'node:fs'; import {join} from 'node:path';const dir=process.argv[1]; for(const file of readdirSync(dir,{recursive:true})){const p=join(dir,file); if(statSync(p).isFile())scan(p)}" $target
    if ($LASTEXITCODE -ne 0) { throw 'ZIP scan failed' }
} finally { Pop-Location }
$target | Set-Content -LiteralPath (Join-Path $artifacts 'supervisor-zip.local') -Encoding utf8NoBOM
$hash = (Get-FileHash -LiteralPath $zip -Algorithm SHA256).Hash.ToLowerInvariant()
"$hash  $slug-$version.zip" | Set-Content -LiteralPath "$zip.sha256" -Encoding ascii
Write-Output "$zip  $hash"
