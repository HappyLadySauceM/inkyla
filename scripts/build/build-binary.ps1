# Build the Linux/amd64 API executable for the Docker image.
# 为 Docker 镜像构建 Linux/amd64 API 二进制文件。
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
    $Commit = (& git rev-parse --short=7 HEAD).Trim()
    if ($LASTEXITCODE -ne 0) {
        throw 'Could not resolve the current Git commit.'
    }

    $env:CGO_ENABLED = '0'
    $env:GOOS = 'linux'
    $env:GOARCH = 'amd64'
    $BuildDate = (& git log -1 --format=%cI).Trim()
    $Edition = & node scripts/build/edition.mjs
    if ($LASTEXITCODE -ne 0) { throw "Invalid edition inputs" }
    $LdFlags = "-s -w -X github.com/HappyLadySauceM/inkyla/pkg/version.Edition=$Edition -X github.com/HappyLadySauceM/inkyla/pkg/version.Version=$Version -X github.com/HappyLadySauceM/inkyla/pkg/version.Commit=$Commit -X github.com/HappyLadySauceM/inkyla/pkg/version.BuildDate=$BuildDate"
    & go build -trimpath -buildvcs=false "-ldflags=$LdFlags" -o 'bin/inkyla' './cmd'
    if ($LASTEXITCODE -ne 0) {
        throw 'Go build failed.'
    }
    Copy-Item -LiteralPath 'bin/inkyla' -Destination 'bin/knowledge-core' -Force
}
finally {
    Pop-Location
}
