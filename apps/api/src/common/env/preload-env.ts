import * as path from 'node:path';
import { loadRootEnv } from '@aod/config/load-env';

loadRootEnv({ appDir: path.resolve(__dirname, '../../..') });
