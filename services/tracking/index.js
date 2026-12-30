import Fastify from 'fastify';

const app = Fastify({ logger: true });
const PORT = Number(process.env.PORT || 3001);
const AUDIT_URL = process.env.AUDIT_URL || 'http://localhost:3003';
const NOTIFICATION_URL = process.env.NOTIFICATION_URL || 'http://localhost:3002';

app.get('/health', async () => ({ status: 'ok', service: 'tracking' }));

app.post(
  '/readings',
  {
    schema: {
      body: {
        type: 'object',
        required: ['truckId', 'tempC'],
        properties: {
          truckId: { type: 'string', minLength: 1 },
          tempC: { type: 'number' },
          timestamp: { type: 'string' },
        },
      },
    },
  },
  async (req, reply) => {
    const { truckId, tempC, timestamp = new Date().toISOString() } = req.body;
    const isBreach = tempC < 2 || tempC > 8;
    const status = isBreach ? 'breach' : 'ok';

    let auditRecorded = false;
    try {
      const res = await fetch(`${AUDIT_URL}/events`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ type: 'reading', truckId, tempC, status, timestamp }),
      });
      auditRecorded = res.ok;
    } catch (err) {
      app.log.error({ err: err.message }, 'audit service unreachable');
    }

    let notificationStatus = 'skipped';
    if (isBreach) {
      try {
        const res = await fetch(`${NOTIFICATION_URL}/alerts`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ truckId, tempC, timestamp }),
        });
        const data = await res.json();
        notificationStatus = data.status || (res.ok ? 'sent' : 'failed');
      } catch (err) {
        app.log.error({ err: err.message }, 'notification service unreachable');
        notificationStatus = 'unreachable';
      }
    }

    return reply.code(201).send({
      truckId,
      tempC,
      status,
      timestamp,
      auditRecorded,
      notificationStatus,
    });
  }
);

await app.listen({ port: PORT, host: '0.0.0.0' });
