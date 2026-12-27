import { test, expect } from '../../fixtures'

test.describe('Gestão industrial', () => {
    test('Deve sugerir no MRP a produção do semiacabado e criar a OP pela tela', async ({ menu, gestaoIndustrialPage, fabrica, engenhariaApi, ordensApi, evidencia }) => {
        const { centro } = await fabrica.centro('Centro', 100)
        const operacao = { descricao: 'Extrudar', centroTrabalhoId: centro.id, tempoSetupMin: 0, tempoPorUnidadeMin: 1 }
        // Tarugo → semiacabado → perfil. O tarugo não tem estrutura: o MRP manda comprar
        const { produto: semi, insumo: tarugo } = await fabrica.produtoFabricado({
            nome: 'SEMI MRP', centro, componente: { nome: 'TARUGO MRP', quantidade: 0.5 }, operacao,
        })
        const perfil = await fabrica.produto('PERFIL MRP')
        await engenhariaApi.ativarEstrutura(perfil.id, [{ componenteId: semi.id, quantidade: 1 }])
        await engenhariaApi.ativarRoteiro(perfil.id, operacao)
        await ordensApi.criar(perfil.id, 40)

        await test.step('O MRP manda produzir o semiacabado e comprar o tarugo', async () => {
            await menu.abrirInicio()
            await menu.ir('Gestão industrial')
            await gestaoIndustrialPage.irPara('MRP')
            await expect(gestaoIndustrialPage.sugestao('Produzir', semi.nome)).toHaveCount(1)
            await expect(gestaoIndustrialPage.sugestao('Comprar', tarugo.nome)).toHaveCount(1)
            await evidencia('01 - Sugestões do MRP')
        })

        await test.step('Aprovar a sugestão cria a OP', async () => {
            await gestaoIndustrialPage.criarOpSugerida(semi.nome)
            await expect(gestaoIndustrialPage.opCriada).toBeVisible()
            await expect(gestaoIndustrialPage.sugestao('Produzir', semi.nome)).toContainText('criada')
            await evidencia('02 - OP criada')
        })
    })

    test('Deve abrir os indicadores e os custos do período', async ({ gestaoIndustrialPage, evidencia }) => {
        await gestaoIndustrialPage.abrir()
        await expect(gestaoIndustrialPage.concluidasNoPrazo).toBeVisible()
        await expect(gestaoIndustrialPage.oeePorMaquina).toBeVisible()
        await evidencia('01 - Indicadores')
        await gestaoIndustrialPage.irPara('Custos por OP')
        await expect(gestaoIndustrialPage.explicacaoDosCustos).toBeVisible()
        await evidencia('02 - Custos por OP')
    })
})
