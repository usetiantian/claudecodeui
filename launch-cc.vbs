' CC desktop launcher - wscript hidden window, no leftover black console.
' MUST stay pure ASCII + CRLF: cscript reads .vbs as ANSI/GBK, and UTF-8
' Chinese comments can swallow the following line (newline eaten as a
' GBK trail byte when the comment's byte run is odd). Symptom: services
' never start, only an electron window against a dead URL.
Option Explicit
Dim fso, shell, base, probe
Set fso = CreateObject("Scripting.FileSystemObject")
Set shell = CreateObject("WScript.Shell")

base = fso.GetParentFolderName(WScript.ScriptFullName)
shell.CurrentDirectory = base

' findstr exit codes: 0 = match found (frontend already up), 1 = no match.
' Start services only when 5173 is NOT listening (probe <> 0).
probe = shell.Run("cmd /c netstat -ano | findstr /C:""LISTENING"" | findstr /C:"":5173 """, 0, True)
If probe <> 0 Then
  shell.Run "cmd /c npm run server:dev > server.log 2>&1", 0, False
  WScript.Sleep 7000
  shell.Run "cmd /c npm run client > client.log 2>&1", 0, False
  WScript.Sleep 9000
End If

' Launch the Electron window (hidden console).
shell.Environment("PROCESS")("ELECTRON_DEV_URL") = "http://127.0.0.1:5173"
shell.CurrentDirectory = base
shell.Run """" & base & "\node_modules\electron\dist\electron.exe"" """ & base & "\electron\main.js""", 0, False
