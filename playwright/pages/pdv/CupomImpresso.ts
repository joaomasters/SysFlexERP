import type { Page, Locator } from '@playwright/test'

type JanelaComCupom = Window & { __cupom?: string }

// Cupom não fiscal: captura o HTML que iria para a impressora e o abre numa página à parte
export class CupomImpresso {
    constructor(private readonly page: Page) {}

    /** Chame antes de abrir a tela: troca o window.print do iframe do cupom. */
    async interceptarImpressao() {
        await this.page.addInitScript(() => {
            window.print = () => {
                (window.parent as JanelaComCupom).__cupom = document.documentElement.outerHTML
            }
        })
    }

    /** Recibo impresso, já desenhado para medir e fotografar. */
    async abrirRecibo(): Promise<Locator> {
        await this.page.waitForFunction(() => Boolean((window as JanelaComCupom).__cupom))
        const html = await this.page.evaluate(() => (window as JanelaComCupom).__cupom)
        const folha = await this.page.context().newPage()
        await folha.setContent(`<!doctype html>${html}`)
        // HTML gerado só para impressão, sem papéis: a classe é o único gancho
        return folha.locator('.recibo')
    }

    /** Quanto o conteúdo passa da largura da bobina, em pixels (0 = coube). */
    excedenteDaBobina(recibo: Locator): Promise<number> {
        return recibo.evaluate(el => el.scrollWidth - el.clientWidth)
    }
}
