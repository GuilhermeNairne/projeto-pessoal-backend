import {
  Body,
  Controller,
  Get,
  Param,
  ParseIntPipe,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { TicketsService } from './tickets.service';
import { CreateTicketDTO, TicketsFilterDTO } from './tickets.dto';

// Qualquer usuário logado abre e acompanha os próprios chamados
@Controller('tickets')
@UseGuards(JwtAuthGuard)
export class TicketsController {
  constructor(private readonly ticketsService: TicketsService) {}

  // Cada chamado dispara um e-mail: limite baixo para evitar spam
  @Throttle({ default: { limit: 5, ttl: 15 * 60_000 } })
  @Post()
  async create(@Body() body: CreateTicketDTO, @Req() req) {
    return await this.ticketsService.create(body, req.user.id);
  }

  @Get()
  async listMine(@Query() filters: TicketsFilterDTO, @Req() req) {
    return await this.ticketsService.listMine(filters, req.user.id);
  }

  @Get(':id')
  async findMine(@Param('id', ParseIntPipe) id: number, @Req() req) {
    return await this.ticketsService.findMine(id, req.user.id);
  }
}
