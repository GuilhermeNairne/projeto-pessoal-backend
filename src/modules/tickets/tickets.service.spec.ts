import { describe, it, expect, beforeEach, jest } from '@jest/globals';
import { BadRequestException, NotFoundException } from '@nestjs/common';
import { TicketsService, TICKETS_PER_PAGE } from './tickets.service';
import { PrismaService } from '../prisma/prisma.service';
import { MailService } from '../mail/mail.service';

describe('TicketsService', () => {
  let service: TicketsService;
  let prisma: {
    tickets: {
      create: jest.Mock<any>;
      count: jest.Mock<any>;
      findMany: jest.Mock<any>;
      findFirst: jest.Mock<any>;
      findUnique: jest.Mock<any>;
      update: jest.Mock<any>;
    };
    ticket_messages: { create: jest.Mock<any> };
    user: { findMany: jest.Mock<any> };
    $transaction: jest.Mock<any>;
  };
  let mailService: { sendMail: jest.Mock<any> };

  const body = {
    title: 'Exportar <CSV>',
    description: 'Linha 1\nLinha 2',
    area: 'FINANCEIRO' as const,
  };
  const createdTicket = {
    id: 7,
    userId: 'user-1',
    ...body,
    status: 'ABERTO',
    user: { id: 'user-1', name: 'Ana', email: 'ana@example.com' },
  };

  beforeEach(() => {
    prisma = {
      tickets: {
        create: jest.fn(),
        count: jest.fn(),
        findMany: jest.fn(),
        findFirst: jest.fn(),
        findUnique: jest.fn(),
        update: jest.fn(),
      },
      ticket_messages: { create: jest.fn() },
      user: { findMany: jest.fn() },
      $transaction: jest.fn(),
    };
    mailService = { sendMail: jest.fn() };

    service = new TicketsService(
      prisma as unknown as PrismaService,
      mailService as unknown as MailService,
    );
  });

  describe('create', () => {
    beforeEach(() => {
      prisma.tickets.create.mockResolvedValue(createdTicket);
    });

    it('saves the ticket for the logged-in user', async () => {
      prisma.user.findMany.mockResolvedValue([]);

      const result = await service.create(body, 'user-1');

      expect(prisma.tickets.create).toHaveBeenCalledWith(
        expect.objectContaining({ data: { ...body, userId: 'user-1' } }),
      );
      expect(result).not.toHaveProperty('user');
      expect(result).toMatchObject({ id: 7, status: 'ABERTO' });
    });

    it('e-mails every admin once, preferring the notification e-mail', async () => {
      prisma.user.findMany.mockResolvedValue([
        { email: 'admin@example.com', notificationEmail: 'avisos@example.com' },
        { email: 'outro@example.com', notificationEmail: null },
        { email: 'dup@example.com', notificationEmail: 'avisos@example.com' },
      ]);

      await service.create(body, 'user-1');

      expect(prisma.user.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { roles: { some: { name: 'ADMIN' } } },
        }),
      );
      const recipients = mailService.sendMail.mock.calls.map((c) => c[0]);
      expect(recipients).toEqual(['avisos@example.com', 'outro@example.com']);
    });

    it('escapes user text in the e-mail and keeps line breaks', async () => {
      prisma.user.findMany.mockResolvedValue([
        { email: 'admin@example.com', notificationEmail: null },
      ]);

      await service.create(body, 'user-1');

      const html = mailService.sendMail.mock.calls[0][2] as string;
      expect(html).toContain('Exportar &lt;CSV&gt;');
      expect(html).not.toContain('<CSV>');
      expect(html).toContain('Linha 1<br>Linha 2');
      expect(html).toContain('Financeiro');
      expect(html).toContain('Ana (ana@example.com)');
    });

    it('still returns the ticket when the e-mail fails', async () => {
      prisma.user.findMany.mockResolvedValue([
        { email: 'admin@example.com', notificationEmail: null },
      ]);
      mailService.sendMail.mockRejectedValue(new Error('Resend fora do ar'));

      await expect(service.create(body, 'user-1')).resolves.toMatchObject({
        id: 7,
      });
    });
  });

  describe('listMine', () => {
    it('only lists the user tickets, paginated', async () => {
      prisma.tickets.count.mockResolvedValue(25);
      prisma.tickets.findMany.mockResolvedValue([]);

      const result = await service.listMine(
        { status: 'ABERTO', page: 2 },
        'user-1',
      );

      const where = { status: 'ABERTO', userId: 'user-1' };
      expect(prisma.tickets.count).toHaveBeenCalledWith({ where });
      expect(prisma.tickets.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where,
          skip: TICKETS_PER_PAGE,
          take: TICKETS_PER_PAGE,
        }),
      );
      expect(result.pagination).toEqual({
        total: 25,
        page: 2,
        perPage: TICKETS_PER_PAGE,
        totalPages: 3,
      });
    });

    it('falls back to the last page when the requested one is gone', async () => {
      prisma.tickets.count.mockResolvedValue(3);
      prisma.tickets.findMany.mockResolvedValue([]);

      const result = await service.listMine({ page: 5 }, 'user-1');

      expect(result.pagination.page).toBe(1);
      expect(prisma.tickets.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ skip: 0 }),
      );
    });
  });

  describe('findMine', () => {
    it('returns 404 for a ticket of another user', async () => {
      prisma.tickets.findFirst.mockResolvedValue(null);

      await expect(service.findMine(7, 'user-2')).rejects.toBeInstanceOf(
        NotFoundException,
      );
      expect(prisma.tickets.findFirst).toHaveBeenCalledWith(
        expect.objectContaining({ where: { id: 7, userId: 'user-2' } }),
      );
    });
  });

  describe('listAll', () => {
    it('lists open tickets first', async () => {
      prisma.tickets.count.mockResolvedValue(0);
      prisma.tickets.findMany.mockResolvedValue([]);

      await service.listAll({});

      expect(prisma.tickets.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {},
          orderBy: [{ status: 'asc' }, { createdAt: 'desc' }],
        }),
      );
    });
  });

  describe('update', () => {
    beforeEach(() => {
      prisma.tickets.update.mockReturnValue('update-op');
      prisma.ticket_messages.create.mockReturnValue('message-op');
      prisma.$transaction.mockResolvedValue([]);
    });

    const mockCurrent = (status: string) =>
      prisma.tickets.findUnique
        .mockResolvedValueOnce({ status })
        .mockResolvedValueOnce({ id: 7, status: 'final', messages: [] });

    it('changes the status and records it in the timeline', async () => {
      mockCurrent('ABERTO');

      await service.update(7, { status: 'EM_ANDAMENTO' }, 'admin-1');

      expect(prisma.tickets.update).toHaveBeenCalledWith({
        where: { id: 7 },
        data: expect.objectContaining({
          status: 'EM_ANDAMENTO',
          closedAt: null,
        }),
      });
      expect(prisma.ticket_messages.create).toHaveBeenCalledWith({
        data: {
          ticketId: 7,
          authorId: 'admin-1',
          message: null,
          statusChange: 'EM_ANDAMENTO',
        },
      });
      expect(prisma.$transaction).toHaveBeenCalledWith([
        'update-op',
        'message-op',
      ]);
    });

    it.each(['CONCLUIDO', 'RECUSADO'] as const)(
      'sets closedAt when the ticket goes to %s',
      async (status) => {
        mockCurrent('EM_ANDAMENTO');

        await service.update(7, { status }, 'admin-1');

        const { data } = prisma.tickets.update.mock.calls[0][0] as {
          data: { closedAt: Date | null };
        };
        expect(data.closedAt).toBeInstanceOf(Date);
      },
    );

    it('adds a message without touching the status', async () => {
      mockCurrent('ABERTO');

      await service.update(7, { message: 'Vou ver isso' }, 'admin-1');

      const { data } = prisma.tickets.update.mock.calls[0][0] as {
        data: Record<string, unknown>;
      };
      expect(data).not.toHaveProperty('status');
      expect(data).not.toHaveProperty('closedAt');
      expect(data.updatedAt).toBeInstanceOf(Date);
      expect(prisma.ticket_messages.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          message: 'Vou ver isso',
          statusChange: null,
        }),
      });
    });

    it('ignores a status equal to the current one', async () => {
      mockCurrent('ABERTO');

      await service.update(
        7,
        { status: 'ABERTO', message: 'Recebido' },
        'admin-1',
      );

      expect(prisma.ticket_messages.create).toHaveBeenCalledWith({
        data: expect.objectContaining({ statusChange: null }),
      });
    });

    it('rejects an update with nothing to change', async () => {
      prisma.tickets.findUnique.mockResolvedValue({ status: 'ABERTO' });

      await expect(
        service.update(7, { status: 'ABERTO' }, 'admin-1'),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(prisma.$transaction).not.toHaveBeenCalled();
    });

    it('returns 404 for an unknown ticket', async () => {
      prisma.tickets.findUnique.mockResolvedValue(null);

      await expect(
        service.update(99, { status: 'CONCLUIDO' }, 'admin-1'),
      ).rejects.toBeInstanceOf(NotFoundException);
    });
  });
});
