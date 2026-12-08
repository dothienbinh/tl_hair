import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';

export type ImportRunDocument = HydratedDocument<ImportRun>;

@Schema({ timestamps: true })
export class ImportRun {
  @Prop({ required: true })
  actor: string;

  @Prop({ required: true, index: true })
  runId: string;

  @Prop()
  cost?: number;

  @Prop({ required: true })
  added: number;

  @Prop({ required: true })
  duplicate: number;

  @Prop({ required: true })
  error: number;

  @Prop({ required: true })
  total: number;

  @Prop({ required: true })
  rawBytes: number;

  @Prop()
  mapperError?: string;

  /** Historical sheet imports have no stored file. The UI must not offer a raw download. */
  @Prop({ default: false })
  rawUnavailable?: boolean;

  @Prop({ required: true })
  submittedByType: 'user' | 'bot';

  @Prop({ required: true })
  submittedById: string;

  @Prop()
  submittedByLabel?: string;
}

export const ImportRunSchema = SchemaFactory.createForClass(ImportRun);
ImportRunSchema.index({ createdAt: -1, _id: 1 });
