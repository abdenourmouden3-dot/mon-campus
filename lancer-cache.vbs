' Lance le serveur de Mon Campus en arriere-plan, sans aucune fenetre.
' (Windows Terminal ignore -WindowStyle Hidden, d'ou ce petit lanceur.)
Set fso = CreateObject("Scripting.FileSystemObject")
dossier = fso.GetParentFolderName(WScript.ScriptFullName)
cmd = "powershell.exe -NoProfile -ExecutionPolicy Bypass -File """ & dossier & "\lancer.ps1"""
CreateObject("WScript.Shell").Run cmd, 0, False
