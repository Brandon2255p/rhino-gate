import { cn } from "@/components/ui/cn";
import { RHINO_PATH, RHINO_VIEWBOX } from "./rhino-path";

/** The rhino mark, in the current text colour */
export function RhinoMark({ className, title }: { className?: string; title?: string }) {
  return (
    <svg viewBox={RHINO_VIEWBOX} className={className} role={title ? "img" : undefined} aria-hidden={title ? undefined : true} fill="currentColor">
      {title && <title>{title}</title>}
      <path fillRule="evenodd" d={RHINO_PATH} />
    </svg>
  );
}

export function Logo({ className, compact = false }: { className?: string; compact?: boolean }) {
  return (
    <span className={cn("inline-flex items-center gap-2.5 text-ink", className)}>
      <RhinoMark className="h-6 w-auto" />
      {!compact && <span className="font-display text-xl leading-none">Rhino Gate</span>}
    </span>
  );
}

/** The Ndebele-inspired band: a thin brand stripe for the top and bottom of pages */
export function Band({ className }: { className?: string }) {
  return (
    <svg className={cn("block h-2 w-full", className)} aria-hidden preserveAspectRatio="none">
      <defs>
        <pattern id="rg-band" width="48" height="8" patternUnits="userSpaceOnUse">
          <rect width="48" height="8" fill="#2b1d14" />
          <path d="M0 8 L12 0 L24 8 Z" fill="#b5711f" />
          <path d="M24 8 L36 0 L48 8 Z" fill="#9c3d24" />
        </pattern>
      </defs>
      <rect width="100%" height="8" fill="url(#rg-band)" />
    </svg>
  );
}
