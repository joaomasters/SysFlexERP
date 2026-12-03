import { test, expect } from '../../fixtures'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import type { APIRequestContext, Page } from '@playwright/test'

/*
 NFC-e no PDV (botão NFC-e / F11 e "CPF na nota?") com o provedor SIMULADO, que só existe com o backend rodando com
 FISCAL_PROVEDOR_SIMULADO=true. Liga a emissão da empresa inteira: por isso é um *.global.spec,
 que roda depois dos outros testes (ver playwright.config.ts), e desliga no fim.
*/
const headers = { Authorization: `Bearer ${process.env.E2E_TOKEN}` }
// Certificado autoassinado, só para teste (CN "LOJA TESTE LTDA:11222333000181", senha senha123)
const PFX = readFileSync(fileURLToPath(new URL('../../support/a1-teste.pfx', import.meta.url))).toString('base64')
const CPF = '52998224725'
// O provedor simulado "fica sem resposta" para este CPF (ProvedorFiscalSimulado.CPF_SEM_RESPOSTA)
const CPF_SEM_RESPOSTA = '11144477735'
const fiscais = { ncm: '02013000', cfop: '5102', csosn: '102', origem: '0' }

async function configurar(request: APIRequestContext, emitirNfce: boolean, provedor = 'SIMULADO') {
    const atual = await (await request.get('/api/fiscal/configuracao', { headers })).json()
    const r = await request.put('/api/fiscal/configuracao', {
        headers,
        data: {
            ...atual, emitirNfce, emitirNfe: false, ambiente: 'HOMOLOGACAO', provedor, nfceModo: 'SOB_DEMANDA',
            razaoSocial: 'Loja Teste Ltda', cnpj: '11222333000181', inscricaoEstadual: '1234567850',
            logradouro: 'Rua XV de Novembro', numeroEndereco: '100', bairro: 'Centro', municipio: 'Rolândia',
            codigoMunicipio: '4122404', cep: '86600000', cscId: '000001', cscToken: 'CSC-DE-TESTE-123',
        },
    })
    expect(r.ok(), await r.text()).toBeTruthy()
}

/** A Picanha da massa de teste (tem estoque); o teste põe e tira os dados fiscais dela. */
let picanhaOriginal: Record<string, unknown>

async function dadosFiscaisDaPicanha(request: APIRequestContext, dados: Record<string, unknown>) {
    const r = await request.put(`/api/estoque/produtos/${picanhaOriginal.id}`, { headers, data: { ...picanhaOriginal, ...dados } })
    expect(r.ok(), await r.text()).toBeTruthy()
}

/** Comanda aberta com 1 kg de Picanha no caixa do usuário de teste. */
async function abrirVenda(request: APIRequestContext) {
    const usuarioId = JSON.parse(Buffer.from(process.env.E2E_TOKEN!.split('.')[1], 'base64url').toString()).usuarioId
    let caixa = await request.get(`/api/pdv/caixa/aberto?operadorId=${usuarioId}`, { headers })
    if (!caixa.ok()) caixa = await request.post('/api/pdv/caixa/abrir?valorAbertura=100', { headers })
    const produto = picanhaOriginal
    const venda = await (await request.post('/api/pdv/vendas/abrir', { headers, data: { caixaId: (await caixa.json()).id } })).json()
    await request.post(`/api/pdv/vendas/${venda.id}/itens`, { headers, data: { produtoId: produto.id, quantidade: 1, tipoEntrada: 'MANUAL' } })
    return venda.id as number
}

/**
 * Abre a comanda e paga em dinheiro, valor exato, só pelo teclado (F10, F1, F8) e finaliza pela
 * modalidade: F11 = NFC-e (padrão destes testes), F10 = não fiscal (impressora).
 */
async function pagarEmDinheiro(page: Page, vendaId: number, finalizarCom: 'F10' | 'F11' = 'F11') {
    await page.goto('/pdv')
    await page.getByRole('button', { name: new RegExp(`Comanda #${vendaId}\\b`) }).click()
    await expect(page.getByRole('button', { name: /FINALIZAR/ })).toBeEnabled()
    await page.keyboard.press('F10')
    await page.keyboard.press('F1')
    await expect(page.getByRole('textbox', { name: '0,00' })).toHaveValue('69,90')
    await page.getByRole('button', { name: 'Lançar pagamento' }).click()
    // as duas modalidades lado a lado
    await expect(page.getByRole('button', { name: 'Finalizar venda não fiscal' })).toBeEnabled()
    await expect(page.getByRole('button', { name: 'Finalizar venda com NFC-e' })).toBeEnabled()
    await page.keyboard.press(finalizarCom)
}

test.describe('NFC-e no PDV: venda fiscal e não fiscal', () => {
    test.describe.configure({ mode: 'serial' })

    test.beforeAll(async ({ request }) => {
        const config = await (await request.get('/api/fiscal/configuracao', { headers })).json()
        test.skip(!config.provedores.some((p: { codigo: string }) => p.codigo === 'SIMULADO'),
            'Backend sem FISCAL_PROVEDOR_SIMULADO=true')
        await configurar(request, false)
        const cert = await request.post('/api/fiscal/configuracao/certificado', { headers, data: { arquivoBase64: PFX, senha: 'senha123' } })
        expect(cert.ok(), await cert.text()).toBeTruthy()
        await configurar(request, true)
        const produtos = await (await request.get('/api/estoque/produtos', { headers })).json()
        picanhaOriginal = produtos.find((p: { nome: string }) => p.nome.toUpperCase() === 'PICANHA')
        await dadosFiscaisDaPicanha(request, fiscais)
    })

    test.afterAll(async ({ request }) => {
        // Deixa a empresa como os outros testes esperam: sem provedor, no cupom não fiscal
        await configurar(request, false, 'NENHUM')
        // Volta o cadastro original só se ele já tinha NCM: produto sem NCM não é mais gravado
        // (os dados iniciais vêm sem NCM; aí a Picanha fica com os dados fiscais do teste, o que
        // não muda nada para os outros testes, que vendem no cupom não fiscal).
        if (picanhaOriginal?.ncm) await dadosFiscaisDaPicanha(request, {})
    })

    test('Deve emitir a NFC-e com o CPF e oferecer o DANFE', async ({ page, request }) => {
        const vendaId = await abrirVenda(request)
        await pagarEmDinheiro(page, vendaId)

        await expect(page.getByRole('dialog', { name: 'CPF na nota' })).toBeVisible()
        await page.getByLabel('CPF ou CNPJ do cliente').fill(CPF)
        await expect(page.getByLabel('CPF ou CNPJ do cliente')).toHaveValue('529.982.247-25')
        await page.keyboard.press('Enter')

        await expect(page.getByText(/NFC-e nº \d+ autorizada\. Imprimir o DANFE\?/)).toBeVisible()
        const nfce = await (await request.get(`/api/fiscal/nfce/venda/${vendaId}`, { headers })).json()
        expect(nfce.status).toBe('AUTORIZADA')
        expect(nfce.destinatarioDocumento).toBe(CPF)
        expect(nfce.chave).toMatch(/^4\d{43}$/)
        expect(nfce.qrCodeSvg).toContain('<svg')
    })

    test('XML da nota: baixa pela lista do mês; o .zip do contador só leva produção', async ({ page, request }) => {
        const h = new Date()
        const mes = `${h.getFullYear()}-${String(h.getMonth() + 1).padStart(2, '0')}`
        const docs = await (await request.get(`/api/fiscal/documentos?mes=${mes}&modelo=65`, { headers })).json()
        const nota = docs.find((d: { status: string; temXml: boolean }) => d.status === 'AUTORIZADA' && d.temXml)
        expect(nota, 'NFC-e autorizada com XML no mês').toBeTruthy()
        expect(nota.xml).toBeUndefined()   // a lista não carrega o XML

        const xml = await request.get(`/api/fiscal/documentos/${nota.id}/xml`, { headers })
        expect(xml.ok()).toBeTruthy()
        expect(await xml.text()).toContain(`<chNFe>${nota.chave}</chNFe>`)

        // tudo aqui é homologação: o .zip do mês avisa em vez de vir vazio
        const zip = await request.get(`/api/fiscal/documentos/xml-do-mes?mes=${mes}`, { headers })
        expect(zip.status()).toBe(422)
        expect((await zip.json()).message).toContain('Nenhuma nota de produção')

        await page.goto('/fiscal/emissao')
        await page.getByRole('button', { name: 'Documentos emitidos' }).click()
        await expect(page.getByLabel('Mês')).toHaveValue(mes)
        await expect(page.getByRole('button', { name: /Baixar XMLs do mês/ })).toBeDisabled()
        const download = page.waitForEvent('download')
        await page.getByRole('button', { name: `Baixar XML da nota ${nota.serie}/${nota.numero}` }).click()
        expect((await download).suggestedFilename()).toBe(`${nota.chave}-nfce.xml`)
    })

    test('Impressora (F10): venda não fiscal, sem falar com a SEFAZ', async ({ page, request }) => {
        const vendaId = await abrirVenda(request)
        await pagarEmDinheiro(page, vendaId, 'F10')
        await expect(page.getByRole('dialog', { name: 'CPF na nota' })).toHaveCount(0)

        await expect(page.getByText('Imprimir o comprovante para o cliente?')).toBeVisible()
        expect((await request.get(`/api/fiscal/nfce/venda/${vendaId}`, { headers })).status()).toBe(204)
    })

    test('NFC-e sem CPF: Enter em branco emite para o consumidor não identificado', async ({ page, request }) => {
        const vendaId = await abrirVenda(request)
        await pagarEmDinheiro(page, vendaId)
        await expect(page.getByRole('dialog', { name: 'CPF na nota' })).toBeVisible()
        await page.keyboard.press('Enter')

        await expect(page.getByText(/NFC-e nº \d+ autorizada\. Imprimir o DANFE\?/)).toBeVisible()
        const nfce = await (await request.get(`/api/fiscal/nfce/venda/${vendaId}`, { headers })).json()
        expect(nfce.status).toBe('AUTORIZADA')
        expect(nfce.destinatarioDocumento).toBeNull()
    })

    test('CPF errado não fecha a venda; Esc volta ao pagamento', async ({ page, request }) => {
        const vendaId = await abrirVenda(request)
        await pagarEmDinheiro(page, vendaId)
        await page.getByLabel('CPF ou CNPJ do cliente').fill('52998224724')
        await page.keyboard.press('Enter')
        await expect(page.getByText('CPF ou CNPJ inválido: confira os números.')).toBeVisible()

        await page.keyboard.press('Escape')
        await expect(page.getByRole('dialog', { name: 'CPF na nota' })).toHaveCount(0)
        // O pagamento continua lançado, pronto para finalizar de novo
        await expect(page.getByRole('button', { name: 'Finalizar venda com NFC-e' })).toBeEnabled()
    })

    test('Sem resposta da SEFAZ: resultado desconhecido bloqueia nova emissão até a consulta resolver', async ({ page, request }) => {
        await dadosFiscaisDaPicanha(request, fiscais)
        const vendaId = await abrirVenda(request)
        await pagarEmDinheiro(page, vendaId)
        await expect(page.getByRole('dialog', { name: 'CPF na nota' })).toBeVisible()
        await page.getByLabel('CPF ou CNPJ do cliente').fill(CPF_SEM_RESPOSTA)
        await expect(page.getByLabel('CPF ou CNPJ do cliente')).toHaveValue('111.444.777-35')
        await page.keyboard.press('Enter')
        // a venda fiscal não conclui sozinha: a janela diz o problema e não oferece nova emissão
        const janela = page.getByRole('dialog', { name: 'Emissão da NFC-e' })
        await expect(janela.getByText('Sem resposta da SEFAZ')).toBeVisible()
        await expect(janela.getByRole('button', { name: /Consultar na SEFAZ/ })).toBeVisible()
        await expect(janela.getByRole('button', { name: /Tentar novamente/ })).toHaveCount(0)
        // a operadora desiste da nota: sai o comprovante não fiscal
        await janela.getByRole('button', { name: /Concluir sem NFC-e/ }).click()
        await expect(page.getByText('Imprimir o comprovante para o cliente?')).toBeVisible()

        const nfce = await (await request.get(`/api/fiscal/nfce/venda/${vendaId}`, { headers })).json()
        expect(nfce.status).toBe('DESCONHECIDO')
        expect(nfce.chave).toMatch(/^4\d{43}$/)   // gravada antes do envio
        const outra = await request.post(`/api/fiscal/nfce/venda/${vendaId}`, { headers, data: { documento: CPF } })
        expect(outra.status()).toBe(422)
        expect((await outra.json()).message).toContain('resultado desconhecido')

        await page.goto('/fiscal/emissao')
        await page.getByRole('button', { name: 'Documentos emitidos' }).click()
        await expect(page.getByText(/nota\(s\) com resultado desconhecido/)).toBeVisible()
        const linha = page.getByRole('row').filter({ hasText: `/ ${nfce.numero}` })
        await expect(linha.getByText('Resultado desconhecido')).toBeVisible()
        await linha.getByRole('button', { name: 'Consultar situação' }).click()
        await expect(page.getByText('Situação na SEFAZ: Autorizada')).toBeVisible()
        await expect(linha.getByText('Autorizada')).toBeVisible()

        const resolvida = await (await request.get(`/api/fiscal/nfce/venda/${vendaId}`, { headers })).json()
        expect(resolvida.status).toBe('AUTORIZADA')
        expect(resolvida.chave).toBe(nfce.chave)
    })

    test('Sem resposta da SEFAZ: Consultar na própria janela do PDV conclui a venda fiscal', async ({ page, request }) => {
        const vendaId = await abrirVenda(request)
        await pagarEmDinheiro(page, vendaId)
        await page.getByLabel('CPF ou CNPJ do cliente').fill(CPF_SEM_RESPOSTA)
        await page.keyboard.press('Enter')

        const janela = page.getByRole('dialog', { name: 'Emissão da NFC-e' })
        await expect(janela.getByText('Sem resposta da SEFAZ')).toBeVisible()
        await page.keyboard.press('Enter')   // o foco está no "Consultar na SEFAZ"

        await expect(page.getByText(/NFC-e nº \d+ autorizada\. Imprimir o DANFE\?/)).toBeVisible()
        const nfce = await (await request.get(`/api/fiscal/nfce/venda/${vendaId}`, { headers })).json()
        expect(nfce.status).toBe('AUTORIZADA')
        // uma só nota para a venda: a consulta resolveu a mesma, sem nova emissão
        const h = new Date()
        const mes = `${h.getFullYear()}-${String(h.getMonth() + 1).padStart(2, '0')}`
        const docs = await (await request.get(`/api/fiscal/documentos?mes=${mes}&modelo=65`, { headers })).json()
        expect(docs.filter((d: { vendaId: number }) => d.vendaId === vendaId)).toHaveLength(1)
    })

    test('Número pulado aparece na numeração a inutilizar e é inutilizado pela tela', async ({ page, request }) => {
        // pula dois números: o próximo da série avança sem nota emitida
        const atual = await (await request.get('/api/fiscal/configuracao', { headers })).json()
        const pulado = atual.nfceProximoNumero
        const r = await request.put('/api/fiscal/configuracao', { headers, data: { ...atual, cscToken: null, nfceProximoNumero: pulado + 2 } })
        expect(r.ok(), await r.text()).toBeTruthy()
        // e não deixa voltar a numeração
        const volta = await request.put('/api/fiscal/configuracao', { headers, data: { ...atual, cscToken: null, nfceProximoNumero: 1 } })
        expect(volta.status()).toBe(422)

        await page.goto('/fiscal/emissao')
        await page.getByRole('button', { name: 'Documentos emitidos' }).click()
        const linha = page.getByRole('row').filter({ hasText: `${pulado} a ${pulado + 1}` })
        await expect(linha).toContainText('Sem documento')
        await linha.getByRole('button', { name: 'Inutilizar' }).click()
        await page.getByLabel('Justificativa').fill('Numeracao pulada no teste automatizado')
        await page.getByRole('button', { name: 'Pedir inutilização' }).click()
        await expect(page.getByText(`Números ${pulado} a ${pulado + 1} inutilizados.`)).toBeVisible()
        await expect(page.getByRole('row').filter({ hasText: `${pulado} a ${pulado + 1}` })).toHaveCount(0)
    })

    test('Produto sem NCM não pode mais ser gravado (a venda com produto antigo sem NCM é coberta no NfceServiceTest)', async ({ request }) => {
        const r = await request.put(`/api/estoque/produtos/${picanhaOriginal.id}`, { headers, data: { ...picanhaOriginal, ncm: null } })
        expect(r.status()).toBe(422)
        expect((await r.json()).message).toContain('NCM')
    })
})
