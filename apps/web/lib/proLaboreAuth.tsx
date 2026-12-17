'use client'

import { createContext, useCallback, useContext, useEffect, useState, ReactNode } from 'react'
import { useRouter } from 'next/navigation'
import { proLaboreApi, ProLaboreUsuario, getUsuario, setUsuario, setToken, clearToken } from './proLaboreApi'

interface ProLaboreAuthCtx {
  usuario: ProLaboreUsuario | null
  loading: boolean
  login: (email: string, senha: string) => Promise<void>
  /** Sessão já autenticada por outro caminho (ex.: aceitar o convite do Social Media). */
  entrar: (token: string, usuario: ProLaboreUsuario) => void
  /** Busca de novo quem está logado (ex.: o gestor acabou de liberar um módulo). */
  recarregar: () => Promise<ProLaboreUsuario | null>
  logout: () => void
}

const ProLaboreAuthContext = createContext<ProLaboreAuthCtx | null>(null)

export function ProLaboreAuthProvider({ children }: { children: ReactNode }) {
  const [usuario, setUsuarioState] = useState<ProLaboreUsuario | null>(null)
  const [loading, setLoading] = useState(true)
  const router = useRouter()

  useEffect(() => {
    const cached = getUsuario()
    if (cached) {
      setUsuarioState(cached)
      proLaboreApi.auth.me().then(u => {
        setUsuarioState(u)
        setUsuario(u)
      }).catch((e: { status?: number }) => {
        // Só sai quando o acesso não vale mais (401/404). Limite de requisições
        // (429), queda de rede ou erro do servidor mantêm a sessão guardada.
        if (e?.status === 401 || e?.status === 404) {
          clearToken()
          setUsuarioState(null)
        }
      }).finally(() => setLoading(false))
    } else {
      setLoading(false)
    }
  }, [])

  async function login(email: string, senha: string) {
    const { token, usuario: u } = await proLaboreApi.auth.login(email, senha)
    entrar(token, u)
  }

  function entrar(token: string, u: ProLaboreUsuario) {
    setToken(token)
    setUsuario(u)
    setUsuarioState(u)
    // Depois do login, todo mundo abre na tela inicial do ARIES (Início › Início); social media no espaço dela.
    router.push(u.papel === 'SOCIAL_MEDIA' ? '/pro-labore/sm' : '/pro-labore/pergunte')
  }

  const recarregar = useCallback(async () => {
    try {
      const u = await proLaboreApi.auth.me()
      setUsuario(u)
      setUsuarioState(u)
      return u
    } catch { return null }
  }, [])

  function logout() {
    clearToken()
    setUsuarioState(null)
    router.push('/pro-labore/login')
  }

  return (
    <ProLaboreAuthContext.Provider value={{ usuario, loading, login, entrar, recarregar, logout }}>
      {children}
    </ProLaboreAuthContext.Provider>
  )
}

export function useProLaboreAuth() {
  const ctx = useContext(ProLaboreAuthContext)
  if (!ctx) throw new Error('useProLaboreAuth fora do ProLaboreAuthProvider')
  return ctx
}
