; =============================================================================
; Vastra — custom NSIS installer hook (electron-builder `nsis.include`).
;
; When Vastra is already installed, ask up front:
;   Yes = Update (keep tabs, history, bookmarks, settings)   — recommended
;   No  = Remove the old version and install fresh
;         → then ask whether to ALSO delete all data (default: No / keep)
;
; Everything lives in customInit (no cross-macro variables) so the NSIS
; compile stays warning-clean. The data wipe only runs if the user explicitly
; opts in on the second prompt; otherwise data is preserved (update/reinstall).
; =============================================================================

!macro customInit
  ; Never prompt during a silent/automated run — just proceed.
  IfSilent vastra_done

  ; Only ask when a previous install actually exists at the target directory.
  IfFileExists "$INSTDIR\Vastra.exe" 0 vastra_done

    MessageBox MB_YESNO|MB_ICONQUESTION \
      "Vastra is already installed on this PC.$\n$\nUpdate it and keep everything (your tabs, history, bookmarks and settings)?$\n$\n        Yes   =   Update  (recommended)$\n        No    =   Remove the old version and install fresh" \
      /SD IDYES IDYES vastra_done

    ; User chose a fresh install — offer to wipe data. Default button = No.
    MessageBox MB_YESNO|MB_ICONEXCLAMATION|MB_DEFBUTTON2 \
      "Also DELETE all of your Vastra data?$\n$\nThis erases your history, bookmarks, saved tabs and settings, and cannot be undone.$\n$\nChoose No to keep your data (default)." \
      /SD IDNO IDNO vastra_done

    ; Explicit opt-in: remove Vastra's user data. Electron stores it under
    ; %APPDATA%\Vastra (localStorage = history/bookmarks/etc.) with caches
    ; under %LOCALAPPDATA%\Vastra.
    RMDir /r "$APPDATA\Vastra"
    RMDir /r "$LOCALAPPDATA\Vastra"

  vastra_done:
!macroend
