import type { Metadata } from "next";
import "@fontsource/space-grotesk/300.css";
import "@fontsource/space-grotesk/400.css";
import "@fontsource/space-grotesk/500.css";
import "@fontsource/space-grotesk/600.css";
import "@fontsource/space-grotesk/700.css";
import "./globals.css";
import { ThemeProvider } from "@/components/theme-provider";

export const metadata: Metadata = {
  metadataBase: new URL("https://intend-1.vercel.app"),
  title: "INTEND | The API workspace",
  description:
    "Make the call. Keep the context. Download the existing INTEND release and explore the next API workspace in development.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="dark" suppressHydrationWarning>
      <head>
        {/* Prevent flash of wrong theme */}
        <script
          dangerouslySetInnerHTML={{
            __html: `(function(){try{var t=localStorage.getItem('intend-theme');if(t==='light'){document.documentElement.classList.remove('dark')}else{document.documentElement.classList.add('dark')}}catch(e){}})()`,
          }}
        />
        {/* Umami Analytics — privacy-friendly, no cookies */}
        {/* To enable: sign up at https://cloud.umami.is (free tier) or self-host, */}
        {/* then replace the data-website-id and src below and uncomment. */}
        {/*
        <script
          defer
          src="https://cloud.umami.is/script.js"
          data-website-id="YOUR_WEBSITE_ID"
        />
        */}
      </head>
      <body
        className="font-sans antialiased bg-background text-foreground transition-colors duration-300"
      >
        <ThemeProvider>{children}</ThemeProvider>
      </body>
    </html>
  );
}
