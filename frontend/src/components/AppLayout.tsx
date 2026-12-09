import React, { useEffect, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import {
  AlertTriangle,
  Bell,
  BookOpen,
  Building2,
  CheckCircle2,
  ClipboardCheck,
  FilePlus2,
  FileText,
  HardHat,
  LogOut,
  Map as MapIcon,
  Menu,
  MessageSquareWarning,
  ShieldCheck,
  UserCircle2,
  Users,
  X,
  Zap,
} from 'lucide-react'
import { getRoleLabel, useAuth } from '../context/AuthContext'
import { apiRequest } from '../lib/api'
import { NotificationItem } from '../types'

interface NavItem {
  label: string
  to: string
  icon: React.ComponentType<{ className?: string }>
}

export function AppLayout({ children }: { children: React.ReactNode }) {
  const { user, demoMode, logout } = useAuth()
  const location = useLocation()
  const navigate = useNavigate()
  const [sidebarOpen, setSidebarOpen] = useState(false)
  const [notifOpen, setNotifOpen] = useState(false)
  const [notifications, setNotifications] = useState<NotificationItem[]>([])
  const [unreadCount, setUnreadCount] = useState(0)

  const loadNotifications = async () => {
    if (!user) return
    try {
      const data = await apiRequest<{ notifications: NotificationItem[]; unread_count: number }>(
        '/notifications'
      )
      setNotifications(data.notifications)
      setUnreadCount(data.unread_count)
    } catch {
      // ignore
    }
  }

  useEffect(() => {
    loadNotifications()
  }, [user, location.pathname])

  const markAllRead = async () => {
    try {
      await apiRequest('/notifications/read-all', { method: 'POST' })
      setUnreadCount(0)
      setNotifications((prev) => prev.map((n) => ({ ...n, is_read: true })))
    } catch {
      // ignore
    }
  }

  const getNavItems = (): NavItem[] => {
    if (!user) {
      return [
        { label: 'Citizen Portal', to: '/citizen', icon: Users },
        { label: 'Public GIS Map', to: '/map', icon: MapIcon },
        { label: 'Excavation Passport', to: '/passport', icon: BookOpen },
      ]
    }
    switch (user.role) {
      case 'municipal_officer':
        return [
          { label: 'Corporation Overview', to: '/municipal', icon: Building2 },
          { label: 'GIS Excavation Map', to: '/map', icon: MapIcon },
          { label: 'Excavation Passport', to: '/passport', icon: BookOpen },
          { label: 'Citizen Portal View', to: '/citizen', icon: Users },
          { label: 'My Profile', to: '/profile', icon: UserCircle2 },
        ]
      case 'contractor':
        return [
          { label: 'Contractor Dashboard', to: '/contractor', icon: HardHat },
          { label: 'New Application', to: '/contractor/new', icon: FilePlus2 },
          { label: 'GIS Excavation Map', to: '/map', icon: MapIcon },
          { label: 'Excavation Passport', to: '/passport', icon: BookOpen },
          { label: 'My Profile', to: '/profile', icon: UserCircle2 },
        ]
      case 'utility_officer':
      case 'bescom_officer':
        return [
          {
            label: user.role === 'bescom_officer' ? 'BESCOM Clearance Desk' : 'Utility Clearance Desk',
            to: '/utility',
            icon: Zap,
          },
          { label: 'GIS & Utility Assets', to: '/map', icon: MapIcon },
          { label: 'Excavation Passport', to: '/passport', icon: BookOpen },
          { label: 'My Profile', to: '/profile', icon: UserCircle2 },
        ]
      case 'field_inspector':
        return [
          { label: 'Inspector Workbench', to: '/inspector', icon: ClipboardCheck },
          { label: 'GIS Excavation Map', to: '/map', icon: MapIcon },
          { label: 'Excavation Passport', to: '/passport', icon: BookOpen },
          { label: 'My Profile', to: '/profile', icon: UserCircle2 },
        ]
      case 'citizen':
        return [
          { label: 'Citizen Portal', to: '/citizen', icon: Users },
          { label: 'Public GIS Map', to: '/map', icon: MapIcon },
          { label: 'Excavation Passport', to: '/passport', icon: BookOpen },
          { label: 'My Profile', to: '/profile', icon: UserCircle2 },
        ]
      default:
        return []
    }
  }

  const navItems = getNavItems()

  const handleLogout = async () => {
    await logout()
    navigate('/login')
  }

  return (
    <div className="min-h-screen flex bg-slate-50">
      {/* Mobile overlay */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 bg-slate-900/50 z-30 lg:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      {/* Dark Navy Sidebar */}
      <aside
        className={`fixed lg:static inset-y-0 left-0 z-40 w-64 bg-navy-900 text-slate-200 flex flex-col transition-transform duration-200 ${
          sidebarOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'
        }`}
      >
        <div className="h-16 px-5 flex items-center justify-between border-b border-slate-800">
          <Link to={user ? navItems[0]?.to || '/' : '/citizen'} className="flex items-center gap-2.5">
            <div className="h-8 w-8 rounded bg-blue-600 flex items-center justify-center text-white font-bold text-sm">
              RS
            </div>
            <div>
              <div className="text-sm font-semibold text-white tracking-tight">RoadSync</div>
              <div className="text-[11px] text-slate-400 leading-none">Civic Excavation Grid</div>
            </div>
          </Link>
          <button
            className="lg:hidden text-slate-400 hover:text-white"
            onClick={() => setSidebarOpen(false)}
            aria-label="Close navigation"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto">
          {navItems.map((item) => {
            const Icon = item.icon
            const active =
              location.pathname === item.to ||
              (item.to !== '/' && item.to !== '/contractor' && location.pathname.startsWith(item.to + '/'))
            return (
              <Link
                key={item.to}
                to={item.to}
                onClick={() => setSidebarOpen(false)}
                className={`flex items-center gap-3 px-3 py-2.5 rounded-md text-sm font-medium transition ${
                  active
                    ? 'bg-blue-700 text-white'
                    : 'text-slate-300 hover:bg-navy-800 hover:text-white'
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span>{item.label}</span>
              </Link>
            )
          })}
        </nav>

        <div className="p-4 border-t border-slate-800">
          {user ? (
            <div className="space-y-3">
              <div className="px-2">
                <div className="text-xs font-semibold text-white truncate">{user.full_name}</div>
                <div className="text-[11px] text-slate-400 truncate">{getRoleLabel(user.role)}</div>
                {user.department && (
                  <div className="text-[11px] text-blue-300 truncate mt-0.5">{user.department}</div>
                )}
              </div>
              <button
                onClick={handleLogout}
                className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-md bg-navy-800 hover:bg-slate-700 text-slate-200 text-xs font-medium transition"
              >
                <LogOut className="h-3.5 w-3.5" />
                Sign Out
              </button>
            </div>
          ) : (
            <Link
              to="/login"
              className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-md bg-blue-700 hover:bg-blue-600 text-white text-xs font-medium transition"
            >
              <ShieldCheck className="h-4 w-4" />
              Officer / Contractor Login
            </Link>
          )}
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        {demoMode && (
          <div className="bg-amber-50 border-b border-amber-200 px-4 py-1.5 text-xs text-amber-900 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <AlertTriangle className="h-3.5 w-3.5 text-amber-700 shrink-0" />
              <span>
                <strong>Prototype Demo Mode:</strong> Running with local SQLite demo data (not connected to a live government system or Supabase cloud).
              </span>
            </div>
            <Link to="/passport" className="text-amber-800 underline font-medium whitespace-nowrap">
              Excavation Passport
            </Link>
          </div>
        )}

        {/* Top Bar */}
        <header className="h-14 bg-white border-b border-slate-200 px-4 lg:px-6 flex items-center justify-between sticky top-0 z-20">
          <div className="flex items-center gap-3">
            <button
              className="lg:hidden p-1.5 rounded-md text-slate-600 hover:bg-slate-100"
              onClick={() => setSidebarOpen(true)}
              aria-label="Open navigation"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="text-sm font-semibold text-slate-800">
              RoadSync — Road Excavation Management System
            </div>
          </div>

          <div className="flex items-center gap-3">
            {user && (
              <div className="relative">
                <button
                  onClick={() => setNotifOpen((o) => !o)}
                  className="relative p-2 rounded-md text-slate-600 hover:bg-slate-100 transition"
                  aria-label="Notifications"
                >
                  <Bell className="h-5 w-5" />
                  {unreadCount > 0 && (
                    <span className="absolute top-1 right-1 h-4 min-w-[16px] px-1 rounded-full bg-red-600 text-white text-[10px] font-semibold flex items-center justify-center">
                      {unreadCount}
                    </span>
                  )}
                </button>

                {notifOpen && (
                  <div className="absolute right-0 mt-2 w-80 sm:w-96 bg-white border border-slate-200 rounded-lg shadow-lg z-50">
                    <div className="px-4 py-2.5 border-b border-slate-200 flex items-center justify-between">
                      <span className="text-xs font-semibold text-slate-800 uppercase tracking-wider">
                        Notifications ({unreadCount} unread)
                      </span>
                      {unreadCount > 0 && (
                        <button
                          onClick={markAllRead}
                          className="text-xs text-blue-700 hover:underline font-medium"
                        >
                          Mark all read
                        </button>
                      )}
                    </div>
                    <div className="max-h-80 overflow-y-auto divide-y divide-slate-100">
                      {notifications.length === 0 ? (
                        <div className="p-4 text-xs text-slate-500 text-center">No notifications yet.</div>
                      ) : (
                        notifications.map((n) => (
                          <div
                            key={n.id}
                            className={`px-4 py-3 text-xs ${n.is_read ? 'bg-white' : 'bg-blue-50/50'}`}
                          >
                            <div className="flex items-start justify-between gap-2">
                              <span className="font-semibold text-slate-800">{n.title}</span>
                              {!n.is_read && <span className="h-2 w-2 rounded-full bg-blue-600 mt-1 shrink-0" />}
                            </div>
                            <p className="text-slate-600 mt-1">{n.message}</p>
                            <div className="text-[10px] text-slate-400 mt-1">
                              {new Date(n.created_at).toLocaleString()}
                            </div>
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                )}
              </div>
            )}

            {user ? (
              <Link
                to="/profile"
                className="hidden sm:flex items-center gap-2 px-2.5 py-1.5 rounded-md border border-slate-200 hover:bg-slate-50 text-xs"
              >
                <span className="font-medium text-slate-800">{user.full_name}</span>
                <span className="text-slate-400">|</span>
                <span className="text-slate-600">{getRoleLabel(user.role)}</span>
              </Link>
            ) : (
              <Link to="/login" className="civic-btn-primary text-xs py-1.5 px-3">
                Sign In
              </Link>
            )}
          </div>
        </header>

        <main className="flex-1 p-4 lg:p-6 max-w-7xl w-full mx-auto">{children}</main>
      </div>
    </div>
  )
}
