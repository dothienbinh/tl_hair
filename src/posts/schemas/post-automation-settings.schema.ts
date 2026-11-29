import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';

@Schema({ timestamps: true })
export class PostAutomationSettings {
  @Prop({ default: 'post-automation', unique: true })
  key: string;

  @Prop({ default: false })
  enabled: boolean;

  @Prop()
  startedAt: Date;
}

export const PostAutomationSettingsSchema = SchemaFactory.createForClass(PostAutomationSettings);
