import { Injectable } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { LeadsService } from '../leads/leads.service';
import { OutreachService } from '../outreach/outreach.service';
import { PostsService } from '../posts/posts.service';
import { ReelsService } from '../reels/reels.service';

@Injectable()
export class SchedulesService {
  constructor(
    private readonly leads: LeadsService,
    private readonly outreach: OutreachService,
    private readonly posts: PostsService,
    private readonly reels: ReelsService,
  ) {}

  @Cron('0 3 * * *')
  scoreLeads() {
    return this.leads.scoreNewLeads(50);
  }

  @Cron('0 8 * * *')
  generateDailyOutreach() {
    return this.outreach.generateDailyList(50);
  }

  @Cron('0 10 * * *')
  generateInstagramPost() {
    return this.posts.generateDaily('bulk_hair', 'luxury');
  }

  @Cron('0 9 * * *')
  generateDailyReel() {
    return this.reels.generateDaily({ product: 'bulk_hair', vibe: 'luxury' });
  }

  @Cron('0 19 * * *')
  publishApprovedContent() {
    return Promise.all([this.posts.publishApproved(), this.reels.publishApproved()]);
  }
}
