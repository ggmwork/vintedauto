import { Select as SelectPrimitive } from "@base-ui/react/select";
import { Check, ChevronDown } from "lucide-react";
import { cn } from "../../lib/utils";

export type SelectItem = { label: string; value: string };

/** Compact controlled select over Base UI Select. */
function Select({
  items,
  value,
  onValueChange,
  id,
  className,
  disabled,
  ariaLabel,
}: {
  items: SelectItem[];
  value: string;
  onValueChange: (value: string) => void;
  id?: string;
  className?: string;
  disabled?: boolean;
  ariaLabel?: string;
}) {
  const current = items.find((item) => item.value === value);
  return (
    <SelectPrimitive.Root
      items={items}
      value={value}
      onValueChange={(next) => onValueChange(String(next ?? ""))}
      disabled={disabled}
    >
      <SelectPrimitive.Trigger
        id={id}
        aria-label={ariaLabel ?? current?.label}
        className={cn(
          "flex h-8 w-full min-w-0 items-center justify-between gap-1 rounded-lg border border-input bg-card px-2.5 text-sm transition-colors outline-none hover:border-muted-foreground data-[popup-open]:border-ring data-[popup-open]:ring-2 data-[popup-open]:ring-ring/30 disabled:cursor-not-allowed disabled:opacity-50",
          className,
        )}
      >
        <SelectPrimitive.Value className="truncate">{current ? current.label : "—"}</SelectPrimitive.Value>
        <SelectPrimitive.Icon className="text-muted-foreground">
          <ChevronDown className="size-4" />
        </SelectPrimitive.Icon>
      </SelectPrimitive.Trigger>
      <SelectPrimitive.Portal>
        <SelectPrimitive.Positioner sideOffset={4} className="z-[80] w-[var(--anchor-width)] max-w-[var(--anchor-width)]">
          <SelectPrimitive.Popup className="panel-pop z-50 max-h-72 overflow-auto scroll-thin">
            <SelectPrimitive.List>
              {items.map((item) => (
                <SelectPrimitive.Item
                  key={item.value}
                  value={item.value}
                  className="flex cursor-default items-center justify-between gap-2 rounded-md px-2.5 py-1.5 text-sm outline-none data-[highlighted]:bg-muted data-[disabled]:opacity-40"
                >
                  <SelectPrimitive.ItemText>{item.label}</SelectPrimitive.ItemText>
                  <SelectPrimitive.ItemIndicator className="text-primary">
                    <Check className="size-3.5" />
                  </SelectPrimitive.ItemIndicator>
                </SelectPrimitive.Item>
              ))}
            </SelectPrimitive.List>
          </SelectPrimitive.Popup>
        </SelectPrimitive.Positioner>
      </SelectPrimitive.Portal>
    </SelectPrimitive.Root>
  );
}

export { Select };
