import type * as React from "react";
import { AlertCircle, CheckCircle2, CircleDashed, RefreshCw } from "lucide-react";
import { cn } from "../../lib/utils";

function Separator({ className }: { className?: string }) {
  return <div role="separator" className={cn("h-px w-full bg-border", className)} />;
}

function Skeleton({ className }: { className?: string }) {
  return <div className={cn("animate-pulse rounded-lg bg-muted", className)} />;
}

/** Textual status line with a state icon; every state also exists as text. */
function StateLine({
  tone,
  children,
  pending,
}: {
  tone: "muted" | "success" | "warning" | "destructive" | "info";
  children: React.ReactNode;
  pending?: boolean;
}) {
  const icon =
    tone === "success" ? (
      <CheckCircle2 className="size-3.5 text-success" />
    ) : tone === "destructive" ? (
      <AlertCircle className="size-3.5 text-destructive" />
    ) : tone === "warning" ? (
      <AlertCircle className="size-3.5 text-warning" />
    ) : pending ? (
      <CircleDashed className="studio-spinner size-3.5 text-pending" />
    ) : null;
  return (
    <p
      role="status"
      className={cn(
        "flex items-start gap-1.5 text-xs",
        tone === "success" && "text-success",
        tone === "destructive" && "text-destructive",
        tone === "warning" && "text-warning",
        tone === "info" && "text-foreground",
        tone === "muted" && "text-muted-foreground",
      )}
    >
      {icon}
      <span className="leading-4">{children}</span>
    </p>
  );
}

function Spinner({ className }: { className?: string }) {
  return <RefreshCw className={cn("studio-spinner size-3.5", className)} />;
}

export { Separator, Skeleton, StateLine, Spinner };
