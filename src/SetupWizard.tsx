import { useState } from 'react';
import { Button } from '@fluentui/react-components';
import { neon } from './client';

type Props = {
  userId: string;
  email: string;
  isAdmin: boolean;
  isMaintenanceAdmin: boolean;
  externalError: string;
  onRefresh: () => void;
  onSignOut: () => void;
};

export function SetupWizard({ userId, email, isAdmin, isMaintenanceAdmin, externalError, onRefresh, onSignOut }: Props) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function completeSetup() {
    if (!neon) return;
    setBusy(true);
    setError('');
    try {
      const result = await neon.rpc('complete_platform_setup');
      if (result.error) throw new Error(result.error.message);
      onRefresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Unable to complete setup.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="auth-page">
      <section className="auth-card setup-wizard">
        <div className="brand"><img alt="" height="40" src={`${import.meta.env.BASE_URL}crowbar-192.png`} width="40" /><span>CrowBar</span></div>
        <p className="eyebrow">INITIAL SETUP</p>
        <h1>{isAdmin ? 'Finish platform setup' : 'Authorize the administrator'}</h1>
        <ol className="setup-steps" aria-label="Setup progress">
          <li>1. Connect Neon</li>
          <li>2. Administrator</li>
          <li>3. Finish setup</li>
        </ol>
        <p className="muted">Signed in as {email}. {isAdmin && !isMaintenanceAdmin ? 'Your existing setup authorization is separate from the new platform administrator role.' : 'Platform administrators do not have workspace access.'}</p>
        {!isAdmin ? (
          <>
            <p>Ask a trusted database operator to authorize this account using its user ID. It must not be a workspace member:</p>
            <code className="setup-id">{userId}</code>
            <code className="setup-id">{`INSERT INTO public.platform_maintenance_admins (user_id) VALUES ('${userId.replaceAll("'", "''")}');`}</code>
            <p className="muted">The operator must verify the ID first. Never enter database credentials in CrowBar.</p>
            <Button appearance="primary" onClick={onRefresh} type="button">Check authorization</Button>
          </>
        ) : (
          <>
            <p className="muted">Finish the platform setup now. A separate user can sign in and create the first workspace afterwards.</p>
            <Button appearance="primary" className="button-wide" disabled={busy} onClick={() => void completeSetup()} type="button">
              {busy ? 'Finishing...' : 'Finish setup'}
            </Button>
          </>
        )}
        {(error || externalError) && <div className="error-message setup-error" role="alert">{error || externalError}</div>}
        <Button appearance="subtle" className="setup-signout" onClick={onSignOut} type="button">Sign out</Button>
      </section>
    </main>
  );
}
