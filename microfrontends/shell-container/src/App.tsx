import { Suspense, lazy } from 'react';
import { BrowserRouter, Routes, Route } from 'react-router-dom';
import Navigation from './components/Navigation';
import './App.css';

// Lazy load Login MFE from module federation remote
const LoginUI = lazy(() => import('loginui/App'));

export default function App() {
  return (
    <BrowserRouter>
      <div className="app">
        <Navigation />
        <main className="container">
          <Suspense fallback={<div>Loading...</div>}>
            <Routes>
              <Route path="/login" element={<LoginUI />} />
              <Route
                path="/"
                element={
                  <div className="home">
                    <h1>🎉 SGAS Shell Container</h1>
                    <p>
                      Module Federation Host for Micro-Frontend orchestration
                    </p>
                    <ul>
                      <li>
                        <a href="/login">Login MFE</a>
                      </li>
                    </ul>
                  </div>
                }
              />
            </Routes>
          </Suspense>
        </main>
      </div>
    </BrowserRouter>
  );
}
