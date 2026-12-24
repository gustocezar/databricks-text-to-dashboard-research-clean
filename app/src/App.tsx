import { Navigate, Routes, Route, useLocation } from 'react-router'
import Home from './pages/Home'

function RedirectHome() {
  const { search } = useLocation()
  return <Navigate to={{ pathname: '/', search }} replace />
}

export default function App() {
  return (
    <Routes>
      <Route path="/" element={<Home />} />
      <Route path="*" element={<RedirectHome />} />
    </Routes>
  )
}
