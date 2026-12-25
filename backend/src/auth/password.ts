import { hash, verify } from '@node-rs/argon2';
import { applyDecorators } from '@nestjs/common';
import { IsString, MaxLength, MinLength } from 'class-validator';

// Argon2id with the OWASP-recommended minimum cost.
const OPTIONS = { memoryCost: 19_456, timeCost: 2, parallelism: 1 };

export const hashPassword = (password: string) => hash(password, OPTIONS);
export const verifyPassword = (passwordHash: string, password: string) => verify(passwordHash, password);

/** Length protects better than required symbols, which people meet with "Password1!". */
export const IsNewPassword = () => applyDecorators(IsString(), MinLength(12, { message: 'Use at least 12 characters.' }), MaxLength(200));
