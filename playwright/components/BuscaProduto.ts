import type { Page } from '@playwright/test'

/** Campo de busca de produto (BuscaProduto do frontend): digita e escolhe na lista. */
export async function escolherProduto(page: Page, campo: string, nome: string) {
    await page.getByPlaceholder(campo).fill(nome)
    await page.getByRole('option').filter({ hasText: nome }).click()
}
