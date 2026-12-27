import type { Page, Locator } from '@playwright/test'

// Janela "Operação" da máquina: status, horímetro, manutenções e histórico
export class MaquinaOperacaoModal {
    constructor(private readonly page: Page) {}

    async mudarStatus(novoStatus: string, motivo: string) {
        await this.page.getByLabel('Novo status').selectOption({ label: novoStatus })
        await this.page.getByLabel('Motivo').fill(motivo)
        await this.page.getByRole('button', { name: 'Aplicar' }).click()
    }

    mudancaNoHistorico(de: string, para: string): Locator {
        return this.page.getByText(`${de} → ${para}:`)
    }
}
