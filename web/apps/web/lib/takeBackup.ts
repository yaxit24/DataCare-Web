/**
 * The desktop's DC_Main.TakeBkp (DC_Main.cs:323): BtnExit_Click of the main window asks once whether to take a backup
 * now (MDI_FORM.cs:10861-10885). Yes sets the flag and opens Data Backup; from then on the main Exit asks nothing, and
 * Data Backup's own Exit ends the program (UT_BKP.cs:1126-1135). The web's way out of the program is Logout. The flag
 * lives as long as the sign-in in this tab, over a reload such as the company switch makes; the next login clears it.
 */
const KEY = 'datacare.takeBackup';
export const TAKE_BACKUP_QUESTION = 'Do your Want to Take Backup Now';

export function backupTaken(): boolean {
  try {
    return window.sessionStorage.getItem(KEY) === 'Y';
  } catch {
    return false;
  }
}

export function setBackupTaken(taken: boolean): void {
  try {
    if (taken) window.sessionStorage.setItem(KEY, 'Y');
    else window.sessionStorage.removeItem(KEY);
  } catch {
    // Storage switched off in the browser: the question is asked again at the next Logout.
  }
}
