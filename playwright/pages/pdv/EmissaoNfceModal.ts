import type { Page, Locator } from '@playwright/test'

// Janela "Emissão da NFC-e": aparece quando a nota não sai na hora
export class EmissaoNfceModal {
    readonly semResposta: Locator
    readonly btnConsultar: Locator
    readonly btnTentarNovamente: Locator
    readonly btnConcluirSemNfce: Locator

    constructor(page: Page) {
        const janela = page.getByRole('dialog', { name: 'Emissão da NFC-e' })
        this.semResposta = janela.getByText('Sem resposta da SEFAZ')
        this.btnConsultar = janela.getByRole('button', { name: /Consultar na SEFAZ/ })
        this.btnTentarNovamente = janela.getByRole('button', { name: /Tentar novamente/ })
        this.btnConcluirSemNfce = janela.getByRole('button', { name: /Concluir sem NFC-e/ })
    }
}
