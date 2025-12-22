/**
 * SGAS Marketplace Frontend - React
 * 
 * Interfaz de usuario para buscar, explorar e instalar aspectos.
 */

import React, { useState, useEffect } from 'react';
import { BrowserRouter, Routes, Route, Link, useSearchParams } from 'react-router-dom';
import { QueryClient, QueryClientProvider, useQuery } from '@tanstack/react-query';
import axios from 'axios';
import './App.css';

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:3010';
const queryClient = new QueryClient();

// Types
interface Aspect {
    id: string;
    name: string;
    version: string;
    description: string;
    author: string;
    type: 'backend' | 'frontend' | 'full';
    downloads: number;
    tags: string[];
    signed: boolean;
    createdAt: string;
}

// API
const api = {
    getHome: () => axios.get(`${API_URL}/api/home`).then(r => r.data),
    getAspects: (params: any) => axios.get(`${API_URL}/api/aspects`, { params }).then(r => r.data),
    searchAspects: (q: string) => axios.get(`${API_URL}/api/aspects/search`, { params: { q } }).then(r => r.data),
    getAspect: (name: string) => axios.get(`${API_URL}/api/aspects/${name}`).then(r => r.data),
};

// Components
function Header() {
    const [search, setSearch] = useState('');

    return (
        <header className="header">
            <div className="header-content">
                <Link to="/" className="logo">
                    <span className="logo-icon">📦</span>
                    <span className="logo-text">SGAS Marketplace</span>
                </Link>

                <div className="search-bar">
                    <input
                        type="search"
                        placeholder="Buscar aspectos..."
                        value={search}
                        onChange={(e) => setSearch(e.target.value)}
                    />
                    <Link to={`/search?q=${encodeURIComponent(search)}`} className="search-btn">
                        🔍
                    </Link>
                </div>

                <nav className="nav-links">
                    <Link to="/browse">Explorar</Link>
                    <Link to="/publish">Publicar</Link>
                    <Link to="/docs">Docs</Link>
                </nav>
            </div>
        </header>
    );
}

function AspectCard({ aspect }: { aspect: Aspect }) {
    const typeIcons = { backend: '⚙️', frontend: '🖼️', full: '📦' };

    return (
        <Link to={`/aspects/${aspect.name}`} className="aspect-card">
            <div className="aspect-header">
                <span className="aspect-icon">{typeIcons[aspect.type]}</span>
                <div className="aspect-info">
                    <h3>{aspect.name}</h3>
                    <span className="aspect-version">v{aspect.version}</span>
                </div>
                {aspect.signed && <span className="verified-badge" title="Firmado">✓</span>}
            </div>

            <p className="aspect-description">{aspect.description}</p>

            <div className="aspect-footer">
                <span className="aspect-author">@{aspect.author}</span>
                <span className="aspect-downloads">{aspect.downloads} descargas</span>
            </div>

            <div className="aspect-tags">
                {aspect.tags?.slice(0, 3).map(tag => (
                    <span key={tag} className="tag">{tag}</span>
                ))}
            </div>
        </Link>
    );
}

function HomePage() {
    const { data, isLoading, error } = useQuery({
        queryKey: ['home'],
        queryFn: api.getHome,
    });

    if (isLoading) return <div className="loading">Cargando...</div>;
    if (error) return <div className="error">Error cargando datos</div>;

    return (
        <main className="home">
            <section className="hero">
                <h1>Descubre Aspectos</h1>
                <p>Explora micro-backends y micro-frontends para componer tu aplicación</p>
            </section>

            <section className="section">
                <h2>✨ Destacados</h2>
                <div className="aspect-grid">
                    {data?.featured?.map((aspect: Aspect) => (
                        <AspectCard key={aspect.id} aspect={aspect} />
                    ))}
                </div>
            </section>

            <section className="section">
                <h2>🆕 Recientes</h2>
                <div className="aspect-grid">
                    {data?.recent?.map((aspect: Aspect) => (
                        <AspectCard key={aspect.id} aspect={aspect} />
                    ))}
                </div>
            </section>

            <section className="section">
                <h2>🔥 Populares</h2>
                <div className="aspect-grid">
                    {data?.popular?.map((aspect: Aspect) => (
                        <AspectCard key={aspect.id} aspect={aspect} />
                    ))}
                </div>
            </section>
        </main>
    );
}

function SearchPage() {
    const [params] = useSearchParams();
    const query = params.get('q') || '';

    const { data, isLoading } = useQuery({
        queryKey: ['search', query],
        queryFn: () => api.searchAspects(query),
        enabled: !!query,
    });

    return (
        <main className="search-page">
            <h1>Resultados para "{query}"</h1>

            {isLoading && <div className="loading">Buscando...</div>}

            <div className="aspect-grid">
                {data?.data?.map((aspect: Aspect) => (
                    <AspectCard key={aspect.id} aspect={aspect} />
                ))}
            </div>

            {data?.data?.length === 0 && (
                <p className="no-results">No se encontraron resultados</p>
            )}
        </main>
    );
}

function AspectDetailPage() {
    return (
        <main className="aspect-detail">
            <p>Detalle del aspecto (por implementar)</p>
            <p>Ver TODO.md para detalles</p>
        </main>
    );
}

export default function App() {
    return (
        <QueryClientProvider client={queryClient}>
            <BrowserRouter>
                <div className="app">
                    <Header />
                    <Routes>
                        <Route path="/" element={<HomePage />} />
                        <Route path="/search" element={<SearchPage />} />
                        <Route path="/aspects/:name" element={<AspectDetailPage />} />
                        <Route path="/browse" element={<HomePage />} />
                    </Routes>
                </div>
            </BrowserRouter>
        </QueryClientProvider>
    );
}
