/**
 * SGAS Login UI - Main App Component
 * 
 * Micro Frontend React para autenticación.
 * Se comunica SOLO con el Orchestrator, nunca directamente con MBEs.
 */

import React, { useState, useEffect } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { io, Socket } from 'socket.io-client';
import axios from 'axios';
import './App.css';

const ORCHESTRATOR_URL = import.meta.env.VITE_ORCHESTRATOR_URL || 'http://localhost:3000';

// Schema de validación
const loginSchema = z.object({
    username: z.string().min(1, 'Usuario requerido'),
    password: z.string().min(1, 'Contraseña requerida'),
});

type LoginForm = z.infer<typeof loginSchema>;

// Store simple con Zustand
interface AuthState {
    user: { id: string; username: string; email: string; roles: string[] } | null;
    token: string | null;
    isAuthenticated: boolean;
    login: (token: string, user: any) => void;
    logout: () => void;
}

// Componente principal
export default function App() {
    const [socket, setSocket] = useState<Socket | null>(null);
    const [isLoading, setIsLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [success, setSuccess] = useState(false);
    const [correlationId, setCorrelationId] = useState<string | null>(null);

    const { register, handleSubmit, formState: { errors } } = useForm<LoginForm>({
        resolver: zodResolver(loginSchema),
    });

    // Conectar WebSocket
    useEffect(() => {
        const newSocket = io(ORCHESTRATOR_URL, {
            transports: ['websocket', 'polling'],
        });

        newSocket.on('connect', () => {
            console.log('Conectado al Orchestrator');
        });

        newSocket.on('event', (event: any) => {
            console.log('Evento recibido:', event);

            if (event.type === 'login.response' && event.correlationId === correlationId) {
                setIsLoading(false);

                if (event.payload.success) {
                    setSuccess(true);
                    // Guardar token
                    localStorage.setItem('token', event.payload.data.accessToken);
                    localStorage.setItem('user', JSON.stringify(event.payload.data.user));

                    // Notificar al shell container
                    window.dispatchEvent(new CustomEvent('sgas:auth:login', {
                        detail: event.payload.data
                    }));
                } else {
                    setError(event.payload.message || 'Error de autenticación');
                }
            }
        });

        newSocket.on('disconnect', () => {
            console.log('Desconectado del Orchestrator');
        });

        setSocket(newSocket);

        return () => {
            newSocket.disconnect();
        };
    }, [correlationId]);

    // Enviar login
    const onSubmit = async (data: LoginForm) => {
        setIsLoading(true);
        setError(null);
        setSuccess(false);

        try {
            // Suscribirse a respuestas de login
            socket?.emit('subscribe', { eventType: 'login.response' });

            // Enviar request al Orchestrator
            const response = await axios.post(`${ORCHESTRATOR_URL}/api/proxy/login`, data);

            // Guardar correlationId para matching de respuesta
            setCorrelationId(response.data.correlationId);

        } catch (err: any) {
            setIsLoading(false);
            setError(err.response?.data?.error || 'Error de conexión');
        }
    };

    if (success) {
        return (
            <div className="login-container">
                <div className="login-card success">
                    <div className="success-icon">✓</div>
                    <h2>¡Bienvenido!</h2>
                    <p>Has iniciado sesión correctamente.</p>
                </div>
            </div>
        );
    }

    return (
        <div className="login-container">
            <div className="login-card">
                <div className="login-header">
                    <div className="logo">SGAS</div>
                    <h1>Iniciar Sesión</h1>
                </div>

                <form onSubmit={handleSubmit(onSubmit)} className="login-form">
                    <div className="form-group">
                        <label htmlFor="username">Usuario o Email</label>
                        <input
                            id="username"
                            type="text"
                            {...register('username')}
                            className={errors.username ? 'error' : ''}
                            placeholder="tu-usuario"
                            disabled={isLoading}
                        />
                        {errors.username && (
                            <span className="error-message">{errors.username.message}</span>
                        )}
                    </div>

                    <div className="form-group">
                        <label htmlFor="password">Contraseña</label>
                        <input
                            id="password"
                            type="password"
                            {...register('password')}
                            className={errors.password ? 'error' : ''}
                            placeholder="••••••••"
                            disabled={isLoading}
                        />
                        {errors.password && (
                            <span className="error-message">{errors.password.message}</span>
                        )}
                    </div>

                    {error && (
                        <div className="alert error">
                            {error}
                        </div>
                    )}

                    <button type="submit" className="btn-primary" disabled={isLoading}>
                        {isLoading ? (
                            <span className="spinner"></span>
                        ) : (
                            'Iniciar Sesión'
                        )}
                    </button>
                </form>

                <div className="login-footer">
                    <a href="/forgot-password">¿Olvidaste tu contraseña?</a>
                    <span className="divider">•</span>
                    <a href="/register">Crear cuenta</a>
                </div>
            </div>

            <div className="login-info">
                <p>Sistema Gestor de Aspectos</p>
                <small>La plataforma orquesta, los aspectos ejecutan.</small>
            </div>
        </div>
    );
}
