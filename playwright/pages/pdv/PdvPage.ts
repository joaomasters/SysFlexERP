import type { Page, Locator } from '@playwright/test'
import { AutorizacaoAdminModal } from './AutorizacaoAdminModal'
import { DescontoItemModal } from './DescontoItemModal'
import { CpfNaNotaModal } from './CpfNaNotaModal'
import { EmissaoNfceModal } from './EmissaoNfceModal'
import { PagamentoModal } from './PagamentoModal'
import { QuantidadeItemModal } from './QuantidadeItemModal'
import { VendaFinalizadaModal } from './VendaFinalizadaModal'

// Console de vendas (PDVPage do frontend, rota /pdv)
export class PdvPage {
    readonly busca: Locator
    readonly itens: Locator
    readonly itemSelecionado: Locator
    readonly total: Locator
    readonly btnNovaComanda: Locator
    /** Na janela da nova comanda. */
    readonly nomeCliente: Locator
    readonly btnFinalizar: Locator
    readonly btnCancelarVenda: Locator
    readonly btnDescontoItem: Locator
    readonly pagamento: PagamentoModal
    readonly desconto: DescontoItemModal
    readonly quantidade: QuantidadeItemModal
    readonly excluirItem: AutorizacaoAdminModal
    readonly cancelarVenda: AutorizacaoAdminModal
    readonly vendaFinalizada: VendaFinalizadaModal
    readonly cpfNaNota: CpfNaNotaModal
    readonly emissaoNfce: EmissaoNfceModal

    constructor(private readonly page: Page) {
        this.busca = page.getByPlaceholder(/Buscar produto por nome ou código/)
        // A linha do cabeçalho também tem papel "row", mas não tem células de dados
        this.itens = page.getByRole('row').filter({ has: page.getByRole('cell') })
        this.itemSelecionado = page.getByRole('row', { selected: true })
        // Rótulo e valor são parágrafos soltos no mesmo quadro: sobe do rótulo para o quadro
        this.total = page.getByText('Total a Pagar').locator('..')
        this.btnNovaComanda = page.getByRole('button', { name: /Nova Comanda/ })
        this.nomeCliente = page.getByPlaceholder('Nome do cliente...')
        this.btnFinalizar = page.getByRole('button', { name: /FINALIZAR/ })
        // Na barra de atalhos: a janela de cancelamento tem um botão com o mesmo texto
        this.btnCancelarVenda = page.getByRole('navigation', { name: 'Atalhos do caixa' })
            .getByRole('button', { name: /Cancelar venda/ })
        this.btnDescontoItem = page.getByRole('button', { name: 'Desconto no item' })
        this.pagamento = new PagamentoModal(page)
        this.desconto = new DescontoItemModal(page)
        this.quantidade = new QuantidadeItemModal(page)
        this.excluirItem = new AutorizacaoAdminModal(page, 'Excluir item?')
        this.cancelarVenda = new AutorizacaoAdminModal(page, 'Cancelar esta venda?')
        this.vendaFinalizada = new VendaFinalizadaModal(page)
        this.cpfNaNota = new CpfNaNotaModal(page)
        this.emissaoNfce = new EmissaoNfceModal(page)
    }

    async abrir() {
        await this.page.goto('/pdv')
    }

    comanda(vendaId: number): Locator {
        return this.page.getByRole('button', { name: new RegExp(`Comanda #${vendaId}\\b`) })
    }

    async abrirComanda(vendaId: number) {
        await this.abrir()
        await this.comanda(vendaId).click()
    }

    item(nomeProduto: string): Locator {
        return this.page.getByRole('row').filter({ hasText: nomeProduto })
    }

    // Clica no nome: os botões da linha abririam as janelas do item
    async selecionarItem(nomeProduto: string) {
        await this.item(nomeProduto).getByRole('cell', { name: nomeProduto }).click()
    }

    async biparCodigo(codigo: string) {
        await this.busca.fill(codigo)
        await this.busca.press('Enter')
    }

    aviso(mensagem: string | RegExp): Locator {
        return this.page.getByText(mensagem)
    }
}
