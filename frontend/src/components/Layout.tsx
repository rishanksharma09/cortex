import { useState, type ReactNode } from 'react';
import { NavLink, useLocation, useNavigate } from 'react-router-dom';
import {
  Activity,
  Database,
  GitPullRequest,
  LayoutDashboard,
  LogOut,
  Menu,
  Moon,
  Sun,
  X,
  FolderGit2,
} from 'lucide-react';
import { useAuth } from '../lib/auth';

const NAV_ITEMS = [
  { to: '/', label: 'Overview', icon: LayoutDashboard, end: true },
  { to: '/repositories', label: 'Repositories', icon: FolderGit2 },
  { to: '/reviews', label: 'Reviews', icon: GitPullRequest },
  { to: '/memory', label: 'Memory', icon: Database },
  { to: '/system', label: 'System', icon: Activity },
];

function getSectionTitle(pathname: string): string {
  if (pathname === '/') return 'Overview';
  if (pathname.startsWith('/repositories/')) return 'Repository Detail';
  if (pathname.startsWith('/repositories')) return 'Repositories';
  if (pathname.startsWith('/reviews/')) return 'Review Report';
  if (pathname.startsWith('/reviews')) return 'Reviews';
  if (pathname.startsWith('/memory')) return 'Memory Explorer';
  if (pathname.startsWith('/system')) return 'System Health';
  return 'Cortex';
}

export function Layout({ children }: { children: ReactNode }) {
  const { user, logout } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const [menuOpen, setMenuOpen] = useState(false);
  const [theme, setTheme] = useState<'dark' | 'light'>(() =>
    document.documentElement.getAttribute('data-theme') === 'light' ? 'light' : 'dark'
  );

  const toggleTheme = () => {
    const next = theme === 'dark' ? 'light' : 'dark';
    setTheme(next);
    document.documentElement.setAttribute('data-theme', next);
    localStorage.setItem('cortex-theme', next);
  };

  const handleLogout = async () => {
    await logout();
    navigate('/login');
  };

  const initials = (user?.email || 'U').slice(0, 2).toUpperCase();

  return (
    <div className="shell">
      <aside className={`sidebar ${menuOpen ? 'open' : ''}`}>
        <div className="brand">
          <div className="brand-mark">cx</div>
          <span className="brand-name">Cortex</span>
          <span className="brand-tag">v1</span>
        </div>

        <nav className="nav">
          {NAV_ITEMS.map(({ to, label, icon: Icon, end }) => (
            <NavLink
              key={to}
              to={to}
              end={end}
              className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}
              onClick={() => setMenuOpen(false)}
            >
              <Icon size={15} strokeWidth={1.8} />
              <span>{label}</span>
            </NavLink>
          ))}
        </nav>

        <div className="sidebar-footer">
          <div className="user-row">
            <div className="avatar">{initials}</div>
            <div className="user-meta">
              <div className="user-email" title={user?.email}>
                {user?.email || 'GitHub User'}
              </div>
              <div className="user-org">
                org:{user?.organization_id ? user.organization_id.slice(0, 8) : '—'}
              </div>
            </div>
          </div>

          <div className="footer-actions">
            <button
              type="button"
              className="btn btn-sm"
              style={{ flex: 1 }}
              onClick={toggleTheme}
              title={`Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`}
            >
              {theme === 'dark' ? <Sun size={13} /> : <Moon size={13} />}
              <span>{theme === 'dark' ? 'Light' : 'Dark'}</span>
            </button>
            <button
              type="button"
              className="btn btn-sm btn-icon"
              onClick={handleLogout}
              title="Sign out"
              aria-label="Sign out"
            >
              <LogOut size={13} />
            </button>
          </div>
        </div>
      </aside>

      <div className="main-col">
        <header className="topbar">
          <div className="breadcrumb">
            <button
              type="button"
              className="btn btn-icon btn-ghost mobile-menu-btn"
              onClick={() => setMenuOpen((o) => !o)}
              aria-label="Toggle navigation"
            >
              {menuOpen ? <X size={16} /> : <Menu size={16} />}
            </button>
            <span>Cortex</span>
            <span>/</span>
            <strong>{getSectionTitle(location.pathname)}</strong>
          </div>
          <div className="mono" style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
            api-gateway :8000
          </div>
        </header>

        <main className="page">{children}</main>
      </div>
    </div>
  );
}

