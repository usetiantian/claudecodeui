' CC desktop installed-build launcher.
' Starts the INSTALLED app under %LOCALAPPDATA%\Programs\cc-desktop,
' NOT the dev stack (launch-cc-DEV.vbs = vite + tsx + electron).
'
' The exe name contains non-ASCII characters, so it is discovered by scanning
' the folder instead of being written literally (this file must stay pure
' ASCII: cscript reads .vbs as ANSI/GBK and UTF-8 comments can swallow the
' next line).
'
' MUST stay pure ASCII + CRLF.
Option Explicit
Dim fso, shell, folder, f, target, logFile, base

Set fso = CreateObject("Scripting.FileSystemObject")
Set shell = CreateObject("WScript.Shell")

base = fso.GetParentFolderName(WScript.ScriptFullName)
logFile = base & "\launch-installed.log"

' Private single-user build: the server reads this and authenticates
' every request as the local user, so there is no login screen.
shell.Environment("PROCESS")("CC_LOCAL_ONLY") = "1"

Sub LogLine(msg)
  Dim f
  Set f = fso.OpenTextFile(logFile, 8, True)
  f.WriteLine Now & "  " & msg
  f.Close
End Sub

LogLine "=== installed launcher start ==="

target = ""
Set folder = fso.GetFolder(shell.ExpandEnvironmentStrings("%LOCALAPPDATA%\Programs\cc-desktop"))
For Each f In folder.Files
  If LCase(fso.GetExtensionName(f.Name)) = "exe" Then
    If InStr(1, LCase(f.Name), "unins", 1) = 0 Then
      target = f.Path
      Exit For
    End If
  End If
Next

If target = "" Then
  LogLine "NO EXE FOUND in install folder"
  WScript.Quit 2
End If

LogLine "exe: " & target
shell.CurrentDirectory = fso.GetParentFolderName(target)
' style 1 = show the window. style 0 (hidden) makes Electron inherit the
' hidden state and never paint -> "double-click does nothing" (known trap).
shell.Run """" & target & """", 1, False
LogLine "launched"
LogLine "=== installed launcher end ==="
