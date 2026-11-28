import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['src/**/*.spec.ts'],
    environment: 'node',
    testTimeout: 60_000,
    hookTimeout: 60_000,
    // Inlined so vi.mock('amqplib') reaches the client's own import.
    server: { deps: { inline: ['@linagora/rabbitmq-client'] } },
    typecheck: {
      tsconfig: './tsconfig.test.json',
    },
  },
});
