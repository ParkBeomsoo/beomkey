import { resolve } from 'node:path';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'electron-vite';

export default defineConfig({
  main: {
    build: {
      rollupOptions: { input: { index: resolve('src/main/index.ts') } },
    },
  },
  preload: {
    build: {
      // 샌드박스 안의 preload 는 CommonJS 여야 한다.
      rollupOptions: {
        input: { index: resolve('src/preload/index.ts') },
        output: { format: 'cjs', entryFileNames: '[name].cjs' },
      },
    },
  },
  // 프로그램 화면과, 브라우저에 뜨는 핸드폰 승인 화면. 색·글꼴·부품을 함께 쓴다.
  renderer: {
    root: resolve('src'),
    plugins: [react()],
    build: {
      // 글꼴 조각을 CSS 안에 섞지 않고 파일로 둔다.
      assetsInlineLimit: 0,
      rollupOptions: { input: { app: resolve('src/renderer/index.html'), phone: resolve('src/phone/index.html') } },
    },
  },
});
