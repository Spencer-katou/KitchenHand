"use client";

import { useState } from "react";
import type { IngredientOption } from "@/local/queries";
import { UsageDialog } from "./UsageDialog";

/** 開啟「記錄使用」視窗的按鈕（首頁、庫存頁、食材詳細頁共用） */
export function RecordUsageButton({
  options,
  presetIngredientId,
  className = "btn-secondary",
  children = "記錄使用",
}: {
  options: IngredientOption[];
  presetIngredientId?: number;
  className?: string;
  children?: React.ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const preset = options.find((o) => o.id === presetIngredientId);
  return (
    <>
      <button className={className} onClick={() => setOpen(true)}>{children}</button>
      {open && (
        <UsageDialog
          options={options}
          initialRows={preset?.trackingMode === "quantity" ? [{ ingredientId: preset.id, quantity: null, unitConversionId: null, include: true }] : undefined}
          markOutRows={preset?.trackingMode === "presence" ? [{ ingredientId: preset.id, name: preset.name, checked: true }] : undefined}
          onClose={() => setOpen(false)}
        />
      )}
    </>
  );
}
