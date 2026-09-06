import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { AiModule } from '../ai/ai.module';
import { TrendSample, TrendSampleSchema } from './schemas/trend-sample.schema';
import { TrendController } from './trend.controller';
import { TrendService } from './trend.service';

@Module({
  imports: [MongooseModule.forFeature([{ name: TrendSample.name, schema: TrendSampleSchema }]), AiModule],
  controllers: [TrendController],
  providers: [TrendService],
  exports: [TrendService],
})
export class TrendModule {}
