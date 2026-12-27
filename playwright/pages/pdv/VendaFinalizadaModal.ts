import type { Page, Locator } from '@playwright/test'

// Pergunta de impressão exibida ao finalizar a venda (dentro da PDVPage do frontend)
export class VendaFinalizadaModal {
    readonly perguntaImpressao: Locator
    readonly perguntaDanfe: Locator
    readonly btnImprimir: Locator

    constructor(private readonly page: Page) {
        this.perguntaImpressao = page.getByText('Imprimir o comprovante para o cliente?')
        this.perguntaDanfe = page.getByText(/NFC-e nº \d+ autorizada\. Imprimir o DANFE\?/)
        this.btnImprimir = page.getByRole('button', { name: /^Imprimir/ })
    }

    titulo(vendaId: number): Locator {
        return this.page.getByText(`Venda #${vendaId} finalizada`)
    }
}
