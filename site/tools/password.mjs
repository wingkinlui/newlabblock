/* The site password, read from a file that is NOT in the repository.
 *
 * The tests need the password to unlock the site, but the password must not
 * be published - the repository is public.  It is therefore kept in
 * site/.password (git-ignored) and read from here.
 *
 * Set it once with:
 *   echo "your-password" > site/.password
 *
 * If the file is missing the tests fall back to the SITE_PASSWORD
 * environment variable.
 */

import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));

/** Read the site password, or return an empty string if it is not set. */
export function getPassword() {
  const fromEnv = process.env.SITE_PASSWORD;
  if (fromEnv) return fromEnv;

  try {
    const text = readFileSync(join(HERE, '..', '.password'), 'utf8');
    return text.trim();
  } catch {
    return '';
  }
}

/** The site password; empty when it has not been configured. */
export const PASSWORD = getPassword();
