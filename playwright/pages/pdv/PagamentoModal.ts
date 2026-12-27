import type { Page, Locator } from '@playwright/test'

export type FormaPagamento = 'Dinheiro' | 'Débito' | 'Crédito' | 'PIX' | 'Cheque' | 'Fiado' | 'Voucher'

/** Atalho de cada cartão dentro da janela de pagamento. */
const TECLA_CARTAO = { Débito: 'F2', Crédito: 'F3', Voucher: 'F9' } as const

// Janela "Pagamento" (ModalPagamento e PainelCartao do frontend)
export class PagamentoModal {
    readonly titulo: Locator
    readonly valor: Locator
    readonly nsu: Locator
    readonly trocoParaCliente: Locator
    readonly btnLancar: Locator
    readonly btnVendaManual: Locator
    readonly btnRegistrarVendaManual: Locator
    readonly btnEnviarMaquininha: Locator
    readonly btnCobrarCartao: Locator
    readonly btnFinalizarNaoFiscal: Locator
    readonly btnFinalizarNfce: Locator
    readonly parcelas: Locator
    // Cobrança na maquininha
    readonly mensagemDoPinpad: Locator
    readonly naoAprovado: Locator
    readonly btnTentarNovamente: Locator
    readonly btnCancelarNoPinpad: Locator
    readonly btnImprimirComprovante: Locator

    constructor(private readonly page: Page) {
        this.titulo = page.getByRole('heading', { name: 'Pagamento', exact: true })
        this.valor = page.getByPlaceholder('0,00')
        this.nsu = page.getByPlaceholder('NSU / DOC')
        // Quadro com o rótulo e o valor do troco
        this.trocoParaCliente = page.getByText('Troco para o cliente').locator('..')
        this.btnLancar = page.getByRole('button', { name: 'Lançar pagamento' })
        this.btnVendaManual = page.getByRole('button', { name: /Venda manual/ })
        this.btnRegistrarVendaManual = page.getByRole('button', { name: /Registrar venda manual/ })
        this.btnEnviarMaquininha = page.getByRole('button', { name: /Enviar para maquininha/ })
        // O mesmo botão muda de texto conforme haja maquininha ou venda manual
        this.btnCobrarCartao = page.getByRole('button', { name: /maquininha|Registrar venda manual/ })
        this.btnFinalizarNaoFiscal = page.getByRole('button', { name: 'Finalizar venda não fiscal' })
        this.btnFinalizarNfce = page.getByRole('button', { name: 'Finalizar venda com NFC-e' })
        this.parcelas = page.getByRole('combobox').filter({ has: page.getByRole('option', { name: '1x', exact: true }) })
        this.mensagemDoPinpad = page.getByTestId('interacao-tef')
        this.naoAprovado = page.getByText('Não aprovado')
        this.btnTentarNovamente = page.getByRole('button', { name: /Tentar novamente/ })
        this.btnCancelarNoPinpad = page.getByRole('button', { name: 'Cancelar operação no pinpad' })
        this.btnImprimirComprovante = page.getByRole('button', { name: 'Imprimir comprovante' })
    }

    forma(nome: FormaPagamento): Locator {
        return this.page.getByRole('button', { name: new RegExp(`^${nome} \\[F\\d\\]$`) })
    }

    // O botão escolhido só muda de aparência (não tem aria-pressed): a classe é o único sinal na tela
    formaEscolhida(nome: FormaPagamento): Locator {
        return this.forma(nome).and(this.page.locator('.scale-105'))
    }

    /** Pagamento já lançado na lista, pelo código da forma (ex.: VOUCHER). */
    lancado(codigo: 'DINHEIRO' | 'DEBITO' | 'CREDITO' | 'VOUCHER'): Locator {
        return this.page.getByText(codigo, { exact: true })
    }

    comNsu(nsu: string): Locator {
        return this.page.getByText(new RegExp(`NSU ${nsu}`))
    }

    registradoManualmente(valor: string, nsu: string): Locator {
        return this.page.getByText(new RegExp(`R\\$\\s${valor} registrado manualmente · NSU ${nsu}`))
    }

    // "falta" e o valor ficam em elementos separados: localiza o parágrafo inteiro
    falta(valor: string): Locator {
        return this.page.getByRole('paragraph').filter({ hasText: new RegExp(`falta\\s*R\\$\\s${valor}`) })
    }

    cartaoSemTroco(maximo: string): Locator {
        return this.page.getByText(new RegExp(`Cartão não dá troco: o máximo é R\\$\\s${maximo}`))
    }

    trocoADevolver(valor: string): Locator {
        return this.page.getByText(`Troco a devolver: R$ ${valor}`)
    }

    /** Ex.: "R$ 15,00 aprovado em 2x · MASTERCARD". */
    cartaoAprovado(valor: string, detalhe: string): Locator {
        return this.page.getByText(new RegExp(`R\\$\\s*${valor} aprovado.* · ${detalhe}`))
    }

    aviso(texto: string | RegExp): Locator {
        return this.page.getByText(texto)
    }

    /** Manda a cobrança para a maquininha escolhida e devolve o número da transação criada. */
    async enviarParaMaquininha(): Promise<number> {
        const criada = this.page.waitForResponse(r =>
            r.url().endsWith('/api/pagamento/transacoes') && r.request().method() === 'POST')
        await this.btnEnviarMaquininha.click()
        return (await (await criada).json()).id
    }

    // Nome exato: a comanda aberta com o mesmo total também é um botão com o valor
    async escolherNota(valor: string) {
        await this.page.getByRole('button', { name: `R$ ${valor}`, exact: true }).click()
    }

    async escolherMaquininha(nome: string, provedor: string) {
        await this.page.getByRole('combobox').filter({ hasText: nome }).selectOption({ label: `${nome} · ${provedor}` })
    }

    /** Confirma a venda manual só pelo teclado: F8 abre o NSU e F8 aprova. */
    async confirmarComNsu(nsu: string) {
        await this.page.keyboard.press('F8')
        await this.nsu.fill(nsu)
        await this.page.keyboard.press('F8')
    }

    /**
     * Lança parte do valor no cartão pela venda manual. `centavos`: "3000" vira R$ 30,00.
     * Precisa de uma maquininha ativa para a forma: sem nenhuma, a tela já abre na venda manual.
     */
    async lancarCartaoManual(forma: keyof typeof TECLA_CARTAO, centavos: string, nsu: string) {
        await this.page.keyboard.press(TECLA_CARTAO[forma])
        await this.page.getByRole('button', { name: /Venda manual/, pressed: false }).click()
        await this.valor.fill(centavos)
        await this.confirmarComNsu(nsu)
    }
}
