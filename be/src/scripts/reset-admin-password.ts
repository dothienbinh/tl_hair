import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { stdin } from 'node:process';
import * as argon2 from 'argon2';
import mongoose from 'mongoose';

const nodeRequire = createRequire(__filename);
try {
  nodeRequire('dotenv').config({ path: resolve(__dirname, '../../.env'), quiet: true });
} catch {
  // Production injects MONGO_URI into the container environment.
}

export type ResetInput = { email?: string; password?: string };

export function parseResetArgs(argv: string[]): ResetInput {
  const result: ResetInput = {};
  for (let index = 0; index < argv.length; index += 1) {
    const token = argv[index];
    if (token === '--email' || token === '--password') {
      const value = argv[index + 1];
      if (!value || value.startsWith('--')) throw new Error(`Missing value for ${token}`);
      result[token.slice(2) as 'email' | 'password'] = value;
      index += 1;
      continue;
    }
    if (token.startsWith('--email=')) result.email = token.slice('--email='.length);
    else if (token.startsWith('--password=')) result.password = token.slice('--password='.length);
    else throw new Error(`Unknown argument ${token}`);
  }
  return result;
}

export function readResetInput(argv: string[], env: NodeJS.ProcessEnv, stdinText = ''): { email: string; password: string } {
  const args = parseResetArgs(argv);
  const piped = parseStdin(stdinText);
  const email = (args.email || env.RESET_ADMIN_EMAIL || piped.email || '').trim().toLowerCase();
  const password = args.password === '-'
    ? (piped.password ?? '')
    : (args.password || env.RESET_ADMIN_PASSWORD || piped.password || '');
  if (!email || !password) {
    throw new Error('Email and password are required. Pass --email and --password, set RESET_ADMIN_EMAIL and RESET_ADMIN_PASSWORD, or pipe "email\\npassword" on stdin. Use --password - to read only the password from stdin.');
  }
  return { email, password };
}

export function parseStdin(text: string): ResetInput {
  const lines = text.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  if (lines.length >= 2) return { email: lines[0], password: lines[1] };
  if (lines.length === 1) {
    const [email, password] = lines[0].split(/\s+/, 2);
    if (password) return { email, password };
    return { password: lines[0] };
  }
  return {};
}

/**
 * Sets passwordHash and mustChangePassword on an existing user and deletes that
 * user's sessions. The temporary password is not checked against the login
 * policy, because the user must change it before any other route will answer.
 */
export async function resetStoredPassword(uri: string, email: string, password: string) {
  const normalized = email.trim().toLowerCase();
  if (!normalized || !password) throw new Error('Email and password are required');
  const connection = await mongoose.createConnection(uri).asPromise();
  try {
    const users = connection.collection('users');
    const user = await users.findOne({ email: normalized });
    if (!user) throw new Error(`No user found for ${normalized}`);
    const passwordHash = await argon2.hash(password);
    await users.updateOne({ _id: user._id }, { $set: { passwordHash, mustChangePassword: true } });
    const sessions = await connection.collection('sessions').deleteMany({ userId: user._id.toString() });
    return { email: normalized, sessionsRemoved: sessions.deletedCount };
  } finally {
    await connection.close();
  }
}

async function main() {
  const stdinText = stdin.isTTY ? '' : readFileSync(0, 'utf8');
  const { email, password } = readResetInput(process.argv.slice(2), process.env, stdinText);
  const uri = process.env.MONGO_URI || 'mongodb://localhost:27017/tl-hair-outreach';
  const result = await resetStoredPassword(uri, email, password);
  console.log(`Reset password for ${result.email}. mustChangePassword=true. Sessions removed: ${result.sessionsRemoved}.`);
}

const entry = process.argv[1] ? resolve(process.argv[1]) : '';
if (entry && entry === resolve(__filename)) {
  main().catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  });
}
