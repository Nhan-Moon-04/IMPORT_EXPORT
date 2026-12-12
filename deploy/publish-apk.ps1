<#
.SYNOPSIS
    Build & publish IMEX N Android APK len thu muc /opt/imex-n/apk tren VPS (giu toi da 3 ban).
.EXAMPLE
    .\deploy\publish-apk.ps1 -Notes "Sua loi va cai thien hieu nang"
    .\deploy\publish-apk.ps1 -Version "1.1.0" -Build 5 -Notes "Ban cap nhat lon"
    .\deploy\publish-apk.ps1 -NoBump -Notes "Phat hanh ban hien tai"
#>
[CmdletBinding()]
param(
    [string]$Version = "",
    [int]$Build = 0,
    [string]$Notes = "",
    [switch]$NoBump,
    [switch]$SkipBuild,
    [switch]$FatApk,
    [switch]$RunPubGet,
    [string]$VpsHost = "ubuntu@hieploivn.duckdns.org",
    [string]$Domain = "hieploivn.duckdns.org"
)

$ErrorActionPreference = "Stop"

$RootDir = Split-Path -Parent $PSScriptRoot
$AppDir = Join-Path $RootDir "xnk_android"
$PubspecPath = Join-Path $AppDir "pubspec.yaml"
$ApkLocal = Join-Path $AppDir "build\app\outputs\flutter-apk\app-release.apk"

if (-not (Test-Path $PubspecPath)) {
    throw "Khong tim thay $PubspecPath"
}

# 1. Doc & tang phien ban trong pubspec.yaml
$pubContent = Get-Content -Path $PubspecPath -Raw -Encoding UTF8
$verMatch = [regex]::Match($pubContent, '(?m)^version:\s*([0-9]+\.[0-9]+\.[0-9]+)\+([0-9]+)\s*$')
if (-not $verMatch.Success) {
    throw "Khong doc duoc dong 'version: X.Y.Z+N' trong pubspec.yaml"
}

$curVer = $verMatch.Groups[1].Value
$curBuild = [int]$verMatch.Groups[2].Value

if ($NoBump) {
    $newVer = if ($Version) { $Version } else { $curVer }
    $newBuild = if ($Build -gt 0) { $Build } else { $curBuild }
} else {
    $parts = $curVer.Split('.')
    $autoVer = "{0}.{1}.{2}" -f $parts[0], $parts[1], ([int]$parts[2] + 1)
    $newVer = if ($Version) { $Version } else { $autoVer }
    $newBuild = if ($Build -gt 0) { $Build } else { $curBuild + 1 }
}

if ($newVer -notmatch '^[0-9]+\.[0-9]+\.[0-9]+$') {
    throw "Version phai co dang X.Y.Z (vi du: 1.0.2), gia tri nhan duoc: $newVer"
}

if ($SkipBuild -and ($newVer -ne $curVer -or $newBuild -ne $curBuild)) {
    throw "Khong the dung -SkipBuild khi tang phien ban ($curVer+$curBuild -> $newVer+$newBuild), vi versionCode trong file APK cu van la $curBuild. Hay bo -SkipBuild de build APK moi!"
}

if ($newVer -ne $curVer -or $newBuild -ne $curBuild) {
    $updatedPub = [regex]::Replace(
        $pubContent,
        '(?m)^version:\s*[0-9]+\.[0-9]+\.[0-9]+\+[0-9]+\s*$',
        "version: $newVer+$newBuild"
    )
    [System.IO.File]::WriteAllText($PubspecPath, $updatedPub, (New-Object System.Text.UTF8Encoding($false)))
    Write-Host "[1/4] Da cap nhat pubspec.yaml: $curVer+$curBuild -> $newVer+$newBuild" -ForegroundColor Cyan
} else {
    Write-Host "[1/4] Giu nguyen phien ban: $newVer+$newBuild" -ForegroundColor Cyan
}

# 2. Build Release APK (mac dinh arm64 gon ~10.5 MB + tach debug symbols)
if (-not $SkipBuild) {
    $buildArgs = @("build", "apk", "--release", "--split-debug-info=build/app/outputs/symbols")
    if (-not $FatApk) {
        $buildArgs += @("--target-platform", "android-arm64")
    }
    if (-not $RunPubGet -and (Test-Path (Join-Path $AppDir ".dart_tool\package_config.json"))) {
        $buildArgs += "--no-pub"
    }
    Write-Host "[2/4] Dang build Flutter Release APK (v$newVer build $newBuild)..." -ForegroundColor Cyan
    Push-Location $AppDir
    try {
        & flutter @buildArgs
        if ($LASTEXITCODE -ne 0) { throw "flutter build apk that bai (exit=$LASTEXITCODE)" }
    } finally {
        Pop-Location
    }
} else {
    Write-Host "[2/4] Bo qua build theo co -SkipBuild" -ForegroundColor Yellow
}

if (-not (Test-Path $ApkLocal)) {
    throw "Khong tim thay file APK tai $ApkLocal"
}

# Xac minh versionName & versionCode thuc te ben trong file APK bang aapt2 de tranh upload nham file APK cu
$aapt2 = Get-ChildItem "$env:LOCALAPPDATA\Android\Sdk\build-tools" -Recurse -Filter "aapt2.exe" -ErrorAction SilentlyContinue |
    Sort-Object FullName | Select-Object -Last 1 -ExpandProperty FullName
if ($aapt2) {
    $pkgLine = (& $aapt2 dump badging $ApkLocal 2>$null | Select-String -Pattern "^package:" | Select-Object -First 1).Line
    if ($pkgLine -match "versionCode='(\d+)'" ) { $apkCode = [int]$Matches[1] } else { $apkCode = 0 }
    if ($pkgLine -match "versionName='([^']+)'") { $apkName = $Matches[1] } else { $apkName = "" }
    if ($apkCode -ne $newBuild -or $apkName -ne $newVer) {
        throw "SAI LECH PHIEN BAN TRONG FILE APK! File $ApkLocal dang mang v$apkName (Build $apkCode), KHONG khop muc tieu v$newVer (Build $newBuild). Hay bo -SkipBuild (hoac doi build xong) roi chay lai!"
    }
    Write-Host "      [OK] Xac minh ben trong APK (aapt2): v$apkName (Build $apkCode)" -ForegroundColor Green
}

$apkInfo = Get-Item $ApkLocal
$sha256 = (Get-FileHash -Path $ApkLocal -Algorithm SHA256).Hash.ToLowerInvariant()
$sizeMB = [math]::Round($apkInfo.Length / 1MB, 2)
$remoteFile = "imexn-v$newVer-b$newBuild.apk"
Write-Host "      APK: $remoteFile ($sizeMB MB) | SHA256: $($sha256.Substring(0, 16))..." -ForegroundColor Gray

# 3. Upload len /tmp roi di chuyen nguyen tu vao /opt/imex-n/apk (giam bot 1 lan nhap mat khau SSH)
Write-Host "[3/4] Dang tai APK len ${VpsHost}:/tmp/${remoteFile}.part ..." -ForegroundColor Cyan
scp $ApkLocal "${VpsHost}:/tmp/${remoteFile}.part"
if ($LASTEXITCODE -ne 0) { throw "SCP upload APK that bai" }

# 4. Di chuyen nguyen tu, cap nhat releases.json + cat gon toi da 3 file .apk tren VPS
Write-Host "[4/4] Dang cap nhat manifest & gioi han toi da 3 ban APK tren VPS..." -ForegroundColor Cyan
$metaObj = @{
    versionName    = $newVer
    versionCode    = $newBuild
    fileName       = $remoteFile
    fileSizeBytes  = $apkInfo.Length
    sha256         = $sha256
    releaseNotes   = $Notes
    publishedAtUtc = (Get-Date).ToUniversalTime().ToString("yyyy-MM-ddTHH:mm:ssZ")
}
$metaB64 = [Convert]::ToBase64String([System.Text.Encoding]::UTF8.GetBytes(($metaObj | ConvertTo-Json -Compress)))

$remoteScript = @"
set -euo pipefail
APK_DIR="/opt/imex-n/apk"
mkdir -p "`$APK_DIR"
mv -f "/tmp/${remoteFile}.part" "`$APK_DIR/${remoteFile}.part"
mv -f "`$APK_DIR/${remoteFile}.part" "`$APK_DIR/${remoteFile}"
python3 - "$metaB64" <<'PY'
import base64, json, os, sys
from pathlib import Path

apk_dir = Path("/opt/imex-n/apk")
manifest = apk_dir / "releases.json"
entry = json.loads(base64.b64decode(sys.argv[1]).decode("utf-8"))

records = []
if manifest.exists():
    try:
        records = json.loads(manifest.read_text(encoding="utf-8"))
    except Exception:
        records = []

by_name = {r.get("fileName"): r for r in records if isinstance(r, dict) and r.get("fileName")}
by_name[entry["fileName"]] = entry

existing = [p for p in apk_dir.glob("*.apk") if p.is_file() and p.stat().st_size > 0]
def sort_key(p):
    r = by_name.get(p.name, {})
    ver = str(r.get("versionName", "0.0.0")).lstrip("vV").split(".")
    sem = tuple(int(x) if x.isdigit() else 0 for x in (ver + ["0","0","0"])[:3])
    return (int(r.get("versionCode", 0) or 0), sem, p.stat().st_mtime)

existing.sort(key=sort_key, reverse=True)
kept = existing[:3]
for old in existing[3:]:
    old.unlink(missing_ok=True)
    by_name.pop(old.name, None)
    print(f"[PRUNE] Da xoa ban APK cu: {old.name}")

final_records = [by_name[p.name] for p in kept if p.name in by_name]
tmp = manifest.with_suffix(".json.tmp")
tmp.write_text(json.dumps(final_records, ensure_ascii=False, indent=2), encoding="utf-8")
os.replace(tmp, manifest)
print(f"[OK] Dang luu {len(kept)}/3 ban APK: {[p.name for p in kept]}")
PY
chown -R imexn:imexn "`$APK_DIR"
chmod 750 "`$APK_DIR"
chmod 640 "`$APK_DIR"/*.apk "`$APK_DIR"/releases.json
if [ -d /opt/imex-n/api ] && [ ! -L /opt/imex-n/api/apk ]; then
  rm -rf /opt/imex-n/api/apk
  ln -sfn /opt/imex-n/apk /opt/imex-n/api/apk
  chown -h imexn:imexn /opt/imex-n/api/apk
fi
"@

# Gui script dang Base64 de Windows PowerShell 5.1 khong bao gio chen \r\n vao cuoi stdin
$remoteScriptUnix = $remoteScript.Replace("`r`n", "`n").Replace("`r", "`n") + "`n"
$remoteScriptB64 = [Convert]::ToBase64String([System.Text.Encoding]::UTF8.GetBytes($remoteScriptUnix))
ssh -t $VpsHost "printf '%s' '$remoteScriptB64' | base64 -d > /tmp/xnk-apk-pub.sh && ([ `$(id -u) -eq 0 ] && bash /tmp/xnk-apk-pub.sh || sudo bash /tmp/xnk-apk-pub.sh); rc=`$?; rm -f /tmp/xnk-apk-pub.sh; exit `$rc"
if ($LASTEXITCODE -ne 0) { throw "Loi cap nhat manifest tren VPS" }

# Kiem tra API live sau khi phat hanh
try {
    $resp = Invoke-RestMethod -Uri "https://${Domain}/api/app/android/latest" -TimeoutSec 15
    if ($resp.success -and $resp.data.latest) {
        $lat = $resp.data.latest
        Write-Host ""
        Write-Host "[DONE] Da phat hanh thanh cong v$($lat.versionName) (Build $($lat.versionCode))!" -ForegroundColor Green
        Write-Host "       Luu tru VPS: $($resp.data.storedCount)/$($resp.data.maxStored) ban APK" -ForegroundColor Green
        Write-Host "       Link tai truc tiep: https://${Domain}/api/app/android/download/latest" -ForegroundColor Green
    }
} catch {
    Write-Warning "Da upload xong APK len VPS nhung chua kiem tra duoc API https://${Domain}/api/app/android/latest (hay chay 'xnk' tren VPS neu chua cap nhat backend moi): $_"
}
