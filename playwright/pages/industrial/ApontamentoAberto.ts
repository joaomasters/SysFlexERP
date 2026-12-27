import type { Page, Locator } from '@playwright/test'
import { janela } from '../../components/janela'
import { ConsumoMaterialModal } from './ConsumoMaterialModal'
import { MedicaoModal } from './MedicaoModal'

// Quadro "Seu apontamento" do chão de fábrica, com as janelas abertas a partir dele
export class ApontamentoAberto {
    readonly titulo: Locator
    readonly btnPausar: Locator
    readonly btnRetomar: Locator
    readonly medicao: MedicaoModal
    readonly consumo: ConsumoMaterialModal
    // Janela Finalizar
    readonly quantidadeBoa: Locator
    readonly concluirOperacao: Locator
    readonly avisoEntradaEstoque: Locator

    constructor(private readonly page: Page) {
        this.titulo = page.getByText('Seu apontamento', { exact: true })
        this.btnPausar = page.getByRole('button', { name: 'Pausar' })
        this.btnRetomar = page.getByRole('button', { name: 'Retomar' })
        this.medicao = new MedicaoModal(page)
        this.consumo = new ConsumoMaterialModal(page)
        this.quantidadeBoa = page.getByLabel(/Quantidade boa/)
        this.concluirOperacao = page.getByText('Concluir esta operação')
        this.avisoEntradaEstoque = page.getByText(/entra no estoque como produto acabado/)
    }

    async pausar(motivo: string) {
        await this.btnPausar.click()
        await this.page.getByRole('button', { name: motivo }).click()
        await this.page.getByRole('button', { name: 'Confirmar parada' }).click()
    }

    async abrirMedicao() {
        await this.page.getByRole('button', { name: 'Medição' }).click()
    }

    async abrirConsumo() {
        await this.page.getByRole('button', { name: 'Material' }).click()
    }

    async abrirFinalizacao() {
        await this.page.getByRole('button', { name: 'Finalizar' }).click()
    }

    async confirmarFinalizacao() {
        await janela(this.page, /^Finalizar /).getByRole('button', { name: 'Finalizar' }).click()
    }
}
