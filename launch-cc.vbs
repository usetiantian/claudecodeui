' CC desktop launcher - wscript hidden window, no leftover black console.
' MUST stay pure ASCII + CRLF: cscript reads .vbs as ANSI/GBK, and UTF-8
' Chinese comments can swallow the following line (newline eaten as a
' GBK trail byte when the comment's byte run is odd). Symptom: services
' never start, only an electron window against a dead URL.
'
' Every step is written to launch.log. A launcher that fails silently is
' the same as a launcher that does not exist: the user double-clicks,
' nothing appears, and there is nothing to diagnose.
Option Explicit
Dim fso, shell, base, logFile, ok, pids, i

Set fso = CreateObject("Scripting.FileSystemObject")
Set shell = CreateObject("WScript.Shell")

base = fso.GetParentFolderName(WScript.ScriptFullName)
shell.CurrentDirectory = base
logFile = base & "\launch.log"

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

' Pids of every running electron.exe, or an empty array.
' Output goes through a temp file: shell.Exec would pop a console window.
Function ElectronPids()
  Dim out, lines, parts, i, tmp, f, list, n, v
  ' Trap everything: an unhandled error here kills the launcher, and
  ' the user gets no window and no reason why.
  On Error Resume Next
  tmp = base & "\electron-probe.tmp"
  If fso.FileExists(tmp) Then fso.DeleteFile tmp
  shell.Run "cmd /c tasklist /FO CSV /NH > """ & tmp & """", 0, True
  If Not fso.FileExists(tmp) Then
    ElectronPids = Array()
    On Error GoTo 0
    Exit Function
  End If
  Set f = fso.OpenTextFile(tmp, 1)
  out = f.ReadAll
  f.Close
  fso.DeleteFile tmp
  lines = Split(out, vbCrLf)
  n = 0
  ReDim list(UBound(lines))
  For i = 0 To UBound(lines)
    ' tasklist /FI needs the localized filter keyword ("eq" is not accepted
    ' on Chinese Windows), so match the CSV image name instead.
    If InStr(1, lines(i), """electron.exe""", vbTextCompare) = 1 Then
      parts = Split(lines(i), ",")
      If UBound(parts) >= 1 Then
        v = Trim(Replace(parts(1), """", ""))
        If IsNumeric(v) Then
          list(n) = CLng(v)
          n = n + 1
        End If
      End If
    End If
  Next
  If Err.Number <> 0 Then
    LogLine "electron pid scan failed (err " & Err.Number & ") - treating as no running instance"
    Err.Clear
    ElectronPids = Array()
  ElseIf n = 0 Then
    ElectronPids = Array()
  Else
    ReDim Preserve list(n - 1)
    ElectronPids = list
  End If
  On Error GoTo 0
End Function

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
  pids = ElectronPids()
  If UBound(pids) >= 0 Then
    ' App is already running: bring its window to the front instead of
    ' spawning a second instance that would quit on the lock. Only the
    ' process that owns the window can be activated, so try them all.
    ok = False
    For i = 0 To UBound(pids)
      If shell.AppActivate(pids(i)) Then
        LogLine "electron already running (pid " & pids(i) & ") - window activated"
        ok = True
        Exit For
      End If
    Next
    If Not ok Then
      LogLine "electron running (" & (UBound(pids) + 1) & " procs) but no window could be activated"
    End If
  Else
    LogLine "no electron running -> launching window"
    shell.Run """" & base & "\node_modules\electron\dist\electron.exe"" """ & base & "\electron\main.js""", 0, False
    LogLine "electron launched"
  End If
Else
  LogLine "services not ready -> electron window would be blank, skipping launch"
  LogLine "=== launcher end (FAILED) ==="
  WScript.Quit 1
End If

LogLine "=== launcher end (err " & Err.Number & ") ==="
