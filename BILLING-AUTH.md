# 帳單私人登入

billing-auth.source.js 是 billing-auth.js 的原始碼，使用 Firebase 10.14.1 app/auth SDK。以 esbuild --bundle --minify --format=iife --target=es2020 --outfile=billing-auth.js 建置。Firebase web config 為公開應用識別，真正資料權限由 dashboard-d5fe5 Firestore owner rules 執行。

工作台使用該專案的 Google 身分讀取收款，不能用 morning-d6ac9 的 token 替代。Firestore 授權僅限已驗證的工作室 Google 帳號；授權網域含 desk.jia-meiyu.com。登出帳單或工作台時清除記憶體金額，沒有 token 不發送讀取請求。既有頁面與追蹤資料保持原樣。

測試：node --test receivables.test.cjs billing-reader.test.cjs（20 項通過）。
