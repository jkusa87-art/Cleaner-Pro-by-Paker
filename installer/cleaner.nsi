; Instalator „Cleaner Pro by Paker” – NSIS 3, kodowanie UTF-8
Unicode true
ManifestDPIAware true
!define APPNAME "Cleaner Pro by Paker"
!define EXE "Cleaner Pro by Paker.exe"
!ifndef VERSION
  !define VERSION "0.1.0"
!endif
!ifndef SRCDIR
  !define SRCDIR "dist\win-unpacked"
!endif
!define UNINSTKEY "Software\Microsoft\Windows\CurrentVersion\Uninstall\PakerCleaner"

Name "${APPNAME}"
OutFile "..\dist\CleanerPro-Windows.exe"
InstallDir "$PROGRAMFILES64\Cleaner Pro by Paker"
InstallDirRegKey HKLM "${UNINSTKEY}" "InstallLocation"
RequestExecutionLevel admin
SetCompressor /SOLID lzma
SetCompressorDictSize 64
BrandingText "${APPNAME} ${VERSION}"
!ifndef VINUM
  !define VINUM "${VERSION}"
!endif
VIProductVersion "${VINUM}.0"
VIAddVersionKey "ProductName" "${APPNAME}"
VIAddVersionKey "FileDescription" "Instalator ${APPNAME}"
VIAddVersionKey "FileVersion" "${VERSION}"
VIAddVersionKey "ProductVersion" "${VERSION}"
VIAddVersionKey "LegalCopyright" "Copyright © 2026 PakerSoft (pakersoft.com) – licencja GPL v3"
VIAddVersionKey "CompanyName" "Paker"

!include "MUI2.nsh"
!include "x64.nsh"
!include "FileFunc.nsh"
!include "LogicLib.nsh"
!include "nsDialogs.nsh"
!include "skroty.nsh"
!include "wznowienie.nsh"

!define MUI_ICON "icon.ico"
!define MUI_UNICON "icon.ico"
!define MUI_WELCOMEFINISHPAGE_BITMAP "welcome.bmp"
!define MUI_UNWELCOMEFINISHPAGE_BITMAP "welcome.bmp"
!define MUI_HEADERIMAGE
!define MUI_HEADERIMAGE_RIGHT
!define MUI_HEADERIMAGE_BITMAP "header.bmp"
!define MUI_ABORTWARNING
!define MUI_LANGDLL_REGISTRY_ROOT "HKLM"
!define MUI_LANGDLL_REGISTRY_KEY "Software\Paker\CleanerPro"
!define MUI_LANGDLL_REGISTRY_VALUENAME "InstallerLanguage"

!define MUI_WELCOMEPAGE_TITLE "$(T_WELCOME)"
!define MUI_WELCOMEPAGE_TEXT "$(T_WELCOME_TEXT)"

!define MUI_PAGE_CUSTOMFUNCTION_SHOW WelcomeAnimShow
!define MUI_PAGE_CUSTOMFUNCTION_LEAVE WelcomeAnimLeave
!insertmacro MUI_PAGE_WELCOME
Page custom LangPageShow LangPageLeave

; ───── animowany ekran powitalny (4 klatki, kolejność tam i z powrotem) ─────
Var AnimIdx
Var AnimImg
Function WelcomeAnimShow
  InitPluginsDir
  File "/oname=$PLUGINSDIR\wa1.bmp" "welcome-1.bmp"
  File "/oname=$PLUGINSDIR\wa2.bmp" "welcome-2.bmp"
  File "/oname=$PLUGINSDIR\wa3.bmp" "welcome-3.bmp"
  File "/oname=$PLUGINSDIR\wa4.bmp" "welcome-4.bmp"
  StrCpy $AnimIdx 0
  StrCpy $AnimImg ""
  ${NSD_CreateTimer} WelcomeAnimTick 200
FunctionEnd
Function WelcomeAnimTick
  Push $0
  IntOp $AnimIdx $AnimIdx + 1
  ${If} $AnimIdx >= 6
    StrCpy $AnimIdx 0
  ${EndIf}
  ${If} $AnimIdx > 3
    IntOp $0 7 - $AnimIdx
  ${Else}
    IntOp $0 $AnimIdx + 1
  ${EndIf}
  ${If} $AnimImg != ""
    ${NSD_FreeImage} $AnimImg
  ${EndIf}
  ${NSD_SetStretchedImage} $mui.WelcomePage.Image "$PLUGINSDIR\wa$0.bmp" $AnimImg
  Pop $0
FunctionEnd
Function WelcomeAnimLeave
  ${NSD_KillTimer} WelcomeAnimTick
FunctionEnd

!insertmacro MUI_PAGE_LICENSE "license.txt"
!insertmacro MUI_PAGE_DIRECTORY
!insertmacro MUI_PAGE_INSTFILES

!define MUI_FINISHPAGE_TITLE "$(T_FINISH)"
!define MUI_FINISHPAGE_TEXT "$(T_FINISH_TEXT)"
!define MUI_FINISHPAGE_RUN ""
!define MUI_FINISHPAGE_RUN_TEXT "$(T_RUN)"
!define MUI_FINISHPAGE_RUN_FUNCTION RunApp
!define MUI_PAGE_CUSTOMFUNCTION_SHOW FinishImgShow
!insertmacro MUI_PAGE_FINISH

!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES

!insertmacro MUI_LANGUAGE "English"
!insertmacro MUI_LANGUAGE "Polish"
!insertmacro MUI_LANGUAGE "German"
!insertmacro MUI_LANGUAGE "French"
!insertmacro MUI_LANGUAGE "Spanish"
!insertmacro MUI_LANGUAGE "Italian"
!insertmacro MUI_LANGUAGE "PortugueseBR"
!insertmacro MUI_LANGUAGE "Dutch"
!insertmacro MUI_LANGUAGE "Czech"
!insertmacro MUI_LANGUAGE "Slovak"
!insertmacro MUI_LANGUAGE "Ukrainian"
!insertmacro MUI_LANGUAGE "Russian"
!insertmacro MUI_LANGUAGE "Turkish"
!insertmacro MUI_LANGUAGE "SimpChinese"
!include "langpage.nsh"
!insertmacro MUI_RESERVEFILE_LANGDLL

LangString T_WELCOME ${LANG_ENGLISH} "Cleaner Pro by Paker"
LangString T_WELCOME_TEXT ${LANG_ENGLISH} "cleans and speeds up Windows$\r$\n$\r$\nA free program from the Paker family – no account needed. Click Next to continue."
LangString T_FINISH ${LANG_ENGLISH} "Done"
LangString T_FINISH_TEXT ${LANG_ENGLISH} "Cleaner Pro by Paker is installed."
LangString T_RUN ${LANG_ENGLISH} "Run Cleaner Pro by Paker"
LangString M_X64 ${LANG_ENGLISH} "This program requires 64-bit Windows 10 or 11."
LangString M_SHORTCUT ${LANG_ENGLISH} "cleans and speeds up Windows"
LangString T_WELCOME ${LANG_POLISH} "Cleaner Pro by Paker"
LangString T_WELCOME_TEXT ${LANG_POLISH} "czyści i przyspiesza Windows$\r$\n$\r$\nDarmowy program z rodziny Paker – bez konta. Kliknij Dalej, aby kontynuować."
LangString T_FINISH ${LANG_POLISH} "Gotowe"
LangString T_FINISH_TEXT ${LANG_POLISH} "Cleaner Pro by Paker jest zainstalowany."
LangString T_RUN ${LANG_POLISH} "Uruchom Cleaner Pro by Paker"
LangString M_X64 ${LANG_POLISH} "Ten program wymaga 64-bitowego Windows 10 lub 11."
LangString M_SHORTCUT ${LANG_POLISH} "czyści i przyspiesza Windows"
LangString T_WELCOME ${LANG_GERMAN} "Cleaner Pro by Paker"
LangString T_WELCOME_TEXT ${LANG_GERMAN} "reinigt und beschleunigt Windows$\r$\n$\r$\nEin kostenloses Programm aus der Paker-Familie – ohne Konto. Klicken Sie auf „Weiter“, um fortzufahren."
LangString T_FINISH ${LANG_GERMAN} "Fertig"
LangString T_FINISH_TEXT ${LANG_GERMAN} "Cleaner Pro by Paker wurde installiert."
LangString T_RUN ${LANG_GERMAN} "Cleaner Pro by Paker starten"
LangString M_X64 ${LANG_GERMAN} "Dieses Programm benötigt Windows 10 oder 11 (64 Bit)."
LangString M_SHORTCUT ${LANG_GERMAN} "reinigt und beschleunigt Windows"
LangString T_WELCOME ${LANG_FRENCH} "Cleaner Pro by Paker"
LangString T_WELCOME_TEXT ${LANG_FRENCH} "nettoie et accélère Windows$\r$\n$\r$\nUn programme gratuit de la famille Paker – sans compte. Cliquez sur Suivant pour continuer."
LangString T_FINISH ${LANG_FRENCH} "Terminé"
LangString T_FINISH_TEXT ${LANG_FRENCH} "Cleaner Pro by Paker est installé."
LangString T_RUN ${LANG_FRENCH} "Lancer Cleaner Pro by Paker"
LangString M_X64 ${LANG_FRENCH} "Ce programme nécessite Windows 10 ou 11 en 64 bits."
LangString M_SHORTCUT ${LANG_FRENCH} "nettoie et accélère Windows"
LangString T_WELCOME ${LANG_SPANISH} "Cleaner Pro by Paker"
LangString T_WELCOME_TEXT ${LANG_SPANISH} "limpia y acelera Windows$\r$\n$\r$\nUn programa gratuito de la familia Paker, sin cuenta. Haga clic en Siguiente para continuar."
LangString T_FINISH ${LANG_SPANISH} "Listo"
LangString T_FINISH_TEXT ${LANG_SPANISH} "Cleaner Pro by Paker está instalado."
LangString T_RUN ${LANG_SPANISH} "Ejecutar Cleaner Pro by Paker"
LangString M_X64 ${LANG_SPANISH} "Este programa requiere Windows 10 u 11 de 64 bits."
LangString M_SHORTCUT ${LANG_SPANISH} "limpia y acelera Windows"
LangString T_WELCOME ${LANG_ITALIAN} "Cleaner Pro by Paker"
LangString T_WELCOME_TEXT ${LANG_ITALIAN} "pulisce e velocizza Windows$\r$\n$\r$\nUn programma gratuito della famiglia Paker, senza account. Fai clic su Avanti per continuare."
LangString T_FINISH ${LANG_ITALIAN} "Fine"
LangString T_FINISH_TEXT ${LANG_ITALIAN} "Cleaner Pro by Paker è installato."
LangString T_RUN ${LANG_ITALIAN} "Avvia Cleaner Pro by Paker"
LangString M_X64 ${LANG_ITALIAN} "Questo programma richiede Windows 10 o 11 a 64 bit."
LangString M_SHORTCUT ${LANG_ITALIAN} "pulisce e velocizza Windows"
LangString T_WELCOME ${LANG_PORTUGUESEBR} "Cleaner Pro by Paker"
LangString T_WELCOME_TEXT ${LANG_PORTUGUESEBR} "limpa e acelera o Windows$\r$\n$\r$\nUm programa gratuito da família Paker, sem conta. Clique em Seguinte para continuar."
LangString T_FINISH ${LANG_PORTUGUESEBR} "Concluído"
LangString T_FINISH_TEXT ${LANG_PORTUGUESEBR} "Cleaner Pro by Paker foi instalado."
LangString T_RUN ${LANG_PORTUGUESEBR} "Executar Cleaner Pro by Paker"
LangString M_X64 ${LANG_PORTUGUESEBR} "Este programa requer Windows 10 ou 11 de 64 bits."
LangString M_SHORTCUT ${LANG_PORTUGUESEBR} "limpa e acelera o Windows"
LangString T_WELCOME ${LANG_DUTCH} "Cleaner Pro by Paker"
LangString T_WELCOME_TEXT ${LANG_DUTCH} "schoont Windows op en maakt het sneller$\r$\n$\r$\nEen gratis programma uit de Paker-familie – zonder account. Klik op Volgende om door te gaan."
LangString T_FINISH ${LANG_DUTCH} "Klaar"
LangString T_FINISH_TEXT ${LANG_DUTCH} "Cleaner Pro by Paker is geïnstalleerd."
LangString T_RUN ${LANG_DUTCH} "Cleaner Pro by Paker starten"
LangString M_X64 ${LANG_DUTCH} "Dit programma vereist 64-bits Windows 10 of 11."
LangString M_SHORTCUT ${LANG_DUTCH} "schoont Windows op en maakt het sneller"
LangString T_WELCOME ${LANG_CZECH} "Cleaner Pro by Paker"
LangString T_WELCOME_TEXT ${LANG_CZECH} "vyčistí a zrychlí Windows$\r$\n$\r$\nBezplatný program z rodiny Paker – bez účtu. Pokračujte kliknutím na Další."
LangString T_FINISH ${LANG_CZECH} "Hotovo"
LangString T_FINISH_TEXT ${LANG_CZECH} "Cleaner Pro by Paker je nainstalován."
LangString T_RUN ${LANG_CZECH} "Spustit Cleaner Pro by Paker"
LangString M_X64 ${LANG_CZECH} "Tento program vyžaduje 64bitový Windows 10 nebo 11."
LangString M_SHORTCUT ${LANG_CZECH} "vyčistí a zrychlí Windows"
LangString T_WELCOME ${LANG_SLOVAK} "Cleaner Pro by Paker"
LangString T_WELCOME_TEXT ${LANG_SLOVAK} "vyčistí a zrýchli Windows$\r$\n$\r$\nBezplatný program z rodiny Paker – bez účtu. Pokračujte kliknutím na Ďalej."
LangString T_FINISH ${LANG_SLOVAK} "Hotovo"
LangString T_FINISH_TEXT ${LANG_SLOVAK} "Cleaner Pro by Paker je nainštalovaný."
LangString T_RUN ${LANG_SLOVAK} "Spustiť Cleaner Pro by Paker"
LangString M_X64 ${LANG_SLOVAK} "Tento program vyžaduje 64-bitový Windows 10 alebo 11."
LangString M_SHORTCUT ${LANG_SLOVAK} "vyčistí a zrýchli Windows"
LangString T_WELCOME ${LANG_UKRAINIAN} "Cleaner Pro by Paker"
LangString T_WELCOME_TEXT ${LANG_UKRAINIAN} "очищає й прискорює Windows$\r$\n$\r$\nБезкоштовна програма з родини Paker – без облікового запису. Натисніть «Далі», щоб продовжити."
LangString T_FINISH ${LANG_UKRAINIAN} "Готово"
LangString T_FINISH_TEXT ${LANG_UKRAINIAN} "Cleaner Pro by Paker встановлено."
LangString T_RUN ${LANG_UKRAINIAN} "Запустити Cleaner Pro by Paker"
LangString M_X64 ${LANG_UKRAINIAN} "Для програми потрібна 64-бітна Windows 10 або 11."
LangString M_SHORTCUT ${LANG_UKRAINIAN} "очищає й прискорює Windows"
LangString T_WELCOME ${LANG_RUSSIAN} "Cleaner Pro by Paker"
LangString T_WELCOME_TEXT ${LANG_RUSSIAN} "очищает и ускоряет Windows$\r$\n$\r$\nБесплатная программа из семейства Paker – без учётной записи. Нажмите «Далее», чтобы продолжить."
LangString T_FINISH ${LANG_RUSSIAN} "Готово"
LangString T_FINISH_TEXT ${LANG_RUSSIAN} "Cleaner Pro by Paker установлен."
LangString T_RUN ${LANG_RUSSIAN} "Запустить Cleaner Pro by Paker"
LangString M_X64 ${LANG_RUSSIAN} "Для программы нужна 64-разрядная Windows 10 или 11."
LangString M_SHORTCUT ${LANG_RUSSIAN} "очищает и ускоряет Windows"
LangString T_WELCOME ${LANG_TURKISH} "Cleaner Pro by Paker"
LangString T_WELCOME_TEXT ${LANG_TURKISH} "Windows’u temizler ve hızlandırır$\r$\n$\r$\nPaker ailesinden ücretsiz bir program – hesap gerekmez. Devam etmek için İleri’ye tıklayın."
LangString T_FINISH ${LANG_TURKISH} "Bitti"
LangString T_FINISH_TEXT ${LANG_TURKISH} "Cleaner Pro by Paker kuruldu."
LangString T_RUN ${LANG_TURKISH} "Cleaner Pro by Paker uygulamasını çalıştır"
LangString M_X64 ${LANG_TURKISH} "Bu program 64 bit Windows 10 veya 11 gerektirir."
LangString M_SHORTCUT ${LANG_TURKISH} "Windows’u temizler ve hızlandırır"
LangString T_WELCOME ${LANG_SIMPCHINESE} "Cleaner Pro by Paker"
LangString T_WELCOME_TEXT ${LANG_SIMPCHINESE} "清理并加速 Windows$\r$\n$\r$\nPaker 家族的免费程序，无需账号。 点击“下一步”继续。"
LangString T_FINISH ${LANG_SIMPCHINESE} "完成"
LangString T_FINISH_TEXT ${LANG_SIMPCHINESE} "Cleaner Pro by Paker 已安装。"
LangString T_RUN ${LANG_SIMPCHINESE} "运行 Cleaner Pro by Paker"
LangString M_X64 ${LANG_SIMPCHINESE} "本程序需要 64 位 Windows 10 或 11。"
LangString M_SHORTCUT ${LANG_SIMPCHINESE} "清理并加速 Windows"

; Program wymaga administratora, a instalator już go ma – uruchamiamy bez drugiego pytania o zgodę.
Function RunApp
  Exec '"$INSTDIR\${EXE}"'
FunctionEnd

Var FinImg
Function FinishImgShow
  InitPluginsDir
  File "/oname=$PLUGINSDIR\fin.bmp" "welcome.bmp"
  ${NSD_SetStretchedImage} $mui.FinishPage.Image "$PLUGINSDIR\fin.bmp" $FinImg
FunctionEnd

Section "Program" SecMain
  SectionIn RO
  SetShellVarContext all
  ; zamknij działającą wersję (aktualizacja)
  !insertmacro PakerZapiszPrace "Cleaner Pro by Paker"
  nsExec::Exec 'taskkill /im "${EXE}" /f'
  Sleep 400
  ; folder instalacji zawsze kończy się na „Cleaner Pro by Paker” – odinstalowanie nie usunie cudzych plików
  ${GetFileName} "$INSTDIR" $0
  ${If} $0 != "Cleaner Pro by Paker"
    StrCpy $INSTDIR "$INSTDIR\Cleaner Pro by Paker"
  ${EndIf}
  SetOutPath "$INSTDIR"
  ; stary interfejs usuwany, by nie zostały nieużywane pliki po aktualizacji
  Delete "$INSTDIR\Uninstall Cleaner Pro by Paker.exe"
  Delete "$DESKTOP\Cleaner Pro by Paker.lnk"
  File /r /x "*.pdb" "${SRCDIR}\*.*"
  File "license.txt"
  WriteUninstaller "$INSTDIR\Odinstaluj.exe"

  WriteRegStr HKLM "Software\Microsoft\Windows\CurrentVersion\App Paths\${EXE}" "" "$INSTDIR\${EXE}"
  CreateShortCut "$SMPROGRAMS\Cleaner Pro by Paker.lnk" "$INSTDIR\${EXE}" "" "$INSTDIR\${EXE}" 0 SW_SHOWNORMAL "" "$(M_SHORTCUT)"

  WriteRegStr HKLM "${UNINSTKEY}" "DisplayName" "${APPNAME}"
  WriteRegStr HKLM "${UNINSTKEY}" "DisplayIcon" "$INSTDIR\${EXE},0"
  WriteRegStr HKLM "${UNINSTKEY}" "DisplayVersion" "${VERSION}"
  WriteRegStr HKLM "${UNINSTKEY}" "Publisher" "pakersoft.com"
  WriteRegStr HKLM "${UNINSTKEY}" "InstallLocation" "$INSTDIR"
  WriteRegStr HKLM "${UNINSTKEY}" "UninstallString" '"$INSTDIR\Odinstaluj.exe"'
  WriteRegStr HKLM "${UNINSTKEY}" "QuietUninstallString" '"$INSTDIR\Odinstaluj.exe" /S'
  WriteRegDWORD HKLM "${UNINSTKEY}" "NoModify" 1
  WriteRegDWORD HKLM "${UNINSTKEY}" "NoRepair" 1
  ${GetSize} "$INSTDIR" "/S=0K" $0 $1 $2
  WriteRegDWORD HKLM "${UNINSTKEY}" "EstimatedSize" "$0"

  System::Call 'shell32::SHChangeNotify(i 0x08000000, i 0, p 0, p 0)'
SectionEnd

; po cichej aktualizacji z programu (/S /RUN) – uruchom nową wersję
Function .onInstSuccess
  ${GetParameters} $R0
  ClearErrors
  ${GetOptions} $R0 "/RUN" $R1
  ${IfNot} ${Errors}
    Exec '"$INSTDIR\${EXE}"'
  ${EndIf}
FunctionEnd

Function .onInit
  Call LangParse
  ${IfNot} ${RunningX64}
    MessageBox MB_ICONSTOP "$(M_X64)"
    Abort
  ${EndIf}
  SetRegView 64
FunctionEnd

Function un.onInit
  !insertmacro MUI_UNGETLANGUAGE
  SetRegView 64
FunctionEnd

Section "Uninstall"
  SetShellVarContext all
  nsExec::Exec 'taskkill /im "${EXE}" /f'
  Sleep 300
  DeleteRegKey HKLM "Software\Microsoft\Windows\CurrentVersion\App Paths\${EXE}"
  DeleteRegKey HKLM "Software\Paker\CleanerPro"
  !insertmacro PakerUsunSkroty "$INSTDIR\${EXE}" all
  Delete "$SMPROGRAMS\Cleaner Pro by Paker.lnk"
  ${un.GetFileName} "$INSTDIR" $0
  ${If} $0 == "Cleaner Pro by Paker"
    RMDir /r "$INSTDIR"
  ${Else}
    Delete "$INSTDIR\${EXE}"
    Delete "$INSTDIR\Odinstaluj.exe"
    RMDir "$INSTDIR"
  ${EndIf}
  DeleteRegKey HKLM "${UNINSTKEY}"
  System::Call 'shell32::SHChangeNotify(i 0x08000000, i 0, p 0, p 0)'
SectionEnd
