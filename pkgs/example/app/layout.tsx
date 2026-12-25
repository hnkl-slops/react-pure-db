import type { Metadata } from "next";
import { Zen_Kaku_Gothic_New } from "next/font/google";
import type { ReactNode } from "react";
import "./globals.css";

const zen = Zen_Kaku_Gothic_New({
  weight: ["400", "500", "700"],
  variable: "--font-zen",
  // Japanese fonts come in dozens of slices, and a page needs only a few of them.
  preload: false,
});

export const metadata: Metadata = {
  title: "TODO | react-pure-db",
  description: "ReactでSQLiteに書き込むTODOアプリ",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="ja" className={zen.variable}>
      <body className="bg-surface font-sans text-[15px] text-ink antialiased">{children}</body>
    </html>
  );
}
