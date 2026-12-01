import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { AiModule } from '../ai/ai.module';
import { CommonModule } from '../common/common.module';
import { PostItem, PostItemSchema } from './schemas/post-item.schema';
import { PostAutomationSettings, PostAutomationSettingsSchema } from './schemas/post-automation-settings.schema';
import { PostsController } from './posts.controller';
import { PostsService } from './posts.service';

@Module({
  imports: [
    // PostAutomationSettings stays registered so the stored collection is left
    // untouched. No scheduler reads or writes it anymore.
    MongooseModule.forFeature([
      { name: PostItem.name, schema: PostItemSchema },
      { name: PostAutomationSettings.name, schema: PostAutomationSettingsSchema },
    ]),
    AiModule,
    CommonModule,
  ],
  controllers: [PostsController],
  providers: [PostsService],
  exports: [PostsService],
})
export class PostsModule {}
