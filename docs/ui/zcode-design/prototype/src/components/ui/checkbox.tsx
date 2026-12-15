import { Checkbox as CheckboxPrimitive } from "@base-ui/react/checkbox";
import { Check } from "lucide-react";
import { cn } from "../../lib/utils";

function Checkbox({
  checked,
  onCheckedChange,
  ariaLabel,
  className,
  disabled,
}: {
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  ariaLabel: string;
  className?: string;
  disabled?: boolean;
}) {
  return (
    <CheckboxPrimitive.Root
      disabled={disabled}
      checked={checked}
      onCheckedChange={(next) => onCheckedChange(Boolean(next))}
      aria-label={ariaLabel}
      className={cn(
        "flex size-4 shrink-0 items-center justify-center rounded border border-input bg-card transition-colors outline-none data-[checked]:border-primary data-[checked]:bg-primary focus-visible:ring-2 focus-visible:ring-ring/50",
        className,
  disabled,
      )}
    >
      <CheckboxPrimitive.Indicator className="text-primary-foreground">
        <Check className="size-3" />
      </CheckboxPrimitive.Indicator>
    </CheckboxPrimitive.Root>
  );
}

export { Checkbox };
