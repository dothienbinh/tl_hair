import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { AuditModule } from '../audit/audit.module';
import { SeedingController } from './seeding.controller';
import { SeedingService } from './seeding.service';
import { SeedingAccount, SeedingAccountSchema, SeedingNetwork, SeedingNetworkSchema, SeedingPost, SeedingPostSchema, SeedingTick, SeedingTickSchema } from './seeding.schemas';
import { User, UserSchema } from '../auth/schemas/user.schema';
import { ApiKey, ApiKeySchema } from '../auth/schemas/api-key.schema';

@Module({
  imports: [MongooseModule.forFeature([
    { name: SeedingNetwork.name, schema: SeedingNetworkSchema },
    { name: SeedingAccount.name, schema: SeedingAccountSchema },
    { name: SeedingTick.name, schema: SeedingTickSchema },
    { name: SeedingPost.name, schema: SeedingPostSchema },
    { name: User.name, schema: UserSchema },
    { name: ApiKey.name, schema: ApiKeySchema },
  ]), AuditModule],
  controllers: [SeedingController],
  providers: [SeedingService],
})
export class SeedingModule {}
