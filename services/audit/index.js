import Fastify from 'fastify';

const app = Fastify({ logger: true });
const PORT = Number(process.env.PORT || 3003);
const events = [];

app.get('/health', async () => ({ status: 'ok', service: 'audit' }));

app.post(
  '/events',
  {
    schema: {
      body: {
        type: 'object',
        required: ['type', 'truckId'],
        properties: {
          type: { type: 'string', enum: ['reading', 'alert'] },
          truckId: { type: 'string', minLength: 1 },
          tempC: { type: 'number' },
          status: { type: 'string' },
          message: { type: 'string' },
          timestamp: { type: 'string' },
        },
      },
    },
  },
  async (req, reply) => {
    const event = { ...req.body, receivedAt: new Date().toISOString() };
    events.push(event);
    return reply.code(201).send(event);
  }
);

app.get('/events', async () => ({ count: events.length, events }));

app.get('/summary', async () => ({
  totalEvents: events.length,
  readings: events.filter((e) => e.type === 'reading').length,
  breaches: events.filter((e) => e.type === 'reading' && e.status === 'breach').length,
  alerts: events.filter((e) => e.type === 'alert').length,
}));

await app.listen({ port: PORT, host: '0.0.0.0' });
