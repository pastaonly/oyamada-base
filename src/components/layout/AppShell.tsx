'use client';

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState, type ReactNode } from "react";
import { useAuth } from "@/components/auth/AuthProvider";
import { UserProfileBadge } from "@/components/profile/UserProfileBadge";
import { useUnreadActivityCount } from "@/hooks/useUnreadActivityCount";

export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const { user } = useAuth();
  const unreadCount = useUnreadActivityCount(user?.uid ?? null);
  const [contentKey, setContentKey] = useState(0);
  const navItems = [
    { href: "/", label: "ホーム" },
    { href: "/members", label: "メンバー" },
    { href: "/commons", label: "コモンズ" },
  ];

  return (
    <div className="min-h-screen bg-slate-50">
      <header className="border-b border-slate-200 bg-white/90 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3 sm:px-6 sm:py-4">
          <div className="flex items-center gap-3 sm:gap-6">
            <Link
              href="/"
              className="group inline-flex items-center justify-center"
              aria-label="おやまだいベース ホーム"
            >
              <span className="inline-flex h-12 w-12 items-center justify-center rounded-[14px] bg-gradient-to-br from-purple-500 via-fuchsia-500 to-rose-500 text-center text-[10px] font-semibold leading-[1.1] text-white shadow-sm ring-1 ring-white/40 transition group-hover:translate-y-[1px] group-hover:shadow-none sm:h-14 sm:w-14">
                {"おやま"}
                <br/>
                {"だい"}
                <br/>
                {"ベース"}
              </span>
            </Link>
            <nav className="flex items-center gap-1 text-sm text-slate-600 min-[360px]:whitespace-nowrap sm:gap-2">
              {navItems.map((item) => {
                const isActive =
                  item.href === "/"
                    ? pathname === "/"
                    : pathname?.startsWith(item.href);
                const badgeCount = item.href === "/commons" ? unreadCount : 0;
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    onClick={() => {
                      // 開いたままのページに新着が届いたときは、押すと読み込み直す
                      if (isActive && badgeCount > 0) {
                        setContentKey((current) => current + 1);
                      }
                    }}
                    className={`relative rounded-full px-2 py-1 transition sm:px-3 ${
                      isActive
                        ? "bg-blue-600 text-white shadow"
                        : "hover:bg-slate-100"
                    }`}
                  >
                    {item.label}
                    {badgeCount > 0 && (
                      <span className="absolute -top-1.5 left-full -ml-2 inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-rose-600 px-1 text-[11px] font-semibold leading-none text-white ring-2 ring-white">
                        <span className="sr-only">新着</span>
                        {badgeCount > 9 ? "9+" : badgeCount}
                        <span className="sr-only">件</span>
                      </span>
                    )}
                  </Link>
                );
              })}
            </nav>
          </div>
          <UserProfileBadge />
        </div>
      </header>
      <main key={contentKey} className="mx-auto max-w-6xl px-6 py-5 sm:py-10">{children}</main>
    </div>
  );
}
