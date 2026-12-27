import { test, expect } from '../../fixtures'

// O operador trabalha pela tela de tablet, e o produto acabado entra no estoque com o lote da OP
test.describe('Chão de fábrica', () => {
    test('Deve iniciar, pausar, retomar e finalizar, dando entrada do acabado com lote', async ({ menu, chaoDeFabricaPage, chaoDeFabricaPage: { apontamento }, fabrica, ordensApi, evidencia }) => {
        const { centro, tipoMaquina } = await fabrica.centroComMaquina()
        const { produto } = await fabrica.produtoFabricado({
            nome: 'PERFIL CHÃO', centro, componente: { nome: 'TARUGO CHÃO', quantidade: 1 },
            operacao: { descricao: 'Extrudar', tipoMaquinaId: tipoMaquina.id, tempoSetupMin: 10, tempoPorUnidadeMin: 1 },
        })
        const { ordem: { numero } } = await ordensApi.criarLiberada(produto.id, 10)

        await test.step('Iniciar a operação', async () => {
            await menu.abrirInicio()
            await menu.ir('Chão de fábrica')
            await chaoDeFabricaPage.escolherCentro(centro)
            await expect(chaoDeFabricaPage.operacaoDaOp(numero)).toContainText(produto.nome)
            await chaoDeFabricaPage.iniciar(numero)
            await expect(apontamento.titulo).toBeVisible()
            await evidencia('01 - Apontamento em andamento')
        })

        await test.step('Pausar com motivo e retomar', async () => {
            await apontamento.pausar('Preparação / troca de ferramenta')
            await expect(chaoDeFabricaPage.aviso('Pausado: Preparação / troca de ferramenta')).toBeVisible()
            await evidencia('02 - Pausado')
            await apontamento.btnRetomar.click()
            await expect(apontamento.btnPausar).toBeVisible()
        })

        await test.step('Finalizar dá entrada no estoque com o lote da OP', async () => {
            await apontamento.abrirFinalizacao()
            await apontamento.quantidadeBoa.fill('10')
            await apontamento.concluirOperacao.click()
            await expect(apontamento.avisoEntradaEstoque).toBeVisible()
            await apontamento.confirmarFinalizacao()
            await expect(chaoDeFabricaPage.aviso(`Lote ${numero}-L01 entrou no estoque`)).toBeVisible()
            await expect(apontamento.titulo).toHaveCount(0)
            await evidencia('03 - Finalizado')
        })
    })
})
