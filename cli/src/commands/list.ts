/**
 * SGAS CLI - List Command
 * 
 * Lista aspectos del Marketplace.
 */

import { Command, Flags } from '@oclif/core';
import axios from 'axios';
import chalk from 'chalk';
import { ConfigStore } from '../utils/config-store.js';

export default class List extends Command {
    static description = 'Listar aspectos del Marketplace';

    static examples = [
        '$ sgas list',
        '$ sgas list --tag auth',
        '$ sgas list --type backend',
    ];

    static flags = {
        tag: Flags.string({
            char: 't',
            description: 'Filtrar por tag',
            multiple: true,
        }),
        type: Flags.string({
            description: 'Filtrar por tipo',
            options: ['backend', 'frontend', 'full'],
        }),
        limit: Flags.integer({
            char: 'n',
            description: 'Número máximo de resultados',
            default: 20,
        }),
        json: Flags.boolean({
            description: 'Salida en formato JSON',
            default: false,
        }),
    };

    async run(): Promise<void> {
        const { flags } = await this.parse(List);
        const config = new ConfigStore();
        const server = config.get('auth.server') || 'http://localhost:3010';

        try {
            const params = new URLSearchParams();
            if (flags.tag) flags.tag.forEach(t => params.append('tags', t));
            if (flags.type) params.set('type', flags.type);
            params.set('limit', flags.limit.toString());

            const response = await axios.get(`${server}/api/aspects?${params}`);
            const aspects = response.data.data || response.data;

            if (flags.json) {
                this.log(JSON.stringify(aspects, null, 2));
                return;
            }

            if (!aspects.length) {
                this.log(chalk.yellow('\nNo se encontraron aspectos.\n'));
                return;
            }

            this.log(chalk.blue(`\n📦 ${aspects.length} aspectos encontrados:\n`));

            for (const aspect of aspects) {
                const typeIcon = aspect.type === 'backend' ? '⚙️' :
                    aspect.type === 'frontend' ? '🖼️' : '📦';

                this.log(`  ${typeIcon} ${chalk.cyan(aspect.name)}@${aspect.version}`);
                if (aspect.description) {
                    this.log(chalk.dim(`     ${aspect.description}`));
                }
                if (aspect.tags?.length) {
                    this.log(chalk.dim(`     tags: ${aspect.tags.join(', ')}`));
                }
                this.log('');
            }

            this.log(chalk.dim(`  Total: ${aspects.length} aspectos\n`));
        } catch (error) {
            if (axios.isAxiosError(error) && error.code === 'ECONNREFUSED') {
                this.error('No se pudo conectar al Marketplace');
            }
            throw error;
        }
    }
}
