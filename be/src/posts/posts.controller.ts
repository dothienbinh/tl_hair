import { Body, Controller, Delete, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { RequiresAutomation, Roles, Scopes } from '../auth/decorators';
import type { ContentPeriodQuery } from '../common/date-range';
import { PostsService } from './posts.service';

@Controller('posts')
@Roles('admin', 'sales_lead', 'viewer')
@Scopes('media:read')
export class PostsController {
  constructor(private readonly posts: PostsService) {}

  @Post('generate-daily')
  @Roles('admin')
  @Scopes()
  @RequiresAutomation()
  generateDaily(@Body() body: { product?: string; vibe?: string; imageUrl?: string; videoUrl?: string; scheduledAt?: string }) {
    return this.posts.generateDaily(body);
  }

  @Patch(':id/approve')
  @Roles('admin')
  @Scopes()
  @RequiresAutomation()
  approve(@Param('id') id: string) {
    return this.posts.approve(id);
  }

  @Patch(':id/retry')
  @Roles('admin')
  @Scopes()
  @RequiresAutomation()
  retry(@Param('id') id: string) {
    return this.posts.retry(id);
  }

  @Delete(':id')
  @Roles('admin')
  @Scopes()
  @RequiresAutomation()
  deleteDraft(@Param('id') id: string) {
    return this.posts.deleteDraft(id);
  }

  @Post('publish-approved')
  @Roles('admin')
  @Scopes()
  @RequiresAutomation()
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
