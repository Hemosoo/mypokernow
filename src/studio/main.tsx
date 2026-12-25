import React from 'react';
import { createRoot } from 'react-dom/client';
import { keepProblems, problemStore } from '../support/problems';
import { isExtensionStudio } from '../storage/diagnostics';
import { App } from './App';
import { Crash } from './Crash';
import './studio.css';

if (isExtensionStudio()) keepProblems(window, location.origin, problemStore());
createRoot(document.getElementById('root')!).render(<React.StrictMode><Crash><App /></Crash></React.StrictMode>);
