import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { PostItem, PostItemSchema } from '../posts/schemas/post-item.schema';
import { ReelRender, ReelRenderSchema } from '../reels/schemas/reel-render.schema';
import { AssetsApiAliasController, AssetsController } from './assets.controller';
import { AssetsService } from './assets.service';
import { MediaDelivery, MediaDeliverySchema } from './schemas/media-delivery.schema';
import { MediaFlag, MediaFlagSchema } from './schemas/media-flag.schema';
import { MediaPost, MediaPostSchema } from '../system-record/schemas';
import { AuditModule } from '../audit/audit.module';
import { User, UserSchema } from '../auth/schemas/user.schema';

@Module({
  imports: [AuditModule, MongooseModule.forFeature([
    { name: PostItem.name, schema: PostItemSchema },
    { name: ReelRender.name, schema: ReelRenderSchema },
    { name: MediaFlag.name, schema: MediaFlagSchema },
    { name: MediaDelivery.name, schema: MediaDeliverySchema },
    { name: MediaPost.name, schema: MediaPostSchema },
    { name: User.name, schema: UserSchema },
  ])],
  controllers: [AssetsController, AssetsApiAliasController],
  providers: [AssetsService],
  exports: [AssetsService],
})
export class AssetsModule {}
