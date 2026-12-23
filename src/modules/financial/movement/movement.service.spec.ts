import { describe, it, expect, beforeEach } from '@jest/globals';
import { Prisma } from 'src/generated/prisma/client';
import { PrismaService } from 'src/modules/prisma/prisma.service';
import type { MovementDTO, MovementsFilterDTO } from './movement.dto';
import { MovementService } from './movement.service';

describe('MovementService - panel balance', () => {
  let service: MovementService;
  let panels: Record<
    number,
    { user_id: string; initial_value: Prisma.Decimal }
  >;

  let movements: Record<number, any>;

  const balance = (id = 1) => panels[id].initial_value.toNumber();

  const body = (value: number, movement_type: 'IN' | 'OUT'): MovementDTO => ({
    name: 'Movimento',
    value,
    movement_type,
    painel_id: 1,
    category_id: 1,
    date: new Date('2026-01-10'),
  });

  beforeEach(() => {
    panels = {
      1: { user_id: 'user-1', initial_value: new Prisma.Decimal(1000) },
      2: { user_id: 'user-1', initial_value: new Prisma.Decimal(500) },
      3: { user_id: 'user-2', initial_value: new Prisma.Decimal(0) },
    };
    movements = {};
    let nextId = 1;

    const save = (id: number, data: any) => {
      movements[id] = { ...movements[id], ...data, id };
      movements[id].value = new Prisma.Decimal(movements[id].value);
      return Promise.resolve({ ...movements[id] });
    };
    const find = ({ where }: any) => Promise.resolve(movements[where.id]);

    const prisma: any = {
      $transaction: (fn: any) => fn(prisma),
      $queryRaw: () => Promise.resolve([]),
      categories: {
        // Categoria 1 é do painel 1, 2 do painel 2 e 3 do painel 3 (outro usuário)
        findUnique: ({ where }: any) =>
          Promise.resolve(where.id <= 3 ? { painel_id: where.id } : null),
      },
      panels: {
        findUnique: ({ where }: any) => Promise.resolve(panels[where.id]),
        update: ({ where, data }: any) => {
          const { increment = 0, decrement = 0 } = data.initial_value;
          const panel = panels[where.id];
          panel.initial_value = panel.initial_value
            .plus(increment)
            .minus(decrement);
          return Promise.resolve(panel);
        },
      },
      movements: {
        create: ({ data }: any) => save(nextId++, data),
        update: ({ where, data }: any) => save(where.id, data),
        findUnique: find,
        findUniqueOrThrow: find,
        delete: ({ where }: any) => {
          const removed = movements[where.id];
          delete movements[where.id];
          return Promise.resolve(removed);
        },
      },
    };

    service = new MovementService(prisma as PrismaService);
  });

  it('adds income and subtracts expenses', async () => {
    await service.createMovement(body(200, 'IN'), 'user-1');
    expect(balance()).toBe(1200);

    await service.createMovement(body(50.1, 'OUT'), 'user-1');
    expect(balance()).toBe(1149.9);
  });

  it('restores the balance when movements are deleted', async () => {
    const income = await service.createMovement(body(200, 'IN'), 'user-1');
    const expense = await service.createMovement(body(50, 'OUT'), 'user-1');

    await service.deleteMovement(income.id, 'user-1');
    await service.deleteMovement(expense.id, 'user-1');

    expect(balance()).toBe(1000);
  });

  it('updates the balance when the value changes', async () => {
    const { id } = await service.createMovement(body(100, 'OUT'), 'user-1');

    await service.updateMovement(id, { value: 300 }, 'user-1');
    expect(balance()).toBe(700);

    await service.deleteMovement(id, 'user-1');
    expect(balance()).toBe(1000);
  });

  it('updates the balance when the type changes', async () => {
    const { id } = await service.createMovement(body(100, 'OUT'), 'user-1');

    await service.updateMovement(id, { movement_type: 'IN' }, 'user-1');

    expect(balance()).toBe(1100);
  });

  it('keeps the balance when only the name changes', async () => {
    const { id } = await service.createMovement(body(100, 'OUT'), 'user-1');

    await service.updateMovement(id, { name: 'Outro nome' }, 'user-1');

    expect(balance()).toBe(900);
  });

  it('moves the amount between panels', async () => {
    const { id } = await service.createMovement(body(100, 'OUT'), 'user-1');

    await service.updateMovement(
      id,
      { painel_id: 2, category_id: 2 },
      'user-1',
    );

    expect(balance(1)).toBe(1000);
    expect(balance(2)).toBe(400);
  });

  it('rejects a category from another panel on create', async () => {
    await expect(
      service.createMovement({ ...body(100, 'OUT'), category_id: 3 }, 'user-1'),
    ).rejects.toMatchObject({ status: 400 });
    await expect(
      service.createMovement(
        { ...body(100, 'OUT'), category_id: 99 },
        'user-1',
      ),
    ).rejects.toMatchObject({ status: 400 });

    expect(balance()).toBe(1000);
  });

  it('rejects moving to another panel while keeping the old category', async () => {
    const { id } = await service.createMovement(body(100, 'OUT'), 'user-1');

    await expect(
      service.updateMovement(id, { painel_id: 2 }, 'user-1'),
    ).rejects.toMatchObject({ status: 400 });
    await expect(
      service.updateMovement(id, { category_id: 3 }, 'user-1'),
    ).rejects.toMatchObject({ status: 400 });

    expect(balance(1)).toBe(900);
    expect(balance(2)).toBe(500);
  });

  it('still edits an old movement whose category is from another panel', async () => {
    const { id } = await service.createMovement(body(100, 'OUT'), 'user-1');
    movements[id].category_id = 2;

    await service.updateMovement(
      id,
      { name: 'Outro nome', category_id: 2, value: 150 },
      'user-1',
    );

    expect(balance()).toBe(850);
  });

  it('returns 404 for a movement that does not exist', async () => {
    await expect(
      service.updateMovement(999, { name: 'x' }, 'user-1'),
    ).rejects.toMatchObject({ status: 404 });
  });

  it('rejects an invalid month in the expenses chart', async () => {
    await expect(
      service.listExpensesByMonth(1, 13, 'user-1'),
    ).rejects.toMatchObject({ status: 400 });
  });
});

describe('MovementService - listMovements', () => {
  let service: MovementService;
  let findManyArgs: any;
  let total: number;

  const list = (filters: MovementsFilterDTO) =>
    service.listMovements(1, filters, 'user-1');

  beforeEach(() => {
    findManyArgs = undefined;
    total = 40;

    const prisma: any = {
      panels: {
        findUnique: () => Promise.resolve({ user_id: 'user-1' }),
      },
      movements: {
        findMany: (args: any) => {
          findManyArgs = args;
          return Promise.resolve([]);
        },
        count: () => Promise.resolve(total),
      },
    };

    service = new MovementService(prisma as PrismaService);
  });

  it('keeps the requested page when filters are active', async () => {
    const { pagination } = await list({ movement_type: 'OUT', page: '2' });

    expect(findManyArgs.skip).toBe(15);
    expect(findManyArgs.where).toEqual({ painel_id: 1, movement_type: 'OUT' });
    expect(pagination).toEqual({
      total: 40,
      page: 2,
      perPage: 15,
      totalPages: 3,
    });
  });

  it('falls back to the last page when the requested one is past the end', async () => {
    total = 10;

    const { pagination } = await list({ name: 'mercado', page: '3' });

    expect(findManyArgs.skip).toBe(0);
    expect(pagination.page).toBe(1);
  });

  it('uses page 1 when there are no results or the page is invalid', async () => {
    total = 0;
    expect((await list({ category_id: 5, page: '4' })).pagination.page).toBe(1);

    total = 40;
    expect((await list({ page: 'abc' })).pagination.page).toBe(1);
    expect((await list({ page: '-2' })).pagination.page).toBe(1);
  });
});
