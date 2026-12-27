import {
  BadRequestException,
  HttpException,
  Injectable,
  InternalServerErrorException,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { MailService } from '../mail/mail.service';
import { escapeHtml } from 'src/common/escape-html';
import { Prisma } from 'src/generated/prisma/client';
import { TicketArea, TicketStatus } from 'src/generated/prisma/enums';
import {
  CreateTicketDTO,
  TicketsFilterDTO,
  UpdateTicketDTO,
} from './tickets.dto';

export const TICKETS_PER_PAGE = 10;

export const TICKET_AREA_LABELS: Record<TicketArea, string> = {
  GERAL: 'Geral',
  FINANCEIRO: 'Financeiro',
  TAREFAS: 'Tarefas',
  NOTIFICACOES: 'Notificações',
};

const CLOSED_STATUSES: TicketStatus[] = [
  TicketStatus.CONCLUIDO,
  TicketStatus.RECUSADO,
];

const ticketListSelect = {
  id: true,
  title: true,
  area: true,
  status: true,
  createdAt: true,
  updatedAt: true,
  closedAt: true,
  _count: { select: { messages: true } },
} satisfies Prisma.ticketsSelect;

const messagesInclude = {
  orderBy: { createdAt: 'asc' },
  select: {
    id: true,
    message: true,
    statusChange: true,
    createdAt: true,
    author: { select: { id: true, name: true } },
  },
} satisfies Prisma.tickets$messagesArgs;

const userSelect = { select: { id: true, name: true, email: true } };

@Injectable()
export class TicketsService {
  private readonly logger = new Logger(TicketsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly mailService: MailService,
  ) {}

  private handleError(error: unknown, message: string): never {
    if (error instanceof HttpException) throw error;
    console.log(error);
    throw new InternalServerErrorException(message);
  }

  async create(body: CreateTicketDTO, userId: string) {
    try {
      const { user, ...ticket } = await this.prisma.tickets.create({
        data: { ...body, userId },
        include: { user: userSelect },
      });

      await this.notifyAdmins({ ...ticket, user });

      return ticket;
    } catch (error) {
      this.handleError(error, 'Erro ao abrir chamado');
    }
  }

  // Falha no e-mail não desfaz o chamado: só fica registrada no log
  private async notifyAdmins(ticket: {
    id: number;
    title: string;
    description: string;
    area: TicketArea;
    user: { name: string; email: string } | null;
  }) {
    try {
      const admins = await this.prisma.user.findMany({
        where: { roles: { some: { name: 'ADMIN' } } },
        select: { email: true, notificationEmail: true },
      });
      if (admins.length === 0) return;

      const author = ticket.user
        ? `${escapeHtml(ticket.user.name)} (${escapeHtml(ticket.user.email)})`
        : 'Usuário desconhecido';
      const description = escapeHtml(ticket.description).replace(
        /\r?\n/g,
        '<br>',
      );
      const html =
        `<h2>Novo chamado #${ticket.id}: ${escapeHtml(ticket.title)}</h2>` +
        `<p><strong>Área:</strong> ${TICKET_AREA_LABELS[ticket.area]}<br>` +
        `<strong>Aberto por:</strong> ${author}</p>` +
        `<p>${description}</p>`;

      const recipients = [
        ...new Set(admins.map((a) => a.notificationEmail ?? a.email)),
      ];
      const results = await Promise.allSettled(
        recipients.map((to) =>
          this.mailService.sendMail(to, `Novo chamado: ${ticket.title}`, html),
        ),
      );

      results.forEach((result, index) => {
        if (result.status === 'rejected') {
          this.logger.error(
            `Falha ao avisar ${recipients[index]} do chamado #${ticket.id}`,
            result.reason,
          );
        }
      });
    } catch (error) {
      this.logger.error(
        `Falha ao avisar admins do chamado #${ticket.id}`,
        error,
      );
    }
  }

  private async paginate(where: Prisma.ticketsWhereInput, requested?: number) {
    const total = await this.prisma.tickets.count({ where });
    const totalPages = Math.ceil(total / TICKETS_PER_PAGE);
    // Página fora do intervalo (ex.: depois de filtrar) vira a última válida
    const page = Math.min(Math.max(1, requested ?? 1), Math.max(totalPages, 1));

    return {
      skip: (page - 1) * TICKETS_PER_PAGE,
      pagination: { total, page, perPage: TICKETS_PER_PAGE, totalPages },
    };
  }

  private buildWhere(filters: TicketsFilterDTO): Prisma.ticketsWhereInput {
    return {
      ...(filters.status ? { status: filters.status } : {}),
      ...(filters.area ? { area: filters.area } : {}),
    };
  }

  async listMine(filters: TicketsFilterDTO, userId: string) {
    try {
      const where = { ...this.buildWhere(filters), userId };
      const { skip, pagination } = await this.paginate(where, filters.page);

      const tickets = await this.prisma.tickets.findMany({
        where,
        select: ticketListSelect,
        orderBy: { createdAt: 'desc' },
        skip,
        take: TICKETS_PER_PAGE,
      });

      return { tickets, pagination };
    } catch (error) {
      this.handleError(error, 'Erro ao listar chamados');
    }
  }

  async findMine(id: number, userId: string) {
    try {
      // 404 também para chamado de outro usuário: não revela que ele existe
      const ticket = await this.prisma.tickets.findFirst({
        where: { id, userId },
        include: { messages: messagesInclude },
      });
      if (!ticket) throw new NotFoundException('Chamado não encontrado');

      return ticket;
    } catch (error) {
      this.handleError(error, 'Erro ao buscar chamado');
    }
  }

  async listAll(filters: TicketsFilterDTO) {
    try {
      const where = this.buildWhere(filters);
      const { skip, pagination } = await this.paginate(where, filters.page);

      const tickets = await this.prisma.tickets.findMany({
        where,
        select: { ...ticketListSelect, user: userSelect },
        // O enum ordena na ordem em que foi declarado: abertos primeiro
        orderBy: [{ status: 'asc' }, { createdAt: 'desc' }],
        skip,
        take: TICKETS_PER_PAGE,
      });

      return { tickets, pagination };
    } catch (error) {
      this.handleError(error, 'Erro ao listar chamados');
    }
  }

  async findOne(id: number) {
    try {
      const ticket = await this.prisma.tickets.findUnique({
        where: { id },
        include: { user: userSelect, messages: messagesInclude },
      });
      if (!ticket) throw new NotFoundException('Chamado não encontrado');

      return ticket;
    } catch (error) {
      this.handleError(error, 'Erro ao buscar chamado');
    }
  }

  async update(id: number, body: UpdateTicketDTO, adminId: string) {
    try {
      const current = await this.prisma.tickets.findUnique({
        where: { id },
        select: { status: true },
      });
      if (!current) throw new NotFoundException('Chamado não encontrado');

      const statusChange =
        body.status && body.status !== current.status ? body.status : null;
      const message = body.message ?? null;

      if (!statusChange && !message) {
        throw new BadRequestException('Informe um novo status ou uma mensagem');
      }

      await this.prisma.$transaction([
        this.prisma.tickets.update({
          where: { id },
          data: {
            // Marca atividade mesmo quando só chega uma mensagem
            updatedAt: new Date(),
            ...(statusChange
              ? {
                  status: statusChange,
                  closedAt: CLOSED_STATUSES.includes(statusChange)
                    ? new Date()
                    : null,
                }
              : {}),
          },
        }),
        this.prisma.ticket_messages.create({
          data: { ticketId: id, authorId: adminId, message, statusChange },
        }),
      ]);

      return await this.findOne(id);
    } catch (error) {
      this.handleError(error, 'Erro ao atualizar chamado');
    }
  }
}
