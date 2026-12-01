import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { MongooseModule } from '@nestjs/mongoose';
import { ScheduleModule } from '@nestjs/schedule';
import { AiModule } from './ai/ai.module';
import { AssetsModule } from './assets/assets.module';
import { ApifyModule } from './apify/apify.module';
import { AuthModule } from './auth/auth.module';
import { ImportsModule } from './imports/imports.module';
import { LeadsModule } from './leads/leads.module';
import { MigrationService } from './migrations/migration.service';
import { MusicModule } from './music/music.module';
import { OutreachModule } from './outreach/outreach.module';
import { PostsModule } from './posts/posts.module';
import { ReelsModule } from './reels/reels.module';
import { ReportsModule } from './reports/reports.module';
import { SchedulesModule } from './schedules/schedules.module';
import { TrendModule } from './trend/trend.module';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    ScheduleModule.forRoot(),
    MongooseModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        uri: config.get<string>('MONGO_URI', 'mongodb://localhost:27017/tl-hair-outreach'),
        autoIndex: false,
      }),
    }),
    AuthModule,
    AiModule,
    AssetsModule,
    ApifyModule,
    LeadsModule,
    ImportsModule,
    ReportsModule,
    OutreachModule,
    PostsModule,
    MusicModule,
    TrendModule,
    ReelsModule,
    SchedulesModule,
  ],
  providers: [MigrationService],
})
export class AppModule {}
