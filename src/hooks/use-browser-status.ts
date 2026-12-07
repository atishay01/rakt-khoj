import { useEffect, useState } from 'react';

// Chrome's install prompt event, which the DOM library does not describe.
interface InstallPromptEvent extends Event {
  prompt(): Promise<void>;
}

// Whether the browser is online, and the install offer when the browser makes one.
export function useBrowserStatus() {
  const [online, setOnline] = useState(() => navigator.onLine !== false);
  const [installPrompt, setInstallPrompt] = useState<InstallPromptEvent | null>(null);

  useEffect(() => {
    const connection = () => setOnline(navigator.onLine);
    const offerInstall = (event: Event) => {
      event.preventDefault();
      setInstallPrompt(event as InstallPromptEvent);
    };
    const installed = () => setInstallPrompt(null);
    const listeners: [string, EventListener][] = [
      ['online', connection],
      ['offline', connection],
      ['beforeinstallprompt', offerInstall],
      ['appinstalled', installed],
    ];
    listeners.forEach(([name, listener]) => window.addEventListener(name, listener));
    return () => listeners.forEach(([name, listener]) => window.removeEventListener(name, listener));
  }, []);

  const install = installPrompt
    ? () => {
        installPrompt.prompt();
        setInstallPrompt(null);
      }
    : null;

  return { online, install };
}
