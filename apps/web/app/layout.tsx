import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: {
    default: "CodEX — realtime code sharing with an AI explainer",
    template: "%s · CodEX",
  },
  description:
    "Open a link, edit code together with live cursors, save versions, and ask an AI explainer about any selection. Built on IBM Cloud with Supabase and watsonx.ai.",
  applicationName: "CodEX",
};

export const viewport: Viewport = {
  themeColor: "#07070a",
  width: "device-width",
  initialScale: 1,
};

const themeScript = `(function(){try{var t=localStorage.getItem("codeshare:theme");var light=t==="light";document.documentElement.classList.toggle("light",light);document.documentElement.style.colorScheme=light?"light":"dark";}catch(e){}})();`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body>{children}</body>
    </html>
  );
}
