import type { Page, Locator } from '@playwright/test'

// Lotes, inspeção e rastreabilidade (QualidadePage do frontend, rota /industrial/qualidade)
export class QualidadePage {
    // Inspeção do lote
    readonly espessura: Locator
    readonly btnConforme: Locator
    readonly btnRegistrarInspecao: Locator
    // Rastreabilidade
    readonly destinoClientes: Locator
    readonly naoExpedido: Locator
    readonly inspecaoAprovada: Locator

    constructor(private readonly page: Page) {
        this.espessura = page.getByLabel(/Espessura \(mm\)/)
        this.btnConforme = page.getByRole('button', { name: 'Conforme', exact: true })
        this.btnRegistrarInspecao = page.getByRole('button', { name: 'Registrar inspeção' })
        this.destinoClientes = page.getByText('Destino: clientes')
        this.naoExpedido = page.getByText('Ainda não expedido para nenhum cliente.')
        // "Aprovado" aparece no selo e no histórico da inspeção: basta um
        this.inspecaoAprovada = page.getByText(/Aprovado/).first()
    }

    /** A lista é paginada: sem buscar, o lote pode estar em outra página. */
    async buscar(codigoLote: string) {
        await this.page.getByLabel('Buscar lotes').fill(codigoLote)
    }

    lote(codigo: string): Locator {
        return this.page.getByRole('row').filter({ hasText: codigo })
    }

    async inspecionar(codigoLote: string) {
        await this.lote(codigoLote).getByRole('button', { name: 'Inspecionar' }).click()
    }

    async filtrarLiberados() {
        await this.page.getByRole('button', { name: 'Liberados' }).click()
    }

    async abrirRastreabilidade(codigoLote: string) {
        await this.page.getByRole('button', { name: codigoLote }).click()
    }

    aviso(texto: string): Locator {
        return this.page.getByText(texto)
    }
}
