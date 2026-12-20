import type { Metadata, Viewport } from "next";
import { Suspense } from "react";
import { BottomNav } from "@/components/BottomNav";
import { Sidebar } from "@/components/Sidebar";
import { ToastProvider } from "@/components/Toast";
import { TimerPanel } from "@/components/timers/TimerPanel";
import { TimerProvider } from "@/components/timers/TimerProvider";
import { StoreGate } from "@/local/useStore";
import "./globals.css";

export const metadata: Metadata = {
  title: "廚房管家",
  description: "食譜與食材管理系統",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#326640",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="zh-Hant">
      <body>
        <ToastProvider>
          <TimerProvider>
            <Sidebar />
            {/* 手機：窄欄置中；電腦：左側選單右邊的寬版內容（有計時器時右側再讓出計時器欄） */}
            <main className="app-main min-h-dvh">
              <div className="mx-auto max-w-2xl px-4 lg:max-w-6xl lg:px-8">
                <Suspense fallback={null}>
                  <StoreGate>{children}</StoreGate>
                </Suspense>
              </div>
            </main>
            <TimerPanel />
            <BottomNav />
          </TimerProvider>
        </ToastProvider>
      </body>
    </html>
  );
}
