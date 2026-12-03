import {spawnSync} from 'node:child_process';import {fileURLToPath} from 'node:url';
const cwd=fileURLToPath(new URL('../../services/platform-api/',import.meta.url));
const result=spawnSync(process.execPath,['--import','tsx','--test','src/pay/travel.test.ts','src/payments/provider.test.ts','src/payments/paystack.test.ts'],{cwd,stdio:'inherit',env:{...process.env,DATABASE_URL:process.env.DATABASE_URL||'postgresql://validation:validation@127.0.0.1:5432/validation'}});if(result.error)throw result.error;process.exitCode=result.status??1;
