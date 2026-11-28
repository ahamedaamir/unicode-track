import type { Metadata, Viewport } from "next";
import { Inter, JetBrains_Mono } from "next/font/google";
import "./globals.css";
import { ThemeProvider } from "@/context/ThemeContext";

const inter = Inter({
  variable: "--font-inter",
  subsets: ["latin"],
  display: "swap",
});

const fontMono = JetBrains_Mono({
  variable: "--font-mono",
  subsets: ["latin"],
  display: "swap",
});

export const metadata: Metadata = {
  title: "UniCodeTrack",
  description:
    "From classroom projects to hackathon competitions — build, track, and evaluate with AI. A unified academic workspace for universities, lecturers, and student teams.",
  keywords: [
    "academic project management",
    "hackathon platform",
    "university SaaS",
    "GitHub student tracking",
    "AI evaluation",
    "milestone tracking",
  ],
  authors: [{ name: "UniCodeTrack Team" }],
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 5,
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html
      lang="en"
      suppressHydrationWarning
      data-scroll-behavior="smooth"
      className={`${inter.variable} ${fontMono.variable} h-full antialiased scroll-smooth`}
    >
      <head>
        <script
          dangerouslySetInnerHTML={{
            __html: `(function() {
              try {
                var mode = localStorage.getItem("unicodetrack_theme_mode") || "system";
                var prefersDark = window.matchMedia("(prefers-color-scheme: dark)").matches;
                var isDark = mode === "dark" || (mode === "system" && prefersDark);
                var root = document.documentElement;
                if (isDark) {
                  root.classList.add("dark");
                  root.classList.remove("light");
                  root.setAttribute("data-theme", "dark");
                  root.style.colorScheme = "dark";
                } else {
                  root.classList.add("light");
                  root.classList.remove("dark");
                  root.setAttribute("data-theme", "light");
                  root.style.colorScheme = "light";
                }
              } catch (e) {}
            })();`,
          }}
        />
      </head>
      <body className="min-h-full flex flex-col bg-background text-foreground font-sans selection:bg-accent selection:text-background">
        <ThemeProvider>{children}</ThemeProvider>
      </body>
    </html>
  );
}
