/** 빌드 결과 폴더(out)를 비운다. 예전 빌드의 화면 파일이 설치 파일에 섞이지 않게 빌드 앞에 돌린다. */
import { rmSync } from 'node:fs';
import { join } from 'node:path';

rmSync(join(import.meta.dirname, '..', 'out'), { recursive: true, force: true });
