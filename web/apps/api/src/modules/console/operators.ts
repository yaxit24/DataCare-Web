import { createHash, randomBytes } from 'node:crypto';
import type { PrismaClient } from '@datacare/db';
import { hashPassword, spendPasswordCheck, verifyPassword } from '../auth/password.js';

/** Our own people who use the console (platform.operator). They have nothing to do with the users of a shop. */
export const SESSION_HOURS = 8;
export const OPERATOR_PASSWORD_MIN = 14;
const NAME = /^[A-Za-z0-9][A-Za-z0-9 ._-]{1,39}$/;
const hashOf = (token: string): string => createHash('sha256').update(token).digest('hex');

export interface Operator {
  id: bigint;
  name: string;
}

export async function signInOperator(
  db: PrismaClient,
  name: string,
  password: string,
): Promise<string | null> {
  const [found] = await db.$queryRawUnsafe<Array<{ id: bigint; name: string; hash: string }>>(
    `SELECT operator_id AS id,name,password_hash AS hash FROM platform.operator WHERE lower(name)=lower($1) AND active`,
    name.trim(),
  );
  if (!found) {
    await spendPasswordCheck(password);
    return null;
  }
  if (!(await verifyPassword(found.hash, password))) return null;
  const token = randomBytes(32).toString('base64url');
  await db.$transaction([
    db.$executeRawUnsafe(
      `INSERT INTO platform.operator_session(token_hash,operator_id,expires_at)
       VALUES ($1,$2,clock_timestamp()+make_interval(hours=>$3::int))`,
      hashOf(token),
      found.id,
      SESSION_HOURS,
    ),
    db.$executeRawUnsafe(
      `INSERT INTO platform.event(actor,action) VALUES ($1,'console-sign-in')`,
      found.name,
    ),
  ]);
  return token;
}

export async function operatorOf(db: PrismaClient, token: unknown): Promise<Operator | null> {
  if (typeof token !== 'string' || !/^[\w-]{43}$/.test(token)) return null;
  const [found] = await db.$queryRawUnsafe<Operator[]>(
    `SELECT o.operator_id AS id,o.name FROM platform.operator_session s JOIN platform.operator o USING (operator_id)
      WHERE s.token_hash=$1 AND s.revoked_at IS NULL AND s.expires_at>clock_timestamp() AND o.active`,
    hashOf(token),
  );
  return found ?? null;
}

export async function signOutOperator(db: PrismaClient, token: string): Promise<void> {
  await db.$executeRawUnsafe(
    `UPDATE platform.operator_session SET revoked_at=clock_timestamp() WHERE token_hash=$1 AND revoked_at IS NULL`,
    hashOf(token),
  );
}

/** Makes an operator, or gives one a new password; with null the operator is switched off. Open sessions end. */
export async function setOperator(
  db: PrismaClient,
  name: string,
  password: string | null,
): Promise<void> {
  if (!NAME.test(name))
    throw new Error('The name takes 2 to 40 letters, digits, spaces, dots and dashes.');
  if (password !== null && (password.length < OPERATOR_PASSWORD_MIN || password.length > 128))
    throw new Error(`The password takes ${OPERATOR_PASSWORD_MIN} to 128 characters.`);
  const hash = password === null ? null : await hashPassword(password);
  await db.$transaction(async (tx) => {
    const changed = hash
      ? await tx.$executeRawUnsafe(
          `INSERT INTO platform.operator(name,password_hash) VALUES ($1,$2)
           ON CONFLICT (lower(name)) DO UPDATE SET password_hash=excluded.password_hash,active=true`,
          name,
          hash,
        )
      : await tx.$executeRawUnsafe(
          `UPDATE platform.operator SET active=false WHERE lower(name)=lower($1)`,
          name,
        );
    if (!changed) throw new Error(`There is no operator ${name}.`);
    await tx.$executeRawUnsafe(
      `UPDATE platform.operator_session SET revoked_at=clock_timestamp()
        WHERE revoked_at IS NULL AND operator_id=(SELECT operator_id FROM platform.operator WHERE lower(name)=lower($1))`,
      name,
    );
    await tx.$executeRawUnsafe(
      `INSERT INTO platform.event(actor,action,detail) VALUES ('server',$1,jsonb_build_object('operator',$2::text))`,
      hash ? 'operator-set' : 'operator-off',
      name,
    );
  });
}
