import { test, expect } from '../../fixtures'
import { sufixo } from '../../support/dados/texto'

// As faixas de composição e de processo são dados de teste: o sistema não traz nenhuma
test.describe('Extrusão', () => {
    test('Não deve liberar lote de matéria-prima fora da faixa da liga', async ({ menu, extrusaoPage, fabrica, extrusaoApi, evidencia }) => {
        const id = sufixo()
        const liga = { codigo: `L${id}`, descricao: `Liga teste ${id}` }
        const [loteFora, loteBom] = [`F${id}`, `B${id}`]
        const tarugo = await fabrica.produto('TARUGO EXT', 'INSUMO')
        extrusaoApi.limparLigaDepois(liga.codigo)
        extrusaoApi.bloquearLotesDepois(tarugo.id)

        await test.step('Cadastrar a liga com 0,45% a 0,9% de magnésio', async () => {
            await menu.abrirInicio()
            await menu.ir('Extrusão')
            await extrusaoPage.irPara('Ligas')
            await extrusaoPage.cadastrarLiga({ ...liga, elemento: 'Mg', minimo: '0.45', maximo: '0.9' })
            await expect(extrusaoPage.ligaCadastrada(liga.codigo)).toBeVisible()
        })

        await test.step('Receber um lote fora e um dentro da faixa', async () => {
            await extrusaoPage.irPara('Lotes de matéria-prima')
            for (const [numero, mg] of [[loteFora, '0.95'], [loteBom, '0.6']]) {
                await extrusaoPage.receberLote({
                    material: tarugo.nome, numero, liga: `${liga.codigo} · ${liga.descricao}`, quantidade: '500', mg,
                })
                await expect(extrusaoPage.lote(numero)).toBeVisible()
            }
        })

        await test.step('O lote fora da liga não pode ser liberado', async () => {
            await expect(extrusaoPage.lote(loteFora)).toContainText('fora da liga')
            await expect(extrusaoPage.btnLiberar(loteFora)).toBeDisabled()
            await evidencia('01 - Lote fora da liga')
        })

        await test.step('O lote dentro da faixa é liberado', async () => {
            await extrusaoPage.btnLiberar(loteBom).click()
            await extrusaoPage.btnConfirmar.click()
            await extrusaoPage.filtrarLiberados()
            await expect(extrusaoPage.lote(loteBom)).toContainText('Liberado')
            await evidencia('02 - Lote liberado')
        })
    })

    test('Deve avisar medição fora da receita e consumir só de lote liberado', async ({ chaoDeFabricaPage, chaoDeFabricaPage: { apontamento }, fabrica, engenhariaApi, extrusaoApi, ordensApi, evidencia }) => {
        const { id, centro, tipoMaquina } = await fabrica.centroComMaquina({ nome: 'Forno', categoria: 'FORNO' })
        const { produto, insumo: tarugo } = await fabrica.produtoFabricado({
            nome: 'PERFIL EXT', centro, componente: { nome: 'TARUGO EXT', quantidade: 1 },
            operacao: { descricao: 'Aquecer', tipoMaquinaId: tipoMaquina.id, tempoSetupMin: 0, tempoPorUnidadeMin: 1 },
        })
        const liga = await extrusaoApi.criarLiga({ codigo: `L${id}`, descricao: `Liga ${id}`, mgMinimo: 0.45, mgMaximo: 0.9 })
        await engenhariaApi.definirLiga(produto.id, liga.id)
        await extrusaoApi.criarReceitaAquecimento({ codigo: `AQ${id}`, ligaId: liga.id, tipoMaquinaId: tipoMaquina.id, minimo: 460, maximo: 500 })
        const lote = { produtoId: tarugo.id, ligaId: liga.id, quantidade: 500 }
        await extrusaoApi.receberLote({ ...lote, numero: `F${id}`, mg: 0.95 })
        await extrusaoApi.liberarLote(await extrusaoApi.receberLote({ ...lote, numero: `B${id}`, mg: 0.6 }))
        const { ordem: { numero } } = await ordensApi.criarLiberada(produto.id, 10)

        await test.step('Iniciar a operação', async () => {
            await chaoDeFabricaPage.abrir()
            await chaoDeFabricaPage.escolherCentro(centro)
            await chaoDeFabricaPage.iniciar(numero)
            await expect(apontamento.titulo).toBeVisible()
        })

        await test.step('Medição acima da receita pede a ação tomada', async () => {
            await apontamento.abrirMedicao()
            await apontamento.medicao.parametro(/Temperatura do tarugo/).fill('520')
            await expect(apontamento.medicao.foraDaFaixa).toBeVisible()
            await apontamento.medicao.acaoTomada.fill('Tarugo devolvido ao forno')
            await evidencia('01 - Medição fora da faixa')
            await apontamento.medicao.btnRegistrar.click()
            await expect(chaoDeFabricaPage.aviso('Medição registrada FORA da faixa da receita.')).toBeVisible()
            await apontamento.medicao.btnFechar.click()
        })

        await test.step('O consumo só oferece o lote liberado, e exige saldo no estoque', async () => {
            await apontamento.abrirConsumo()
            await apontamento.consumo.opcao(tarugo.nome).click()
            await expect(apontamento.consumo.opcao(`B${id}`)).toBeVisible()
            await expect(apontamento.consumo.opcao(`F${id}`)).toHaveCount(0)
            await apontamento.consumo.quantidade.fill('5')
            await apontamento.consumo.btnRegistrar.click()
            await expect(chaoDeFabricaPage.aviso(/Estoque insuficiente/)).toBeVisible()
            await evidencia('02 - Consumo recusado sem estoque')
            await apontamento.consumo.btnFechar.click()
        })

        await test.step('Finalizar sem produção', async () => {
            await apontamento.abrirFinalizacao()
            await apontamento.quantidadeBoa.fill('0')
            await apontamento.confirmarFinalizacao()
            await expect(apontamento.titulo).toHaveCount(0)
        })
    })
})
