import Fastify from 'fastify';
import { expect, it } from 'vitest';
import { validationWords } from '../src/validationWords.js';

it('U355: an emptied date and an over-long employee are answered in words, other faults as before', async () => {
  const app = Fastify();
  app.setErrorHandler((error: any, _req, reply) => {
    const words = validationWords(error);
    return reply.code(400).send({ message: words ?? error.message });
  });
  const properties = {
    vchDate: { type: 'string', pattern: '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' },
    empCode: { type: 'string', maxLength: 3 },
    book: { type: 'string', maxLength: 3 },
  };
  app.post('/x', { schema: { body: { type: 'object', properties } } }, async () => ({}));
  const said = async (payload: object) =>
    (await app.inject({ method: 'POST', url: '/x', payload })).json().message;
  expect(await said({ vchDate: '' })).toBe('Date Not Valid...');
  expect(await said({ empCode: 'E9 T' })).toBe('Please Select Employee Code and Try......');
  expect(await said({ book: 'LONG' })).toBe('body/book must NOT have more than 3 characters');
  await app.close();
});
