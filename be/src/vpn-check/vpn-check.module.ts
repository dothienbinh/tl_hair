import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { VpnCheckController } from './vpn-check.controller';
import { VpnCheckService } from './vpn-check.service';
import { VpnCheckLog, VpnCheckLogSchema } from './vpn-check.schema';

@Module({
  imports: [MongooseModule.forFeature([{ name: VpnCheckLog.name, schema: VpnCheckLogSchema }])],
  controllers: [VpnCheckController],
  providers: [VpnCheckService],
})
export class VpnCheckModule {}
