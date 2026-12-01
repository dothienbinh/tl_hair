import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { Cron, SchedulerRegistry } from '@nestjs/schedule';
import { ConfigService } from '@nestjs/config';
import { CronJob } from 'cron';
import { isAutomationEnabled } from '../common/automation';
import { LeadsService } from '../leads/leads.service';
import { PostsService } from '../posts/posts.service';
import { ReelsService } from '../reels/reels.service';

const SCHEDULE_TIMEZONE = process.env.APP_TIMEZONE ?? 'Asia/Ho_Chi_Minh';
@Injectable()
export class SchedulesService implements OnModuleInit {
  constructor(
    private readonly leads: LeadsService,
    private readonly posts: PostsService,
    private readonly reels: ReelsService,
    private readonly config: ConfigService,
    private readonly schedulerRegistry: SchedulerRegistry,
  ) {}

  private readonly logger = new Logger(SchedulesService.name);
  private warned = false;

  onModuleInit() {
    const cronTime = this.config.get<string>('POST_AUTOMATION_CRON', '15 3 * * *');
    const timeZone = this.config.get<string>('APP_TIMEZONE', 'Asia/Ho_Chi_Minh');
    const job = new CronJob(cronTime, () => { void this.createAutomatedInstagramPosts(); }, null, false, timeZone);
    this.schedulerRegistry.addCronJob('post-automation', job);
    job.start();
  }

  @Cron('0 1 * * *', { timeZone: SCHEDULE_TIMEZONE })
  crawlLeads() {
    if (!this.automationEnabled()) return;
    return this.leads.crawlFromApify({});
  }

  @Cron('0 3 * * *', { timeZone: SCHEDULE_TIMEZONE })
  scoreLeads() {
    if (!this.automationEnabled()) return;
    return this.leads.scoreNewLeads(50);
  }

  @Cron('0 4 * * *', { timeZone: SCHEDULE_TIMEZONE })
  draftOutreachMessages() {
    if (!this.automationEnabled()) return;
    return this.leads.draftMessagesForQualified(50);
  }

  @Cron('0 10 * * *', { timeZone: SCHEDULE_TIMEZONE })
  generateInstagramPost() {
    if (!this.automationEnabled()) return;
    return this.posts.generateManualScheduledDraft();
  }

  createAutomatedInstagramPosts() {
    if (!this.automationEnabled()) return;
    return this.posts.createAutomatedPostsIfEnabled();
  }

  @Cron('0 9 * * *', { timeZone: SCHEDULE_TIMEZONE })
  generateDailyReel() {
    if (!this.automationEnabled()) return;
    return this.reels.generateDaily({ product: 'bulk_hair', vibe: 'luxury' });
  }

  @Cron('0 * * * *', { timeZone: SCHEDULE_TIMEZONE })
  publishApprovedContent() {
    if (!this.automationEnabled()) return;
    return Promise.all([this.posts.publishApproved(), this.reels.publishApproved()]);
  }

  private automationEnabled() {
    const enabled = isAutomationEnabled(this.config);
    if (!enabled && !this.warned) {
      this.warned = true;
      this.logger.warn('AUTOMATION_ENABLED is not true. Scheduled Apify, AI, and Instagram jobs will not run.');
    }
    return enabled;
  }
}
