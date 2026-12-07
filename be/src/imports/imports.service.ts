import { BadRequestException, Injectable, NotFoundException, OnModuleInit, PayloadTooLargeException, UnprocessableEntityException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { AuditService } from '../audit/audit.service';
import type { Actor } from '../auth/roles';
import { inspectIdentity } from '../identity/dedupe';
import { LeadsService } from '../leads/leads.service';
import type { MappedRow } from './mapped-lead';
import { mapActor } from './mappers';
import { chunkText, importRawMaxBytes, joinChunks } from './raw-chunks';
import { ImportRawChunk } from './schemas/import-raw-chunk.schema';
import { ImportRow } from './schemas/import-row.schema';
import { ImportRun } from './schemas/import-run.schema';
import { createStartupIndexes } from '../migrations/startup-indexes';

type StoredRow = {
  index: number;
  outcome: 'added' | 'duplicate' | 'error';
  name?: string;
  leadId?: string;
  matchedOn?: string[];
  field?: string;
  reason?: string;
  enriched?: string[];
};

/** Manual file imports omit runId. The caller then stores the import document id. */
export function resolveImportRunId(value: unknown): string | undefined {
  if (value === undefined || value === null) return undefined;
  if (typeof value !== 'string') throw new BadRequestException('runId must be a string');
  const trimmed = value.trim();
  if (!trimmed) return undefined;
  if (trimmed.length > 300) throw new BadRequestException('runId is too long');
  return trimmed;
}

@Injectable()
export class ImportsService implements OnModuleInit {
  constructor(
    @InjectModel(ImportRun.name) private readonly runs: Model<ImportRun>,
    @InjectModel(ImportRow.name) private readonly rows: Model<ImportRow>,
    @InjectModel(ImportRawChunk.name) private readonly chunks: Model<ImportRawChunk>,
    private readonly leads: LeadsService,
    private readonly audit: AuditService,
  ) {}

  async onModuleInit() {
    await createStartupIndexes([this.runs]);
  }

  async create(body: Record<string, unknown>, actor: Actor) {
    const envelope = this.envelope(body);
    const rawText = JSON.stringify(envelope.raw);
    const rawBytes = Buffer.byteLength(rawText);
    const limit = importRawMaxBytes();
    if (rawBytes > limit) {
      throw new PayloadTooLargeException(`Raw payload is ${rawBytes} bytes and the limit is ${limit}`);
    }
    const importId = new Types.ObjectId();
    const run = await this.runs.create({
      _id: importId,
      actor: envelope.actor,
      runId: envelope.runId ?? importId.toString(),
      cost: envelope.cost,
      added: 0,
      duplicate: 0,
      error: 0,
      total: 0,
      rawBytes,
      submittedByType: actor.kind,
      submittedById: actor.id,
      submittedByLabel: actor.label,
    });
    const storedId = run._id.toString();
    const parts = chunkText(rawText);
    if (parts.length) {
      await this.chunks.insertMany(parts.map((data, index) => ({ importId: storedId, index, data })));
    }
    return this.process(run, envelope.raw, actor, 'import.create');
  }

  async reprocess(id: string, actor: Actor) {
    const run = await this.runs.findById(id).exec();
    if (!run) throw new NotFoundException('Import not found');
    if (run.rawUnavailable) throw new BadRequestException('Raw data is not available for this import');
    const raw = await this.readRaw(id);
    await this.rows.deleteMany({ importId: id }).exec();
    return this.process(run, raw, actor, 'import.reprocess');
  }

  async list(limit?: string, offset?: string) {
    const size = this.limit(limit, 50, 200);
    const skip = Math.max(Math.floor(Number(offset) || 0), 0);
    const runs = await this.runs.find().sort({ createdAt: -1, _id: 1 }).skip(skip).limit(size).lean().exec();
    return runs.map((run) => this.summary(run));
  }

  async one(id: string, offset?: string, limit?: string) {
    const run = await this.runs.findById(id).lean().exec();
    if (!run) throw new NotFoundException('Import not found');
    const skip = Math.max(Number(offset) || 0, 0);
    const size = this.limit(limit, 200, 1000);
    const results = await this.rows.find({ importId: id }).sort({ index: 1 }).skip(skip).limit(size).lean().exec();
    return { ...this.summary(run), offset: skip, results };
  }

  async raw(id: string) {
    const run = await this.runs.findById(id).exec();
    if (!run) throw new NotFoundException('Import not found');
    if (run.rawUnavailable) throw new NotFoundException('Raw data is not available for this import');
    return this.readRaw(id);
  }

  private async process(run: ImportRun & { _id: { toString(): string }; save: () => Promise<unknown> }, raw: unknown[], actor: Actor, action: string) {
    const importId = run._id.toString();
    const mapped = mapActor(run.actor, raw);
    if ('error' in mapped) {
      await this.runs.updateOne(
        { _id: run._id },
        { $set: { mapperError: mapped.error, added: 0, duplicate: 0, error: 0, total: 0 } },
      ).exec();
      await this.audit.record({
        action,
        actor,
        targetType: 'import',
        targetId: importId,
        metadata: { actor: run.actor, runId: run.runId, mapperError: mapped.error },
      });
      throw new UnprocessableEntityException({ message: mapped.error, id: importId, stored: true });
    }
    const results = await this.apply(run.runId, run.actor, mapped.rows, actor);
    if (results.length) {
      await this.rows.insertMany(results.map((row) => ({ importId, ...row })));
    }
    const counts = {
      total: results.length,
      added: results.filter((row) => row.outcome === 'added').length,
      duplicate: results.filter((row) => row.outcome === 'duplicate').length,
      error: results.filter((row) => row.outcome === 'error').length,
    };
    await this.runs.updateOne(
      { _id: run._id },
      { $set: counts, $unset: { mapperError: 1 } },
    ).exec();
    await this.audit.record({
      action,
      actor,
      targetType: 'import',
      targetId: importId,
      metadata: { actor: run.actor, runId: run.runId, ...counts, cost: run.cost ?? null },
    });
    const saved = await this.runs.findById(importId).lean().exec();
    return { ...this.summary(saved ?? run), results };
  }

  private async apply(runId: string, actorName: string, rows: MappedRow[], actor: Actor) {
    const results: StoredRow[] = [];
    const handles = new Map<string, { leadId: string; matchedOn: string[]; field?: string }>();
    for (const row of rows) {
      if (row.mergeIntoHandle) {
        const prior = handles.get(row.mergeIntoHandle.toLowerCase());
        results.push(prior
          ? {
            index: row.index,
            outcome: 'duplicate',
            leadId: prior.leadId,
            matchedOn: ['instagram'],
            field: 'instagram',
            reason: `Merged into @${row.mergeIntoHandle}`,
          }
          : { index: row.index, outcome: 'error', reason: 'Owner row did not produce a lead' });
        continue;
      }
      if (row.error || !row.lead) {
        results.push({ index: row.index, outcome: 'error', reason: row.error ?? 'Empty lead', name: row.lead?.businessName });
        continue;
      }
      try {
        const ingested = await this.leads.ingest({
          ...row.lead,
          source: actorName,
          sourceActor: actorName,
          sourceRunId: runId,
        }, actor);
        const handle = inspectIdentity(row.lead).instagramHandle?.toLowerCase();
        if (ingested.outcome === 'added') {
          if (handle) handles.set(handle, { leadId: ingested.leadId, matchedOn: ['instagram'], field: 'instagram' });
          results.push({ index: row.index, outcome: 'added', leadId: ingested.leadId, name: row.lead.businessName });
          continue;
        }
        if (ingested.outcome === 'duplicate') {
          const enriched = ingested.matchedOn.some((field) => field === 'instagram' || field === 'placeId')
            ? await this.leads.fillBlanks(ingested.leadId, row.lead)
            : [];
          if (handle) handles.set(handle, { leadId: ingested.leadId, matchedOn: ingested.matchedOn, field: ingested.field });
          results.push({
            index: row.index,
            outcome: 'duplicate',
            leadId: ingested.leadId,
            matchedOn: ingested.matchedOn,
            field: ingested.field,
            name: row.lead.businessName,
            enriched,
          });
          continue;
        }
        results.push({ index: row.index, outcome: 'error', reason: ingested.reason, name: row.lead.businessName });
      } catch (error) {
        results.push({
          index: row.index,
          outcome: 'error',
          reason: error instanceof Error ? error.message : 'Import failed',
          name: row.lead.businessName,
        });
      }
    }
    return results;
  }

  private envelope(body: Record<string, unknown>) {
    const actor = typeof body.actor === 'string' ? body.actor.trim() : '';
    if (!actor) throw new BadRequestException('actor is required');
    if (actor.length > 300) throw new BadRequestException('actor is too long');
    const runId = resolveImportRunId(body.runId);
    if (!Array.isArray(body.raw)) throw new BadRequestException('raw must be the JSON array returned by Apify');
    if (body.cost !== undefined && body.cost !== null && (typeof body.cost !== 'number' || !Number.isFinite(body.cost))) {
      throw new BadRequestException('cost must be a number');
    }
    return {
      actor,
      runId,
      raw: body.raw as unknown[],
      cost: typeof body.cost === 'number' ? body.cost : undefined,
    };
  }

  private async readRaw(id: string) {
    const parts = await this.chunks.find({ importId: id }).sort({ index: 1 }).lean().exec();
    const text = joinChunks(parts.map((part) => part.data));
    if (!text) return [];
    const parsed = JSON.parse(text) as unknown;
    if (!Array.isArray(parsed)) throw new BadRequestException('Stored raw payload is not an array');
    return parsed;
  }

  private summary(run: { _id?: { toString(): string }; id?: string; actor: string; runId: string; cost?: number; added: number; duplicate: number; error: number; total: number; rawBytes: number; mapperError?: string; rawUnavailable?: boolean; submittedByLabel?: string; submittedByType?: string; createdAt?: Date }) {
    return {
      id: run._id?.toString() ?? run.id,
      actor: run.actor,
      runId: run.runId,
      cost: run.cost ?? null,
      counts: { total: run.total, added: run.added, duplicate: run.duplicate, error: run.error },
      rawBytes: run.rawBytes,
      mapperError: run.mapperError ?? null,
      rawUnavailable: run.rawUnavailable === true,
      submittedBy: run.submittedByLabel ?? null,
      submittedByType: run.submittedByType ?? null,
      createdAt: run.createdAt ?? null,
    };
  }

  private limit(value: string | undefined, fallback: number, max: number) {
    const parsed = Number(value);
    if (!Number.isFinite(parsed) || parsed <= 0) return fallback;
    return Math.min(Math.floor(parsed), max);
  }
}
