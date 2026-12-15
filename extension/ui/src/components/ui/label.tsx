import type * as React from "react";
import { Field } from "@base-ui/react/field";
import { cn } from "../../lib/utils";

/** Compact labelled control wrapper used by all forms. */
function Field2({
  label,
  hint,
  error,
  className,
  children,
  id,
}: {
  label: string;
  hint?: string;
  error?: string | null;
  className?: string;
  children: React.ReactNode;
  id?: string;
}) {
  return (
    <Field.Root className={cn("flex flex-col gap-1", className)} id={id}>
      <Field.Label className="text-[13px] font-medium text-foreground">{label}</Field.Label>
      {children}
      {hint && !error ? <Field.Description className="text-xs text-muted-foreground">{hint}</Field.Description> : null}
      {error ? <Field.Error className="text-xs text-destructive" /> : null}
    </Field.Root>
  );
}

export { Field2 as Field };
