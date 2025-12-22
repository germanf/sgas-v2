/**
 * SGAS CLI - Search Command
 */

import { Command, Args, Flags } from '@oclif/core';
import axios from 'axios';
import chalk from 'chalk';
import { ConfigStore } from '../utils/config-store.js';

export default class Search extends Command {
    static description = 'Buscar aspectos en el Marketplace';

    static examples = [
        '$ sgas search login',
        '$ sgas search "profile management"',
    ];

    static args = {
        query: Args.string({
            description: 'Término de búsqueda',
            required: true,
        }),
    };

    static flags = {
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
        const { args, flags } = await this.parse(Search);
        const config = new ConfigStore();
        const server = config.get('auth.server') || 'http://localhost:3010';

        try {
            const response = await axios.get(`${server}/api/aspects/search`, {
                params: { q: args.query, limit: flags.limit },
            });
            const aspects = response.data.data || response.data;

            if (flags.json) {
                this.log(JSON.stringify(aspects, null, 2));
                return;
            }

            if (!aspects.length) {
                this.log(chalk.yellow(`\nNo se encontraron resultados para "${args.query}".\n`));
                return;
            }

            this.log(chalk.blue(`\n🔍 Resultados para "${args.query}":\n`));

            for (const aspect of aspects) {
                const typeIcon = aspect.type === 'backend' ? '⚙️' :
                    aspect.type === 'frontend' ? '🖼️' : '📦';
                const signed = aspect.signed ? chalk.green(' ✓') : '';

                this.log(`  ${typeIcon} ${chalk.cyan(aspect.name)}@${aspect.version}${signed}`);
                if (aspect.description) {
                    this.log(chalk.dim(`     ${aspect.description}`));
                }
                this.log(chalk.dim(`     instalar: sgas install ${aspect.owner}/${aspect.name}`));
                this.log('');
            }
        } catch (error) {
            if (axios.isAxiosError(error) && error.code === 'ECONNREFUSED') {
                this.error('No se pudo conectar al Marketplace');
            }
            throw error;
        }
    }
}
