import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';

export type ImportRowDocument = HydratedDocument<ImportRow>;

@Schema({ timestamps: false })
export class ImportRow {
  @Prop({ required: true, index: true })
  importId: string;

  @Prop({ required: true })
  index: number;

  @Prop({ required: true, enum: ['added', 'duplicate', 'error'] })
  outcome: 'added' | 'duplicate' | 'error';

  @Prop()
  name?: string;

  @Prop()
  leadId?: string;

  @Prop({ type: [String] })
  matchedOn?: string[];

  @Prop()
  field?: string;

  @Prop()
  reason?: string;

  @Prop({ type: [String] })
  enriched?: string[];
}

export const ImportRowSchema = SchemaFactory.createForClass(ImportRow);
ImportRowSchema.index({ importId: 1, index: 1 }, { unique: true, name: 'uniq_import_row' });
