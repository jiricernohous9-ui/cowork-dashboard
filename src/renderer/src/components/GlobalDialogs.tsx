import React, { useState, useEffect } from 'react';
import { useTranslation } from '../i18n';

export default function GlobalDialogs() {
  const { t } = useTranslation();
  const [toast, setToast] = useState<{ message: string; type: string } | null>(null);
  const [confirm, setConfirm] = useState<{ message: string; danger: boolean; resolve: (val: boolean) => void } | null>(null);
  const [prompt, setPrompt] = useState<{ message: string; defaultValue: string; resolve: (val: string | null) => void } | null>(null);
  const [promptValue, setPromptValue] = useState('');

  useEffect(() => {
    const handleToast = (e: Event) => {
      const customEvent = e as CustomEvent;
      setToast(customEvent.detail);
      setTimeout(() => setToast(null), 3500);
    };

    const handleConfirm = (e: Event) => {
      const customEvent = e as CustomEvent;
      setConfirm(customEvent.detail);
    };

    const handlePrompt = (e: Event) => {
      const customEvent = e as CustomEvent;
      setPrompt(customEvent.detail);
      setPromptValue(customEvent.detail.defaultValue || '');
    };

    window.addEventListener('show-toast', handleToast);
    window.addEventListener('show-confirm', handleConfirm);
    window.addEventListener('show-prompt', handlePrompt);

    return () => {
      window.removeEventListener('show-toast', handleToast);
      window.removeEventListener('show-confirm', handleConfirm);
      window.removeEventListener('show-prompt', handlePrompt);
    };
  }, []);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (confirm) {
        if (e.key === 'Enter') {
          e.preventDefault();
          handleConfirmAction(true);
        } else if (e.key === 'Escape') {
          e.preventDefault();
          handleConfirmAction(false);
        }
      } else if (prompt) {
        if (e.key === 'Enter') {
          e.preventDefault();
          handlePromptAction(promptValue);
        } else if (e.key === 'Escape') {
          e.preventDefault();
          handlePromptAction(null);
        }
      }
    };

    if (confirm || prompt) {
      window.addEventListener('keydown', handleKeyDown);
    }
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [confirm, prompt, promptValue]);

  const handleConfirmAction = (result: boolean) => {
    if (confirm) {
      confirm.resolve(result);
      setConfirm(null);
    }
  };

  const handlePromptAction = (result: string | null) => {
    if (prompt) {
      prompt.resolve(result);
      setPrompt(null);
    }
  };

  return (
    <>
      {toast && (
        <div className={`toast toast--${toast.type}`} style={{ zIndex: 9999, transition: 'all 0.3s ease' }}>
          {toast.message}
        </div>
      )}

      {confirm && (
        <div className="modal-backdrop" style={{ zIndex: 9998 }} onClick={(e) => e.target === e.currentTarget && handleConfirmAction(false)}>
          <div className="modal" style={{ maxWidth: '400px', textAlign: 'center' }}>
            <h3 className="modal__title" style={{ marginBottom: '16px' }}>{t('dialog_confirm_title')}</h3>
            <p style={{ color: 'var(--text-secondary)', marginBottom: '24px', fontSize: '14px' }}>
              {confirm.message}
            </p>
            <div style={{ display: 'flex', gap: '12px', justifyContent: 'center' }}>
              <button className="btn btn--ghost" onClick={() => handleConfirmAction(false)}>{t('dialog_cancel')}</button>
              <button 
                className={`btn ${confirm.danger ? 'btn--danger' : 'btn--primary'}`} 
                onClick={() => handleConfirmAction(true)}
                style={confirm.danger ? { background: 'var(--urgency-red)', color: '#fff', border: 'none' } : {}}
              >
                {t('dialog_confirm')}
              </button>
            </div>
          </div>
        </div>
      )}

      {prompt && (
        <div className="modal-backdrop" style={{ zIndex: 9998 }} onClick={(e) => e.target === e.currentTarget && handlePromptAction(null)}>
          <div className="modal" style={{ maxWidth: '400px', textAlign: 'center' }}>
            <h3 className="modal__title" style={{ marginBottom: '16px' }}>{t('dialog_prompt_title')}</h3>
            <p style={{ color: 'var(--text-secondary)', marginBottom: '16px', fontSize: '14px' }}>
              {prompt.message}
            </p>
            <input 
               className="input" 
               style={{ marginBottom: '24px', width: '100%', boxSizing: 'border-box' }}
               value={promptValue} 
               onChange={e => setPromptValue(e.target.value)} 
               autoFocus 
            />
            <div style={{ display: 'flex', gap: '12px', justifyContent: 'center' }}>
              <button className="btn btn--ghost" onClick={() => handlePromptAction(null)}>{t('dialog_cancel')}</button>
              <button className="btn btn--primary" onClick={() => handlePromptAction(promptValue)}>{t('dialog_confirm')}</button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
