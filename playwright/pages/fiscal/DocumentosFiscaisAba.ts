import type { Download, Page, Locator } from '@playwright/test'

// Aba "Documentos emitidos" da Emissão de Notas, com a numeração a inutilizar
export class DocumentosFiscaisAba {
    readonly mes: Locator
    readonly nenhumaNota: Locator
    readonly btnBaixarXmlsDoMes: Locator
    readonly avisoResultadoDesconhecido: Locator

    constructor(private readonly page: Page) {
        this.mes = page.getByLabel('Mês')
        this.nenhumaNota = page.getByText('Nenhuma nota neste mês.')
        this.btnBaixarXmlsDoMes = page.getByRole('button', { name: /Baixar XMLs do mês/ })
        this.avisoResultadoDesconhecido = page.getByText(/nota\(s\) com resultado desconhecido/)
    }

    nota(numero: number): Locator {
        return this.page.getByRole('row').filter({ hasText: `/ ${numero}` })
    }

    async consultarSituacao(numero: number) {
        await this.nota(numero).getByRole('button', { name: 'Consultar situação' }).click()
    }

    async baixarXml(serie: number, numero: number): Promise<Download> {
        const download = this.page.waitForEvent('download')
        await this.page.getByRole('button', { name: `Baixar XML da nota ${serie}/${numero}` }).click()
        return download
    }

    /** Faixa de números pulados, sem nota emitida. */
    lacuna(de: number, ate: number): Locator {
        return this.page.getByRole('row').filter({ hasText: `${de} a ${ate}` })
    }

    async inutilizar(de: number, ate: number, justificativa: string) {
        await this.lacuna(de, ate).getByRole('button', { name: 'Inutilizar' }).click()
        await this.page.getByLabel('Justificativa').fill(justificativa)
        await this.page.getByRole('button', { name: 'Pedir inutilização' }).click()
    }
}
