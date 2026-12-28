import '@fontsource-variable/archivo/wdth.css';
import '@fontsource-variable/martian-mono/index.css';
import { createRoot } from 'react-dom/client';
import { Floor } from './floor/Floor';
import './global.css';

createRoot(document.getElementById('root')!).render(<Floor />);
