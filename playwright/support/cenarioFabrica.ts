import type { ProdutoApi, ProdutosApi } from '../api/estoque/produtos/ProdutosApi'
import type { EngenhariaApi, ComponenteApi, OperacaoRoteiroApi } from '../api/industrial/EngenhariaApi'
import type { CadastroApi, EstruturaApi } from '../api/industrial/EstruturaApi'
import type { OrdensApi } from '../api/industrial/OrdensApi'
import { sufixo } from './dados/texto'

export interface CentroMontado {
    /** Final comum aos nomes e códigos deste centro. */
    id: string
    unidade: CadastroApi
    setor: CadastroApi
    centro: CadastroApi
}

export interface CentroComMaquina extends CentroMontado {
    tipoMaquina: CadastroApi
    maquinaId: number
}

interface ProdutoFabricado {
    nome: string
    componente: Omit<ComponenteApi, 'componenteId'> & { nome: string; unidade?: 'KG' | 'UN' }
    operacao: Omit<OperacaoRoteiroApi, 'centroTrabalhoId'>
    centro: CadastroApi
}

/** Monta, só com as classes de API, a fábrica de que cada teste precisa. Quem desfaz são as próprias classes. */
export class CenarioFabrica {
    constructor(
        private readonly estrutura: EstruturaApi,
        private readonly engenharia: EngenhariaApi,
        private readonly ordens: OrdensApi,
        private readonly produtos: ProdutosApi,
    ) {}

    async centro(nome = 'Prensa', custoHora?: number): Promise<CentroMontado> {
        const id = sufixo()
        const unidade = await this.estrutura.criarUnidade({ codigo: `U${id}`, nome: `Fábrica ${id}` })
        const setor = await this.estrutura.criarSetor({ unidadeId: unidade.id, codigo: 'EXT', nome: `Extrusão ${id}` })
        const centro = await this.estrutura.criarCentro({ setorId: setor.id, codigo: `C${id}`, nome: `${nome} ${id}`, custoHora })
        return { id, unidade, setor, centro }
    }

    /** Centro com uma máquina livre. Com turno, de 8 horas por dia, todos os dias. */
    async centroComMaquina(
        { nome = 'Prensa', categoria = 'PRENSA_EXTRUSAO', turno = false }:
        { nome?: string; categoria?: 'PRENSA_EXTRUSAO' | 'FORNO'; turno?: boolean } = {},
    ): Promise<CentroComMaquina> {
        const montado = await this.centro(nome)
        const { id, centro } = montado
        const turnoIds = turno
            ? [(await this.estrutura.criarTurno({ codigo: `T${id}`, nome: 'Turno', horaInicio: '06:00', horaFim: '14:00' })).id]
            : []
        const tipoMaquina = await this.estrutura.criarTipoMaquina({ codigo: `TP${id}`, nome: `${nome} ${id}`, categoria })
        const maquina = await this.estrutura.criarMaquina({
            codigo: `M${id}`, descricao: nome, tipoMaquinaId: tipoMaquina.id, centroTrabalhoId: centro.id, turnoIds,
        })
        return { ...montado, tipoMaquina, maquinaId: maquina.id }
    }

    /** Produto em KG, ainda sem estrutura nem roteiro. */
    async produto(nome: string, tipoProduto: 'INDUSTRIALIZADO' | 'INSUMO' = 'INDUSTRIALIZADO', unidadeMedida: 'KG' | 'UN' = 'KG'): Promise<ProdutoApi> {
        const produto = await this.produtos.criar({ nome: `${nome} ${sufixo()}`, tipoProduto, unidadeMedida, precoVenda: 10 })
        this.ordens.limparDepois(produto.id)
        return produto
    }

    /** Produto pronto para virar OP: estrutura de um componente e roteiro de uma operação, ativos. */
    async produtoFabricado({ nome, componente, operacao, centro }: ProdutoFabricado) {
        const produto = await this.produto(nome)
        const { nome: nomeComponente, unidade, ...item } = componente
        const insumo = await this.produto(nomeComponente, 'INSUMO', unidade)
        await this.engenharia.ativarEstrutura(produto.id, [{ componenteId: insumo.id, ...item }])
        await this.engenharia.ativarRoteiro(produto.id, { ...operacao, centroTrabalhoId: centro.id })
        return { produto, insumo }
    }
}
