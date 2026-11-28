"use client";

import React, { createContext, useContext, useEffect, useState, useCallback } from "react";

export type ThemeMode = "system" | "light" | "dark";

interface ThemeContextType {
  mode: ThemeMode;
  resolvedTheme: "light" | "dark";
  setMode: (mode: ThemeMode) => void;
  toggleTheme: () => void;
  mounted: boolean;
}

const ThemeContext = createContext<ThemeContextType | undefined>(undefined);

const STORAGE_KEY = "unicodetrack_theme_mode";

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [mode, setModeState] = useState<ThemeMode>("system");
  const [resolvedTheme, setResolvedTheme] = useState<"light" | "dark">("dark");
  const [mounted, setMounted] = useState(false);

  const applyTheme = useCallback((targetMode: ThemeMode) => {
    if (typeof window === "undefined") return;

    const mediaQuery = window.matchMedia("(prefers-color-scheme: dark)");
    const systemIsDark = mediaQuery.matches;
    const isDark = targetMode === "dark" || (targetMode === "system" && systemIsDark);
    const active: "light" | "dark" = isDark ? "dark" : "light";

    setResolvedTheme(active);

    const root = document.documentElement;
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
  }, []);

  useEffect(() => {
    // 1. Initial read from localStorage - default is "system"
    let initialMode: ThemeMode = "system";
    try {
      const stored = localStorage.getItem(STORAGE_KEY) as ThemeMode | null;
      if (stored === "system" || stored === "light" || stored === "dark") {
        initialMode = stored;
      }
    } catch {}

    setModeState(initialMode);
    applyTheme(initialMode);
    setMounted(true);
  }, [applyTheme]);

  useEffect(() => {
    if (!mounted) return;

    applyTheme(mode);

    // If mode is system, listen to system OS dark/light mode events
    const mediaQuery = window.matchMedia("(prefers-color-scheme: dark)");
    const handleMediaChange = () => {
      if (mode === "system") {
        applyTheme("system");
      }
    };

    try {
      mediaQuery.addEventListener("change", handleMediaChange);
      return () => mediaQuery.removeEventListener("change", handleMediaChange);
    } catch {
      mediaQuery.addListener(handleMediaChange);
      return () => mediaQuery.removeListener(handleMediaChange);
    }
  }, [mode, mounted, applyTheme]);

  const setMode = (newMode: ThemeMode) => {
    setModeState(newMode);
    applyTheme(newMode);
    try {
      localStorage.setItem(STORAGE_KEY, newMode);
    } catch {}
  };

  const toggleTheme = () => {
    // Cycle between light, dark, and system
    if (mode === "system") {
      setMode(resolvedTheme === "dark" ? "light" : "dark");
    } else if (mode === "light") {
      setMode("dark");
    } else {
      setMode("system");
    }
  };

  return (
    <ThemeContext.Provider value={{ mode, resolvedTheme, setMode, toggleTheme, mounted }}>
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme() {
  const context = useContext(ThemeContext);
  if (!context) {
    return {
      mode: "system" as ThemeMode,
      resolvedTheme: "dark" as const,
      setMode: () => {},
      toggleTheme: () => {},
      mounted: false,
    };
  }
  return context;
}
