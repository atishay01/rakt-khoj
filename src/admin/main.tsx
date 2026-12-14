// The admin area at /admin/: sign-in, API keys, usage and the audit log. Not part of the offline app.
import { createRoot } from 'react-dom/client';
import '@fontsource-variable/inter-tight';
import './admin.css';
import { Admin } from './Admin.tsx';

createRoot(document.getElementById('root')!).render(<Admin />);
