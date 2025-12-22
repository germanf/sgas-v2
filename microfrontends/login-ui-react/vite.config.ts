import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import federation from '@originjs/vite-plugin-federation';

export default defineConfig({
    plugins: [
        react(),
        federation({
            name: 'loginUI',
            filename: 'remoteEntry.js',
            exposes: {
                './App': './src/App.tsx',
                './LoginForm': './src/components/LoginForm.tsx',
            },
            shared: ['react', 'react-dom', 'react-router-dom'],
        }),
    ],
    server: {
        port: 3020,
        cors: true,
    },
    build: {
        modulePreload: false,
        target: 'esnext',
        minify: false,
        cssCodeSplit: false,
    },
});
