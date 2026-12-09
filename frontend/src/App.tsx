import React from 'react'
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { AuthProvider, getDefaultRouteForRole, useAuth } from './context/AuthContext'
import { AppLayout } from './components/AppLayout'
import { LoginPage } from './pages/LoginPage'
import { ProfilePage } from './pages/ProfilePage'
import { ContractorDashboard } from './pages/ContractorDashboard'
import { NewApplicationPage } from './pages/NewApplicationPage'
import { MunicipalDashboard } from './pages/MunicipalDashboard'
import { UtilityDashboard } from './pages/UtilityDashboard'
import { InspectorDashboard } from './pages/InspectorDashboard'
import { CitizenPortalPage } from './pages/CitizenPortalPage'
import { GisMapPage } from './pages/GisMapPage'
import { ExcavationPassportPage } from './pages/ExcavationPassportPage'
import { UserRole } from './types'

function ProtectedRoute({
  children,
  roles,
}: {
  children: React.ReactNode
  roles?: UserRole[]
}) {
  const { user, loading } = useAuth()
  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 text-sm text-slate-500">
        Loading RoadSync session...
      </div>
    )
  }
  if (!user) {
    return <Navigate to="/login" replace />
  }
  if (roles && !roles.includes(user.role)) {
    return <Navigate to={getDefaultRouteForRole(user.role)} replace />
  }
  return <AppLayout>{children}</AppLayout>
}

function PublicLayoutRoute({ children }: { children: React.ReactNode }) {
  return <AppLayout>{children}</AppLayout>
}

function HomeRedirect() {
  const { user, loading } = useAuth()
  if (loading) return null
  if (!user) return <Navigate to="/login" replace />
  return <Navigate to={getDefaultRouteForRole(user.role)} replace />
}

export default function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/" element={<HomeRedirect />} />
          <Route path="/login" element={<LoginPage />} />

          {/* Role-specific dashboards */}
          <Route
            path="/municipal"
            element={
              <ProtectedRoute roles={['municipal_officer']}>
                <MunicipalDashboard />
              </ProtectedRoute>
            }
          />
          <Route
            path="/contractor"
            element={
              <ProtectedRoute roles={['contractor']}>
                <ContractorDashboard />
              </ProtectedRoute>
            }
          />
          <Route
            path="/contractor/new"
            element={
              <ProtectedRoute roles={['contractor']}>
                <NewApplicationPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/utility"
            element={
              <ProtectedRoute roles={['utility_officer', 'bescom_officer']}>
                <UtilityDashboard />
              </ProtectedRoute>
            }
          />
          <Route
            path="/inspector"
            element={
              <ProtectedRoute roles={['field_inspector']}>
                <InspectorDashboard />
              </ProtectedRoute>
            }
          />
          <Route
            path="/profile"
            element={
              <ProtectedRoute>
                <ProfilePage />
              </ProtectedRoute>
            }
          />

          {/* Publicly accessible civic transparency routes (also usable while signed in) */}
          <Route
            path="/citizen"
            element={
              <PublicLayoutRoute>
                <CitizenPortalPage />
              </PublicLayoutRoute>
            }
          />
          <Route
            path="/map"
            element={
              <PublicLayoutRoute>
                <GisMapPage />
              </PublicLayoutRoute>
            }
          />
          <Route
            path="/passport"
            element={
              <PublicLayoutRoute>
                <ExcavationPassportPage />
              </PublicLayoutRoute>
            }
          />

          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  )
}
