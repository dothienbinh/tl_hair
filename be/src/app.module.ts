import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { MongooseModule } from '@nestjs/mongoose';
import { AiModule } from './ai/ai.module';
import { AssetsModule } from './assets/assets.module';
import { ApifyModule } from './apify/apify.module';
import { AuthModule } from './auth/auth.module';
import { ImportsModule } from './imports/imports.module';
import { LeadsModule } from './leads/leads.module';
import { MusicModule } from './music/music.module';
import { OutreachModule } from './outreach/outreach.module';
import { PostsModule } from './posts/posts.module';
import { ReelsModule } from './reels/reels.module';
import { ReportsModule } from './reports/reports.module';
import { TrendModule } from './trend/trend.module';
import { SystemRecordModule } from './system-record/system-record.module';
import { PricingModule } from './pricing/pricing.module';
import { SeedingModule } from './seeding/seeding.module';
import { VpnCheckModule } from './vpn-check/vpn-check.module';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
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
    SystemRecordModule,
    PricingModule,
    ReelsModule,
    SeedingModule,
    VpnCheckModule,
  ],
})
export class AppModule {}
