/**
 * ============================================================================
 * KONFIGURASI API MACRO GOOGLE APPS SCRIPT (config.js)
 * ============================================================================
 * Pusat konfigurasi endpoint Web App Google Apps Script (.exec) untuk:
 *   - Portal Utama, Distribusi MP, Dossier Terpadu, Resume Laporan
 *   - Monitoring Line (Absensi & Achievements)
 *   - Backend Proxy (server.js) saat dijalankan via Node.js
 *
 * PANDUAN CEPAT APABILA TERJADI GALAT KONEKSI / IZIN GOOGLE SHEETS:
 * 1. Buka editor Google Apps Script (Code.gs untuk Absensi / Code_Achievement.gs untuk Achievement).
 * 2. Klik "Deploy" -> "Manage deployments" -> Edit -> pastikan:
 *      - Execute as      : Me (akun pemilik Spreadsheet)
 *      - Who has access  : Anyone (Siapa saja, agar tidak muncul halaman HTML login Google)
 * 3. Jika URL `/exec` berubah setelah deploy ulang, cukup perbarui URL di bawah ini.
 * 4. Gunakan tombol "Force Refresh" pada halaman Monitoring Line untuk menarik data
 *    langsung dari Google Sheets tanpa menggunakan cache sesi lokal.
 * 5. Di Console browser, ketik `MONITORING_CONFIG.inspect()` untuk melihat konfigurasi aktif.
 * ============================================================================
 */
(function (global) {
  'use strict';

  var MACRO_API_CONFIG = {
    // URL Web App Google Apps Script: Absensi & Master Manpower (Code.gs)
    // Endpoint GET : ?action=getManpower
    //                ?action=getAttendance&line=...&year=...&month=...
    // Endpoint POST: { action: "saveBatchAttendance", line, year, month, day, entries }
    absScriptUrl: 'https://script.google.com/macros/s/AKfycbxdIgLtZN8YZyozcQrZ481IbnfiwvW1XRXKzirxBdTYbbQpCnrukdRADEU8y0K3B3or9A/exec',

    // URL Web App Google Apps Script: Achievement Produksi (Code_Achievement.gs)
    // Endpoint GET : ?action=getAchievements&line=...&year=...&month=...
    // Endpoint POST: { line, year, month, day, records }
    achScriptUrl: 'https://script.google.com/macros/s/AKfycbxK0c7XqtHmevfEWCbshBWm_I_SE5wEBPCR0-Z2tpVAaRcuAWPGIpPbBbvQS9YNruWRig/exec',

    // Endpoint default untuk Master Database Manpower (Database MP)
    // Endpoint GET : ?action=getManpower
    // Endpoint POST: { action: "overwriteMaster", data: [...] }
    masterScriptUrl: 'https://script.google.com/macros/s/AKfycby42u1NpyDI567WXu-NNkYbyIfMpcw7Qn0GUIdOnCHEvl65SsNepWacexuupBoYWyjz5g/exec',

    // Arsitektur 1 Sheet Bulanan Terpadu
    sheetFormat: {
      attendancePrefix: 'ABSENSI_',      // Format tab: ABSENSI_YYYY_MM
      achievementPrefix: 'ACHIEVEMENT_'  // Format tab: ACHIEVEMENT_YYYY_MM
    },

    // Utilitas diagnostik cepat untuk monitoring config apabila terjadi galat
    inspect: function () {
      return {
        absScriptUrl: this.absScriptUrl,
        achScriptUrl: this.achScriptUrl,
        masterScriptUrl: this.masterScriptUrl,
        absUrlValid: /^https:\/\/script\.google\.com\/macros\/s\/.+\/exec$/i.test(String(this.absScriptUrl || '').trim()),
        achUrlValid: /^https:\/\/script\.google\.com\/macros\/s\/.+\/exec$/i.test(String(this.achScriptUrl || '').trim()),
        masterUrlValid: /^https:\/\/script\.google\.com\/macros\/s\/.+\/exec$/i.test(String(this.masterScriptUrl || '').trim()),
        sheetFormat: this.sheetFormat,
        checkedAt: new Date().toISOString()
      };
    }
  };

  global.MONITORING_CONFIG = MACRO_API_CONFIG;
})(typeof window !== 'undefined' ? window : globalThis);
