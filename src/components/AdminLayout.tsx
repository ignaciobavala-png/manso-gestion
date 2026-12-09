import { Outlet } from 'react-router-dom'
import BottomNav from './BottomNav'
import Background from './Background'
import { AppStoreInitializer } from '../store/useAppStoreInit'
import { useAuth } from '../context/AuthContext'

export default function AdminLayout() {
  const { role } = useAuth()
  return (
    <Background>
      {/* Comandas y Cocina leen lo suyo: la cuenta de BLUR no carga los datos
          de Manso (ventas, entradas, eventos), que además no puede leer. */}
      {role !== 'blur' && <AppStoreInitializer />}
      <Outlet />
      <BottomNav />
    </Background>
  )
}
