import { createHmac } from 'node:crypto'

const ALFABETO_BASE32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'

/** Código de 6 dígitos do aplicativo autenticador (RFC 6238) para o segredo em Base32. */
export function codigoTotp(segredo: string): string {
    const bits = [...segredo].map(c => ALFABETO_BASE32.indexOf(c).toString(2).padStart(5, '0')).join('')
    const chave = Buffer.from((bits.match(/.{8}/g) ?? []).map(b => parseInt(b, 2)))
    const passo = Buffer.alloc(8)
    passo.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30_000)))
    const hash = createHmac('sha1', chave).update(passo).digest()
    return String((hash.readUInt32BE(hash[hash.length - 1] & 0x0f) & 0x7fffffff) % 1_000_000).padStart(6, '0')
}
