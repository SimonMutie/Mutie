import { createRoot } from 'react-dom/client';
import './styles.css';
import FieldApp from './field/FieldApp';

// The duty officer console lives in The Lens (Duty of Care). This app is the field app only.
document.documentElement.classList.add('is-field');

createRoot(document.getElementById('root')!).render(<FieldApp />);

if ('serviceWorker' in navigator && import.meta.env.PROD) {
  navigator.serviceWorker.register('/sw.js').catch(() => { /* offline support unavailable */ });
}
