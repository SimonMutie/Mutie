import { createRoot } from 'react-dom/client';
import './styles.css';
import FieldApp from './field/FieldApp';
import { isNative } from './field/native';

// The duty officer console lives in The Lens (Duty of Care). This app is the field app only.
document.documentElement.classList.add('is-field');

createRoot(document.getElementById('root')!).render(<FieldApp />);

// The Android app carries its own files; the service worker is for the browser version.
if ('serviceWorker' in navigator && import.meta.env.PROD && !isNative) {
  navigator.serviceWorker.register('/sw.js').catch(() => { /* offline support unavailable */ });
}
