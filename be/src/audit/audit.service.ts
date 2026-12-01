import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import type { Actor } from '../auth/roles';
import { AuditLog } from './schemas/audit-log.schema';

@Injectable()
export class AuditService {
  constructor(@InjectModel(AuditLog.name) private readonly auditModel: Model<AuditLog>) {}

  record(entry: {
    action: string;
    actor: Actor;
    targetType?: string;
    targetId?: string;
    metadata?: Record<string, unknown>;
  }) {
    return this.auditModel.create({
      action: entry.action,
      actorType: entry.actor.kind,
      actorId: entry.actor.id,
      actorLabel: entry.actor.label,
      targetType: entry.targetType,
      targetId: entry.targetId,
      metadata: entry.metadata,
    });
  }
}
