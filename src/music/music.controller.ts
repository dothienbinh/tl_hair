import { Body, Controller, Get, Param, Patch, Post } from '@nestjs/common';
import { MusicService } from './music.service';

@Controller('music')
export class MusicController {
  constructor(private readonly music: MusicService) {}

  @Post('import')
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
  disable(@Param('id') id: string) {
    return this.music.disable(id);
  }
}
