import { Body, Controller, Get, Param, Patch, Post } from '@nestjs/common';
import { RequiresAutomation, Roles, Scopes } from '../auth/decorators';
import { MusicService } from './music.service';

@Controller('music')
@Roles('admin')
@Scopes()
export class MusicController {
  constructor(private readonly music: MusicService) {}

  @Post('import')
  @RequiresAutomation()
  import(@Body() body: { tracks: Record<string, unknown>[] }) {
    return this.music.importTracks(body.tracks);
  }

  @Get()
  findAll() {
    return this.music.findAll();
  }

  @Get('by-vibe/:vibe')
  byVibe(@Param('vibe') vibe: string) {
    return this.music.findByVibe(vibe);
  }

  @Patch(':id/disable')
  @RequiresAutomation()
  disable(@Param('id') id: string) {
    return this.music.disable(id);
  }
}
