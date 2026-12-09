# Relaunch CC desktop via WMI so the process tree is owned by WmiPrvSE,
# not by the Claude Code bash session (which kills its tree on exit).
#
# NOTE: this starts the INSTALLED build (launch-cc-installed.vbs ->
# %LOCALAPPDATA%\Programs\cc-desktop). The old launch-cc-DEV.vbs is the DEV
# stack (vite + tsx + electron) -- use it only when you actually want the
# dev instance, and never from here (it silently replaced the installed app).
$r = Invoke-CimMethod -ClassName Win32_Process -MethodName Create -Arguments @{CommandLine='wscript.exe "D:\node\claudecodeui\launch-cc-installed.vbs"'}
Write-Output ("create rc=" + $r.ReturnValue + " wscript pid=" + $r.ProcessId)
