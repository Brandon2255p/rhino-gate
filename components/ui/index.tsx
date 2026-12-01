import Link from "next/link";
import type { ComponentProps, ReactNode } from "react";
import type { Tone } from "@/lib/format";
import { cn } from "./cn";

// The design system: small, plain building blocks. Screens compose these; nothing here does IO.

type Variant = "primary" | "secondary" | "ghost" | "danger";
const button: Record<Variant, string> = {
  primary: "bg-kraal text-white hover:bg-kraal-dark",
  secondary: "border border-line-strong bg-paper text-ink hover:bg-sand",
  ghost: "text-ink hover:bg-tone-neutral-bg",
  danger: "border border-kraal text-kraal hover:bg-tone-bad-bg",
};
const buttonBase =
  "inline-flex min-h-11 items-center justify-center gap-2 rounded-lg px-4 text-sm font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-50";

export function Button({ variant = "primary", className, ...props }: ComponentProps<"button"> & { variant?: Variant }) {
  return <button type="button" className={cn(buttonBase, button[variant], className)} {...props} />;
}

export function LinkButton({ variant = "primary", className, ...props }: ComponentProps<typeof Link> & { variant?: Variant }) {
  return <Link className={cn(buttonBase, button[variant], className)} {...props} />;
}

export function Card({ className, ...props }: ComponentProps<"section">) {
  return <section className={cn("rounded-[var(--radius-card)] border border-line bg-paper p-5 sm:p-6", className)} {...props} />;
}

export function CardTitle({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
      <h2 className="font-display text-xl leading-tight">{children}</h2>
      {action}
    </div>
  );
}

const tone: Record<Tone, string> = {
  neutral: "bg-tone-neutral-bg text-tone-neutral-fg",
  good: "bg-tone-good-bg text-tone-good-fg",
  warn: "bg-tone-warn-bg text-tone-warn-fg",
  bad: "bg-tone-bad-bg text-tone-bad-fg",
  critical: "bg-tone-critical-bg text-tone-critical-fg",
  info: "bg-tone-info-bg text-tone-info-fg",
};

export function Badge({ tone: t = "neutral", children, className }: { tone?: Tone; children: ReactNode; className?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-1 whitespace-nowrap rounded-md px-2 py-0.5 text-xs font-semibold", tone[t], className)}>
      {children}
    </span>
  );
}

export function PageHeader({ eyebrow, title, children, action }: { eyebrow?: string; title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <header className="mb-8 flex flex-wrap items-end justify-between gap-4">
      <div className="max-w-2xl">
        {eyebrow && <p className="mb-1 text-sm font-semibold uppercase tracking-wide text-ochre">{eyebrow}</p>}
        <h1 className="font-display text-3xl leading-tight sm:text-4xl">{title}</h1>
        {children && <div className="mt-2 text-muted">{children}</div>}
      </div>
      {action}
    </header>
  );
}

export function Field({ label, hint, error, htmlFor, children }: { label: string; hint?: string; error?: string; htmlFor: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={htmlFor} className="text-sm font-semibold">
        {label}
      </label>
      {children}
      {hint && !error && <p className="text-sm text-muted">{hint}</p>}
      {error && <p className="text-sm font-medium text-kraal">{error}</p>}
    </div>
  );
}

const control = "w-full rounded-lg border border-line-strong bg-white px-3 py-2.5 text-base text-ink placeholder:text-[#8a7766]";

export function Input({ className, ...props }: ComponentProps<"input">) {
  return <input className={cn(control, "min-h-11", className)} {...props} />;
}

export function TextArea({ className, ...props }: ComponentProps<"textarea">) {
  return <textarea className={cn(control, "min-h-28", className)} {...props} />;
}

export function Select({ className, ...props }: ComponentProps<"select">) {
  return <select className={cn(control, "min-h-11", className)} {...props} />;
}

export function Notice({ tone: t = "info", title, children }: { tone?: Tone; title?: string; children: ReactNode }) {
  return (
    <div role={t === "bad" || t === "critical" ? "alert" : "status"} className={cn("rounded-lg px-4 py-3 text-sm", tone[t])}>
      {title && <p className="font-semibold">{title}</p>}
      <div>{children}</div>
    </div>
  );
}

export function Empty({ title, children, action }: { title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-start gap-3 rounded-lg border border-dashed border-line-strong p-6">
      <p className="font-semibold">{title}</p>
      {children && <div className="text-sm text-muted">{children}</div>}
      {action}
    </div>
  );
}

export function Stat({ label, value, tone: t }: { label: string; value: ReactNode; tone?: Tone }) {
  return (
    <div className="rounded-lg border border-line bg-paper px-4 py-3">
      <p className="text-sm text-muted">{label}</p>
      <p className={cn("font-display text-3xl", t === "bad" && "text-kraal", t === "warn" && "text-ochre")}>{value}</p>
    </div>
  );
}

export function DefinitionList({ items }: { items: { term: string; value: ReactNode }[] }) {
  return (
    <dl className="grid grid-cols-1 gap-x-6 gap-y-3 sm:grid-cols-[minmax(0,12rem)_1fr]">
      {items.map((i) => (
        <div key={i.term} className="contents">
          <dt className="text-sm font-semibold text-muted">{i.term}</dt>
          <dd className="whitespace-pre-line">{i.value || <span className="text-muted">Not set</span>}</dd>
        </div>
      ))}
    </dl>
  );
}
