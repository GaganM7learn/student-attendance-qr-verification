import { Link, useNavigate } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import AnimatedBackground from '../components/AnimatedBackground';
import AdminLogin from '../components/AdminLogin';

export default function AdminLoginPage({ onAdminAuthenticated }) {
  const navigate = useNavigate();

  function handleSuccess(adminData) {
    onAdminAuthenticated?.(adminData);
    navigate('/admin', { replace: true });
  }

  return (
    <div className="relative flex min-h-screen flex-col items-center justify-center bg-[#0d1117] px-4 py-10 text-[#f0fdf4]">
      <AnimatedBackground />

      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-0 flex items-center justify-center"
      >
        <div className="h-80 w-80 rounded-full bg-[#10b981]/10 blur-3xl" />
      </div>

      <div className="relative z-10 w-full max-w-md space-y-5">
        <AdminLogin isOpen isModal={false} onSuccess={handleSuccess} />

        <div className="text-center">
          <Link
            to="/"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-[#94a3b8] transition hover:text-[#10b981]"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Return to Student Registration Portal
          </Link>
        </div>
      </div>
    </div>
  );
}
