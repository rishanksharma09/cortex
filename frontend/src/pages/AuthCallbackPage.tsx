import { useEffect, useRef } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
import { useAuth } from '../lib/auth';

export function AuthCallbackPage() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const { loginWithToken } = useAuth();
  const handledRef = useRef(false);

  useEffect(() => {
    if (handledRef.current) return;
    handledRef.current = true;

    const token = params.get('token');
    if (!token) {
      navigate('/login?error=missing_token', { replace: true });
      return;
    }

    loginWithToken(token)
      .then(() => navigate('/', { replace: true }))
      .catch(() => navigate('/login?error=session_failed', { replace: true }));
  }, [params, navigate, loginWithToken]);

  return (
    <div className="login-page">
      <div className="login-card" style={{ alignItems: 'center', textAlign: 'center' }}>
        <Loader2 size={20} className="spin" style={{ color: 'var(--text-secondary)' }} />
        <div style={{ fontSize: 13, color: 'var(--text-secondary)' }}>Completing sign-in…</div>
      </div>
    </div>
  );
}

