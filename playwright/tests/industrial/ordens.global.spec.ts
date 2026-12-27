import { test, expect } from '../../fixtures'
import { dataISO } from '../../support/dados/datas'
import { sufixo } from '../../support/dados/texto'

test.describe('Ordens de produção (PCP)', () => {
    test('Deve criar a OP, mostrar a falta de material e congelar a engenharia ao liberar', async ({ ordensPage, ordensPage: { ordem }, fabrica, evidencia }) => {
        const { centro } = await fabrica.centro()
        const { produto, insumo } = await fabrica.produtoFabricado({
            nome: 'PERFIL OP', centro, componente: { nome: 'TARUGO OP', quantidade: 1.1, perdaPercentual: 10 },
            operacao: { descricao: 'Extrudar', tempoSetupMin: 30, tempoPorUnidadeMin: 0.5 },
        })

        await test.step('Criar a OP de 200 kg', async () => {
            await ordensPage.abrir()
            await ordensPage.criar({ produto: produto.nome, quantidade: '200', inicio: dataISO(), fim: dataISO(), pedido: `PED-${sufixo()}` })
            await expect(ordem.previaDaEstrutura).toBeVisible()
            // 200 × 1,1 / 0,9 = 244,4444 kg de tarugo, sem estoque: falta tudo
            await expect(ordem.material(insumo.nome)).toContainText('244,4444')
            await evidencia('01 - Prévia dos materiais')
        })

        await test.step('Liberar congela a engenharia', async () => {
            await ordem.btnLiberar.click()
            await ordem.btnConfirmar.click()
            await expect(ordem.engenhariaCongelada).toBeVisible()
            await expect(ordem.texto('Estrutura v1 · roteiro v1')).toBeVisible()
            await expect(ordem.btnIniciarProducao).toBeVisible()
            await evidencia('02 - OP liberada')
        })

        await test.step('Cancelar exige motivo', async () => {
            await ordem.btnCancelarOp.click()
            await ordem.btnConfirmar.click()
            await expect(ordem.texto('Informe o motivo.')).toBeVisible()
            await ordem.btnVoltar.click()
        })
    })

    test('Deve mostrar a OP liberada na carga do centro de trabalho', async ({ ordensPage, fabrica, ordensApi, evidencia }) => {
        const { centro } = await fabrica.centroComMaquina({ turno: true })
        const { produto } = await fabrica.produtoFabricado({
            nome: 'PERFIL CARGA', centro, componente: { nome: 'TARUGO CARGA', quantidade: 1 },
            operacao: { descricao: 'Extrudar', tempoSetupMin: 30, tempoPorUnidadeMin: 0.5 },
        })
        await ordensApi.criarLiberada(produto.id, 200)

        await ordensPage.abrirCarga()
        // Carga: 30 + 0,5 × 200 = 130 min = 2h10. Capacidade: 14 dias (período padrão) × 8h de turno = 112h
        await expect(ordensPage.linha(centro.nome)).toContainText('2h10')
        await expect(ordensPage.linha(centro.nome)).toContainText('112h')
        await ordensPage.verOrdensDoCentro(centro.nome)
        await expect(ordensPage.linha(produto.nome)).toBeVisible()
        await evidencia('01 - Carga do centro')
    })

    test('Deve mostrar ao PCP a OP concluída, o produzido e a parada', async ({ ordensPage, ordensPage: { ordem }, fabrica, ordensApi, evidencia }) => {
        const { centro, tipoMaquina, maquinaId } = await fabrica.centroComMaquina()
        const { produto } = await fabrica.produtoFabricado({
            nome: 'PERFIL ANDAMENTO', centro, componente: { nome: 'TARUGO ANDAMENTO', quantidade: 1 },
            operacao: { descricao: 'Extrudar', tipoMaquinaId: tipoMaquina.id, tempoSetupMin: 10, tempoPorUnidadeMin: 1 },
        })
        const op = await ordensApi.criarLiberada(produto.id, 10)
        const lote = await ordensApi.produzir(op, 10, { maquinaId, motivoParada: 'Preparação / troca de ferramenta' })
        expect(lote).toBe(`${op.ordem.numero}-L01`)

        await ordensPage.abrir()
        await ordensPage.filtrar('Concluídas')
        await ordensPage.abrirOrdem(op.ordem.numero)
        await expect(ordem.produzido).toContainText('10 de 10 KG')
        await expect(ordem.texto(`lote ${lote}`)).toBeVisible()
        await expect(ordem.paradas).toBeVisible()
        await evidencia('01 - Andamento da OP')
    })
})
