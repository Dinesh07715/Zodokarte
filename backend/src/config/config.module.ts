import 'dotenv/config';
import { Global, Module } from '@nestjs/common';
import { parseEnv } from './env.js';

/** Inject with `@Inject(ENV) env: Env`. Nothing else reads process.env. */
export const ENV = Symbol('ENV');

@Global()
@Module({
  providers: [{ provide: ENV, useFactory: () => parseEnv(process.env) }],
  exports: [ENV],
})
export class ConfigModule {}
