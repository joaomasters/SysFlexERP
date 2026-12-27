import type { Page, Locator } from '@playwright/test'

// Janela "Planilha fiscal" da tela de Produtos, só do SUPER_ADMIN
export class PlanilhaFiscalModal {
    readonly arquivo: Locator

    constructor(private readonly page: Page) {
        this.arquivo = page.getByTestId('planilha-fiscal-arquivo')
    }

    async enviarCsv(linhas: string[]) {
        // O marcador BOM no começo é o que o Excel grava em CSV com acento
        const conteudo = '\uFEFF' + linhas.join('\r\n')
        await this.arquivo.setInputFiles({ name: 'fiscal.csv', mimeType: 'text/csv', buffer: Buffer.from(conteudo, 'utf-8') })
    }

    aviso(texto: string): Locator {
        return this.page.getByText(texto)
    }

    async aplicar(alteracoes: number) {
        await this.page.getByRole('button', { name: `Aplicar ${alteracoes} alteração(ões)` }).click()
    }
}
