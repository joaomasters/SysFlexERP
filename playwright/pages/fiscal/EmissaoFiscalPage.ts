import type { Download, Page, Locator } from '@playwright/test'
import { DocumentosFiscaisAba } from './DocumentosFiscaisAba'

export interface DadosEmitente {
    razaoSocial: string
    cnpj: string
    inscricaoEstadual: string
    logradouro: string
    numero: string
    bairro: string
    municipio: string
    codigoIbge: string
    cep: string
    cscId: string
    cscToken: string
}

export interface FaturamentoMes {
    totais: { vendas: number; total: number; totalComNfce: number; porForma: Record<string, number> }
}

// Emissão de notas (EmissaoFiscalPage do frontend, rota /fiscal/emissao)
export class EmissaoFiscalPage {
    readonly avisoCupomNaoFiscal: Locator
    readonly emitirNfce: Locator
    readonly provedor: Locator
    readonly tokenHomologacao: Locator
    readonly pisCofins: Locator
    readonly percentualTributos: Locator
    readonly senhaCertificado: Locator
    readonly arquivoCertificado: Locator
    readonly btnSalvar: Locator
    readonly vigenciaAtual: Locator
    readonly mesFaturamento: Locator
    readonly totalDoMes: Locator
    readonly nenhumaVendaNoMes: Locator
    readonly documentos: DocumentosFiscaisAba

    constructor(private readonly page: Page) {
        this.avisoCupomNaoFiscal = page.getByText('O PDV continua no cupom não fiscal')
        this.emitirNfce = page.getByLabel('Emitir NFC-e (modelo 65)')
        this.provedor = page.getByLabel('Comunicação com a SEFAZ')
        this.tokenHomologacao = page.getByLabel('Token de homologação')
        this.pisCofins = page.getByLabel('CST de PIS/COFINS')
        this.percentualTributos = page.getByLabel('Tributos aproximados no DANFE (%)')
        this.senhaCertificado = page.getByLabel('Senha do certificado')
        this.arquivoCertificado = page.getByLabel(/\(\.pfx/)
        this.btnSalvar = page.getByRole('button', { name: 'Salvar configuração' })
        this.vigenciaAtual = page.getByRole('cell', { name: 'em vigor' })
        this.mesFaturamento = page.getByLabel('Mês')
        this.totalDoMes = page.getByRole('row').filter({ hasText: 'Total do mês' })
        this.nenhumaVendaNoMes = page.getByText('Nenhuma venda fechada neste mês.')
        this.documentos = new DocumentosFiscaisAba(page)
    }

    async abrir() {
        await this.page.goto('/fiscal/emissao')
    }

    secao(titulo: string): Locator {
        return this.page.getByRole('heading', { name: titulo })
    }

    aviso(texto: string | RegExp): Locator {
        return this.page.getByText(texto)
    }

    async preencherEmitente(dados: DadosEmitente) {
        const campos: [rotulo: string, valor: string][] = [
            ['Razão social *', dados.razaoSocial],
            ['CNPJ *', dados.cnpj],
            ['Inscrição Estadual (PR) *', dados.inscricaoEstadual],
            ['Logradouro *', dados.logradouro],
            ['Número *', dados.numero],
            ['Bairro *', dados.bairro],
            ['Município *', dados.municipio],
            ['Código IBGE *', dados.codigoIbge],
            ['CEP *', dados.cep],
            ['Identificador', dados.cscId],
            ['Código (CSC)', dados.cscToken],
        ]
        for (const [rotulo, valor] of campos) await this.page.getByLabel(rotulo).fill(valor)
    }

    // O arquivo só é aceito depois da senha, e é enviado assim que escolhido
    async enviarCertificado(arquivo: string, senha: string) {
        await this.senhaCertificado.fill(senha)
        await this.arquivoCertificado.setInputFiles(arquivo)
    }

    async abrirDocumentos() {
        await this.page.getByRole('button', { name: 'Documentos emitidos' }).click()
    }

    /** Devolve os números que a tela recebeu: consultados à parte, mudariam com as vendas de outros testes. */
    async abrirFaturamento(): Promise<FaturamentoMes> {
        const resposta = this.page.waitForResponse(/\/fiscal\/faturamento-do-mes/)
        await this.page.getByRole('button', { name: 'Faturamento do mês' }).click()
        return (await resposta).json()
    }

    async baixarExtrato(): Promise<Download> {
        const download = this.page.waitForEvent('download')
        await this.page.getByRole('button', { name: /Baixar extrato/ }).click()
        return download
    }

    async abrirSaneamento() {
        await this.page.getByRole('button', { name: 'Saneamento cadastral' }).click()
    }

    grupoSaneamento(titulo: string): Locator {
        return this.page.getByRole('region', { name: titulo })
    }
}
