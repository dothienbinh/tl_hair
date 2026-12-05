import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';

@Schema({ timestamps: true })
export class ScoreEvent {
  @Prop({ required: true, index: true }) leadId: string;
  @Prop({ required: true }) oldScore: number;
  @Prop({ required: true }) newScore: number;
  @Prop({ required: true }) actorType: string;
  @Prop({ required: true }) actorId: string;
  @Prop({ required: true }) actorLabel: string;
  @Prop({ required: true, default: Date.now }) at: Date;
}
export const ScoreEventSchema = SchemaFactory.createForClass(ScoreEvent);
