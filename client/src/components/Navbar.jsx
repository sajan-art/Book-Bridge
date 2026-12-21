import React, { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  BookOpen,
  Bell,
  Compass,
  LayoutDashboard,
  Library,
  LogOut,
  Menu,
  X,
  CheckCheck,
  User as UserIcon,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';
import { formatRelativeTime, getInitials } from '../lib/format.js';

export function Navbar() {
  const { user, notifications, unreadCount, logout, markNotificationRead, markAllNotificationsRead } = useAuth();
  const [notifOpen, setNotifOpen] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const notifRef = useRef(null);
  const location = useLocation();
  const navigate = useNavigate();

  useEffect(() => {
    const handleClick = (e) => {
      if (notifRef.current && !notifRef.current.contains(e.target)) {
        setNotifOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClick);
    return () => document.removeEventListener('mousedown', handleClick);
  }, []);

  useEffect(() => {
    setMobileOpen(false);
  }, [location.pathname]);

  const navLinkClass = (path) => {
    const active = path === '/' ? location.pathname === '/' : location.pathname.startsWith(path);
    return `inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl px-3 py-2 text-sm font-semibold transition ${
      active
        ? 'bg-forest text-white shadow-sm'
        : 'text-ink-muted hover:bg-forest-50 hover:text-forest'
    }`;
  };

  return (
    <header className="sticky top-0 z-40 border-b border-cream-border/80 bg-cream/95 backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-3 px-4 sm:px-6 lg:px-8">
        <Link to="/" className="flex shrink-0 items-center gap-2.5 group whitespace-nowrap">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-forest text-white shadow-sm transition group-hover:bg-forest-600">
            <BookOpen className="h-5 w-5" />
          </div>
          <div className="leading-tight">
            <div className="font-display text-lg font-bold tracking-tight text-forest">
              Book Bridge
            </div>
            <div className="text-[10px] font-semibold uppercase tracking-[0.14em] text-ink-subtle">
              Genesis Labs
            </div>
          </div>
        </Link>

        {/* Desktop Nav */}
        <nav className="hidden items-center gap-1.5 lg:flex">
          <Link to="/" className={navLinkClass('/')}>
            <Compass className="h-4 w-4" /> Explore Books
          </Link>
          {user && (
            <>
              <Link to="/owner" className={navLinkClass('/owner')}>
                <Library className="h-4 w-4" /> Owner Dashboard
              </Link>
              <Link to="/borrower" className={navLinkClass('/borrower')}>
                <LayoutDashboard className="h-4 w-4" /> Borrower Dashboard
              </Link>
            </>
          )}
        </nav>

        <div className="flex items-center gap-2">
          {user ? (
            <>
              {/* Notifications */}
              <div className="relative" ref={notifRef}>
                <button
                  type="button"
                  onClick={() => setNotifOpen((v) => !v)}
                  aria-label="Notifications"
                  className="relative inline-flex h-10 w-10 items-center justify-center rounded-xl border border-cream-border bg-white text-ink transition hover:border-forest/40 hover:text-forest"
                >
                  <Bell className="h-4.5 w-4.5" />
                  {unreadCount > 0 && (
                    <span className="absolute -right-1 -top-1 flex h-5 min-w-[20px] items-center justify-center rounded-full bg-red-600 px-1 text-[10px] font-bold text-white shadow-sm">
                      {unreadCount > 9 ? '9+' : unreadCount}
                    </span>
                  )}
                </button>

                {notifOpen && (
                  <div className="absolute right-0 mt-2 w-80 sm:w-96 overflow-hidden rounded-2xl border border-cream-border bg-white shadow-soft z-50">
                    <div className="flex items-center justify-between border-b border-cream-border px-4 py-3">
                      <span className="text-sm font-bold text-ink">
                        Notifications {unreadCount > 0 ? `(${unreadCount})` : ''}
                      </span>
                      {unreadCount > 0 && (
                        <button
                          type="button"
                          onClick={markAllNotificationsRead}
                          className="inline-flex items-center gap-1 text-xs font-semibold text-forest hover:underline"
                        >
                          <CheckCheck className="h-3.5 w-3.5" /> Mark all read
                        </button>
                      )}
                    </div>
                    <div className="max-h-96 overflow-y-auto divide-y divide-cream-border/60">
                      {notifications.length === 0 ? (
                        <p className="p-6 text-center text-sm text-ink-muted">
                          No notifications yet.
                        </p>
                      ) : (
                        notifications.map((n) => (
                          <button
                            key={n._id}
                            type="button"
                            onClick={async () => {
                              if (!n.read) await markNotificationRead(n._id);
                              setNotifOpen(false);
                              if (n.transaction) navigate(`/transactions/${n.transaction}`);
                            }}
                            className={`w-full px-4 py-3 text-left transition hover:bg-cream/60 ${
                              n.read ? 'bg-white' : 'bg-forest-50/60'
                            }`}
                          >
                            <div className="flex items-start justify-between gap-2">
                              <p className="text-xs font-bold text-ink">{n.title}</p>
                              <span className="shrink-0 text-[10px] text-ink-subtle">
                                {formatRelativeTime(n.createdAt)}
                              </span>
                            </div>
                            <p className="mt-0.5 text-xs leading-relaxed text-ink-muted">
                              {n.message}
                            </p>
                          </button>
                        ))
                      )}
                    </div>
                  </div>
                )}
              </div>

              {/* User pill */}
              <div className="hidden shrink-0 items-center gap-2 whitespace-nowrap rounded-xl border border-cream-border bg-white px-2.5 py-1.5 sm:flex">
                {user.avatarUrl ? (
                  <img
                    src={user.avatarUrl}
                    alt={user.name}
                    className="h-7 w-7 shrink-0 rounded-full object-cover"
                  />
                ) : (
                  <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-forest text-xs font-bold text-white">
                    {getInitials(user.name)}
                  </div>
                )}
                <div className="leading-tight">
                  <p className="text-xs font-bold text-ink">{user.name}</p>
                  <p className="hidden text-[10px] font-medium capitalize text-ink-subtle xl:block">
                    {user.role} · {user.location}
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => {
                  logout();
                  navigate('/');
                }}
                title="Log out"
                className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-cream-border bg-white text-ink-muted transition hover:border-red-200 hover:bg-red-50 hover:text-red-700"
              >
                <LogOut className="h-4 w-4" />
              </button>
            </>
          ) : (
            <Link to="/auth" className="bb-btn-primary">
              <UserIcon className="h-4 w-4" /> Sign In / Demo
            </Link>
          )}

          <button
            type="button"
            onClick={() => setMobileOpen((v) => !v)}
            className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-cream-border bg-white lg:hidden"
            aria-label="Toggle Menu"
          >
            {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
      </div>

      {/* Mobile Nav */}
      {mobileOpen && (
        <div className="border-t border-cream-border bg-cream px-4 py-3 lg:hidden space-y-1">
          <Link to="/" className={`${navLinkClass('/')} w-full`}>
            <Compass className="h-4 w-4" /> Explore Books
          </Link>
          {user ? (
            <>
              <Link to="/owner" className={`${navLinkClass('/owner')} w-full`}>
                <Library className="h-4 w-4" /> Owner Dashboard
              </Link>
              <Link to="/borrower" className={`${navLinkClass('/borrower')} w-full`}>
                <LayoutDashboard className="h-4 w-4" /> Borrower Dashboard
              </Link>
            </>
          ) : (
            <Link to="/auth" className={`${navLinkClass('/auth')} w-full`}>
              <UserIcon className="h-4 w-4" /> Sign In / Register
            </Link>
          )}
        </div>
      )}
    </header>
  );
}
