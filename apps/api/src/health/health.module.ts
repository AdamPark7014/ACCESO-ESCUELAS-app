import { Module } from '@nestjs/common';
import { HealthController } from './health.controller';
import { HikvisionModule } from '../hikvision/hikvision.module';

@Module({
  imports: [HikvisionModule],
  controllers: [HealthController],
})
export class HealthModule {}
