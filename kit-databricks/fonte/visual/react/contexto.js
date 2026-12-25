import { createContext, useContext } from 'react'
export const Contexto = createContext(null)
export const useContextoLocal = () => useContext(Contexto)
