"use client";

import { useSearchParams } from "next/navigation";
import { NotFoundBox, PageHeader } from "@/components/ui";
import { today } from "@/lib/dates";
import { getIngredientDetail, listIngredientCategories } from "@/local/queries";
import { ingredientHref } from "@/local/routes";
import { useStore } from "@/local/useStore";
import { IngredientForm } from "../IngredientForm";

export default function EditIngredientPage() {
  const id = Number(useSearchParams().get("id"));
  const s = useStore()!;
  const d = getIngredientDetail(s, id);
  if (!d) return <NotFoundBox back="/inventory" what="這項食材" />;
  const i = d.ingredient;
  return (
    <>
      <PageHeader title={`編輯：${i.name}`} back={ingredientHref(id)} />
      <IngredientForm
        key={id}
        today={today()}
        categories={listIngredientCategories(s)}
        initial={{
          id: i.id,
          name: i.name,
          categoryId: i.categoryId,
          trackingMode: i.trackingMode,
          baseUnit: i.baseUnit,
          minStock: i.minStock,
          notifyWhenOut: i.notifyWhenOut,
          note: i.note,
          hasBatches: d.batches.length > 0,
        }}
      />
    </>
  );
}
