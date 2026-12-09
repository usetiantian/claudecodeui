' ============================================================================
' DEV-ONLY launcher. DO NOT USE TO START THE PRODUCT.
'
' This starts the DEVELOPMENT stack out of this repo:
'   npm run server:dev (tsx, port 3001) + npm run client (vite, port 5173)
'   + electron.exe from node_modules
'
' The PRODUCT is the INSTALLED build:
'   %LOCALAPPDATA%\Programs\cc-desktop\CC-desktop.exe
' started by launch-cc-installed.vbs (which _relaunch_detached.ps1 uses).
'
' Confusing the two is expensive: the dev stack looks identical in the
' process list but serves a different build, and it silently replaces the
' installed app. On 2026-12-10 that mistake was made twice in one session.
'
' ============================================================================
'
' MUST stay pure ASCII + CRLF: cscript reads .vbs as ANSI/GBK, and UTF-8
' Chinese comments can swallow the following line (newline eaten as a
' GBK trail byte when the comment's byte run is odd). Symptom: services
' never start, only an electron window against a dead URL.
'
' Every step is written to launch.log. A launcher that fails silently is
' the same as a launcher that does not exist: the user double-clicks,
' nothing appears, and there is nothing to diagnose.
Option Explicit
Dim fso, shell, base, logFile

Set fso = CreateObject("Scripting.FileSystemObject")
Set shell = CreateObject("WScript.Shell")

base = fso.GetParentFolderName(WScript.ScriptFullName)
shell.CurrentDirectory = base
logFile = base & "\launch.log"

' Private single-user build: the server reads this and authenticates
' every request as the local user, so there is no login screen.
shell.Environment("PROCESS")("CC_LOCAL_ONLY") = "1"

Sub LogLine(msg)
  Dim f
  Set f = fso.OpenTextFile(logFile, 8, True)
  f.WriteLine Now & "  " & msg
  f.Close
End Sub

' findstr exit codes: 0 = match found (port already listening), 1 = no match.
' ":5173 " (colon + trailing space) avoids PID matches.
Function PortUp(port)
  Dim rc
  rc = shell.Run("cmd /c netstat -ano | findstr /C:""LISTENING"" | findstr /C:"":" & port & " """, 0, True)
  If rc = 0 Then
    PortUp = True
  Else
    PortUp = False
  End If
End Function

' Poll instead of sleeping a fixed amount: vite cold start on this machine
' takes longer than the old blind 8s + 9s, and launching Electron against
' a dev server that is not up yet is the white-screen failure.
' Each probe spawns netstat + findstr, so poll once a second, not ten times.
Sub WaitPort(port, maxSeconds)
  Dim waited
  waited = 0
  Do While waited < maxSeconds
    If PortUp(port) Then Exit Do
    WScript.Sleep 1000
    waited = waited + 1
  Loop
End Sub

Sub KillElectron
  shell.Run "cmd /c taskkill /IM electron.exe /F > nul 2>&1", 0, True
  WScript.Sleep 800
End Sub

' Nothing in a launcher may fail silently. wscript drops a script that
' raises, the user sees no window and no clue, and the next click looks
' like the first one never ran either.
On Error Resume Next

LogLine "=== launcher start ==="

If PortUp(3001) Then
  LogLine "backend 3001 already up"
Else
  LogLine "backend 3001 down -> npm run server:dev"
  shell.Run "cmd /c npm run server:dev > server.log 2>&1", 0, False
  WaitPort 3001, 60
  If PortUp(3001) Then
    LogLine "backend 3001 up"
  Else
    LogLine "backend 3001 STILL DOWN after 60s - see server.log"
  End If
End If

If PortUp(5173) Then
  LogLine "frontend 5173 already up"
Else
  LogLine "frontend 5173 down -> npm run client"
  shell.Run "cmd /c npm run client > client.log 2>&1", 0, False
  WaitPort 5173, 60
  If PortUp(5173) Then
    LogLine "frontend 5173 up"
  Else
    LogLine "frontend 5173 STILL DOWN after 60s - see client.log"
  End If
End If

' A stale Electron holds the single-instance lock (main.js uses
' requestSingleInstanceLock), so a new launch quits silently and the user
' sees no window at all. When the frontend is not serving, the old window
' cannot work anyway - kill it so the next launch owns the lock.
If Not PortUp(5173) Then
  LogLine "frontend not serving -> killing stale electron"
  KillElectron
End If

shell.Environment("PROCESS")("ELECTRON_DEV_URL") = "http://127.0.0.1:5173"
shell.CurrentDirectory = base

If PortUp(5173) And PortUp(3001) Then
  ' Always start Electron, even when one is already running. The running
  ' instance owns the single-instance lock; this new process hands over and
  ' exits, and the running instance's second-instance handler does
  ' restore + show + focus. That is the only path that brings a MINIMIZED
  ' window back onto the desktop - activating the process on its own leaves
  ' a minimized window minimized, which looks exactly like a failed launch.
  '
  ' Launch it directly, with the NORMAL window style (1). Electron inherits
  ' the launcher's show state, and a hidden parent (style 0) keeps its
  ' BrowserWindow from ever painting: the app runs, the tray icon appears,
  ' and the window never shows. Style 1 is safe here because electron.exe is
  ' a GUI app - it opens no console, only its own window.
  '
  ' Wrapping this in "cmd /c ... > electron.log" to capture stdout looks
  ' harmless but breaks the hand-off: the wrapper never starts Electron, so
  ' the running instance is never told to show itself and the double-click
  ' does nothing.
  shell.Run """" & base & "\node_modules\electron\dist\electron.exe"" """ & base & "\electron\main.js""", 1, False
  LogLine "electron launched"
Else
  LogLine "services not ready -> electron window would be blank, skipping launch"
  LogLine "=== launcher end (FAILED) ==="
  WScript.Quit 1
End If

LogLine "=== launcher end (err " & Err.Number & ") ==="
