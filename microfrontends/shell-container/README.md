# SGAS Shell Container

> **Module Federation Host** for orchestrating Micro-Frontends

## 🎯 Purpose

- **Host application** for Micro-Frontend (MFE) composition
- Uses **Vite + React** for fast development
- Supports **Module Federation** for dynamic loading of MFEs
- Routes to:
  - `/login` → Login MFE
  - `/profile` → Profile MFE (future)

## 🚀 Quick Start

```bash
# Install dependencies
npm install

# Development
npm run dev        # Runs on http://localhost:3030

# Build
npm run build

# Preview
npm run preview
```

## 📦 Deployment

### Docker (Nginx + Static)
```bash
docker build -f Dockerfile.nginx -t sgas-shell .
docker run -p 3030:80 sgas-shell
```

## 🏗️ Architecture

```
Shell Container (Port 3030)
├── Navigation Header
├── Router (React Router)
└── MFE Routes
    ├── /login → Login UI MFE (Port 3020)
    └── /profile → Profile UI MFE (future)
```

## 🔗 Module Federation

MFEs are loaded dynamically:

```tsx
const LoginUI = lazy(() =>
  import('loginui/App').catch(() => ({
    default: () => <div>Login MFE not available</div>,
  }))
);
```

## 🛠️ Configuration

- **Vite Port**: 3030
- **Build Output**: `dist/`
- **TypeScript**: Yes
- **React Router**: v6

## 📝 Environment Variables

None required for local development.
