import { Module } from '@nestjs/common';
import { InstagramPublisherService } from './instagram-publisher.service';

@Module({ providers: [InstagramPublisherService], exports: [InstagramPublisherService] })
export class CommonModule {}
