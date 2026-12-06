import React from "react";
import { cn } from "@/lib/utils";

interface UniCodeTrackIconProps {
  className?: string;
}

export function UniCodeTrackIcon({ className }: UniCodeTrackIconProps) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 100 100"
      fill="none"
      aria-hidden="true"
      className={cn("shrink-0 drop-shadow-xs", className)}
    >
      <rect x="2" y="2" width="96" height="96" rx="22" fill="#0D1424" />
      <rect x="2" y="2" width="96" height="96" rx="22" stroke="#27324A" strokeWidth="2.5" />
      <path
        d="M35 31L18 50L35 69"
        stroke="#FFFFFF"
        strokeWidth="7.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M65 31L82 50L65 69"
        stroke="#FFFFFF"
        strokeWidth="7.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <line
        x1="40"
        y1="66"
        x2="60"
        y2="34"
        stroke="#7382F6"
        strokeWidth="6.5"
        strokeLinecap="round"
      />
      <circle cx="40" cy="66" r="5" fill="#7382F6" />
      <circle cx="50" cy="50" r="5" fill="#7382F6" />
      <circle cx="60" cy="34" r="5.5" fill="#FFFFFF" />
    </svg>
  );
}

interface UniCodeTrackLogoProps {
  size?: "sm" | "md" | "lg";
  showTagline?: boolean;
  showAiBadge?: boolean;
  subtitle?: string;
  collapsed?: boolean;
  className?: string;
}

export function UniCodeTrackLogo({
  size = "md",
  showTagline = true,
  showAiBadge = false,
  subtitle,
  collapsed = false,
  className,
}: UniCodeTrackLogoProps) {
  const iconSize =
    size === "sm" ? "w-8 h-8" : size === "lg" ? "w-11 h-11" : "w-10 h-10";
  const titleSize =
    size === "sm" ? "text-base" : size === "lg" ? "text-2xl" : "text-lg sm:text-xl";

  return (
    <div className={cn("inline-flex items-center gap-2.5 min-w-0", className)}>
      <UniCodeTrackIcon className={iconSize} />
      {!collapsed && (
        <div className="flex flex-col leading-none text-left min-w-0">
          <div className="flex items-center gap-1.5">
            <span className={cn("font-bold tracking-tight text-foreground truncate", titleSize)}>
              UniCodeTrack
            </span>
            {showAiBadge && (
              <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded-full bg-accent/10 text-accent border border-accent/20">
                AI
              </span>
            )}
          </div>
          {subtitle ? (
            <span
              suppressHydrationWarning
              className="mt-1 text-[10px] tracking-wide text-muted-foreground font-medium truncate"
            >
              {subtitle}
            </span>
          ) : (
            showTagline && (
              <span className="mt-1 text-[9px] tracking-[0.2em] text-muted-foreground font-semibold uppercase whitespace-nowrap">
                BUILD · TRACK · EVALUATE
              </span>
            )
          )}
        </div>
      )}
    </div>
  );
}
