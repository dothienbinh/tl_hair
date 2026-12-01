import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';

export type ImportRawChunkDocument = HydratedDocument<ImportRawChunk>;

@Schema({ collection: 'import_raw_chunks' })
export class ImportRawChunk {
  @Prop({ required: true })
  importId: string;

  @Prop({ required: true })
  index: number;

  @Prop({ required: true })
  data: string;
}

export const ImportRawChunkSchema = SchemaFactory.createForClass(ImportRawChunk);
ImportRawChunkSchema.index({ importId: 1, index: 1 }, { unique: true, name: 'uniq_import_raw_chunk' });
