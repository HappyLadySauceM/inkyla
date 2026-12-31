# Build the Linux API executable for the Docker image.
# 为 Docker 镜像构建 Linux API 二进制文件。
param(
    [Parameter(Mandatory = $true)]
    [string]$Version
)

$ErrorActionPreference = 'Stop'
if ($Version -notmatch '^v(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(-rc\.[1-9]\d*)?$') {
    throw "Invalid image version: $Version"
}

$RepoRoot = (Resolve-Path (Join-Path $PSScriptRoot '..\..')).Path
Push-Location -LiteralPath $RepoRoot
try {
    New-Item -ItemType Directory -Force -Path 'bin' | Out-Null
    $Commit = (& git rev-parse HEAD).Trim().Substring(0, 7)
    if ($LASTEXITCODE -ne 0) {
        throw 'Could not resolve the current Git commit.'
    }

    $env:CGO_ENABLED = '0'
    $env:GOOS = 'linux'
    $env:GOARCH = if ($env:KC_TARGET_ARCH) { $env:KC_TARGET_ARCH } else { 'amd64' }
    if ($env:GOARCH -cnotin @('amd64', 'arm64')) { throw 'Unsupported target architecture' }
    $BuildDate = (& git log -1 --format=%cI).Trim()
    $Edition = & node scripts/build/edition.mjs
    if ($LASTEXITCODE -ne 0) { throw "Invalid edition inputs" }
    $LicenseFlags = & node scripts/build/license-flags.mjs
    if ($LASTEXITCODE -ne 0) { throw "Invalid license issuer settings" }
    $LdFlags = "-s -w -X github.com/HappyLadySauceM/inkyla/pkg/version.Edition=$Edition -X github.com/HappyLadySauceM/inkyla/pkg/version.Version=$Version -X github.com/HappyLadySauceM/inkyla/pkg/version.Commit=$Commit -X github.com/HappyLadySauceM/inkyla/pkg/version.BuildDate=$BuildDate $LicenseFlags"
    & go build -trimpath -buildvcs=false "-ldflags=$LdFlags" -o 'bin/inkyla' './cmd'
    if ($LASTEXITCODE -ne 0) {
        throw 'Go build failed.'
    }
    Copy-Item -LiteralPath 'bin/inkyla' -Destination 'bin/knowledge-core' -Force
}
finally {
    Pop-Location
}
