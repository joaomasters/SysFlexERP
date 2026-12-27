import type { APIResponse } from '@playwright/test'
import { test, expect } from '../../fixtures'

/*
 Consulta SQL do SUPER_ADMIN contra o Postgres de verdade: lê os dados da empresa, mas não lê
 senhas/tokens, tabelas da plataforma nem o schema de outra empresa, e não altera nada.
*/
async function esperarRecusa(resposta: APIResponse, sql: string, motivo: RegExp) {
    expect(resposta.status(), sql).toBe(422)
    expect((await resposta.json()).message, sql).toMatch(motivo)
}

test.describe('Consulta SQL (SUPER_ADMIN)', () => {
    test('Deve ler os dados da empresa, inclusive o que não é segredo em tabela com segredo', async ({ manutencaoApi }) => {
        const produtos = await manutencaoApi.consultarSql('SELECT codigo_interno, nome, ncm FROM produtos ORDER BY id LIMIT 3;')
        expect(produtos.colunas).toEqual(['codigo_interno', 'nome', 'ncm'])
        expect(produtos.linhas.length).toBeGreaterThan(0)

        const usuarios = await manutencaoApi.tentarSql('SELECT id, login FROM usuarios LIMIT 1')
        expect(usuarios.ok(), await usuarios.text()).toBeTruthy()
    })

    test('Não deve ler segredo, tabela da plataforma nem outra empresa', async ({ manutencaoApi }) => {
        await test.step('Recusar segredos e tabelas da plataforma', async () => {
            for (const sql of [
                'SELECT senha_hash FROM usuarios',
                'SELECT certificado_cripto FROM configuracao_fiscal',
                'SELECT access_token_cripto FROM pagamento_provedor_config',
                'SELECT * FROM usuarios',
                'SELECT * FROM tenants',
                'SELECT * FROM public.tenants',
            ]) await esperarRecusa(await manutencaoApi.tentarSql(sql), sql, /Sem acesso/)
        })

        await test.step('Recusar os dados de outra empresa', async () => {
            const { linhas } = await manutencaoApi.consultarSql(
                "SELECT nspname FROM pg_namespace WHERE nspname LIKE 'tenant_%' ORDER BY nspname LIMIT 1")
            test.skip(linhas.length === 0, 'Sem outra empresa no banco de teste')
            const sql = `SELECT count(*) FROM "${linhas[0][0]}".produtos`
            await esperarRecusa(await manutencaoApi.tentarSql(sql), sql, /Sem acesso/)
        })
    })

    test('Não deve alterar nada nem trocar de usuário do banco', async ({ manutencaoApi }) => {
        const recusas: [sql: string, motivo: RegExp][] = [
            ['UPDATE produtos SET ncm = NULL', /Só é permitido consultar/],
            ['SELECT 1; DELETE FROM produtos', /Uma consulta por vez/],
            ['WITH x AS (DELETE FROM produtos RETURNING id) SELECT * FROM x', /Só é permitido consultar|Sem acesso/],
            ["SELECT set_config('role', 'acougue', false)", /.+/],
            ["SELECT pg_read_file('postgresql.conf')", /.+/],
        ]
        for (const [sql, motivo] of recusas) await esperarRecusa(await manutencaoApi.tentarSql(sql), sql, motivo)
    })

    test('Deve executar o exemplo pela tela e recusar comando que altera dados', async ({ menu, consultaSqlPage, evidencia }) => {
        await test.step('Executar um dos exemplos', async () => {
            await menu.abrirInicio()
            await menu.ir('Consulta SQL')
            await consultaSqlPage.usarExemplo('Quantos produtos sem NCM por tipo')
            await consultaSqlPage.executar()
            await expect(consultaSqlPage.resultado).toContainText('tipo_produto')
            await expect(consultaSqlPage.btnBaixarCsv).toBeVisible()
            await evidencia('01 - Resultado da consulta')
        })

        await test.step('Recusar um DELETE', async () => {
            await consultaSqlPage.executar('DELETE FROM produtos')
            await expect(consultaSqlPage.erro).toContainText('Só é permitido consultar')
            await evidencia('02 - Comando recusado')
        })
    })
})
