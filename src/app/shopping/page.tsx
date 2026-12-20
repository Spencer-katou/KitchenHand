"use client";

import { PageHeader } from "@/components/ui";
import { today } from "@/lib/dates";
import { useSearchParams } from "next/navigation";
import { getShoppingList, listIngredientCategories, listIngredientOptions } from "@/local/queries";
import { useStore } from "@/local/useStore";
import { ShoppingClient } from "./ShoppingClient";

export default function ShoppingPage() {
  const sp = { add: useSearchParams().get("add") ?? undefined };
  const s = useStore()!;
  const items = getShoppingList(s);
  const options = listIngredientOptions(s);
  const categories = listIngredientCategories(s);
  return (
    <>
      <PageHeader title="購物清單" />
      <ShoppingClient items={items} options={options} categories={categories} today={today()} autoOpenAdd={sp.add === "1"} />
    </>
  );
}
