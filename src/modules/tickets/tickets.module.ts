import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { MailModule } from '../mail/mail.module';
import { TicketsController } from './tickets.controller';
import { TicketsAdminController } from './tickets-admin.controller';
import { TicketsService } from './tickets.service';

@Module({
  imports: [PrismaModule, MailModule],
  controllers: [TicketsController, TicketsAdminController],
  providers: [TicketsService],
})
export class TicketsModule {}
