import React, { Component, ErrorInfo, ReactNode } from 'react';
import { translate } from '../i18n';

interface Props {
  children?: ReactNode;
}

interface State {
  hasError: boolean;
  error: Error | null;
}

export default class ErrorBoundary extends Component<Props, State> {
  public state: State = {
    hasError: false,
    error: null
  };

  public static getDerivedStateFromError(error: Error): State {
    return { hasError: true, error };
  }

  public componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error('Uncaught error:', error, errorInfo);
  }

  public render() {
    if (this.state.hasError) {
      return (
        <div style={{
          display: 'flex', flexDirection: 'column', alignItems: 'center',
          justifyContent: 'center', height: '100vh', width: '100vw',
          backgroundColor: 'var(--bg-primary, #000)', color: 'var(--text-primary, #fff)',
          fontFamily: 'system-ui, sans-serif', padding: '24px', textAlign: 'center'
        }}>
          <h1 style={{ fontSize: '24px', marginBottom: '12px', color: 'var(--urgency-red, #ff453a)' }}>
            {translate('error_title')}
          </h1>
          <p style={{ color: 'var(--text-secondary, #a1a1aa)', marginBottom: '24px', maxWidth: '400px' }}>
            {translate('error_desc')}
          </p>
          <pre style={{
            background: 'var(--bg-card, #1c1c1e)', padding: '16px', borderRadius: '8px',
            fontSize: '12px', color: 'var(--text-dimmed, #636366)', overflowX: 'auto',
            maxWidth: '100%', marginBottom: '24px', textAlign: 'left'
          }}>
            {this.state.error?.message}
          </pre>
          <button 
            style={{
              background: 'var(--accent, #0a84ff)', color: '#fff', border: 'none',
              padding: '12px 24px', borderRadius: '8px', fontSize: '14px',
              fontWeight: 600, cursor: 'pointer'
            }}
            onClick={() => window.location.reload()}
          >
            {translate('error_restart')}
          </button>
        </div>
      );
    }

    return this.props.children;
  }
}
