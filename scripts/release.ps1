# Publishes a new version of CoolPick: it packs the app, writes the signed
# update manifest beside it and uploads everything as a GitHub Release, which
# is where the app looks for its updates.
#
#   .\scripts\release.ps1 -Version 1.1.0
#   .\scripts\release.ps1 -Version 1.1.0 -Repo my-name/coolpick
#
# The repository comes from the git remote when it is not given. The signing
# key is keys/update.secret, which is kept out of the repository; its public
# half is in nsh.json, so the app only trusts manifests signed with it.

param(
	[Parameter(Mandatory = $true)]
	[string]$Version,
	# The GitHub repository, owner/name. Taken from the git remote when it is
	# not given.
	[string]$Repo,
	# The release's tag. It is the version with a v in front.
	[string]$Tag,
	# What the release says. The file in the repository's root is used when
	# this is not given.
	[string]$NotesFile = "CHANGES.md",
	# Publish the release as a draft, to look at it before it is out.
	[switch]$Draft
)

$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot
Set-Location $root

function Write-Step($message) {
	Write-Host "→ $message"
}

# --- The repository ---------------------------------------------------------
if (-not $Repo) {
	$remote = git remote get-url origin 2>$null
	if (-not $remote) {
		throw "No repository given and no 'origin' remote: pass -Repo owner/name."
	}
	# Both the SSH and the HTTPS form of a remote name the same repository.
	$Repo = ($remote -replace "^git@github\.com:", "github.com/" -replace "^https://github\.com/", "github.com/" -replace "\.git$", "") -replace "^github\.com/", ""
}
if ($Repo -notmatch "^[^/\s]+/[^/\s]+$") {
	throw "The repository must be owner/name, not '$Repo'."
}
if (-not $Tag) { $Tag = "v$Version" }

# --- nsh.json: the version and the source ----------------------------------
# The file is edited in place, line by line: rewriting it as JSON would
# scramble the way it is written, and the diff would show the whole file.
$configPath = Join-Path $root "nsh.json"
$config = Get-Content $configPath -Raw | ConvertFrom-Json
$build = [int]$config.build + 1
$text = Get-Content $configPath -Raw
$text = $text -replace '("version"\s*:\s*")[^"]*(")', "`${1}$Version`${2}"
$text = $text -replace '("build"\s*:\s*)\d+', "`${1}$build"
$text = $text -replace '("github"\s*:\s*")[^"]*(")', "`${1}$Repo`${2}"
Set-Content $configPath -Value $text -Encoding UTF8 -NoNewline
Write-Step "nsh.json: version $Version (build $build), updates from $Repo"
if ($config.id -like "com.example.*") {
	Write-Warning "The app id '$($config.id)' is still a placeholder: give the app an id under a domain you own before releasing it."
}

# --- The package -----------------------------------------------------------
Write-Step "packing the app for Windows"
& nsh package --target windows --out dist
if ($LASTEXITCODE -ne 0) { throw "nsh package failed." }

# This release's archive only: dist keeps the earlier ones, and the manifest
# takes one file per platform, named for the version it publishes.
$archives = Get-ChildItem dist -Filter "*-$Version-windows-*.zip"
if (-not $archives) { throw "No Windows package for $Version in dist." }

# --- The manifest ----------------------------------------------------------
$key = Join-Path $root "keys\update.secret"
if (-not (Test-Path $key)) { throw "The signing key is missing: keys/update.secret." }
if (-not (Test-Path $NotesFile)) {
	$NotesFile = Join-Path $root "CHANGES.md"
}
$notesArgs = @()
if (Test-Path $NotesFile) {
	$notesArgs = @("--notes", $NotesFile)
} else {
	Write-Warning "No CHANGES.md: the release has no notes."
}

# The archives are named by the release they belong to, so a newer release
# does not move them out from under an app that is updating right now.
$baseUrl = "https://github.com/$Repo/releases/download/$Tag"
Write-Step "writing the update manifest for $Tag"
& nsh update-manifest @($archives.FullName) @notesArgs --key $key --base-url $baseUrl -o dist
if ($LASTEXITCODE -ne 0) { throw "nsh update-manifest failed." }

# --- The release -----------------------------------------------------------
$assets = @($archives.FullName) + @(
	(Join-Path $root "dist\latest.json"),
	(Join-Path $root "dist\latest.json.sig")
) | Where-Object { Test-Path $_ }

Write-Step "uploading the release $Tag"
$ghArgs = @("release", "create", $Tag, "--title", "CoolPick $Version", "--notes-file", $NotesFile)
if ($Draft) { $ghArgs += "--draft" }
& gh @ghArgs @assets
if ($LASTEXITCODE -ne 0) { throw "gh release create failed." }

Write-Step "done: https://github.com/$Repo/releases/tag/$Tag"
Write-Host "The app checks for this release on its next start, and from Settings' Check for Updates."
