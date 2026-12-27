import { test, expect } from '../../fixtures'
import { ambiente } from '../../support/ambiente'
import { dataISO } from '../../support/dados/datas'
import { simularVisualizacaoJarvis } from '../../support/navegador/navegador'
import { sufixo } from '../../support/dados/texto'

// Precisa do backend apontando para support/gemini-falso.mjs (GEMINI_URL) e do endereço dele aqui.
// Cada execução faz 4 perguntas, e o sistema aceita 2 por minuto e 20 por usuário por hora: no backend de teste,
// aumente ASSISTENTE_LIMITE_MINUTO, ASSISTENTE_LIMITE_USUARIO_HORA e ASSISTENTE_LIMITE_EMPRESA_DIA
const gemini = ambiente.geminiFalso

interface ResumoVendas {
    faturamento: number
    custo_produtos_vendidos: number
    quantidade_vendas: number
}

interface ListaProdutos {
    erro?: string
    produtos: { produto: string; preco_custo: number; preco_venda: number; margem_percentual: number }[]
}

test.describe('Assistente', () => {
    test.skip(!gemini, 'Defina E2E_GEMINI_FALSO com o endereço do support/gemini-falso.mjs')
    // Um de cada vez: o simulador só guarda a última pergunta. Nenhum depende do anterior
    test.describe.configure({ mode: 'default' })

    test('Deve responder com os mesmos números do Relatório de Vendas', async ({ menu, assistente, relatoriosApi, simuladoresApi, evidencia }) => {
        await test.step('O lucro de hoje bate com o relatório', async () => {
            // Repete se outro teste vender entre o relatório e a pergunta
            await expect(async () => {
                const relatorio = await relatoriosApi.vendas({ inicio: dataISO(), fim: dataISO() })
                await menu.abrirInicio()
                await assistente.abrir()
                const resumo = await assistente.escolherSugestao<ResumoVendas>('Qual meu lucro hoje?')
                expect(resumo.faturamento).toBeCloseTo(Number(relatorio.totalVendas), 2)
                expect(resumo.custo_produtos_vendidos).toBeCloseTo(Number(relatorio.totalCMV), 2)
                expect(resumo.quantidade_vendas).toBe(relatorio.quantidadeVendas)
            }).toPass()
            await expect(assistente.consultou('Resumo de vendas')).toBeVisible()
            await evidencia('01 - Lucro de hoje')
        })

        await test.step('O Gemini recebe só as consultas permitidas, e nada fica guardado lá', async () => {
            const { chave, corpo } = await simuladoresApi.ultimaDoGemini(gemini!)
            expect(chave).toBeTruthy()
            expect(corpo.store).toBe(false)
            expect(corpo.tools.map(t => t.name)).toEqual(['resumo_vendas', 'produtos_mais_vendidos', 'custo_produto', 'estoque_baixo'])
            // O raciocínio volta com a assinatura, e o resultado vai com o mesmo id da chamada
            expect(corpo.input.some(p => p.signature === 'assinatura-falsa')).toBe(true)
            expect(corpo.input.find(p => p.type === 'function_result')?.call_id).toBe('call_1')
        })
    })

    test('Deve consultar custo, estoque baixo e mais vendidos no banco da empresa', async ({ menu, assistente, produtosApi, evidencia }) => {
        const produto = await produtosApi.criar({
            nome: `Costela ${sufixo(8)}`, unidadeMedida: 'KG', tipoProduto: 'CORTE', precoVenda: 50, precoCusto: 30, estoqueMinimo: 5,
        })
        await menu.abrirInicio()
        await assistente.abrir()

        await test.step('Custo e margem do produto', async () => {
            const custo = await assistente.perguntar<ListaProdutos>(`qual o custo da ${produto.nome}?`)
            expect(custo.produtos).toHaveLength(1)
            expect(custo.produtos[0]).toMatchObject({ produto: produto.nome, preco_custo: 30, preco_venda: 50, margem_percentual: 40 })
            await evidencia('01 - Custo do produto')
        })

        await test.step('Estoque baixo', async () => {
            const baixo = await assistente.perguntar<ListaProdutos>('quais produtos estão com estoque baixo?')
            expect(baixo.erro).toBeUndefined()
            expect(Array.isArray(baixo.produtos)).toBe(true)
        })

        await test.step('Mais vendidos', async () => {
            const vendidos = await assistente.perguntar<ListaProdutos>('quais os mais vendidos hoje?')
            expect(vendidos.erro).toBeUndefined()
            expect(vendidos.produtos.length).toBeLessThanOrEqual(5)
            await evidencia('02 - Estoque baixo e mais vendidos')
        })
    })

    test('Não deve aparecer na visualização do JARVIS', async ({ page, menu, assistente, jarvisPage, evidencia }) => {
        await menu.abrirInicio()
        await simularVisualizacaoJarvis(page)
        await page.reload()
        await expect(jarvisPage.faixaSomenteLeitura).toBeVisible()
        await expect(assistente.btnAbrir).toHaveCount(0)
        await evidencia('01 - Visualização sem assistente')
    })
})
