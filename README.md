# 地科礦物學互動實驗室（Earth Science Mineralogy Lab）

提供給地球科學系師生免費公開使用的純靜態礦物學互動教學網站，整合兩大核心模組並內建**混合多軌自動診斷報錯工具**：

1. **🧊 抓積木實驗室（Crystal Block Lab）**：6 大晶系 × 32 點群（49 種經典礦物晶形）、常考 19 粗體標示、3D 對稱動畫、平放桌面檢驗對稱中心 *i*、面角測角儀、實戰測驗、#1–192 木頭積木編碼速查。
2. **🌐 礦物學赤平投影作圖（Stereographic Projection）**：2D 吳爾夫網與可旋轉描圖紙、同步 3D 投影球與投影射線、8 大結晶學作圖工具、每點 `(hkl)` 密勒指數標示與快速編輯、中英雙語與 PNG／JSON 匯出。
3. **🐞 內建混合多軌報錯與自動診斷系統**：
   - 自動偵測並攔截兩個子模組的 JavaScript 執行錯誤，右下角提示「一鍵報錯」。
   - 開啟報錯彈窗時，自動擷取**目前模組、點群／作圖物件狀態、解析度、瀏覽器環境、錯誤日誌**，並自動產生**目前 2D/3D 畫布截圖預覽**。
   - 支援 **Formspree / Google 表單（免登入站內直傳）/ Webhook / GitHub Issues / Email / 一鍵複製完整回報單 / 診斷 JSON 下載** 與 **本機回報紀錄**。

---

## 一、本機預覽與離線使用

- **方式 A（推薦，本機伺服器）**：在專案資料夾執行 PowerShell：
  ```powershell
  powershell -ExecutionPolicy Bypass -File .\serve.ps1
  ```
  接著以瀏覽器開啟 `http://localhost:8800/`。
- **方式 B（離線開啟）**：直接雙擊開啟 `index.html` 即可在瀏覽器離線使用（純靜態零相依，不需安裝 Node.js 或 Python）。

### 支援直達網址（深連結）
上線後可直接把指定功能網址貼到課程投影片或群組：
- 首頁總覽：`https://你的網址/#home`
- 抓積木 3D 預覽：`https://你的網址/#crystal`
- 抓積木教學 / 測驗 / 32 點群總表：`#crystal/guide`、`#crystal/quiz`、`#crystal/table`
- 赤平投影作圖：`https://你的網址/#stereo`
- 赤平投影指定教學範例：`#stereo/classroom`、`#stereo/cubic`、`#stereo/intersection`

---

## 二、免費公開發佈到網路（3 種零費用方案任選）

本專案已預先建好 `.nojekyll`、`.github/workflows/deploy-pages.yml` 與一鍵打包腳本 `build-deploy-zip.ps1`。

### 方案 1：Netlify Drop / Cloudflare Pages（最快，10 秒拖曳上線免用 Git）
1. 執行打包腳本產生乾淨發佈壓縮檔：
   ```powershell
   powershell -ExecutionPolicy Bypass -File .\build-deploy-zip.ps1
   ```
   會在資料夾內產生 `geoscience-mineralogy-lab-deploy.zip`。
2. **Netlify Drop**：開啟 [https://app.netlify.com/drop](https://app.netlify.com/drop)，把這個 `.zip` 檔直接拖曳進去即可立刻取得公開 HTTPS 網址！
3. **Cloudflare Pages**：登入 Cloudflare Dashboard → Workers & Pages → Create → Pages → Upload assets，將 `.zip` 上傳即可永久免費託管（無流量上限）。

### 方案 2：GitHub Pages（最推薦給系所長期維護）
1. 在 GitHub 建立一個新的公開倉庫（例如 `geoscience-mineralogy-lab`）。
2. 在本資料夾推送程式碼：
   ```powershell
   git init
   git branch -M main
   git add .
   git commit -m "Initial release: Earth Science Mineralogy Lab"
   git remote add origin https://github.com/<你的帳號>/<你的倉庫名>.git
   git push -u origin main
   ```
3. 到倉庫的 **Settings → Pages → Source** 選擇 **GitHub Actions**，系統會自動執行 `.github/workflows/deploy-pages.yml` 並在約 1 分鐘內發佈到 `https://<你的帳號>.github.io/<你的倉庫名>/`。

---

## 三、設定報錯工具接收回報（編輯 `config.js`）

開啟專案根目錄的 `config.js`，依你的需求填入以下任一種（或同時填多種）管道即可立即啟用：

### 1. Google 表單直傳（最推薦：完全免費無上限、同學免登入、自動整理成 Google 試算表）
1. 建立一個 Google 表單，新增 7 個「簡答／段落」欄位：問題類型、所在模組、嚴重程度、問題摘要、詳細說明、聯絡方式、診斷資訊。
2. 點右上角 `⋮` → **取得預先填入的連結**，每一格隨便填個字後按「取得連結」，複製連結後就能看到每個欄位的 `entry.123456789` 編號。
3. 把表單網址結尾的 `/viewform` 改成 `/formResponse`，連同各欄位 `entry.xxx` 填進 `config.js` 的 `bugReport.googleForm` 即可！

### 2. Formspree 寄信直傳（設定最快：1 分鐘完成、同學免登入）
1. 到 [https://formspree.io/](https://formspree.io/) 免費註冊並建立新 Form，取得形如 `https://formspree.io/f/xabcdefg` 的端點網址。
2. 貼入 `config.js` 的 `bugReport.formspreeEndpoint`，同學在網站內送出回報就會直接寄到你的 Email。

### 3. GitHub Issues（免費且可公開追蹤修復狀態）
- 在 `config.js` 填入 `githubRepo: '你的帳號/倉庫名'`，報錯視窗會自動顯示「🐙 開啟 GitHub Issue」按鈕並帶入完整 Markdown 與診斷資訊。

### 4. Email 信箱 / Discord Webhook
- 填入 `contactEmail` 可讓「✉️ 用 Email 寄出」自動帶入收件人。
- 填入 `webhookUrl`（例如 Discord 頻道 Webhook URL）可在同學報錯時即時收到通知。
