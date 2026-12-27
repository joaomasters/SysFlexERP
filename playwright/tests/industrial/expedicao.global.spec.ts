import { test, expect } from '../../fixtures'
import { sufixo } from '../../support/dados/texto'

test.describe('Expedição', () => {
    // Expedição carregada e NF pendente não têm como ser desfeitas: ficam na base, de produto e cliente inativados
    test('Deve reservar, conferir pelo código do lote, carregar e gerar a NF pendente', async ({ expedicaoPage, fabrica, qualidadeApi, ordensApi, clientesApi, evidencia }) => {
        const { id, centro } = await fabrica.centro('Embalagem')
        const { produto } = await fabrica.produtoFabricado({
            nome: 'PERFIL EXPEDIÇÃO', centro, componente: { nome: 'FILME EXPEDIÇÃO', unidade: 'UN', quantidade: 1 },
            operacao: { descricao: 'Embalar', tempoSetupMin: 0, tempoPorUnidadeMin: 1 },
        })
        await qualidadeApi.criarPlano(`PI${id}`, produto.id)
        const lote = await ordensApi.produzir(await ordensApi.criarLiberada(produto.id, 30), 30)
        await qualidadeApi.aprovarLote(lote, produto.id)
        const cliente = await clientesApi.criarEmpresa(`Cliente Expedição ${sufixo()}`)

        await test.step('Criar a expedição e reservar o lote', async () => {
            await expedicaoPage.abrir()
            await expedicaoPage.criar({ cliente: `${cliente.nome} · ${cliente.cpfCnpj}`, produto: produto.nome, quantidade: '20' })
            await expedicaoPage.btnReservarAutomatico.click()
            await expect(expedicaoPage.loteReservado(lote)).toBeVisible()
            await expect(expedicaoPage.aviso(`Lote ${lote} não conferido.`)).toBeVisible()
            await evidencia('01 - Lote reservado')
        })

        await test.step('Conferir lendo o código do lote', async () => {
            await expedicaoPage.codigoConferencia.fill(lote.toLowerCase())
            await expedicaoPage.btnConferir.click()
            await expect(expedicaoPage.aviso(`Lote ${lote} conferido.`)).toBeVisible()
            await expedicaoPage.btnConcluirConferencia.click()
        })

        await test.step('Carregar e gerar a NF de saída', async () => {
            await expedicaoPage.carregar()
            await expect(expedicaoPage.carregadaEm).toBeVisible()
            await expedicaoPage.btnGerarNf.click()
            await expect(expedicaoPage.aviso(/criada como pendente/)).toBeVisible()
            await evidencia('02 - Carregada, com NF pendente')
        })
    })
})
