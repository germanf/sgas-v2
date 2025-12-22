-- SGAS - Inicialización de bases de datos
-- Este script crea las bases de datos para cada microservicio

-- Base de datos para Login Service
CREATE DATABASE sgas_login;
GRANT ALL PRIVILEGES ON DATABASE sgas_login TO sgas;

-- Base de datos para Profile Service
CREATE DATABASE sgas_profile;
GRANT ALL PRIVILEGES ON DATABASE sgas_profile TO sgas;

-- Base de datos para Notifications Service
CREATE DATABASE sgas_notifications;
GRANT ALL PRIVILEGES ON DATABASE sgas_notifications TO sgas;

-- Base de datos para Logs Service
CREATE DATABASE sgas_logs;
GRANT ALL PRIVILEGES ON DATABASE sgas_logs TO sgas;

-- Base de datos para Emails Service
CREATE DATABASE sgas_emails;
GRANT ALL PRIVILEGES ON DATABASE sgas_emails TO sgas;

-- Base de datos para Marketplace
CREATE DATABASE sgas_marketplace;
GRANT ALL PRIVILEGES ON DATABASE sgas_marketplace TO sgas;

-- Extensiones útiles
\c sgas_main
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

\c sgas_login
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

\c sgas_profile
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

\c sgas_notifications
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

\c sgas_logs
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

\c sgas_emails
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

\c sgas_marketplace
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE EXTENSION IF NOT EXISTS "pgcrypto";
