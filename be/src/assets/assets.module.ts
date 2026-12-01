import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { PostItem, PostItemSchema } from '../posts/schemas/post-item.schema';
import { ReelRender, ReelRenderSchema } from '../reels/schemas/reel-render.schema';
import { AssetsController } from './assets.controller';
import { AssetsService } from './assets.service';
import { MediaFlag, MediaFlagSchema } from './schemas/media-flag.schema';

@Module({
  imports: [MongooseModule.forFeature([
    { name: PostItem.name, schema: PostItemSchema },
    { name: ReelRender.name, schema: ReelRenderSchema },
    { name: MediaFlag.name, schema: MediaFlagSchema },
  ])],
  controllers: [AssetsController],
  providers: [AssetsService],
  exports: [AssetsService],
})
export class AssetsModule {}
