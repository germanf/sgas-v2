/**
 * SGAS CLI - Init Command
 * 
 * Inicializa un nuevo proyecto de aspecto.
 */

import { Command, Flags } from '@oclif/core';
import * as fs from 'fs/promises';
import * as path from 'path';
import chalk from 'chalk';
import inquirer from 'inquirer';

export default class Init extends Command {
    static description = 'Inicializar un nuevo proyecto de aspecto SGAS';

    static examples = [
        '$ sgas init',
        '$ sgas init --name mi-aspecto --type backend',
        '$ sgas init --template react-mfe',
    ];

    static flags = {
        name: Flags.string({ char: 'n', description: 'Nombre del aspecto' }),
        type: Flags.string({
            char: 't',
            description: 'Tipo de aspecto',
            options: ['backend', 'frontend', 'full'],
        }),
        template: Flags.string({
            description: 'Template a usar',
            options: ['dotnet-mbe', 'node-mbe', 'react-mfe', 'angular-mfe'],
        }),
        force: Flags.boolean({ char: 'f', description: 'Sobrescribir si existe' }),
    };

    async run(): Promise<void> {
        const { flags } = await this.parse(Init);

        // Preguntas interactivas si no se proporcionaron flags
        const answers = await inquirer.prompt([
            {
                type: 'input',
                name: 'name',
                message: 'Nombre del aspecto:',
                when: !flags.name,
                validate: (input: string) => {
                    if (!/^[a-z][a-z0-9-]*$/.test(input)) {
                        return 'El nombre debe empezar con letra y contener solo minúsculas, números y guiones';
                    }
                    return true;
                },
            },
            {
                type: 'list',
                name: 'type',
                message: 'Tipo de aspecto:',
                when: !flags.type,
                choices: [
                    { name: 'Backend (MBE)', value: 'backend' },
                    { name: 'Frontend (MFE)', value: 'frontend' },
                    { name: 'Full (Backend + Frontend)', value: 'full' },
                ],
            },
            {
                type: 'list',
                name: 'template',
                message: 'Template:',
                when: !flags.template && !flags.type,
                choices: (prev: { type: string }) => {
                    const type = prev.type || flags.type;
                    if (type === 'backend') {
                        return [
                            { name: '.NET (ASP.NET Core)', value: 'dotnet-mbe' },
                            { name: 'Node.js (Express)', value: 'node-mbe' },
                        ];
                    }
                    if (type === 'frontend') {
                        return [
                            { name: 'React', value: 'react-mfe' },
                            { name: 'Angular', value: 'angular-mfe' },
                        ];
                    }
                    return [
                        { name: '.NET + React', value: 'dotnet-react' },
                        { name: '.NET + Angular', value: 'dotnet-angular' },
                    ];
                },
            },
            {
                type: 'input',
                name: 'description',
                message: 'Descripción:',
                default: 'Un aspecto de SGAS',
            },
            {
                type: 'input',
                name: 'author',
                message: 'Autor:',
            },
        ]);

        const config = {
            name: flags.name || answers.name,
            type: flags.type || answers.type,
            template: flags.template || answers.template,
            description: answers.description,
            author: answers.author,
        };

        const targetDir = path.join(process.cwd(), config.name);

        // Verificar si existe
        try {
            await fs.access(targetDir);
            if (!flags.force) {
                this.error(`El directorio ${config.name} ya existe. Use --force para sobrescribir.`);
            }
        } catch {
            // No existe, continuar
        }

        this.log(chalk.blue('\n📦 Creando proyecto de aspecto...\n'));

        // Crear estructura de directorios
        await fs.mkdir(targetDir, { recursive: true });

        // Crear sgas.json (manifest del aspecto)
        const manifest = {
            $schema: 'https://sgas.local/schemas/aspect.json',
            name: config.name,
            version: '0.1.0',
            type: config.type,
            description: config.description,
            author: config.author,
            license: 'MIT',
            events: {
                publishes: [],
                subscribes: [],
            },
            endpoints: {
                api: config.type !== 'frontend' ? `/api/${config.name}` : undefined,
                ui: config.type !== 'backend' ? `/${config.name}` : undefined,
            },
            dependencies: [],
            tags: [],
        };

        await fs.writeFile(
            path.join(targetDir, 'sgas.json'),
            JSON.stringify(manifest, null, 2)
        );

        // Crear README
        const readme = `# ${config.name}

${config.description}

## Tipo
${config.type}

## Instalación

\`\`\`bash
sgas install ${config.author || 'owner'}/${config.name}
\`\`\`

## Desarrollo

\`\`\`bash
# Instalar dependencias
npm install  # o dotnet restore

# Ejecutar en desarrollo
npm run dev  # o dotnet run
\`\`\`

## Publicación

\`\`\`bash
sgas publish --sign
\`\`\`

## Eventos

### Publica
(ninguno definido)

### Consume
(ninguno definido)
`;

        await fs.writeFile(path.join(targetDir, 'README.md'), readme);

        // Crear .gitignore
        const gitignore = `node_modules/
dist/
bin/
obj/
.env
.env.local
*.log
.DS_Store
`;
        await fs.writeFile(path.join(targetDir, '.gitignore'), gitignore);

        this.log(chalk.green('✅ Proyecto creado exitosamente!\n'));
        this.log(`  ${chalk.cyan('cd')} ${config.name}`);
        this.log(`  ${chalk.cyan('sgas login')} # Para autenticarte`);
        this.log(`  ${chalk.cyan('sgas publish --sign')} # Para publicar\n`);
    }
}
