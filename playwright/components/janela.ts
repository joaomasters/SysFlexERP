import type { Page, Locator } from '@playwright/test'

/**
 * Janela do sistema (Modal do frontend) pelo título. Ela não tem role="dialog": sobe do título para o
 * cabeçalho e dele para o quadro. Serve para achar um botão que também existe na tela de trás.
 */
export const janela = (page: Page, titulo: string | RegExp): Locator =>
    page.getByRole('heading', { name: titulo }).locator('../..')
