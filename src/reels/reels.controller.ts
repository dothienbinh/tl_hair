import { Body, Controller, Get, Param, Patch, Post } from '@nestjs/common';
import { ReelsService } from './reels.service';

@Controller('reels')
export class ReelsController {
  constructor(private readonly reels: ReelsService) {}

  @Post('generate-daily')
  generateDaily(@Body() body: { product?: string; vibe?: string; inputVideoPath?: string; inputVideoUrl?: string }) {
    return this.reels.generateDaily(body);
  }

  @Post('render/:id')
  render(@Param('id') id: string) {
    return this.reels.render(id);
  }

  @Patch(':id/approve')
  approve(@Param('id') id: string) {
    return this.reels.approve(id);
  }

  @Post('publish-approved')
  publishApproved() {
    return this.reels.publishApproved();
  }

  @Get('today')
  today() {
    return this.reels.today();
  }
}
