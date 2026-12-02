import Link from "next/link";
import type { ReactNode } from "react";
import { Band, Logo } from "@/components/brand/logo";
import { cn } from "@/components/ui/cn";
import { COMPANY } from "@/lib/company";

export interface NavItem {
  href: string;
  label: string;
  active: boolean;
}

/** The signed-in frame: brand band, header with navigation, and the page. Pure UI. */
export function AppShell({
  customerNav,
  staffNav,
  userName,
  onSignOut,
  signingOut,
  children,
}: {
  customerNav: NavItem[];
  staffNav: NavItem[] | null;
  userName: string;
  onSignOut: () => void;
  signingOut: boolean;
  children: ReactNode;
}) {
  return (
    <div className="flex min-h-dvh flex-col">
      <Band />
      <header className="border-b border-line bg-paper">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-x-6 gap-y-1 px-4 py-3 sm:px-6">
          <Link href="/app" aria-label="Rhino Gate home">
            <Logo />
          </Link>
          <nav aria-label="Main" className="order-last -mx-1 flex w-full items-center gap-1 overflow-x-auto md:order-none md:mx-0 md:w-auto md:flex-1">
            {customerNav.map((n) => (
              <NavLink key={n.href} item={n} />
            ))}
            {staffNav && (
              <>
                <span className="mx-1 h-5 w-px shrink-0 bg-line-strong" aria-hidden />
                <span className="sr-only">Staff</span>
                {staffNav.map((n) => (
                  <NavLink key={n.href} item={n} staff />
                ))}
              </>
            )}
          </nav>
          <div className="flex items-center gap-3 text-sm">
            <span className="hidden text-muted md:inline">{userName}</span>
            <button type="button" onClick={onSignOut} disabled={signingOut} className="min-h-11 rounded-lg px-3 font-semibold hover:bg-sand">
              {signingOut ? "Signing out…" : "Sign out"}
            </button>
          </div>
        </div>
      </header>
      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8 sm:px-6 sm:py-10">{children}</main>
      <SiteFooter className="max-w-6xl" />
    </div>
  );
}

/** Company details and links, at the bottom of every page */
export function SiteFooter({ className }: { className?: string }) {
  return (
    <footer className="border-t border-line">
      <div className={cn("mx-auto flex flex-wrap justify-between gap-x-6 gap-y-2 px-4 py-5 text-sm text-muted sm:px-6", className)}>
        <span>
          {COMPANY.name} · Reg. no. {COMPANY.registrationNumber} · {COMPANY.location}
        </span>
        <span className="flex flex-wrap gap-x-4 gap-y-1">
          <a href={`mailto:${COMPANY.email}`} className="underline-offset-2 hover:underline">
            {COMPANY.email}
          </a>
          <Link href="/nda" className="underline-offset-2 hover:underline">
            NDA
          </Link>
          <Link href="/what-you-get" className="underline-offset-2 hover:underline">
            What you get
          </Link>
        </span>
      </div>
    </footer>
  );
}

function NavLink({ item, staff }: { item: NavItem; staff?: boolean }) {
  return (
    <Link
      href={item.href}
      aria-current={item.active ? "page" : undefined}
      className={cn(
        "inline-flex min-h-11 shrink-0 items-center whitespace-nowrap rounded-lg px-3 text-sm font-semibold text-muted hover:bg-sand hover:text-ink",
        item.active && "bg-sand text-ink",
        staff && "text-ochre",
      )}
    >
      {item.label}
    </Link>
  );
}

/** Public pages (sign-in, NDA, what you get): logo, band, centred content */
export function PublicShell({ children, wide = false }: { children: ReactNode; wide?: boolean }) {
  return (
    <div className="flex min-h-dvh flex-col">
      <Band />
      <header className="mx-auto flex w-full max-w-5xl items-center justify-between px-4 py-5 sm:px-6">
        <Link href="/" aria-label="Rhino Gate home">
          <Logo />
        </Link>
        <Link href="/sign-in" className="inline-flex min-h-11 items-center rounded-lg px-3 text-sm font-semibold hover:bg-paper">
          Sign in
        </Link>
      </header>
      <main className={cn("mx-auto w-full flex-1 px-4 pb-16 sm:px-6", wide ? "max-w-5xl" : "max-w-xl")}>{children}</main>
      <SiteFooter className="max-w-5xl" />
      <Band />
    </div>
  );
}
