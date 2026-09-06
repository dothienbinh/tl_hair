import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';

export type MusicTrackDocument = HydratedDocument<MusicTrack>;

@Schema({ timestamps: true })
export class MusicTrack {
  @Prop({ required: true })
  title: string;

  @Prop()
  artist: string;

  @Prop({ required: true })
  fileUrl: string;

  @Prop()
  localPath: string;

  @Prop({ default: 'royalty_free' })
  licenseType: string;

  @Prop()
  source: string;

  @Prop({ type: [String], default: [] })
  vibes: string[];

  @Prop({ type: [String], default: [] })
  productTags: string[];

  @Prop({ default: true })
  commercialSafe: boolean;

  @Prop({ default: 0 })
  durationSeconds: number;

  @Prop({ default: true })
  active: boolean;
}

export const MusicTrackSchema = SchemaFactory.createForClass(MusicTrack);
