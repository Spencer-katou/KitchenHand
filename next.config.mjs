/**
 * 瀏覽器儲存版：輸出成純靜態網站（out/ 資料夾），可以放在 GitHub Pages 等任何靜態主機。
 *
 * NEXT_PUBLIC_BASE_PATH：網站不在網域根目錄時的子路徑。
 *   GitHub Pages 專案網站的網址是 https://帳號.github.io/儲存庫名稱/ ，
 *   就要設成 "/儲存庫名稱"（自動部署的 GitHub Actions 會幫你設定）。
 */
const basePath = process.env.NEXT_PUBLIC_BASE_PATH || "";

/** @type {import('next').NextConfig} */
const nextConfig = {
  output: "export",
  trailingSlash: true,
  basePath,
  images: { unoptimized: true },
};

export default nextConfig;
