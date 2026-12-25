import { Injectable } from '@nestjs/common';
import type { Prisma } from '../generated/prisma/client.js';
import type { AuthUser } from '../auth/access.js';

export interface AuditEntry {
  /** e.g. booking.confirmed */
  action: string;
  entityType: string;
  entityId: string;
  before?: unknown;
  after?: unknown;
}

/** Records who changed what. Write it in the same transaction as the change. */
@Injectable()
export class AuditService {
  async record(tx: Prisma.TransactionClient, actor: AuthUser, { before, after, ...entry }: AuditEntry): Promise<void> {
    // A round trip through JSON turns dates and decimals into plain values.
    const json = (value: unknown) => (value === undefined ? undefined : (JSON.parse(JSON.stringify(value)) as Prisma.InputJsonValue));
    await tx.auditLog.create({ data: { ...entry, actorId: actor.id, before: json(before), after: json(after) } });
  }
}
