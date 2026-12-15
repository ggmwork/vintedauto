import type * as React from "react";
import { Menu as MenuPrimitive } from "@base-ui/react/menu";
import { cn } from "../../lib/utils";

/** Small actions menu (card kebab). */
function ActionsMenu({
  label,
  trigger,
  items,
}: {
  label: string;
  trigger: React.ReactElement;
  items: { label: string; onSelect: () => void; icon?: React.ReactNode; disabled?: boolean }[];
}) {
  return (
    <MenuPrimitive.Root>
      <MenuPrimitive.Trigger render={trigger} aria-label={label} />
      <MenuPrimitive.Portal>
        <MenuPrimitive.Positioner className="z-[80]" sideOffset={4} align="end">
          <MenuPrimitive.Popup className="panel-pop z-50 min-w-44">
            {items.map((item) => (
              <MenuPrimitive.Item
                key={item.label}
                disabled={item.disabled}
                className={cn(
                  "flex cursor-default list-none items-center gap-2 rounded-md px-2.5 py-1.5 text-sm outline-none data-[highlighted]:bg-muted data-[disabled]:opacity-40",
                )}
                onClick={item.onSelect}
              >
                {item.icon}
                {item.label}
              </MenuPrimitive.Item>
            ))}
          </MenuPrimitive.Popup>
        </MenuPrimitive.Positioner>
      </MenuPrimitive.Portal>
    </MenuPrimitive.Root>
  );
}

export { ActionsMenu };
