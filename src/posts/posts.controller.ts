import { Body, Controller, Get, Param, Patch, Post } from '@nestjs/common';
import { PostsService } from './posts.service';

@Controller('posts')
export class PostsController {
  constructor(private readonly posts: PostsService) {}

  @Post('generate-daily')
  generateDaily(@Body() body: { product?: string; vibe?: string }) {
    return this.posts.generateDaily(body.product, body.vibe);
  }

  @Patch(':id/approve')
  approve(@Param('id') id: string) {
    return this.posts.approve(id);
  }

  @Post('publish-approved')
  publishApproved() {
    return this.posts.publishApproved();
  }

  @Get('today')
  today() {
    return this.posts.today();
  }
}
