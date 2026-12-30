import Fastify from 'fastify';

const app = Fastify({ logger: true });
const PORT = Number(process.env.PORT || 3002);
const AUDIT_URL = process.env.AUDIT_URL || 'http://localhost:3003';
const DEDUP_WINDOW_MS = Number(process.env.DEDUP_WINDOW_MS || 60000);
const lastSent = new Map();

app.get('/health', async () => ({ status: 'ok', service: 'notification' }));

app.post(
  '/alerts',
  {
    schema: {
      body: {
        type: 'object',
        required: ['truckId', 'tempC'],
        properties: {
          truckId: { type: 'string', minLength: 1 },
          tempC: { type: 'number' },
          message: { type: 'string' },
          timestamp: { type: 'string' },
        },
      },
    },
  },
  async (req, reply) => {
    const { truckId, tempC, message = `Temp breach: ${tempC}°C`, timestamp } = req.body;
    const now = Date.now();
    const prev = lastSent.get(truckId);

    if (prev && now - prev < DEDUP_WINDOW_MS) {
      return reply.code(200).send({ status: 'deduplicated', truckId });
    }

    lastSent.set(truckId, now);
    app.log.warn({ truckId, tempC, message }, 'Sending cold-chain alert');

    let auditRecorded = false;
    try {
      const res = await fetch(`${AUDIT_URL}/events`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ type: 'alert', truckId, tempC, message, timestamp }),
      });
      auditRecorded = res.ok;
    } catch (err) {
      app.log.error({ err: err.message }, 'Failed to record alert in audit');
    }

    return reply.code(201).send({ status: 'sent', truckId, tempC, message, auditRecorded });
  }
);

await app.listen({ port: PORT, host: '0.0.0.0' });
