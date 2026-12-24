import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['test/**/*.test.ts'],
    // 실제 창과 브라우저를 띄우는 시험은 npm run e2e 로 따로 돌린다.
    exclude: ['test/e2e/**', 'node_modules/**'],
    // 비밀번호 계산(Argon2id)이 메모리를 64MiB 씩 쓴다.
    maxWorkers: 4,
    testTimeout: 30_000,
  },
});
