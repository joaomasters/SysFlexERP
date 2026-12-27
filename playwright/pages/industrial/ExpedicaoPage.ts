import type { Page, Locator } from '@playwright/test'
import { escolherProduto } from '../../components/BuscaProduto'

// Pedidos, reserva de lotes, conferência e carregamento (ExpedicaoPage do frontend, rota /industrial/expedicao)
export class ExpedicaoPage {
    readonly btnReservarAutomatico: Locator
    readonly codigoConferencia: Locator
    readonly btnConferir: Locator
    readonly btnConcluirConferencia: Locator
    readonly btnGerarNf: Locator
    readonly carregadaEm: Locator

    constructor(private readonly page: Page) {
        this.btnReservarAutomatico = page.getByRole('button', { name: /Reservar automático/ })
        this.codigoConferencia = page.getByLabel(/Conferência: leia o QR/)
        this.btnConferir = page.getByRole('button', { name: 'Conferir' })
        this.btnConcluirConferencia = page.getByRole('button', { name: 'Concluir conferência' })
        this.btnGerarNf = page.getByRole('button', { name: 'Gerar NF de saída' })
        this.carregadaEm = page.getByText(/Carregada em/)
    }

    async abrir() {
        await this.page.goto('/industrial/expedicao')
    }

    async criar(dados: { cliente: string; produto: string; quantidade: string }) {
        await this.page.getByRole('button', { name: 'Nova expedição' }).click()
        await this.page.getByLabel('Cliente *').selectOption({ label: dados.cliente })
        await escolherProduto(this.page, 'Produto 1...', dados.produto)
        await this.page.getByLabel('Quantidade do item 1').fill(dados.quantidade)
        await this.page.getByRole('button', { name: 'Salvar' }).click()
    }

    loteReservado(codigo: string): Locator {
        return this.page.getByRole('cell', { name: codigo })
    }

    /** Aceita a confirmação do navegador. */
    async carregar() {
        this.page.once('dialog', d => d.accept())
        await this.page.getByRole('button', { name: 'Carregar' }).click()
    }

    aviso(texto: string | RegExp): Locator {
        return this.page.getByText(texto)
    }
}
