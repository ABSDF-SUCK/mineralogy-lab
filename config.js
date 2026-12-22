/**
 * 地科礦物學互動實驗室 — 網站與報錯系統集中設定檔
 * ----------------------------------------------------------------------
 * 本檔案讓維護者免改程式碼，即可快速設定「混合多軌報錯／回報系統」：
 *   1. Formspree（免費方案每月 50 筆，免登入站內直傳寄到指定信箱）
 *   2. Google 表單（完全免費無上限，免登入站內直傳寫入 Google 試算表）
 *   3. 自訂 Webhook（Discord / Google Apps Script / Make / n8n 等）
 *   4. GitHub Issues（免費且可公開追蹤修復進度，自動帶入完整診斷資訊）
 *   5. Email 信箱（一鍵開啟郵件軟體並帶入完整診斷單）
 *
 * 即使以上全部留空，網站依然內建「一鍵複製完整回報單」、「下載診斷 JSON 與截圖」
 * 以及「本機回報紀錄」功能，可立即正常運作！
 *
 * 詳細申請與設定步驟請參閱專案根目錄的 README.md。
 */
(function (global) {
  'use strict';

  global.GEOLAB_CONFIG = {
    siteName: '地科礦物學互動實驗室',
    siteSubtitle: 'Earth Science Mineralogy Lab',
    department: '地球科學系・礦物學開放教學工具平台',
    version: 'v1.0.0',

    // 報錯工具設定（有填入的管道會自動出現在報錯視窗並啟用）
    bugReport: {
      // 【管道 1】Formspree 端點（例：'https://formspree.io/f/xabcdefg'）
      formspreeEndpoint: '',

      // 【管道 2】Google 表單直傳設定（完全免費、免登入、自動存進 Google Sheet）
      googleForm: {
        // 表單提交網址（將結尾的 viewform 改為 formResponse）
        // 例：'https://docs.google.com/forms/d/e/1FAIpQLSc.../formResponse'
        actionUrl: '',
        // 各欄位對應的 entry ID（透過「取得預先填入的連結」即可查到）
        fields: {
          category: '',     // 問題類型（例：'entry.111111111'）
          module: '',       // 所在模組（例：'entry.222222222'）
          severity: '',     // 嚴重程度（例：'entry.333333333'）
          title: '',        // 問題摘要（例：'entry.444444444'）
          description: '',  // 詳細說明與重現步驟（例：'entry.555555555'）
          contact: '',      // 回報者系級／聯絡方式（例：'entry.666666666'）
          diagnostics: ''   // 自動診斷資料（例：'entry.777777777'）
        }
      },

      // 【管道 3】自訂 Webhook（例如 Discord Webhook 或 Google Apps Script Web App）
      webhookUrl: '',

      // 【管道 4】GitHub 倉庫（格式：'帳號/倉庫名'，例：'ntu-geo/mineralogy-lab'）
      githubRepo: '',

      // 【管道 5】聯絡信箱（用於 mailto 備援寄送，例：'ta@example.edu.tw'）
      contactEmail: ''
    }
  };
})(window);
