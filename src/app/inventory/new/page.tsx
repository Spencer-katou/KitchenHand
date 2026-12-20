"use client";

import { PageHeader } from "@/components/ui";
import { today } from "@/lib/dates";
import { listIngredientCategories } from "@/local/queries";
import { useStore } from "@/local/useStore";
import { IngredientForm } from "../IngredientForm";

export default function NewIngredientPage() {
  const categories = listIngredientCategories(useStore()!);
  return (
    <>
      <PageHeader title="新增食材" back="/inventory" />
      <IngredientForm categories={categories} today={today()} />
    </>
  );
}
