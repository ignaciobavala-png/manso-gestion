import Cargando from './Cargando'
import { Navigate, useLocation } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import type { ReactNode } from 'react'

interface Props {
  children: ReactNode
  requiredRole?: 'owner' | 'control' | 'empleado'
}

export default function ProtectedRoute({ children, requiredRole }: Props) {
  const { session, role, isLoading } = useAuth()
  const location = useLocation()

  if (isLoading) {
    return (
      <div className="min-h-screen bg-black flex items-center justify-center">
        <Cargando />
      </div>
    )
  }

  // Sin sesión se pide el PIN y después se vuelve a esta pantalla (no a la de
  // siempre): así un link directo, como /cocina, deja a cada uno en la suya.
  if (!session) return <Navigate to={`/login?ir=${encodeURIComponent(location.pathname)}`} replace />

  // owner tiene acceso a todo lo de control
  if (requiredRole === 'owner' && role !== 'owner') {
    return <Navigate to="/admin/home" replace />
  }

  // control y owner tienen acceso a rutas de control; empleado no
  if (requiredRole === 'control' && role !== 'control' && role !== 'owner') {
    return <Navigate to="/admin/barra" replace />
  }

  return <>{children}</>
}
