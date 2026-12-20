# 廚房管家（瀏覽器儲存版）

食譜、庫存、保存期限與購物清單管理系統。
**不需要伺服器和資料庫**：所有資料存在使用者自己的瀏覽器裡，網站本身是純靜態檔案，可以免費放在 GitHub Pages。

功能與伺服器版相同（第一階段 MVP），並以電腦版網頁為主要介面。

## ⚠️ 使用前請先了解

| 項目 | 說明 |
|---|---|
| 資料存在哪 | 瀏覽器的 IndexedDB，不會上傳到任何地方 |
| 換裝置 | 電腦和手機各有一份資料，**不會同步**。要搬資料請用「匯出備份 → 在另一台匯入」 |
| 清除瀏覽器資料 | **所有紀錄會消失**。請到「資料與備份」定期匯出備份檔 |
| 無痕模式 | 關閉視窗後資料就會消失（畫面上會顯示警告） |
| 同時開多個分頁 | 會自動同步，不會互相覆蓋 |
| 別人看得到我的資料嗎 | 看不到。別人打開同一個網址，看到的是他自己瀏覽器裡的資料（一開始是空的） |

## 在自己電腦上執行

需要 **Node.js 20 以上**。

```bash
npm install
npm run dev          # 開發模式 http://localhost:3000
```

第一次打開是空的，可以到「資料與備份」按「載入示範資料」先試用。

## 部署到 GitHub Pages（免費）

專案已附上自動部署設定（`.github/workflows/deploy.yml`），推送到 `main` 分支就會自動建置並上線。

1. 在 GitHub 建立一個新的儲存庫（例如 `kitchen-manager`）。
2. 把這個資料夾推上去：
   ```bash
   git init
   git add .
   git commit -m "first commit"
   git branch -M main
   git remote add origin https://github.com/你的帳號/kitchen-manager.git
   git push -u origin main
   ```
3. 到儲存庫的 **Settings → Pages**，把 **Source** 設成 **GitHub Actions**。
4. 到 **Actions** 分頁等「部署到 GitHub Pages」跑完（約 1–2 分鐘，若第一次失敗，設定好第 3 步後按 Re-run）。
5. 網站網址：`https://你的帳號.github.io/kitchen-manager/`

之後每次推送新的程式碼都會自動重新部署，**使用者的資料不受影響**（資料在各自的瀏覽器裡，不在網站上）。

> 部署設定會自動處理子路徑：儲存庫名稱是 `帳號.github.io` 時放在網域根目錄，其他名稱放在 `/儲存庫名稱/`。

### 部署到其他地方

```bash
NEXT_PUBLIC_BASE_PATH=/子路徑 npm run build   # 放在網域根目錄就不用設定
```

把產生的 `out/` 資料夾上傳到任何靜態網站主機（Netlify、Cloudflare Pages、自己的 Nginx…）即可。

## 指令

| 指令 | 用途 |
|---|---|
| `npm run dev` | 開發模式 |
| `npm run build` | 建置靜態網站到 `out/` |
| `npm start` | 在本機預覽 `out/`（需先 build） |
| `npm test` | 自動化測試（28 項） |
| `npm run lint` | TypeScript 型別檢查 |

## 專案結構

```
src/
├── local/                  ★ 瀏覽器資料層
│   ├── types.ts            資料結構（對應伺服器版 17 張資料表）
│   ├── engine.ts           庫存核心引擎（先到期先扣、異動紀錄、防重複…）
│   ├── store.ts            IndexedDB 儲存、修改排隊、跨分頁同步
│   ├── actions.ts          所有修改資料的操作（名稱與伺服器版相同）
│   ├── queries.ts          頁面讀取用的計算
│   ├── demo.ts             示範資料
│   ├── routes.ts           網址（/recipes/view?id=1）
│   └── useStore.tsx        React 讀取資料的 hook
├── app/                    各頁面（全部在瀏覽器端執行）
│   └── settings/           資料與備份（匯出、匯入、示範資料、清除）
├── components/             共用元件
└── lib/                    計時器、日期、數量等工具
.github/workflows/deploy.yml  GitHub Pages 自動部署
```

## 與伺服器版的差異

| | 伺服器版 | 瀏覽器儲存版 |
|---|---|---|
| 執行需求 | Node.js 伺服器＋PostgreSQL | 任何靜態網站主機 |
| 費用 | 主機與資料庫（多有免費方案） | GitHub Pages 免費 |
| 多台裝置共用資料 | ✅ | ❌（用備份檔手動搬移） |
| 未來多人帳號 | 已預留 | 不適用 |
| 網址格式 | `/recipes/3` | `/recipes/view?id=3` |
| 「今天」的時區 | 伺服器設定（`APP_TIMEZONE`） | 使用者裝置的時區 |

業務規則完全相同：食譜勾選不扣庫存、先到期先扣、過期批次不算可用庫存、同一操作只處理一次、失敗整筆取消、每次變動都有異動紀錄、購物清單重複時詢問合併或更新。

之後如果想改用伺服器版，可以把匯出的備份檔轉入資料庫（欄位對應相同）。
