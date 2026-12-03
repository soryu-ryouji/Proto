#requires -Version 5.1

[CmdletBinding()]
param(
    [Parameter(Mandatory = $true, Position = 0)]
    [ValidateNotNullOrEmpty()]
    [string]$InstallPath
)

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'
$PSNativeCommandUseErrorActionPreference = $false

function Invoke-NativeCommand {
    [CmdletBinding()]
    param(
        [Parameter(Mandatory = $true)]
        [string]$Name,

        [Parameter(Mandatory = $true)]
        [string[]]$Arguments
    )

    & $Name @Arguments
    $exitCode = $LASTEXITCODE
    if ($exitCode -ne 0) {
        throw "命令 '$Name $($Arguments -join ' ')' 执行失败，退出代码为 $exitCode。"
    }
}

function ConvertTo-NormalizedDirectoryPath {
    [CmdletBinding()]
    param(
        [Parameter(Mandatory = $true)]
        [string]$Path
    )

    $fullPath = [System.IO.Path]::GetFullPath($Path).Replace(
        [System.IO.Path]::AltDirectorySeparatorChar,
        [System.IO.Path]::DirectorySeparatorChar
    )
    $root = [System.IO.Path]::GetPathRoot($fullPath).Replace(
        [System.IO.Path]::AltDirectorySeparatorChar,
        [System.IO.Path]::DirectorySeparatorChar
    )

    if ($fullPath.Length -gt $root.Length) {
        $separators = [char[]]@(
            [System.IO.Path]::DirectorySeparatorChar,
            [System.IO.Path]::AltDirectorySeparatorChar
        )
        $fullPath = $fullPath.TrimEnd($separators)
    }

    return $fullPath
}

function Test-DirectoryContains {
    [CmdletBinding()]
    param(
        [Parameter(Mandatory = $true)]
        [string]$ParentDirectory,

        [Parameter(Mandatory = $true)]
        [string]$CandidateDirectory
    )

    $prefix = $ParentDirectory
    $separator = [string][System.IO.Path]::DirectorySeparatorChar
    if (-not $prefix.EndsWith($separator, [System.StringComparison]::Ordinal)) {
        $prefix += $separator
    }

    return $CandidateDirectory.StartsWith($prefix, [System.StringComparison]::OrdinalIgnoreCase)
}

try {
    if ([string]::IsNullOrWhiteSpace($InstallPath)) {
        throw '安装路径不能为空或仅包含空白字符。'
    }

    $repoRoot = ConvertTo-NormalizedDirectoryPath -Path (Split-Path -Parent $PSScriptRoot)
    $protoAppDir = Join-Path -Path $repoRoot -ChildPath 'proto-app'
    $sourceDir = ConvertTo-NormalizedDirectoryPath -Path (Join-Path -Path $protoAppDir -ChildPath 'release\win-unpacked')

    foreach ($commandName in @('node', 'npm', 'go')) {
        if ($null -eq (Get-Command -Name $commandName -ErrorAction SilentlyContinue)) {
            throw "未找到命令 '$commandName'。请先安装该工具，并确保其所在目录已加入 PATH。"
        }
    }

    Push-Location -LiteralPath $protoAppDir
    try {
        Invoke-NativeCommand -Name 'npm' -Arguments @('ci')
        Invoke-NativeCommand -Name 'npm' -Arguments @('run', 'build:desktop')
    }
    finally {
        Pop-Location
    }

    $requiredArtifacts = @(
        'Proto.exe',
        'resources\app\package.json',
        'resources\app\electron\main.cjs',
        'resources\server\proto-server.exe',
        'resources\web\index.html',
        'resources\web\icon.png'
    )
    foreach ($relativePath in $requiredArtifacts) {
        $artifactPath = Join-Path -Path $sourceDir -ChildPath $relativePath
        if (-not (Test-Path -LiteralPath $artifactPath -PathType Leaf)) {
            throw "缺少必需的构建产物：$artifactPath"
        }
    }

    $resolvedInstallPath = $PSCmdlet.GetUnresolvedProviderPathFromPSPath($InstallPath)
    $targetDir = ConvertTo-NormalizedDirectoryPath -Path $resolvedInstallPath
    $targetRoot = ConvertTo-NormalizedDirectoryPath -Path ([System.IO.Path]::GetPathRoot($targetDir))

    if ([string]::Equals($targetDir, $targetRoot, [System.StringComparison]::OrdinalIgnoreCase)) {
        throw "拒绝安装到磁盘根目录：$targetDir"
    }
    if ([string]::Equals($targetDir, $repoRoot, [System.StringComparison]::OrdinalIgnoreCase)) {
        throw "拒绝安装到仓库根目录：$repoRoot"
    }
    if ([string]::Equals($targetDir, $sourceDir, [System.StringComparison]::OrdinalIgnoreCase)) {
        throw "拒绝安装到 win-unpacked 构建源目录：$sourceDir"
    }
    if (Test-DirectoryContains -ParentDirectory $targetDir -CandidateDirectory $sourceDir) {
        throw '安装路径不能包含 win-unpacked 构建源目录，以避免递归复制。'
    }
    if (Test-DirectoryContains -ParentDirectory $sourceDir -CandidateDirectory $targetDir) {
        throw '安装路径不能位于 win-unpacked 构建源目录内，以避免递归复制。'
    }

    [void][System.IO.Directory]::CreateDirectory($targetDir)
    foreach ($item in Get-ChildItem -LiteralPath $sourceDir -Force) {
        Copy-Item -LiteralPath $item.FullName -Destination $targetDir -Recurse -Force
    }

    $installedExe = Join-Path -Path $targetDir -ChildPath 'Proto.exe'
    if (-not (Test-Path -LiteralPath $installedExe -PathType Leaf)) {
        throw "复制完成后未找到可执行文件：$installedExe"
    }

    Write-Host 'Proto 安装完成。'
    Write-Host "安装目录：$targetDir"
    Write-Host "可执行文件：$installedExe"
}
catch {
    throw "安装失败：$($_.Exception.Message)"
}
