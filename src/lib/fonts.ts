import { Inter } from "next/font/google";
import localFont from "next/font/local";

/** All English text (body and headings). */
export const fontBody = Inter({
  subsets: ["latin"],
  variable: "--font-body",
  display: "swap",
});

/** Bangla text (Kalpurush) — scoped via unicode-range so English always stays in Inter. */
export const fontBangla = localFont({
  src: "../fonts/kalpurush.woff2",
  weight: "400",
  style: "normal",
  variable: "--font-bangla",
  display: "swap",
  adjustFontFallback: false,
  declarations: [
    { prop: "unicode-range", value: "U+0964-0965, U+0980-09FF, U+200C-200D, U+25CC" },
  ],
});
