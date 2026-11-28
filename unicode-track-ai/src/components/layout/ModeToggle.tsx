"use client";

import React, { useState, useRef, useEffect } from "react";
import { Sun, Moon, Laptop, Check, ChevronDown } from "lucide-react";
import { useTheme, ThemeMode } from "@/context/ThemeContext";

interface ModeToggleProps {
  className?: string;
  compact?: boolean;
}

export function ModeToggle({ className = "", compact = false }: ModeToggleProps) {
  const { mode, resolvedTheme, setMode } = useTheme();
  const [open, setOpen] = useState(false);
  const [hasMounted, setHasMounted] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setHasMounted(true);
  }, []);

  // Close when clicking outside
  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    }
    if (open) {
      document.addEventListener("mousedown", handleClickOutside);
      return () => document.removeEventListener("mousedown", handleClickOutside);
    }
  }, [open]);

  // Close on Escape key
  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") setOpen(false);
    }
    if (open) {
      document.addEventListener("keydown", handleKeyDown);
      return () => document.removeEventListener("keydown", handleKeyDown);
    }
  }, [open]);

  const getCurrentIcon = () => {
    if (mode === "light") {
      return <Sun className="w-4 h-4 text-amber-500" />;
    }
    if (mode === "dark") {
      return <Moon className="w-4 h-4 text-accent" />;
    }
    return <Laptop className="w-4 h-4 text-accent" />;
  };

  const getModeLabel = () => {
    if (mode === "light") return "Mode: Light";
    if (mode === "dark") return "Mode: Dark";
    return "Mode: System";
  };

  const options: { id: ThemeMode; label: string; desc: string; icon: React.ReactNode }[] = [
    {
      id: "system",
      label: "System",
      desc: "Default · Follows device mode",
      icon: <Laptop className="w-4 h-4 text-accent shrink-0" />,
    },
    {
      id: "light",
      label: "Light",
      desc: "Clean light appearance",
      icon: <Sun className="w-4 h-4 text-amber-500 shrink-0" />,
    },
    {
      id: "dark",
      label: "Dark",
      desc: "High-contrast dark theme",
      icon: <Moon className="w-4 h-4 text-accent shrink-0" />,
    },
  ];

  if (!hasMounted) {
    return (
      <div className={`relative inline-block text-left ${className}`} ref={dropdownRef}>
        <button
          type="button"
          disabled
          aria-label="Switch theme mode (System, Light, Dark)"
          className={`flex items-center gap-2 px-3 py-1.5 rounded-[10px] border border-border bg-card text-foreground text-xs font-semibold opacity-80 cursor-default ${
            compact ? "px-2 py-1.5" : ""
          }`}
        >
          <Laptop className="w-4 h-4 text-accent" />
          {!compact && <span className="font-medium text-foreground">Mode: System</span>}
          {compact && <span className="font-medium text-foreground">Mode</span>}
          <ChevronDown className="w-3.5 h-3.5 text-muted-foreground" />
        </button>
      </div>
    );
  }

  return (
    <div className={`relative inline-block text-left ${className}`} ref={dropdownRef}>
      <button
        type="button"
        suppressHydrationWarning
        onClick={() => setOpen(!open)}
        aria-label="Switch theme mode (System, Light, Dark)"
        aria-haspopup="true"
        aria-expanded={open}
        className={`flex items-center gap-2 px-3 py-1.5 rounded-[10px] border border-border bg-card hover:bg-muted text-foreground text-xs font-semibold transition-all focus:outline-none focus:ring-1 focus:ring-accent cursor-pointer ${
          compact ? "px-2 py-1.5" : ""
        }`}
      >
        <span suppressHydrationWarning className="inline-flex items-center">
          {getCurrentIcon()}
        </span>
        {!compact && <span suppressHydrationWarning className="font-medium text-foreground">{getModeLabel()}</span>}
        {compact && <span className="font-medium text-foreground">Mode</span>}
        <ChevronDown className={`w-3.5 h-3.5 text-muted-foreground transition-transform duration-200 ${open ? "rotate-180" : ""}`} />
      </button>

      {open && (
        <div className="absolute right-0 mt-2 w-56 rounded-xl border border-border bg-card shadow-2xl p-1.5 z-50 animate-in fade-in-50 zoom-in-95 duration-150">
          <div className="px-2.5 py-1.5 border-b border-border/70 mb-1">
            <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground block">
              Display Mode
            </span>
            <span className="text-[11px] text-muted-foreground">
              Current: <strong className="text-foreground capitalize">{mode}</strong> {mode === "system" && `(${resolvedTheme})`}
            </span>
          </div>

          <div className="space-y-0.5">
            {options.map((opt) => {
              const isSelected = mode === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => {
                    setMode(opt.id);
                    setOpen(false);
                  }}
                  className={`w-full flex items-center justify-between p-2 rounded-lg text-left text-xs transition-colors cursor-pointer ${
                    isSelected
                      ? "bg-accent/10 text-accent font-semibold border border-accent/20"
                      : "text-foreground hover:bg-muted border border-transparent"
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    {opt.icon}
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="truncate">{opt.label}</span>
                        {opt.id === "system" && (
                          <span className="text-[9px] px-1.5 py-0.2 rounded bg-muted text-muted-foreground font-mono">
                            Auto
                          </span>
                        )}
                      </div>
                      <p className="text-[10px] text-muted-foreground truncate">{opt.desc}</p>
                    </div>
                  </div>

                  {isSelected && <Check className="w-3.5 h-3.5 text-accent shrink-0 ml-2" />}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
