import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { AiModule } from '../ai/ai.module';
import { CommonModule } from '../common/common.module';
import { MusicModule } from '../music/music.module';
import { ReelRender, ReelRenderSchema } from './schemas/reel-render.schema';
import { ReelsController } from './reels.controller';
import { ReelsService } from './reels.service';

@Module({
  imports: [
    MongooseModule.forFeature([{ name: ReelRender.name, schema: ReelRenderSchema }]),
    AiModule,
    MusicModule,
    CommonModule,
  ],
  controllers: [ReelsController],
  providers: [ReelsService],
  exports: [ReelsService],
})
export class ReelsModule {}
