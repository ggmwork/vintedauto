"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

import { ListingGenerationStatusBanner } from "@/components/app/listing-generation-status-banner";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

const navItems = [
  { href: "/", label: "Workbench" },
  { href: "/review", label: "Inventory" },
  { href: "/settings/ai", label: "Settings" },
];

export function AppTopNav() {
  const pathname = usePathname();

  return (
    <header className="border-b border-border bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/80">
      <div className="mx-auto flex w-full max-w-7xl items-center justify-between gap-4 px-6 py-4 lg:px-8">
        <div>
          <p className="font-heading text-base font-semibold text-foreground">
            Sales Studio
          </p>
        </div>

        <nav className="flex flex-wrap gap-2">
          {navItems.map((item) => {
            const active =
              item.href === "/"
                ? pathname === item.href
                : pathname === item.href || pathname.startsWith(`${item.href}/`);

            return (
              <Link
                key={item.href}
                href={item.href}
                className={cn(
                  buttonVariants({
                    variant: active ? "default" : "outline",
                    size: "sm",
                  })
                )}
              >
                {item.label}
              </Link>
            );
          })}
        </nav>
      </div>
      <ListingGenerationStatusBanner />
    </header>
  );
}
