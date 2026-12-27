import type { Page, Locator } from '@playwright/test'
import { MaquinaOperacaoModal } from './MaquinaOperacaoModal'

type Aba = 'Setores' | 'Centros de trabalho' | 'Máquinas'

// Cadastros da fábrica (EstruturaIndustrialPage do frontend, rota /industrial/estrutura)
export class EstruturaIndustrialPage {
    readonly titulo: Locator
    readonly btnSalvar: Locator
    readonly operacaoMaquina: MaquinaOperacaoModal

    constructor(private readonly page: Page) {
        this.titulo = page.getByRole('heading', { name: 'Estrutura industrial' })
        this.btnSalvar = page.getByRole('button', { name: 'Salvar' })
        this.operacaoMaquina = new MaquinaOperacaoModal(page)
    }

    async abrirMaquinas() {
        await this.page.goto('/industrial/estrutura?aba=maquinas')
    }

    async irPara(aba: Aba) {
        await this.page.getByRole('button', { name: aba }).click()
    }

    /** Campo de cadastro pelo rótulo, ex.: "Código *". */
    campo(rotulo: string): Locator {
        return this.page.getByLabel(rotulo)
    }

    /** A lista é paginada e inclui os inativos: sem buscar, o registro novo pode estar em outra página. */
    async buscar(texto: string) {
        await this.page.getByLabel(/^Buscar /).fill(texto)
    }

    cadastrado(texto: string): Locator {
        return this.page.getByRole('cell', { name: texto })
    }

    linha(texto: string): Locator {
        return this.page.getByRole('row').filter({ hasText: texto })
    }

    aviso(texto: RegExp): Locator {
        return this.page.getByText(texto)
    }

    async cadastrarUnidade(dados: { codigo: string; nome: string }) {
        await this.page.getByRole('button', { name: 'Nova unidade' }).click()
        await this.campo('Código *').fill(dados.codigo)
        await this.campo('Nome *').fill(dados.nome)
        await this.btnSalvar.click()
    }

    async cadastrarSetor(dados: { unidade: string; codigo: string; nome: string }) {
        await this.page.getByRole('button', { name: 'Novo setor' }).click()
        await this.campo('Unidade *').selectOption({ label: dados.unidade })
        await this.campo('Código *').fill(dados.codigo)
        await this.campo('Nome *').fill(dados.nome)
        await this.btnSalvar.click()
    }

    async cadastrarCentro(dados: { setor: string; codigo: string; nome: string; custoHora: string }) {
        await this.page.getByRole('button', { name: 'Novo centro de trabalho' }).click()
        await this.campo('Setor *').selectOption({ label: dados.setor })
        await this.campo('Código *').fill(dados.codigo)
        await this.campo('Nome *').fill(dados.nome)
        await this.campo('Custo por hora (R$)').fill(dados.custoHora)
        await this.btnSalvar.click()
    }

    /** Preenche sem salvar: os parâmetros do tipo aparecem no formulário e ainda precisam ser informados. */
    async preencherMaquina(dados: { codigo: string; descricao: string; tipo: string; centro: string }) {
        await this.page.getByRole('button', { name: 'Nova máquina' }).click()
        await this.campo('Código *').fill(dados.codigo)
        await this.campo('Descrição *').fill(dados.descricao)
        await this.campo('Tipo de máquina *').selectOption({ label: dados.tipo })
        await this.campo('Centro de trabalho *').selectOption({ label: dados.centro })
    }

    async abrirOperacao(codigoMaquina: string) {
        await this.linha(codigoMaquina).getByRole('button', { name: 'Operação' }).click()
    }
}
