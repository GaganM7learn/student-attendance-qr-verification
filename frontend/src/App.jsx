import { useEffect, useState } from 'react';
import { BrowserRouter, Navigate, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
import UserWebsite from './pages/UserWebsite';
import AdminDashboard from './pages/AdminDashboard';
import AdminLoginPage from './pages/AdminLoginPage';
import AnimatedBackground from './components/AnimatedBackground';
import ErrorBoundary from './components/ErrorBoundary';
import { api } from './services/api';

function ProtectedAdminRoute({
  admin,
  loggingOut,
  onAdminAuthenticated,
  onSessionInvalid,
  onLogoutSuccess,
}) {
  const [checking, setChecking] = useState(!admin && !loggingOut);

  useEffect(() => {
    if (admin || loggingOut) {
      setChecking(false);
      return undefined;
    }

    let active = true;
    async function verifySession() {
      try {
        const res = await api.getAdminSession();
        if (active && res?.authenticated) {
          onAdminAuthenticated(res.admin);
        }
      } catch (_) {
        if (active) {
          onSessionInvalid();
        }
      } finally {
        if (active) {
          setChecking(false);
        }
      }
    }

    verifySession();
    return () => {
      active = false;
    };
  }, [admin, loggingOut, onAdminAuthenticated, onSessionInvalid]);

  if (checking || loggingOut) {
    return (
      <div className="relative flex min-h-screen items-center justify-center bg-[#0d1117] text-[#f0fdf4]">
        <AnimatedBackground />
        <div className="relative z-10 flex items-center gap-3 rounded-2xl border border-[#10b981]/25 bg-[#161f29]/90 px-6 py-4 text-sm text-[#94a3b8]">
          <Loader2 className="h-5 w-5 animate-spin text-[#10b981]" />
          <span>{loggingOut ? 'Signing out...' : 'Verifying admin session...'}</span>
        </div>
      </div>
    );
  }

  if (!admin) {
    return <Navigate to="/admin/login" replace />;
  }

  return (
    <AdminDashboard
      admin={admin}
      onSessionInvalid={onSessionInvalid}
      onLogoutSuccess={onLogoutSuccess}
    />
  );
}

function AppRoutes() {
  const [admin, setAdmin] = useState(null);
  const [loggingOut, setLoggingOut] = useState(false);
  const location = useLocation();
  const navigate = useNavigate();

  useEffect(() => {
    if (loggingOut && location.pathname === '/') {
      setAdmin(null);
      setLoggingOut(false);
    }
  }, [loggingOut, location.pathname]);

  function handleLogoutSuccess() {
    setLoggingOut(true);
    navigate('/', { replace: true });
  }

  return (
    <Routes>
      <Route
        path="/"
        element={
          <UserWebsite
            isHostAuthenticated={Boolean(admin && !loggingOut)}
            onAdminAuthenticated={(data) => {
              setLoggingOut(false);
              setAdmin(data);
            }}
          />
        }
      />

      <Route
        path="/admin/login"
        element={
          admin && !loggingOut ? (
            <Navigate to="/admin" replace />
          ) : (
            <AdminLoginPage
              onAdminAuthenticated={(data) => {
                setLoggingOut(false);
                setAdmin(data);
              }}
            />
          )
        }
      />

      <Route
        path="/admin"
        element={
          <ProtectedAdminRoute
            admin={admin}
            loggingOut={loggingOut}
            onAdminAuthenticated={(data) => setAdmin(data)}
            onSessionInvalid={() => setAdmin(null)}
            onLogoutSuccess={handleLogoutSuccess}
          />
        }
      />

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <BrowserRouter>
        <AppRoutes />
      </BrowserRouter>
    </ErrorBoundary>
  );
}
