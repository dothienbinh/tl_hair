import mongoose, { Connection, Model } from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { validate } from 'class-validator';
import { Actor } from '../auth/roles';
import { UpdateLeadNoteDto } from './dto/update-lead-note.dto';
import { Lead, LeadSchema } from './schemas/lead.schema';
import { LeadsService } from './leads.service';

const MONGO_VERSION = '7.0.14';

describe('lead note', () => {
  let memory: MongoMemoryServer;
  let connection: Connection;
  let service: LeadsService;
  let leadModel: Model<Lead>;

  const sales: Actor = { kind: 'user', id: 'sales-a', role: 'sales_lead', scopes: [], label: 'Sales A' };
  const viewer: Actor = { kind: 'user', id: 'viewer-a', role: 'viewer', scopes: [], label: 'Viewer' };

  beforeAll(async () => {
    memory = await MongoMemoryServer.create({ binary: { version: MONGO_VERSION } });
    connection = await mongoose.createConnection(memory.getUri('tl-hair-lead-note')).asPromise();
    leadModel = connection.model(Lead.name, LeadSchema);
    service = new LeadsService(
      leadModel, {} as any, {} as any, {} as any, {} as any, {} as any, {} as any,
      {} as any, { find: () => ({ lean() { return this; }, exec: async () => [] }) } as any, {} as any,
      {} as any, {} as any, {} as any, { record: jest.fn().mockResolvedValue(undefined) } as any,
    );
    (service as any).expireHolds = jest.fn().mockResolvedValue(undefined);
    (service as any).currentQueue = jest.fn().mockResolvedValue({ leads: [] });
    (service as any).secondaryContactsFor = jest.fn().mockResolvedValue(new Map());
    (service as any).resolveStoredActorLabel = jest.fn(async (_type, _id, label) => label);
  }, 180_000);

  afterAll(async () => {
    await connection.close();
    await memory.stop();
  }, 180_000);

  beforeEach(async () => {
    await leadModel.deleteMany({});
    await leadModel.create({ businessName: 'Salon', status: 'new', ownerId: sales.id, note: 'old note' });
  });

  async function leadId() {
    return String((await leadModel.findOne({ businessName: 'Salon' }).exec())!._id);
  }

  it('validates the 5000 character limit with a Vietnamese message', async () => {
    const dto = Object.assign(new UpdateLeadNoteDto(), { note: 'x'.repeat(5001) });
    const errors = await validate(dto);
    expect(errors[0].constraints?.maxLength).toBe('Ghi chú tối đa 5000 ký tự');
  });

  it('trims and saves the note, clears it, and returns it from detail GET service', async () => {
    const id = await leadId();
    const saved = await service.updateNote(id, { note: '  Nội dung cần nhớ  ' }, sales);
    expect(saved.note).toBe('Nội dung cần nhớ');
    expect((await service.view(id, sales)).note).toBe('Nội dung cần nhớ');

    await service.updateNote(id, { note: '   ' }, sales);
    expect((await service.view(id, sales)).note).toBe('');
  });

  it('rejects viewer writes', async () => {
    await expect(service.updateNote(await leadId(), { note: 'No' }, viewer)).rejects.toMatchObject({ status: 403 });
  });
});
