import { useState, type FormEvent } from 'react';
import { Button, Checkbox, Input, Radio, RadioGroup } from '@fluentui/react-components';
import coreMigration from '../db/migrations/0001_crowbar_core.sql?raw';
import setupMigration from '../db/migrations/0002_installation_setup.sql?raw';
import maintenanceMigration from '../db/migrations/0003_platform_maintenance.sql?raw';
import directoryMigration from '../db/migrations/0004_platform_directory.sql?raw';
import invitationsMigration from '../db/migrations/0005_workspace_invitations.sql?raw';
import appsMigration from '../db/migrations/0006_workspace_apps.sql?raw';
import directoryDataMigration from '../db/migrations/0007_workspace_directory.sql?raw';
import transferMigration from '../db/migrations/0008_workspace_transfer.sql?raw';
import allocatMigration from '../db/migrations/0009_allocat_allocations.sql?raw';
import allocatLeaveMigration from '../db/migrations/0010_allocat_leave.sql?raw';
import allocatBatchMigration from '../db/migrations/0011_allocat_batch.sql?raw';
import { connectionConfig, connectionError, hasBrowserConnection, resetBrowserConnection, saveConnection, useDeploymentConnection } from './client';

type Props = { onCancel?: () => void };

export function ConnectionWizard({ onCancel }: Props) {
  const [step, setStep] = useState(0);
  const [authUrl, setAuthUrl] = useState(connectionConfig?.authUrl ?? '');
  const [dataApiUrl, setDataApiUrl] = useState(connectionConfig?.dataApiUrl ?? '');
  const [migrationsApplied, setMigrationsApplied] = useState(false);
  const [error, setError] = useState(connectionError);
  const [connectionMethod, setConnectionMethod] = useState<'browser' | 'deployment'>('browser');
  const [hasSavedConnection, setHasSavedConnection] = useState(hasBrowserConnection);
  const [confirmReset, setConfirmReset] = useState(false);
  const [wasReset, setWasReset] = useState(false);

  function connect(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    try {
      saveConnection({ authUrl: authUrl.trim(), dataApiUrl: dataApiUrl.trim() });
      window.location.reload();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Unable to save the connection in this browser.');
    }
  }

  function connectDeployment() {
    setError('');
    try {
      useDeploymentConnection();
      window.location.reload();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Unable to use the deployment connection.');
    }
  }

  function resetConnection() {
    setError('');
    try {
      resetBrowserConnection();
      setAuthUrl('');
      setDataApiUrl('');
      setMigrationsApplied(false);
      setConnectionMethod('browser');
      setHasSavedConnection(false);
      setConfirmReset(false);
      setWasReset(true);
      setStep(0);
    } catch (cause) {
      setError(cause instanceof Error ? `Unable to reset the browser connection: ${cause.message}` : 'Unable to reset the browser connection.');
    }
  }

  return (
    <main className="auth-page">
      <section className="auth-card setup-wizard">
        <div className="brand"><img alt="" height="40" src={`${import.meta.env.BASE_URL}crowbar-192.png`} width="40" /><span>CrowBar</span></div>
        <p className="eyebrow">CONNECTION SETUP · STEP {step + 1} OF 3</p>
        <ol className="setup-steps" aria-label="Connection setup progress">
          <li aria-current={step === 0 ? 'step' : undefined}>1. Neon services</li>
          <li aria-current={step === 1 ? 'step' : undefined}>2. Database</li>
          <li aria-current={step === 2 ? 'step' : undefined}>3. Connect</li>
        </ol>
        {step === 0 && (
          <>
            <h1>Prepare your Neon project</h1>
            <p className="muted">CrowBar uses Neon for sign-in and database access. You will need access to the Neon console for this setup.</p>
            <ol className="setup-instructions">
              <li>In the <a href="https://console.neon.tech/" target="_blank" rel="noreferrer">Neon console</a>, create or select a project and branch.</li>
              <li>Open <strong>Better Auth</strong> and enable Auth. In <strong>Postgres database → Data API</strong>, enable the Data API for the same branch and database and choose <strong>Use Neon Auth</strong>.</li>
              <li>Leave <strong>Grant public schema access</strong> unchecked: CrowBar's migrations provide the required grants.</li>
              <li>In Neon Auth, add this site's origin <code>{window.location.origin}</code> to the trusted domains. Enable email/password sign-in.</li>
            </ol>
            <p className="setup-note">Never enter a PostgreSQL connection string, database password, or API key in CrowBar. You will only need the two public service URLs.</p>
            {wasReset && <p className="setup-note" role="status">Browser connection cleared. Start the wizard again. If you reload before finishing, any deployment configuration will be used.</p>}
            {hasSavedConnection && (
              <div className="setup-reset">
                {!confirmReset ? (
                  <Button appearance="subtle" onClick={() => setConfirmReset(true)} type="button">Reset browser connection</Button>
                ) : (
                  <>
                    <p>Remove the saved URLs from this browser and restart the wizard? Database data, accounts, sessions, and deployment settings will not be changed.</p>
                    <div className="setup-actions">
                      <Button onClick={() => setConfirmReset(false)} type="button">Keep connection</Button>
                      <Button appearance="primary" onClick={resetConnection} type="button">Reset and restart</Button>
                    </div>
                  </>
                )}
              </div>
            )}
          </>
        )}
        {step === 1 && (
          <>
            <h1>Prepare the database</h1>
            <p className="muted">Using a trusted operator connection or the Neon SQL editor, run these migrations in order on the same database. Do not rerun migrations already applied to this database.</p>
            <ol className="setup-instructions">
              <li><a download="0001_crowbar_core.sql" href={`data:text/plain;charset=utf-8,${encodeURIComponent(coreMigration)}`}>Download core migration</a> and run it.</li>
              <li><a download="0002_installation_setup.sql" href={`data:text/plain;charset=utf-8,${encodeURIComponent(setupMigration)}`}>Download setup migration</a> and run it.</li>
              <li><a download="0003_platform_maintenance.sql" href={`data:text/plain;charset=utf-8,${encodeURIComponent(maintenanceMigration)}`}>Download platform administration migration</a> and run it.</li>
              <li><a download="0004_platform_directory.sql" href={`data:text/plain;charset=utf-8,${encodeURIComponent(directoryMigration)}`}>Download platform directory migration</a> and run it.</li>
              <li><a download="0005_workspace_invitations.sql" href={`data:text/plain;charset=utf-8,${encodeURIComponent(invitationsMigration)}`}>Download workspace invitations migration</a> and run it.</li>
              <li><a download="0006_workspace_apps.sql" href={`data:text/plain;charset=utf-8,${encodeURIComponent(appsMigration)}`}>Download workspace apps migration</a> and run it.</li>
              <li><a download="0007_workspace_directory.sql" href={`data:text/plain;charset=utf-8,${encodeURIComponent(directoryDataMigration)}`}>Download workspace records migration</a> and run it.</li>
              <li><a download="0008_workspace_transfer.sql" href={`data:text/plain;charset=utf-8,${encodeURIComponent(transferMigration)}`}>Download workspace import and export migration</a> and run it.</li>
              <li><a download="0009_allocat_allocations.sql" href={`data:text/plain;charset=utf-8,${encodeURIComponent(allocatMigration)}`}>Download AlloCat allocations migration</a> and run it.</li>
              <li><a download="0010_allocat_leave.sql" href={`data:text/plain;charset=utf-8,${encodeURIComponent(allocatLeaveMigration)}`}>Download AlloCat leave migration</a> and run it.</li>
              <li><a download="0011_allocat_batch.sql" href={`data:text/plain;charset=utf-8,${encodeURIComponent(allocatBatchMigration)}`}>Download AlloCat batch allocation migration</a> and run it.</li>
              <li>In <strong>Postgres database → Data API</strong>, select <strong>Refresh schema cache</strong>.</li>
            </ol>
            <Checkbox checked={migrationsApplied} className="setup-checkbox" label="The required migrations have been applied successfully." onChange={(_, data) => setMigrationsApplied(data.checked === true)} />
            <p className="muted">CrowBar cannot apply or verify these migrations before sign-in. If the SQL editor reports an error, resolve it before continuing.</p>
          </>
        )}
        {step === 2 && (
          <>
            <h1>Choose how to connect</h1>
            <p className="muted">Copy the Auth Base URL from <strong>Settings → Better Auth → Project Info</strong> and the API URL from <strong>Postgres database → Data API → API</strong>. Use only endpoints you trust: your account credentials will be sent to the Auth URL.</p>
            <fieldset className="connection-method">
              <legend>Where should the URLs be configured?</legend>
              <RadioGroup onChange={(_, data) => {
                if (data.value === 'browser' || data.value === 'deployment') setConnectionMethod(data.value);
                setError('');
              }} value={connectionMethod}>
                <Radio label="This browser only" value="browser" />
                <Radio label="Configuration file or deployment" value="deployment" />
              </RadioGroup>
            </fieldset>
            {connectionMethod === 'browser' ? (
            <form className="form-stack" onSubmit={connect}>
              <label>Neon Auth URL
                <Input autoComplete="url" onChange={(event) => setAuthUrl(event.target.value)} placeholder="https://...neon.tech/.../auth" required type="url" value={authUrl} />
              </label>
              <label>Neon Data API URL
                <Input autoComplete="url" onChange={(event) => setDataApiUrl(event.target.value)} placeholder="https://...neon.tech/.../rest/v1" required type="url" value={dataApiUrl} />
              </label>
              <p className="setup-note">The URLs are saved only in this browser and override deployment URLs here. Other browsers must configure their own URLs unless the deployment provides them.</p>
              {error && <p className="error-message" role="alert">{error}</p>}
              <Button appearance="primary" className="button-wide" type="submit">Save and continue to sign in</Button>
            </form>
            ) : (
              <>
                <p className="setup-note">These URLs are public: anyone can inspect them in the built site. Never put passwords, database connection strings, API keys, or other secrets in <code>VITE_*</code> variables. Database access must be protected by grants and row-level security.</p>
                <ol className="setup-instructions">
                  <li><strong>Local development:</strong> add the two lines below to <code>.env.local</code> in the project root. If the file exists, preserve its other contents. Restart the Vite development server.</li>
                  <li><strong>GitHub Pages:</strong> in repository Settings → Secrets and variables → Actions → Variables, create these two variables with the public URLs. Run the Pages workflow again and wait for deployment; a local file does not configure GitHub Pages.</li>
                </ol>
                <pre className="setup-config"><code>{'VITE_NEON_AUTH_URL=https://YOUR_AUTH_URL\nVITE_NEON_DATA_API_URL=https://YOUR_DATA_API_URL'}</code></pre>
                <p className="muted">After restarting or redeploying, reopen this page. If you previously saved URLs in this browser, choose this path again and use the button below to remove that browser override. Other browsers use the deployment URLs unless they have their own override.</p>
                {error && <p className="error-message setup-error" role="alert">{error}</p>}
                <Button appearance="primary" className="button-wide" onClick={connectDeployment} type="button">Use deployment configuration</Button>
              </>
            )}
            <p className="muted setup-followup">After sign-in, authorize the platform administrator and finish setup. A separate user can create the first workspace. Saving or selecting URLs does not test the connection.</p>
          </>
        )}
        {error && step !== 2 && <p className="error-message setup-error" role="alert">{error}</p>}
        <div className="setup-actions">
          {step > 0 && <Button onClick={() => setStep(step - 1)} type="button">Back</Button>}
          {step < 2 && <Button appearance="primary" disabled={step === 1 && !migrationsApplied} onClick={() => setStep(step + 1)} type="button">Continue</Button>}
          {onCancel && !wasReset && <Button appearance="subtle" onClick={onCancel} type="button">Cancel</Button>}
        </div>
      </section>
    </main>
  );
}
