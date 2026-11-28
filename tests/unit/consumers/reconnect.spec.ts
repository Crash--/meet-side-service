import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import pino from 'pino';

const { channel, connection } = vi.hoisted(() => {
  const channel = {
    on: vi.fn().mockReturnThis(),
    prefetch: vi.fn().mockResolvedValue(undefined),
    close: vi.fn().mockResolvedValue(undefined),
    assertExchange: vi.fn().mockResolvedValue({}),
    assertQueue: vi.fn().mockResolvedValue({ queue: '' }),
    bindQueue: vi.fn().mockResolvedValue({}),
    consume: vi.fn().mockResolvedValue({ consumerTag: 'consumer' }),
    cancel: vi.fn().mockResolvedValue(undefined),
  };
  const connection = {
    on: vi.fn().mockReturnThis(),
    createConfirmChannel: vi.fn().mockResolvedValue(channel),
    close: vi.fn().mockResolvedValue(undefined),
  };
  return { channel, connection };
});

vi.mock('amqplib', () => ({ default: { connect: vi.fn().mockResolvedValue(connection) } }));

import type { DbClient } from '../../../src/clients/db.js';
import { loadConfig } from '../../../src/config.js';
import { createConsumer } from '../../../src/consumers/index.js';
import { createMetrics } from '../../../src/metrics.js';

const config = loadConfig({
  RABBITMQ_URL: 'amqp://broker',
  DATABASE_URL: 'postgres://localhost/meet',
});

function closeChannel() {
  const call = channel.on.mock.calls.filter(([event]) => event === 'close').at(-1);
  (call![1] as () => void)();
}

describe('consumer reconnection', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.clearAllMocks();
  });

  it('consumes again when a queue is missing while subscriptions are restored', async () => {
    const consumer = createConsumer({
      config,
      db: {} as DbClient,
      mapLanguage: () => null,
      logger: pino({ level: 'silent' }),
      metrics: createMetrics(),
    });
    await consumer.start();
    channel.consume.mockClear();
    // During a leader change the broker answers NOT_FOUND and closes the channel.
    channel.assertQueue.mockImplementationOnce(() => {
      closeChannel();
      return Promise.reject(
        new Error(`NOT_FOUND - queue '${config.RABBITMQ_QUEUE}.dlq' not found`),
      );
    });

    closeChannel();
    await vi.advanceTimersByTimeAsync(61_000);

    expect(consumer.isReady()).toBe(true);
    expect(consumer.isAlive()).toBe(true);
    expect(channel.consume).toHaveBeenCalledWith(config.RABBITMQ_QUEUE, expect.any(Function), {
      noAck: false,
    });
    await consumer.stop();
  });
});
