import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { MusicTrack, MusicTrackSchema } from './schemas/music-track.schema';
import { MusicController } from './music.controller';
import { MusicService } from './music.service';

@Module({
  imports: [MongooseModule.forFeature([{ name: MusicTrack.name, schema: MusicTrackSchema }])],
  controllers: [MusicController],
  providers: [MusicService],
  exports: [MusicService],
})
export class MusicModule {}
