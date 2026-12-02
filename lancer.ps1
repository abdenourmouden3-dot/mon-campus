# ==========================================================
# lancer.ps1 - serveur local de Mon Campus
# ----------------------------------------------------------
# - Sert l'application sur http://localhost:8080 UNIQUEMENT
#   (inaccessible depuis le reseau). Arret : Ctrl+C.
# - Synchronise le calendrier Studium a partir du lien
#   d'abonnement officiel de Moodle (Exportar calendario >
#   Obtener URL del calendario). Le lien est chiffre avec
#   DPAPI (Windows, votre session uniquement) et stocke HORS
#   du projet : %LOCALAPPDATA%\MonCampus\studium-calendar.dat
#   Il n'est jamais renvoye a la page ni ecrit dans un journal.
# - Aucun mot de passe n'est demande ni stocke.
# Usage :  powershell -ExecutionPolicy Bypass -File .\lancer.ps1
# ==========================================================
param([int]$Port = 8080, [string]$DataDir = '')

$ErrorActionPreference = 'Stop'
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12

$root = $PSScriptRoot
$prefix = "http://localhost:$Port/"
# Attention : PowerShell ne distingue pas les majuscules ($DataDir = $dataDir), d'ou $customDir.
$customDir = [bool]$DataDir
$dataDir = if ($customDir) { $DataDir } else { Join-Path $env:LOCALAPPDATA 'MonCampus' }
# Donnees de l'application, partagees par tous les navigateurs de ce PC
$dataFile = Join-Path $dataDir 'donnees.json'
$revFile = Join-Path $dataDir 'donnees.rev'
$utf8 = New-Object Text.UTF8Encoding($false)

# Fichiers de la Banque (PDF, images...) : %LOCALAPPDATA%\MonCampus\banque
$bankDir = Join-Path $dataDir 'banque'
$bankTypes = @{
  '.pdf' = 'application/pdf'; '.png' = 'image/png'; '.jpg' = 'image/jpeg'; '.jpeg' = 'image/jpeg'; '.webp' = 'image/webp'; '.gif' = 'image/gif'
  '.txt' = 'text/plain; charset=utf-8'; '.docx' = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
  '.xlsx' = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'; '.pptx' = 'application/vnd.openxmlformats-officedocument.presentationml.presentation'
  '.doc' = 'application/msword'; '.zip' = 'application/zip'
}

function Get-DataRev {
  if (Test-Path $revFile) { return [int]((Get-Content $revFile -Raw).Trim()) } else { return 0 }
}
$secretFile = Join-Path $dataDir 'studium-calendar.dat'
$minFetchSeconds = 300   # au plus un telechargement Studium toutes les 5 minutes
$types = @{
  '.html' = 'text/html; charset=utf-8'; '.css' = 'text/css; charset=utf-8'
  '.js' = 'application/javascript; charset=utf-8'; '.json' = 'application/json'
  '.svg' = 'image/svg+xml'; '.png' = 'image/png'; '.ico' = 'image/x-icon'
  '.webmanifest' = 'application/manifest+json'; '.woff2' = 'font/woff2'
}
$cache = @{ text = $null; at = $null; error = $null; lastAttempt = $null }

# Dossier des sauvegardes automatiques : OneDrive si present, sinon Documents.
$oneDrive = $env:OneDrive
$backupDir = if ($customDir) { Join-Path $dataDir 'sauvegardes' } elseif ($oneDrive -and (Test-Path $oneDrive)) { Join-Path $oneDrive 'MonCampus-sauvegardes' } else { Join-Path ([Environment]::GetFolderPath('MyDocuments')) 'MonCampus-sauvegardes' }
$maxBackups = 8

function Save-Backup([string]$json) {
  New-Item -ItemType Directory -Force $backupDir | Out-Null
  $name = 'mon-campus-' + (Get-Date -Format 'yyyy-MM-dd_HH-mm') + '.json'
  [IO.File]::WriteAllText((Join-Path $backupDir $name), $json, (New-Object Text.UTF8Encoding($false)))
  # Ne garde que les 8 sauvegardes les plus recentes
  Get-ChildItem $backupDir -Filter 'mon-campus-*.json' | Sort-Object Name -Descending | Select-Object -Skip $maxBackups | Remove-Item -Force
  return $name
}

function Test-CalendarUrl([string]$url) {
  try { $u = [Uri]$url } catch { return $false }
  return ($u.Scheme -eq 'https' -and $u.Host -match '^studium\d*\.usal\.es$' -and
          $u.AbsolutePath -eq '/calendar/export_execute.php' -and $u.Query -match 'authtoken=')
}

function Get-CalendarUrl {
  if (-not (Test-Path $secretFile)) { return $null }
  try {
    $sec = (Get-Content $secretFile -Raw).Trim() | ConvertTo-SecureString
    return [Runtime.InteropServices.Marshal]::PtrToStringBSTR([Runtime.InteropServices.Marshal]::SecureStringToBSTR($sec))
  } catch { return $null }
}

function Set-CalendarUrl([string]$url) {
  New-Item -ItemType Directory -Force $dataDir | Out-Null
  ConvertTo-SecureString $url -AsPlainText -Force | ConvertFrom-SecureString | Set-Content $secretFile
}

function Send-Json($res, [int]$code, $obj) {
  $res.StatusCode = $code
  $res.ContentType = 'application/json; charset=utf-8'
  $bytes = [Text.Encoding]::UTF8.GetBytes(($obj | ConvertTo-Json -Compress))
  $res.OutputStream.Write($bytes, 0, $bytes.Length)
}

function Get-StudiumCalendar([bool]$force) {
  $url = Get-CalendarUrl
  if (-not $url) { return @{ ok = $false; error = 'not_configured' } }
  $now = Get-Date
  $minWait = if ($force) { 60 } else { $minFetchSeconds }
  if ($cache.lastAttempt -and ($now - $cache.lastAttempt).TotalSeconds -lt $minWait) {
    if ($cache.text) { return @{ ok = $true; text = $cache.text; at = $cache.at; cached = $true } }
    return @{ ok = $false; error = $cache.error; at = $cache.at }
  }
  $cache.lastAttempt = $now
  try {
    $wc = New-Object System.Net.WebClient
    $wc.Headers.Add('User-Agent', 'MonCampus-calendrier-personnel')
    $text = [Text.Encoding]::UTF8.GetString($wc.DownloadData($url))
    if ($text -notmatch '^\s*BEGIN:VCALENDAR') {
      $cache.error = 'invalid_response'
      return @{ ok = $false; error = 'invalid_response' }
    }
    $cache.text = $text; $cache.at = $now.ToString('o'); $cache.error = $null
    return @{ ok = $true; text = $text; at = $cache.at }
  } catch {
    $cache.error = 'network'
    return @{ ok = $false; error = 'network' }
  }
}

# ----------------------------------------------------------
# Notifications Windows quotidiennes (meme application fermee)
#  - matin   : examens a J-14, J-7, J-3, J-2, J-1, jour J + remises du jour/lendemain
#  - apres-midi : alerte si moins que l'objectif d'etude (3 h par defaut)
#  - soir    : bilan des heures d'etude + rappel de noter sa journee
# Reglages dans l'application (Donnees > Notifications quotidiennes).
# ----------------------------------------------------------
$notifFile = Join-Path $dataDir 'notifs-envoyees.json'
$lastNotifCheck = [datetime]::MinValue

function Show-Toast([string]$title, [string]$body) {
  try {
    [Windows.UI.Notifications.ToastNotificationManager, Windows.UI.Notifications, ContentType = WindowsRuntime] | Out-Null
    [Windows.Data.Xml.Dom.XmlDocument, Windows.Data.Xml.Dom.XmlDocument, ContentType = WindowsRuntime] | Out-Null
    $t = [Security.SecurityElement]::Escape($title)
    $b = [Security.SecurityElement]::Escape($body)
    $xml = "<toast activationType=`"protocol`" launch=`"http://localhost:$Port/#accueil`"><visual><binding template=`"ToastGeneric`"><text>$t</text><text>$b</text></binding></visual></toast>"
    $doc = New-Object Windows.Data.Xml.Dom.XmlDocument
    $doc.LoadXml($xml)
    $toast = New-Object Windows.UI.Notifications.ToastNotification $doc
    $appId = '{1AC14E77-02E7-4E5D-B744-2EB1AE5198B7}\WindowsPowerShell\v1.0\powershell.exe'
    [Windows.UI.Notifications.ToastNotificationManager]::CreateToastNotifier($appId).Show($toast)
    return $true
  } catch { return $false }
}

function Get-Setting($cfg, [string]$name, $default) {
  if ($cfg -and $cfg.PSObject.Properties[$name] -and $cfg.$name -ne '' -and $cfg.$name -ne $null) { return $cfg.$name }
  return $default
}

function Invoke-DailyNotifications {
  if (-not (Test-Path $dataFile)) { return }
  try { $d = [IO.File]::ReadAllText($dataFile, [Text.Encoding]::UTF8) | ConvertFrom-Json } catch { return }
  $cfg = $d.settings.dailyNotifs
  if (-not [bool](Get-Setting $cfg 'enabled' $true)) { return }
  $goal = [double](Get-Setting $cfg 'goalHours' 3)
  $tMorning = [string](Get-Setting $cfg 'morning' '09:00')
  $tAfternoon = [string](Get-Setting $cfg 'afternoon' '18:00')
  $tEvening = [string](Get-Setting $cfg 'evening' '21:00')

  $now = Get-Date
  $today = $now.ToString('yyyy-MM-dd')
  $hm = $now.ToString('HH:mm')

  # Notifications deja envoyees aujourd'hui (une seule fois par jour et par type)
  $sent = @{}
  if (Test-Path $notifFile) {
    try { (Get-Content $notifFile -Raw | ConvertFrom-Json).PSObject.Properties | ForEach-Object { if ($_.Name.StartsWith($today)) { $sent[$_.Name] = $_.Value } } } catch { }
  }
  $changed = $false

  $courses = @{}
  foreach ($c in @($d.courses)) { if ($c) { $courses[[string]$c.id] = [string]$c.name } }
  $habit = @($d.habits) | Where-Object { $_ -and $_.date -eq $today } | Select-Object -First 1
  $studyMin = 0
  if ($habit -and $habit.study) { $studyMin = [double]$habit.study }
  $goalMin = $goal * 60
  $fmt = { param($m) '{0} h {1:00}' -f [math]::Floor($m / 60), [math]::Round($m % 60) }
  $goalTxt = & $fmt $goalMin

  # --- Matin : examens qui approchent et remises ---
  if ($hm -ge $tMorning -and -not $sent["$today|matin"]) {
    $lines = @()
    foreach ($e in @($d.events)) {
      if (-not $e -or $e.type -ne 'examen' -or -not $e.date -or ([string]$e.title) -match '^Recuperaci') { continue }
      $n = ([datetime]$e.date - [datetime]$today).Days
      if (@(0, 1, 2, 3, 7, 14) -contains $n) {
        $nm = $courses[[string]$e.courseId]; if (-not $nm) { $nm = $e.title }
        $when = if ($n -eq 0) { "AUJOURD'HUI" } elseif ($n -eq 1) { 'Demain' } else { "Dans $n jours" }
        $lines += "$when : examen de $nm"
      }
    }
    $tomorrow = $now.AddDays(1).ToString('yyyy-MM-dd')
    foreach ($t in @($d.tasks)) {
      if ($t -and $t.status -ne 'termine' -and ($t.due -eq $today -or $t.due -eq $tomorrow)) {
        $when = if ($t.due -eq $today) { "Aujourd'hui" } else { 'Demain' }
        $lines += "$when : a rendre - $($t.title)"
      }
    }
    if ($lines.Count) { Show-Toast 'Mon Campus - Rappels du jour' ($lines -join "`n") | Out-Null }
    $sent["$today|matin"] = $hm; $changed = $true
  }

  # --- Apres-midi : objectif d'etude pas encore atteint ---
  if ($hm -ge $tAfternoon -and $hm -lt $tEvening -and -not $sent["$today|apresmidi"]) {
    if ($studyMin -lt $goalMin) {
      Show-Toast "Pas encore $goalTxt d'etude aujourd'hui" ("Vous avez etudie " + (& $fmt $studyMin) + ". Il reste " + (& $fmt ($goalMin - $studyMin)) + " pour atteindre votre objectif. Lancez le minuteur !") | Out-Null
    }
    $sent["$today|apresmidi"] = $hm; $changed = $true
  }

  # --- Soir : bilan + rappel de noter sa journee ---
  if ($hm -ge $tEvening -and -not $sent["$today|soir"]) {
    $ok = $studyMin -ge $goalMin
    $msg = "Aujourd'hui : " + (& $fmt $studyMin) + " d'etude. " + $(if ($ok) { "Objectif de $goalTxt atteint, bravo !" } else { "Objectif de $goalTxt non atteint (il manquait " + (& $fmt ($goalMin - $studyMin)) + ")." })
    Show-Toast 'Mon Campus - Bilan du jour' $msg | Out-Null
    $missing = -not $habit -or -not $habit.sleep
    if ($missing) { Show-Toast 'Notez votre journee' "N'oubliez pas de remplir votre suivi : sommeil, sport, revisions. Cliquez ici pour ouvrir Mon Campus." | Out-Null }
    $sent["$today|soir"] = $hm; $changed = $true
  }

  if ($changed) {
    New-Item -ItemType Directory -Force $dataDir | Out-Null
    [IO.File]::WriteAllText($notifFile, ($sent | ConvertTo-Json -Compress), $utf8)
  }
}

$listener = New-Object System.Net.HttpListener
$listener.Prefixes.Add($prefix)
$listener.Start()
Write-Host "Mon Campus est disponible sur $prefix  (Ctrl+C pour arreter)"

try {
  while ($listener.IsListening) {
    # Attend une requete tout en verifiant les notifications une fois par minute
    $pending = $listener.GetContextAsync()
    while (-not $pending.Wait(1000)) {
      if (((Get-Date) - $lastNotifCheck).TotalSeconds -ge 60) {
        $lastNotifCheck = Get-Date
        try { Invoke-DailyNotifications } catch { }
      }
    }
    $ctx = $pending.Result
    $req = $ctx.Request
    $res = $ctx.Response
    try {
      $res.Headers.Add('X-Content-Type-Options', 'nosniff')
      $res.Headers.Add('Cache-Control', 'no-store')
      $path = $req.Url.AbsolutePath

      if ($path.StartsWith('/files/') -and $req.HttpMethod -eq 'GET') {
        # Fichier de la banque (nom aleatoire impossible a deviner)
        $name = $path.Substring(7)
        $fp = Join-Path $bankDir $name
        if ($name -match '^[a-f0-9]{32}\.[a-z0-9]{2,5}$' -and (Test-Path $fp -PathType Leaf)) {
          $ext = [IO.Path]::GetExtension($name).ToLower()
          $res.ContentType = if ($bankTypes.ContainsKey($ext)) { $bankTypes[$ext] } else { 'application/octet-stream' }
          $bytes = [IO.File]::ReadAllBytes($fp)
          $res.OutputStream.Write($bytes, 0, $bytes.Length)
        } else { $res.StatusCode = 404 }
      }
      elseif ($path.StartsWith('/api/')) {
        # Protection : seules les requetes de l'application elle-meme sont acceptees.
        $origin = $req.Headers['Origin']
        if ($req.Headers['X-MonCampus'] -ne '1' -or $req.Headers['Host'] -ne "localhost:$Port" -or ($origin -and $origin -ne "http://localhost:$Port")) {
          Send-Json $res 403 @{ ok = $false; error = 'forbidden' }
        }
        elseif ($path -eq '/api/studium/status' -and $req.HttpMethod -eq 'GET') {
          Send-Json $res 200 @{ ok = $true; configured = [bool](Test-Path $secretFile); lastSync = $cache.at; lastError = $cache.error }
        }
        elseif ($path -eq '/api/studium/config' -and $req.HttpMethod -eq 'POST') {
          $body = (New-Object IO.StreamReader($req.InputStream, [Text.Encoding]::UTF8)).ReadToEnd()
          $url = ''
          try { $url = [string](($body | ConvertFrom-Json).url) } catch { }
          $url = $url.Trim()
          if (-not (Test-CalendarUrl $url)) {
            Send-Json $res 400 @{ ok = $false; error = 'bad_url' }
          } else {
            Set-CalendarUrl $url
            $cache.text = $null; $cache.at = $null; $cache.error = $null; $cache.lastAttempt = $null
            Send-Json $res 200 @{ ok = $true }
          }
        }
        elseif ($path -eq '/api/studium/config' -and $req.HttpMethod -eq 'DELETE') {
          if (Test-Path $secretFile) { Remove-Item $secretFile -Force }
          $cache.text = $null; $cache.at = $null; $cache.error = $null; $cache.lastAttempt = $null
          Send-Json $res 200 @{ ok = $true }
        }
        elseif ($path -eq '/api/data' -and $req.HttpMethod -eq 'GET') {
          if (-not (Test-Path $dataFile)) { $res.StatusCode = 204 }
          else {
            $res.ContentType = 'application/json; charset=utf-8'
            $res.Headers.Add('X-Rev', [string](Get-DataRev))
            $bytes = [IO.File]::ReadAllBytes($dataFile)
            $res.OutputStream.Write($bytes, 0, $bytes.Length)
          }
        }
        elseif ($path -eq '/api/data' -and $req.HttpMethod -eq 'POST') {
          if ($req.ContentLength64 -gt 20MB) { Send-Json $res 413 @{ ok = $false; error = 'too_large' } }
          else {
            $body = (New-Object IO.StreamReader($req.InputStream, [Text.Encoding]::UTF8)).ReadToEnd()
            $baseRev = 0
            [void][int]::TryParse([string]$req.Headers['X-Base-Rev'], [ref]$baseRev)
            $cur = Get-DataRev
            if (-not $body.TrimStart().StartsWith('{')) { Send-Json $res 400 @{ ok = $false; error = 'bad_json' } }
            elseif ((Test-Path $dataFile) -and $baseRev -ne $cur) {
              # Conflit : une autre fenetre a enregistre entre-temps -> on renvoie la version actuelle
              $res.StatusCode = 409
              $res.ContentType = 'application/json; charset=utf-8'
              $res.Headers.Add('X-Rev', [string]$cur)
              $bytes = [IO.File]::ReadAllBytes($dataFile)
              $res.OutputStream.Write($bytes, 0, $bytes.Length)
            }
            else {
              New-Item -ItemType Directory -Force $dataDir | Out-Null
              $tmp = $dataFile + '.tmp'
              [IO.File]::WriteAllText($tmp, $body, $utf8)
              Move-Item -Force $tmp $dataFile
              $new = $cur + 1
              [IO.File]::WriteAllText($revFile, [string]$new, $utf8)
              Send-Json $res 200 @{ ok = $true; rev = $new }
            }
          }
        }
        elseif ($path -eq '/api/bank-file' -and $req.HttpMethod -eq 'POST') {
          $orig = [string]$req.QueryString['name']
          $ext = [IO.Path]::GetExtension($orig).ToLower()
          if (-not $bankTypes.ContainsKey($ext)) { Send-Json $res 415 @{ ok = $false; error = 'type' } }
          elseif ($req.ContentLength64 -gt 25MB) { Send-Json $res 413 @{ ok = $false; error = 'too_large' } }
          else {
            New-Item -ItemType Directory -Force $bankDir | Out-Null
            $id = [guid]::NewGuid().ToString('N')
            $file = $id + $ext
            $fs = [IO.File]::Create((Join-Path $bankDir $file))
            try { $req.InputStream.CopyTo($fs) } finally { $fs.Close() }
            Send-Json $res 200 @{ ok = $true; file = $file }
          }
        }
        elseif ($path.StartsWith('/api/bank-file/') -and $req.HttpMethod -eq 'DELETE') {
          $name = $path.Substring(15)
          if ($name -match '^[a-f0-9]{32}\.[a-z0-9]{2,5}$') { $fp = Join-Path $bankDir $name; if (Test-Path $fp) { Remove-Item $fp -Force } }
          Send-Json $res 200 @{ ok = $true }
        }
        elseif ($path -eq '/api/notify-test' -and $req.HttpMethod -eq 'POST') {
          $ok = Show-Toast 'Mon Campus - Test' 'Les notifications Windows fonctionnent. Vous recevrez vos rappels et votre bilan chaque jour.'
          Send-Json $res 200 @{ ok = [bool]$ok }
        }
        elseif ($path -eq '/api/backup' -and $req.HttpMethod -eq 'GET') {
          $files = @(Get-ChildItem $backupDir -Filter 'mon-campus-*.json' -ErrorAction SilentlyContinue | Sort-Object Name -Descending)
          Send-Json $res 200 @{ ok = $true; folder = $backupDir; count = $files.Count; last = if ($files.Count) { $files[0].Name } else { $null } }
        }
        elseif ($path -eq '/api/backup' -and $req.HttpMethod -eq 'POST') {
          if ($req.ContentLength64 -gt 20MB) { Send-Json $res 413 @{ ok = $false; error = 'too_large' } }
          else {
            $body = (New-Object IO.StreamReader($req.InputStream, [Text.Encoding]::UTF8)).ReadToEnd()
            $valid = $false
            try { $null = $body | ConvertFrom-Json; $valid = $true } catch { }
            if (-not $valid) { Send-Json $res 400 @{ ok = $false; error = 'bad_json' } }
            else { $n = Save-Backup $body; Send-Json $res 200 @{ ok = $true; file = $n; folder = $backupDir } }
          }
        }
        elseif ($path -eq '/api/studium/calendar' -and $req.HttpMethod -eq 'GET') {
          $r = Get-StudiumCalendar ($req.QueryString['force'] -eq '1')
          if ($r.ok) {
            $res.ContentType = 'text/calendar; charset=utf-8'
            $res.Headers.Add('X-Synced-At', [string]$r.at)
            $bytes = [Text.Encoding]::UTF8.GetBytes($r.text)
            $res.OutputStream.Write($bytes, 0, $bytes.Length)
          } else {
            Send-Json $res 502 $r
          }
        }
        else { Send-Json $res 404 @{ ok = $false; error = 'not_found' } }
      }
      else {
        $rel = [Uri]::UnescapeDataString($path.TrimStart('/'))
        if ($rel -eq '') { $rel = 'index.html' }
        $full = [IO.Path]::GetFullPath((Join-Path $root $rel))
        # Reste dans le dossier, ne sert ni les scripts .ps1 ni les dossiers caches (.claude, .git)
        if (-not $full.StartsWith($root, [StringComparison]::OrdinalIgnoreCase) -or $full -like '*.ps1' -or $full -like '*.vbs' -or $rel -match '(^|[\\/])\.' -or -not (Test-Path $full -PathType Leaf)) {
          $res.StatusCode = 404
        } else {
          $ext = [IO.Path]::GetExtension($full).ToLower()
          $res.ContentType = if ($types.ContainsKey($ext)) { $types[$ext] } else { 'application/octet-stream' }
          $bytes = [IO.File]::ReadAllBytes($full)
          $res.OutputStream.Write($bytes, 0, $bytes.Length)
        }
      }
    } catch {
      try { $res.StatusCode = 500 } catch { }
    }
    $res.Close()
  }
} finally {
  $listener.Stop()
}
