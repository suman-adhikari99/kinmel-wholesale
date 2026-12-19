import React from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource-variable/dm-sans';
import '@fontsource-variable/manrope';
import App from './App.jsx';
import './styles.css';
import './order-home.css';

createRoot(document.getElementById('root')).render(<App />);
