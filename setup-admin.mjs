import { randomBytes } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { adminFile, adminPagePath, dataDirectory, hashPassword } from './admin-auth.mjs';

const password = randomBytes(24).toString('base64url');
try {
  await mkdir(dataDirectory,{recursive:true,mode:0o700});
  await writeFile(adminFile,JSON.stringify(await hashPassword(password)),{mode:0o600,flag:'wx'});
  console.log(`Admin password (save it now, it is displayed once): ${password}`);
  console.log(`Open ${adminPagePath} on your PMS Fast Track server to sign in.`);
} catch (error) {
  if (error.code!=='EEXIST') throw error;
  console.error('An administrator is already configured for this data directory.');
  process.exitCode=1;
}
