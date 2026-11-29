import { Body, Controller, Delete, Get, Param, Patch, Post, Query } from '@nestjs/common';
import type { ContentPeriodQuery } from '../common/date-range';
import { PostsService } from './posts.service';

@Controller('posts')
export class PostsController {
  constructor(private readonly posts: PostsService) {}

  @Post('generate-daily')
  generateDaily(@Body() body: { product?: string; vibe?: string; imageUrl?: string; videoUrl?: string; scheduledAt?: string }) {
    return this.posts.generateDaily(body);
  }

  @Get('automation')
  getAutomationSettings() {
    return this.posts.getAutomationSettings();
  }

  @Patch('automation')
  setAutomationEnabled(@Body() body: { enabled?: boolean }) {
    return this.posts.setAutomationEnabled(body.enabled as boolean);
  }

  @Post('automation/run')
  runAutomationNow() {
    return this.posts.createAutomatedPostsIfEnabled();
  }

  @Patch(':id/approve')
  approve(@Param('id') id: string) {
    return this.posts.approve(id);
  }

  @Patch(':id/retry')
  retry(@Param('id') id: string) {
    return this.posts.retry(id);
  }

  @Delete(':id')
  deleteDraft(@Param('id') id: string) {
    return this.posts.deleteDraft(id);
  }

  @Post('publish-approved')
  publishApproved() {
    return this.posts.publishApproved();
  }

  @Get('today')
  today() {
    return this.posts.today();
  }

  @Get()
  listForPeriod(@Query() query: ContentPeriodQuery) {
    return this.posts.listForPeriod(query);
  }
}
