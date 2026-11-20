import Link from "next/link";
import { IconCode } from "@/components/icons";
import { ThemeToggle } from "@/components/theme-toggle";

interface Props {
  username?: string | null;
}

export function SiteHeader({ username }: Props) {
  return (
    <header className="mx-auto flex h-16 w-full max-w-6xl items-center justify-between px-5">
      <Link href="/" className="flex items-center gap-2.5">
        <span className="grid size-8 place-items-center rounded-xl bg-accent-strong text-white shadow-lg shadow-[color-mix(in_srgb,var(--accent-strong)_35%,transparent)]">
          <IconCode width={17} height={17} strokeWidth={2.4} />
        </span>
        <span className="text-[15px] font-semibold tracking-tight">CodeShare</span>
      </Link>

      <nav className="flex items-center gap-1.5">
        {username ? (
          <span className="hidden max-w-[180px] truncate text-sm text-muted sm:block">
            @{username}
          </span>
        ) : null}
        <Link href={username ? "/dashboard" : "/login"} className="btn btn-ghost">
          {username ? "Dashboard" : "Sign in"}
        </Link>
        <ThemeToggle />
      </nav>
    </header>
  );
}
