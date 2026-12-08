import { describe, it, expect, beforeEach } from '@jest/globals';
import { Prisma } from 'src/generated/prisma/client';
import { PrismaService } from 'src/modules/prisma/prisma.service';
import type { MovementDTO } from './movement.dto';
import { MovementService } from './movement.service';

describe('MovementService - panel balance', () => {
  let service: MovementService;
  let panels: Record<
    number,
    { user_id: string; initial_value: Prisma.Decimal }
  >;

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
    };
    const movements: Record<number, any> = {};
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

    await service.updateMovement(id, { painel_id: 2 }, 'user-1');

    expect(balance(1)).toBe(1000);
    expect(balance(2)).toBe(400);
  });
});
