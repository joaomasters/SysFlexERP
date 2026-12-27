import { test, expect } from '../../fixtures'

test.describe('Qualidade', () => {
    test('Deve liberar o lote em quarentena depois da inspeção e mostrá-lo na rastreabilidade', async ({ menu, qualidadePage, fabrica, qualidadeApi, ordensApi, evidencia }) => {
        const { id, centro } = await fabrica.centro('Embalagem')
        const { produto } = await fabrica.produtoFabricado({
            nome: 'PERFIL QUALIDADE', centro, componente: { nome: 'FILME QUALIDADE', unidade: 'UN', quantidade: 1 },
            operacao: { descricao: 'Embalar', tempoSetupMin: 0, tempoPorUnidadeMin: 1 },
        })
        await qualidadeApi.criarPlano(`PI${id}`, produto.id)
        const lote = await ordensApi.produzir(await ordensApi.criarLiberada(produto.id, 30), 30)

        await test.step('Inspecionar o lote em quarentena', async () => {
            await menu.abrirInicio()
            await menu.ir('Qualidade')
            await qualidadePage.buscar(lote)
            await expect(qualidadePage.lote(lote)).toContainText('Quarentena')
            await qualidadePage.inspecionar(lote)
            await qualidadePage.espessura.fill('2.0')
            await qualidadePage.btnConforme.click()
            await evidencia('01 - Inspeção conforme')
            await qualidadePage.btnRegistrarInspecao.click()
            await expect(qualidadePage.aviso(`Lote ${lote} aprovado e liberado.`)).toBeVisible()
        })

        await test.step('A rastreabilidade mostra o lote ainda sem cliente', async () => {
            await qualidadePage.filtrarLiberados()
            await qualidadePage.abrirRastreabilidade(lote)
            await expect(qualidadePage.destinoClientes).toBeVisible()
            await expect(qualidadePage.naoExpedido).toBeVisible()
            await expect(qualidadePage.inspecaoAprovada).toBeVisible()
            await evidencia('02 - Rastreabilidade')
        })
    })
})
