import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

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
    checkExchange: vi.fn().mockResolvedValue({}),
    // The legacy queues are already gone.
    checkQueue: vi.fn().mockRejectedValue(new Error('NOT_FOUND')),
  };
  const connection = {
    on: vi.fn().mockReturnThis(),
    createConfirmChannel: vi.fn().mockResolvedValue(channel),
    createChannel: vi.fn().mockResolvedValue(channel),
    close: vi.fn().mockResolvedValue(undefined),
  };
  return { channel, connection };
});

vi.mock('amqplib', () => ({ default: { connect: vi.fn().mockResolvedValue(connection) } }));

import pino from 'pino';
import { loadConfig } from '../config.js';
import { buildLanguageMapper } from '../modules/settings/language.js';
import { createFakeDb } from '../product/fake.js';
import { createConsumer, type Consumer } from './consumer.js';
import { createMetrics } from './metrics.js';

const QUEUE = 'meet-side-service';

const closeChannel = () => {
  const [, onClose] = channel.on.mock.calls.find(([event]) => event === 'close')!;
  onClose();
};

describe('RabbitMQ reconnection', () => {
  let consumer: Consumer;
  let onDelivery: (message: null) => void;

  beforeEach(async () => {
    vi.useFakeTimers();
    consumer = createConsumer({
      config: loadConfig({ RABBITMQ_URL: 'amqp://broker', DATABASE_URL: 'postgres://unused' }),
      db: createFakeDb(),
      mapLanguage: buildLanguageMapper(),
      logger: pino({ level: 'silent' }),
      metrics: createMetrics(),
    });
    await consumer.start();
    onDelivery = channel.consume.mock.calls[0]![1];
    channel.consume.mockClear();
  });

  afterEach(async () => {
    await consumer.stop();
    vi.useRealTimers();
    vi.clearAllMocks();
  });

  it('consumes again, and stays live, when a queue is missing while subscriptions are restored', async () => {
    // During a leader change the broker answers NOT_FOUND and closes the channel.
    channel.assertQueue.mockImplementationOnce(() => {
      closeChannel();
      return Promise.reject(new Error(`NOT_FOUND - queue '${QUEUE}.dlq' not found`));
    });

    closeChannel();
    await vi.advanceTimersByTimeAsync(300_000);

    expect(channel.consume).toHaveBeenCalledWith(QUEUE, expect.any(Function), { noAck: false });
    expect(consumer.isReady()).toBe(true);
    expect(consumer.isLive()).toBe(true);
  });

  it('consumes again when the broker cancels the consumer', async () => {
    // The broker cancels a consumer by calling it with null.
    onDelivery(null);
    await vi.advanceTimersByTimeAsync(300_000);

    expect(channel.consume).toHaveBeenCalledTimes(1);
    expect(channel.consume).toHaveBeenCalledWith(QUEUE, expect.any(Function), { noAck: false });
    expect(consumer.isReady()).toBe(true);
  });
});
