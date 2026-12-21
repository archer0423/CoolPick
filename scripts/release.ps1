# Publishes a new version of CoolPick: it bumps the version, packs the app,
# writes the signed update manifest beside it and uploads everything as a
# GitHub Release, which is where the app looks for its updates.
#
#   .\scripts\release.ps1 patch               # 1.1.0 -> 1.1.1, fixes only
#   .\scripts\release.ps1 minor               # 1.1.0 -> 1.2.0, new features
#   .\scripts\release.ps1 major               # 1.1.0 -> 2.0.0, breaking
#   .\scripts\release.ps1 patch -Draft        # the release starts as a draft
#   .\scripts\release.ps1 patch -DryRun       # check and plan, publish nothing
#
# The new version comes from nsh.json and the mode: a major bumps the major
# and zeroes the rest, a minor bumps the minor and zeroes the patch, a patch
# bumps the patch. Before anything is touched, CHANGES.md must already carry
# a "# CoolPick <version>" section with something in it, and the person
# releasing confirms that section; until it is there, the release stops here
# with nothing changed. The signing key is keys/update.secret, which is kept
# out of the repository; its public half is in nsh.json, so the app only
# trusts manifests signed with it.

param(
	[Parameter(Mandatory = $true, Position = 0)]
	[ValidateSet("major", "minor", "patch")]
	[string]$Bump,
	# The GitHub repository, owner/name. Taken from the git remote when it is
	# not given.
	[string]$Repo,
	# The release's tag. It is the version with a v in front.
	[string]$Tag,
	# What the release says. The file in the repository's root is used when
	# this is not given.
	[string]$NotesFile = "CHANGES.md",
	# Publish the release as a draft, to look at it before it is out.
	[switch]$Draft,
	# Check everything, print the plan, and stop before any change.
	[switch]$DryRun,
	# Answer the confirmation with yes: for release from a script, not a
	# person.
	[switch]$AssumeYes
)

$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot
Set-Location $root
# What this run built, so an older release's leftovers in dist are never
# uploaded again. The second back: same-second writes still count as fresh.
$started = (Get-Date).AddSeconds(-1)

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

# --- The version ------------------------------------------------------------
$configPath = Join-Path $root "nsh.json"
$config = Get-Content $configPath -Raw | ConvertFrom-Json
if ($config.version -notmatch "^\d+\.\d+\.\d+$") {
	throw "nsh.json holds '$($config.version)', not a plain major.minor.patch: fix it before releasing."
}
$parts = @($config.version -split "\.") | ForEach-Object { [int]$_ }
switch ($Bump) {
	"major" { $parts[0] += 1; $parts[1] = 0; $parts[2] = 0 }
	"minor" { $parts[1] += 1; $parts[2] = 0 }
	"patch" { $parts[2] += 1 }
}
$Version = $parts -join "."
$build = [int]$config.build + 1
if (-not $Tag) { $Tag = "v$Version" }
Write-Step "$Bump release: version $($config.version) -> $Version (build $build), tag $Tag, updates from $Repo"

# --- CHANGES.md first: the release says what it changes ---------------------
# Nothing is rewritten until the section exists and its reader has seen it,
# so a release stopped here leaves the repository exactly as it was: not
# even a build number is spent.
$changesPath = Join-Path $root "CHANGES.md"
if (-not (Test-Path $changesPath)) { throw "CHANGES.md is missing: write the $Version section into it first." }
$lines = @(Get-Content $changesPath)
$heading = -1
for ($i = 0; $i -lt $lines.Count; $i++) {
	if ($lines[$i] -match "^\s*#\s+CoolPick\s+$([regex]::Escape($Version))\s*$") { $heading = $i; break }
}
if ($heading -lt 0) {
	throw "CHANGES.md has no section for ${Version}: add '# CoolPick $Version' with what this release changes, then run this again."
}
$body = @()
for ($i = $heading + 1; $i -lt $lines.Count; $i++) {
	# Only a level-one heading opens the next version; "## 修复" stays in.
	if ($lines[$i] -match "^\s*#\s") { break }
	$body += $lines[$i]
}
if (-not ($body | Where-Object { $_ -match "\S" })) {
	throw "The '$Version' section of CHANGES.md is still empty: say what the release changes, then run this again."
}
Write-Host ""
Write-Host "CoolPick $Version says (CHANGES.md):" -ForegroundColor Cyan
foreach ($line in $body) { Write-Host "  $line" }
Write-Host ""
if (-not $DryRun -and -not $AssumeYes) {
	$answer = Read-Host "Publish CoolPick $Version ($Tag)? [y/N]"
	if ($answer -notmatch "^[yY]") {
		Write-Host "Cancelled: nothing was changed."
		exit 0
	}
}
if ($DryRun) {
	Write-Step "dry run stops here: nsh.json, the package, the manifest and the release are untouched"
	exit 0
}

# --- nsh.json: the version and the source -----------------------------------
# The file is edited in place, line by line: rewriting it as JSON would
# scramble the way it is written, and the diff would show the whole file.
$text = Get-Content $configPath -Raw
$text = $text -replace '("version"\s*:\s*")[^"]*(")', "`${1}$Version`${2}"
$text = $text -replace '("build"\s*:\s*)\d+', "`${1}$build"
$text = $text -replace '("github"\s*:\s*")[^"]*(")', "`${1}$Repo`${2}"
Set-Content $configPath -Value $text -Encoding UTF8 -NoNewline
if ($config.id -like "com.example.*") {
	Write-Warning "The app id '$($config.id)' is still a placeholder: give the app an id under a domain you own before releasing it."
}

# --- The package ------------------------------------------------------------
Write-Step "packing the app for Windows"
& nsh package --target windows --out dist
if ($LASTEXITCODE -ne 0) { throw "nsh package failed." }

# This release's archive only: dist keeps the earlier ones, and the manifest
# takes one file per platform, named for the version it publishes.
$archives = Get-ChildItem dist -Filter "*-$Version-windows-*.zip"
if (-not $archives) { throw "No Windows package for $Version in dist." }

# --- The manifest -----------------------------------------------------------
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

# --- The release ------------------------------------------------------------
$assets = @($archives.FullName) + @(
	(Join-Path $root "dist\latest.json"),
	(Join-Path $root "dist\latest.json.sig")
) | Where-Object { Test-Path $_ }

# The installer, when Inno Setup built one this run: its fixed name makes
# releases/latest/download/CoolPick-setup.exe a stable link across releases,
# so it is not named after the version. The manifest never sees it, and an
# installer left in dist by an older release is not carried along.
$installer = Join-Path $root "dist\CoolPick-setup.exe"
if ((Test-Path $installer) -and ((Get-Item $installer).LastWriteTime -ge $started)) {
	$assets += $installer
	Write-Step "the release carries the installer $installer"
} else {
	Write-Warning "No installer built this run: the release carries no CoolPick-setup.exe."
}

Write-Step "uploading the release $Tag"
$ghArgs = @("release", "create", $Tag, "--title", "CoolPick $Version", "--notes-file", $NotesFile)
if ($Draft) { $ghArgs += "--draft" }
& gh @ghArgs @assets
if ($LASTEXITCODE -ne 0) { throw "gh release create failed." }

Write-Step "done: https://github.com/$Repo/releases/tag/$Tag"
Write-Host "The app checks for this release on its next start, and from Settings' Check for Updates."
