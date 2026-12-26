# Builds FyokosHandlanger.exe (one file, needs nothing installed) and optionally puts it online:
#   powershell -ExecutionPolicy Bypass -File tools\bot-program\build.ps1 [-Upload]
# Uses the C# compiler of Windows and Microsoft's WebView2 package.
param([switch]$Upload)
$ErrorActionPreference = 'Stop'
$version = '1.0.4402.50'
$root = Resolve-Path "$PSScriptRoot\..\.."
$out = "$root\game-releases\twitch-bot"
$cache = "$env:LOCALAPPDATA\fyokos-build\webview2-$version"
New-Item -ItemType Directory -Force $out, $cache | Out-Null
if (-not (Test-Path "$cache\lib")) {
    [Net.ServicePointManager]::SecurityProtocol = 'Tls12'
    Invoke-WebRequest "https://www.nuget.org/api/v2/package/Microsoft.Web.WebView2/$version" -OutFile "$cache\p.zip" -UseBasicParsing
    Expand-Archive "$cache\p.zip" $cache -Force
}
$lib = "$cache\lib\net462"
$loader = "$cache\runtimes\win-x64\native\WebView2Loader.dll"
foreach ($f in "$lib\Microsoft.Web.WebView2.Core.dll", "$lib\Microsoft.Web.WebView2.WinForms.dll", $loader) {
    $sign = Get-AuthenticodeSignature $f
    if ($sign.Status -ne 'Valid' -or $sign.SignerCertificate.Subject -notmatch 'O=Microsoft Corporation') { throw "Signatur stimmt nicht: $f" }
}
$net = "$env:WINDIR\Microsoft.NET\Framework64\v4.0.30319"
& "$net\csc.exe" /nologo /target:winexe /platform:x64 /optimize+ /codepage:65001 "/out:$out\FyokosHandlanger.exe" `
    "/win32icon:$PSScriptRoot\bot.ico" "/r:$lib\Microsoft.Web.WebView2.Core.dll" "/r:$lib\Microsoft.Web.WebView2.WinForms.dll" `
    /r:System.dll /r:System.Core.dll /r:System.Drawing.dll /r:System.Windows.Forms.dll /r:System.Web.Extensions.dll "/r:$net\System.Runtime.dll" `
    "/res:$lib\Microsoft.Web.WebView2.Core.dll,Microsoft.Web.WebView2.Core.dll" "/res:$lib\Microsoft.Web.WebView2.WinForms.dll,Microsoft.Web.WebView2.WinForms.dll" `
    "/res:$loader,WebView2Loader.dll" "$PSScriptRoot\Program.cs" "$PSScriptRoot\Streamlabs.cs" "$PSScriptRoot\DeckButtons.cs" "$PSScriptRoot\AdMute.cs" "$PSScriptRoot\Giant.cs"
if ($LASTEXITCODE) { throw 'Bauen fehlgeschlagen.' }
Get-Item "$out\FyokosHandlanger.exe" | Select-Object Name, Length
if ($Upload) {
    $key = "$env:USERPROFILE\.ssh\hetzner_twitch_interaktion"; $server = 'root@62.238.49.219'; $dir = '/opt/twitch-interaktion/game-releases/twitch-bot'
    ssh -i $key $server "mkdir -p $dir"
    scp -q -i $key "$out\FyokosHandlanger.exe" "${server}:$dir/new.tmp"
    ssh -i $key $server "chmod 644 $dir/new.tmp && mv $dir/new.tmp $dir/FyokosHandlanger.exe"
    if ($LASTEXITCODE) { throw 'Hochladen fehlgeschlagen.' }
    'Online: https://my-aviary.de/bot/download/FyokosHandlanger.exe'
}
