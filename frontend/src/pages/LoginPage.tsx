import { useSearchParams } from 'react-router-dom';
import { Github, AlertCircle } from 'lucide-react';

export function LoginPage() {
  const [params] = useSearchParams();
  const error = params.get('error');

  return (
    <div className="login-page">
      <div className="login-card">
        <div className="login-brand">
          <div className="brand-mark">cx</div>
          <span className="brand-name" style={{ fontSize: 15 }}>
            Cortex
          </span>
        </div>

        <div>
          <h1 className="login-title">Sign in to review console</h1>
          <p className="login-desc" style={{ marginTop: 6 }}>
            Manage connected repositories, inspect multi-agent PR reviews, query indexed docs and
            AST graphs, and submit finding feedback.
          </p>
        </div>

        {error && (
          <div className="banner banner-danger">
            <AlertCircle size={15} style={{ flexShrink: 0, marginTop: 1 }} />
            <span>Authentication failed: {error}</span>
          </div>
        )}

        <a href="/api/v1/auth/github/login" className="btn btn-primary" style={{ height: 38, width: '100%' }}>
          <Github size={16} />
          <span>Continue with GitHub</span>
        </a>

        <div className="login-meta">
          <span>Authenticates via auth-service (GitHub OAuth + RS256 JWT)</span>
          <span>Requires GitHub App installation for webhook reviews</span>
        </div>
      </div>
    </div>
  );
}

