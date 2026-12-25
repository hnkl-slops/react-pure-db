import Link from "next/link";
import type { ReactNode } from "react";

interface NavLinkProps {
  query: Record<string, string>;
  isCurrent: boolean;
  count: number;
  isUrgent?: boolean;
  children: ReactNode;
}

export function NavLink({ query, isCurrent, count, isUrgent = false, children }: NavLinkProps) {
  return (
    <Link
      href={`?${new URLSearchParams(query)}`}
      aria-current={isCurrent ? "page" : undefined}
      className="flex h-9 items-center gap-2.5 rounded-lg px-2.5 font-medium transition-colors hover:bg-line/70 aria-[current]:bg-accent/12 aria-[current]:font-bold aria-[current]:text-accent [&>svg]:size-[18px]"
    >
      {children}
      {count > 0 && (
        <span className={`ml-auto text-sm font-medium tabular-nums ${isUrgent ? "text-high" : "text-quiet"}`}>{count}</span>
      )}
    </Link>
  );
}
