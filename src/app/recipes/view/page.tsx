"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { NotFoundBox, PageHeader } from "@/components/ui";
import { getRecipeDetail, listIngredientOptions } from "@/local/queries";
import { recipeEditHref } from "@/local/routes";
import { useStore } from "@/local/useStore";
import { RecipeView } from "./RecipeView";

export default function RecipeDetailPage() {
  const id = Number(useSearchParams().get("id"));
  const s = useStore()!;
  const data = getRecipeDetail(s, id);
  if (!data) return <NotFoundBox back="/recipes" what="這道食譜" />;
  return (
    <>
      <PageHeader title={data.recipe.name} back="/recipes" action={<Link href={recipeEditHref(id)} className="btn-secondary btn-sm">編輯</Link>} />
      <RecipeView key={id} data={data} options={listIngredientOptions(s)} />
    </>
  );
}
