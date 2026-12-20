"use client";

import { useSearchParams } from "next/navigation";
import { NotFoundBox, PageHeader } from "@/components/ui";
import { getRecipeForEdit, listIngredientCategories, listIngredientOptions, listRecipeCategories, listTags } from "@/local/queries";
import { recipeHref } from "@/local/routes";
import { useStore } from "@/local/useStore";
import { RecipeForm } from "../RecipeForm";

export default function EditRecipePage() {
  const id = Number(useSearchParams().get("id"));
  const s = useStore()!;
  const data = getRecipeForEdit(s, id);
  if (!data) return <NotFoundBox back="/recipes" what="這道食譜" />;
  return (
    <>
      <PageHeader title="編輯食譜" back={recipeHref(id)} />
      <RecipeForm
        key={id}
        initial={{
          id: data.recipe.id,
          name: data.recipe.name,
          servings: data.recipe.servings,
          categoryId: data.recipe.categoryId,
          note: data.recipe.note,
          imageUrl: data.recipe.imageUrl,
          tags: data.tags,
          ingredients: data.ingredients.map((i) => ({
            ingredientId: i.ingredientId,
            quantity: i.quantity,
            unitConversionId: i.unitConversionId,
            displayText: i.displayText ?? "",
            prepNote: i.prepNote ?? "",
          })),
          steps: data.steps.map((st) => ({
            content: st.content,
            imageUrl: st.imageUrl,
            timers: st.timers.map((t) => ({ label: t.label, temperature: t.temperature, durationSeconds: t.durationSeconds })),
          })),
        }}
        ingredientOptions={listIngredientOptions(s)}
        recipeCategories={listRecipeCategories(s)}
        ingredientCategories={listIngredientCategories(s)}
        tagSuggestions={listTags(s).map((t) => t.name)}
      />
    </>
  );
}
