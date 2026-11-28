import { StrictMode, useLayoutEffect, useState } from 'react';
import ReactDOM from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App';
import './index.css';

registerSW({ immediate: true });

function ThemedApp() {
  const [theme, setTheme] = useState<'dark' | 'light'>(() => {
    try {
      return localStorage.getItem('crowbar:theme') === 'light' ? 'light' : 'dark';
    } catch (cause) {
      console.warn('Unable to read the CrowBar theme preference.', cause);
      return 'dark';
    }
  });
  const [storageError, setStorageError] = useState('');

  useLayoutEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);

  function toggleTheme() {
    const next = theme === 'dark' ? 'light' : 'dark';
    setTheme(next);
    try {
      localStorage.setItem('crowbar:theme', next);
      setStorageError('');
    } catch (cause) {
      console.warn('Unable to save the CrowBar theme preference.', cause);
      setStorageError('Theme preference could not be saved in this browser.');
    }
  }

  return (
    <>
      <div className="theme-control">
        <button className="theme-toggle" onClick={toggleTheme} type="button">
          {theme === 'dark' ? 'Light mode' : 'Dark mode'}
        </button>
        {storageError && <p className="theme-error" role="alert">{storageError}</p>}
      </div>
      <App />
    </>
  );
}

ReactDOM.createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ThemedApp />
  </StrictMode>
);
