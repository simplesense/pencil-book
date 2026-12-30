; One-click, per-user installer: no admin password, no questions.
Unicode true
SetCompressor /SOLID lzma
!include LogicLib.nsh
!include x64.nsh
!define KEY "Software\Microsoft\Windows\CurrentVersion\Uninstall\PencilBook"
Name "Pencil Book"
OutFile "..\dist\Pencil-Book-Setup.exe"
RequestExecutionLevel user
InstallDir "$LOCALAPPDATA\Programs\Pencil Book"
Icon "icon.ico"
UninstallIcon "icon.ico"
BrandingText " "
AutoCloseWindow true
ShowInstDetails nevershow
ShowUninstDetails nevershow
VIProductVersion "1.0.0.0"
VIAddVersionKey "ProductName" "Pencil Book"
VIAddVersionKey "FileDescription" "Pencil Book Setup"
VIAddVersionKey "FileVersion" "1.0.0"
VIAddVersionKey "LegalCopyright" " "
Page instfiles
UninstPage uninstConfirm
UninstPage instfiles

Function .onInit
  ${IfNot} ${RunningX64}
    MessageBox MB_OK "Pencil Book needs 64-bit Windows 10 or 11."
    Abort
  ${EndIf}
FunctionEnd

!macro CloseApp
  nsExec::Exec 'taskkill /IM "Pencil Book.exe"'   ; asks politely, so an open page is saved
  Pop $0
  ${If} $0 == 0
    Sleep 3000
  ${EndIf}
!macroend

Section
  SetShellVarContext current
  !insertmacro CloseApp
  SetOutPath "$INSTDIR"
  File /r "..\dist\win-unpacked\*.*"
  WriteUninstaller "$INSTDIR\Uninstall.exe"
  CreateShortCut "$DESKTOP\Pencil Book.lnk" "$INSTDIR\Pencil Book.exe"
  CreateShortCut "$SMPROGRAMS\Pencil Book.lnk" "$INSTDIR\Pencil Book.exe"
  WriteRegStr HKCU "${KEY}" "DisplayName" "Pencil Book"
  WriteRegStr HKCU "${KEY}" "DisplayVersion" "1.0.0"
  WriteRegStr HKCU "${KEY}" "DisplayIcon" "$INSTDIR\Pencil Book.exe"
  WriteRegStr HKCU "${KEY}" "UninstallString" '"$INSTDIR\Uninstall.exe"'
  WriteRegDWORD HKCU "${KEY}" "NoModify" 1
  WriteRegDWORD HKCU "${KEY}" "NoRepair" 1
  Exec '"$INSTDIR\Pencil Book.exe"'
SectionEnd

; Drawings live in %APPDATA% and are left alone.
Section "Uninstall"
  SetShellVarContext current
  !insertmacro CloseApp
  Delete "$DESKTOP\Pencil Book.lnk"
  Delete "$SMPROGRAMS\Pencil Book.lnk"
  ${If} ${FileExists} "$INSTDIR\Pencil Book.exe"
    RMDir /r "$INSTDIR"
  ${EndIf}
  DeleteRegKey HKCU "${KEY}"
SectionEnd
