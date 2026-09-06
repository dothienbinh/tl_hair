import { Module } from '@nestjs/common';
import { LeadsModule } from '../leads/leads.module';
import { OutreachModule } from '../outreach/outreach.module';
import { PostsModule } from '../posts/posts.module';
import { ReelsModule } from '../reels/reels.module';
import { SchedulesService } from './schedules.service';

@Module({
  imports: [LeadsModule, OutreachModule, PostsModule, ReelsModule],
  providers: [SchedulesService],
})
export class SchedulesModule {}
