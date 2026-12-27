import {
  Body,
  Controller,
  Get,
  Param,
  ParseIntPipe,
  Patch,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { TicketsService } from './tickets.service';
import { TicketsFilterDTO, UpdateTicketDTO } from './tickets.dto';

@Controller('admin/tickets')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('ADMIN')
export class TicketsAdminController {
  constructor(private readonly ticketsService: TicketsService) {}

  @Get()
  async listAll(@Query() filters: TicketsFilterDTO) {
    return await this.ticketsService.listAll(filters);
  }

  @Get(':id')
  async findOne(@Param('id', ParseIntPipe) id: number) {
    return await this.ticketsService.findOne(id);
  }

  @Patch(':id')
  async update(
    @Param('id', ParseIntPipe) id: number,
    @Body() body: UpdateTicketDTO,
    @Req() req,
  ) {
    return await this.ticketsService.update(id, body, req.user.id);
  }
}
