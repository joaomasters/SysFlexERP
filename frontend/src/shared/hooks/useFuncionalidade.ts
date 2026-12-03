import { useQuery } from '@tanstack/react-query'
import { api } from '@/shared/api/axios'

/**
 * Liga/desliga de funcionalidades, controlado no backend em funcionalidades.yml (true = ligada).
 * Enquanto a lista não chegou, ou se falhar, tudo conta como desligado: o sistema segue como antes.
 */
export function useFuncionalidades() {
  return useQuery<Record<string, boolean>>({
    queryKey: ['funcionalidades'],
    queryFn: () => api.get('/funcionalidades', { silent: true } as never).then(r => r.data),
    staleTime: 5 * 60_000,
  })
}

export function useFuncionalidade(nome: string): boolean {
  const { data } = useFuncionalidades()
  return data?.[nome] === true
}
