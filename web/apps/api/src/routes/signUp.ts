import { createHmac } from 'node:crypto';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import type { SignUpInput, SignUpMode } from '@datacare/core';
import { callerAddress } from '../modules/auth/callerAddress.js';
import { PasswordPolicyError } from '../modules/auth/password.js';
import { signUpOptions, SignUpError, signUpShop } from '../modules/platform/signUp.js';
import type { SignUpLimits } from '../modules/ops/runtimeConfig.js';
import { TOO_MANY, tooMany } from '../modules/platform/tooMany.js';
import type { TxBudgetPrisma } from '../modules/shared/txBudget.js';

const TEXT: Record<Exclude<keyof SignUpInput, 'terms'>, number> = {
  shopName: 100,
  stateCode: 2,
  gstin: 20,
  coYear: 9,
  metal: 1,
  loginName: 60,
  password: 200,
  mobile: 20,
  email: 200,
  inviteCode: 60,
};

/** The sign-up of a new shop. Anybody can ask it, so it answers only where there are many shops, and it counts. */
export function registerSignUpRoutes(
  app: FastifyInstance,
  {
    prisma,
    mode,
    limits,
    secret,
  }: {
    prisma: TxBudgetPrisma;
    mode: SignUpMode | null;
    limits: SignUpLimits;
    secret: string;
  },
) {
  const ofAddress = app.createRateLimit({
    max: 20,
    timeWindow: '10 minutes',
    keyGenerator: (req: FastifyRequest) => `sign-up|${callerAddress(req)}`,
  });
  app.get('/signup', async (_req, reply) =>
    mode ? signUpOptions(mode) : reply.code(404).send({ error: 'not-found' }),
  );
  app.post(
    '/signup',
    {
      schema: {
        body: {
          type: 'object',
          additionalProperties: false,
          required: ['terms', ...Object.keys(TEXT)],
          properties: {
            terms: { type: 'boolean' },
            ...Object.fromEntries(
              Object.entries(TEXT).map(([key, maxLength]) => [key, { type: 'string', maxLength }]),
            ),
          },
        },
      },
    },
    async (req, reply) => {
      reply.header('Cache-Control', 'no-store');
      if (!mode) return reply.code(404).send({ error: 'not-found' });
      if (await tooMany(ofAddress, req))
        return reply.code(429).send({ error: 'too-many', message: TOO_MANY });
      try {
        const address = createHmac('sha256', secret)
          .update(`sign-up|${callerAddress(req)}`)
          .digest('hex');
        return reply
          .code(201)
          .send(await signUpShop(prisma, mode, req.body as SignUpInput, address, limits));
      } catch (error) {
        if (error instanceof SignUpError)
          return reply
            .code(error.statusCode)
            .send({ error: 'sign-up', field: error.field, message: error.message });
        if (error instanceof PasswordPolicyError)
          return reply.code(400).send({
            error: 'sign-up',
            field: 'password',
            message:
              'This password is too easy to guess. Choose another one, without your user name in it.',
          });
        throw error;
      }
    },
  );
}
