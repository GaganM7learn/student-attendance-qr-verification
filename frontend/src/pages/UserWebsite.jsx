import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import AnimatedBackground from '../components/AnimatedBackground';
import Navbar from '../components/Navbar';
import RegistrationForm from '../components/RegistrationForm';
import AdminLogin from '../components/AdminLogin';

export default function UserWebsite({ isHostAuthenticated = false, onAdminAuthenticated }) {
  const [adminModalOpen, setAdminModalOpen] = useState(false);
  const navigate = useNavigate();

  function handleStarClick() {
    if (isHostAuthenticated) {
      navigate('/admin');
      return;
    }
    setAdminModalOpen(true);
  }

  function handleAdminSuccess(adminData) {
    setAdminModalOpen(false);
    if (onAdminAuthenticated) {
      onAdminAuthenticated(adminData);
    }
    navigate('/admin', { replace: true });
  }

  return (
    <div className="relative flex min-h-screen flex-col bg-transparent text-[#f0fdf4]">
      <AnimatedBackground />

      {/* Subtle emerald ambient radial glow (no blue gradients) */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-x-0 top-0 z-0 mx-auto h-[380px] max-w-3xl rounded-full bg-[radial-gradient(ellipse_at_center,rgba(16,185,129,0.16)_0%,rgba(16,185,129,0.03)_50%,transparent_75%)] blur-2xl"
      />

      {/* Discreet top-right corner host/admin star button */}
      <button
        type="button"
        onClick={handleStarClick}
        aria-label="Admin login"
        className="no-print fixed right-2.5 top-2.5 z-40 flex h-9 w-9 items-center justify-center rounded-full text-sm text-[#10b981]/45 transition duration-300 hover:bg-[#10b981]/10 hover:text-[#10b981] hover:drop-shadow-[0_0_8px_rgba(16,185,129,0.6)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#10b981] sm:right-3 sm:top-3"
      >
        ★
      </button>

      <Navbar variant="user" />

      <main className="relative z-10 flex flex-1 flex-col items-center justify-center px-3 py-6 sm:px-6 sm:py-12">
        <div className="nxgen-title-group mb-6 text-center sm:mb-8">
          <h1 className="nxgen-h1 font-display bg-gradient-to-r from-[#f0fdf4] via-[#10b981] to-[#a3e635] bg-clip-text font-extrabold tracking-tight text-transparent drop-shadow-[0_0_26px_rgba(16,185,129,0.34)]">
            Nxgen
          </h1>
          <h2 className="nxgen-h2 mt-2 font-bold uppercase tracking-[0.14em] text-[#f0fdf4] sm:tracking-[0.18em]">
            STUDENT REGISTRATION PORTAL
          </h2>
          <p className="mx-auto mt-2.5 max-w-md px-2 text-xs text-[#94a3b8] sm:mt-3 sm:text-base">
            Register your student information using the form below.
          </p>
        </div>

        <RegistrationForm />
      </main>

      <footer className="relative z-10 px-4 py-4 text-center text-[11px] text-[#94a3b8]/75 sm:py-5 sm:text-xs">
        <span>Nxgen Campus Identity &bull; Encrypted Registration Gateway</span>
      </footer>

      <AdminLogin
        isOpen={adminModalOpen}
        isModal
        onClose={() => setAdminModalOpen(false)}
        onSuccess={handleAdminSuccess}
      />
    </div>
  );
}
