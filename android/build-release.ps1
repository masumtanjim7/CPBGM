param([string]$WebOrigin = '', [switch]$OfflineDependencies)
$ErrorActionPreference = 'Stop'
$project = $PSScriptRoot
$gradle = $env:PMS_GRADLE_BIN
if (!$gradle) {
    $cached = Join-Path $env:USERPROFILE '.gradle/wrapper/dists/gradle-8.14.3-all'
    $gradle = Get-ChildItem -LiteralPath $cached -Filter gradle.bat -Recurse -ErrorAction SilentlyContinue |
        Select-Object -First 1 -ExpandProperty FullName
}
if (!$gradle) { $gradle = (Get-Command gradle -ErrorAction Stop).Source }

$private = Join-Path $project '.signing'
$keystore = Join-Path $private 'pms-upload.p12'
$protected = Join-Path $private 'upload-password.dpapi'
$keytool = Join-Path $env:JAVA_HOME 'bin/keytool.exe'
if (!(Test-Path -LiteralPath $keytool)) { throw 'Set JAVA_HOME to your JDK installation.' }
New-Item -ItemType Directory -Path $private -Force | Out-Null

try {
    $env:PMS_UPLOAD_KEYSTORE = $keystore
    if (!(Test-Path -LiteralPath $keystore)) {
        if (Test-Path -LiteralPath $protected) { throw 'The password file exists but the keystore is missing. Restore the keystore from backup.' }
        $entropy = [byte[]]::new(32)
        [System.Security.Cryptography.RandomNumberGenerator]::Fill($entropy)
        $env:PMS_UPLOAD_PASSWORD = [Convert]::ToBase64String($entropy)
        ConvertFrom-SecureString (ConvertTo-SecureString $env:PMS_UPLOAD_PASSWORD -AsPlainText -Force) |
            Set-Content -LiteralPath $protected
        & $keytool -genkeypair -noprompt -storetype PKCS12 -keystore $keystore -alias pms-upload `
            -storepass:env PMS_UPLOAD_PASSWORD -keyalg RSA -keysize 3072 -validity 10000 -dname 'CN=PMS Fast Track Upload'
        if ($LASTEXITCODE -ne 0) { throw 'Key generation failed.' }
    } else {
        $secret = Get-Content -LiteralPath $protected | ConvertTo-SecureString
        $env:PMS_UPLOAD_PASSWORD = [System.Net.NetworkCredential]::new('', $secret).Password
    }

    $extra = @()
    if ($WebOrigin) { $extra += "-PpmsWebOrigin=$WebOrigin" }
    if ($OfflineDependencies) { $extra += '--offline' }
    & $gradle --project-dir $project --no-daemon :app:bundleRelease :app:assembleRelease @extra
    if ($LASTEXITCODE -ne 0) { throw 'Android release build failed.' }
    & $keytool -exportcert -rfc -keystore $keystore -alias pms-upload -storepass:env PMS_UPLOAD_PASSWORD `
        -file (Join-Path $private 'pms-upload-certificate.pem')
    if ($LASTEXITCODE -ne 0) { throw 'Could not export the public upload certificate.' }
} finally {
    Remove-Item Env:PMS_UPLOAD_PASSWORD -ErrorAction SilentlyContinue
    Remove-Item Env:PMS_UPLOAD_KEYSTORE -ErrorAction SilentlyContinue
}
