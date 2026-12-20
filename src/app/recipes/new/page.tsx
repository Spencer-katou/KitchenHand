"use client";

import { PageHeader } from "@/components/ui";
import { listIngredientCategories, listIngredientOptions, listRecipeCategories, listTags } from "@/local/queries";
import { useStore } from "@/local/useStore";
import { RecipeForm } from "../RecipeForm";

export default function NewRecipePage() {
  const s = useStore()!;
  const options = listIngredientOptions(s);
  const rc = listRecipeCategories(s);
  const ic = listIngredientCategories(s);
  return (
    <>
      <PageHeader title="新增食譜" back="/recipes" />
      <RecipeForm ingredientOptions={options} recipeCategories={rc} ingredientCategories={ic} tagSuggestions={listTags(s).map((t) => t.name)} />
    </>
  );
}
