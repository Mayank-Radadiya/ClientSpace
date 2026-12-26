import { GeistMono } from "geist/font/mono";
import { GeistSans } from "geist/font/sans";
import { Playfair_Display } from "next/font/google";

export { GeistSans as geistSans, GeistMono as geistMono };

export const playfair = Playfair_Display({
  subsets: ["latin"],
  style: ["italic"],
  weight: ["400"],
  variable: "--font-playfair-display",
  display: "swap",
});
