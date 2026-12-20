/** 靜態網站沒辦法為每筆資料產生獨立網址，所以用 ?id= 帶參數 */
export const recipeHref = (id: number) => `/recipes/view?id=${id}`;
export const recipeEditHref = (id: number) => `/recipes/edit?id=${id}`;
export const ingredientHref = (id: number) => `/inventory/view?id=${id}`;
export const ingredientEditHref = (id: number) => `/inventory/edit?id=${id}`;
