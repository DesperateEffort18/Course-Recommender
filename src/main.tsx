import '@fontsource-variable/inter';
import '@fontsource-variable/jetbrains-mono';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { countVisits } from './lib/analytics';
import './styles.css';

countVisits();
createRoot(document.getElementById('root')!).render(<App />);
