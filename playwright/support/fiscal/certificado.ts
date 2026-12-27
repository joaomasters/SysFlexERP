import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

/** Certificado A1 autoassinado, só para teste. */
export const CERTIFICADO_TESTE = {
    arquivo: fileURLToPath(new URL('./a1-teste.pfx', import.meta.url)),
    senha: 'senha123',
    titular: 'LOJA TESTE LTDA:11222333000181',
}

export const lerCertificadoTeste = () => readFileSync(CERTIFICADO_TESTE.arquivo)
