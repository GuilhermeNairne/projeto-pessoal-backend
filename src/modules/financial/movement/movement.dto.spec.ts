import { describe, it, expect } from '@jest/globals';
import { ArgumentMetadata, ValidationPipe } from '@nestjs/common';
import {
  MovementDTO,
  MovementsFilterDTO,
  UpdateMovementDTO,
} from './movement.dto';

describe('MovementsFilterDTO', () => {
  // Mesma configuração do pipe global em main.ts
  const pipe = new ValidationPipe({
    whitelist: true,
    forbidNonWhitelisted: true,
    transform: true,
  });
  const metadata: ArgumentMetadata = {
    type: 'query',
    metatype: MovementsFilterDTO,
  };

  const parse = (query: Record<string, string>) =>
    pipe.transform(query, metadata) as Promise<MovementsFilterDTO>;

  it('converts category_id to a number', async () => {
    expect((await parse({ category_id: '5' })).category_id).toBe(5);
  });

  it('accepts a request without category_id', async () => {
    expect((await parse({})).category_id).toBeUndefined();
  });

  it.each(['abc', '1.5', '5abc'])(
    'rejects category_id "%s" with 400',
    async (category_id) => {
      await expect(parse({ category_id })).rejects.toMatchObject({
        status: 400,
      });
    },
  );

  it.each([
    ['IN', 'IN'],
    ['OUT', 'OUT'],
    ['out', 'OUT'],
    [' in ', 'IN'],
  ])('accepts movement_type "%s" as %s', async (movement_type, expected) => {
    expect((await parse({ movement_type })).movement_type).toBe(expected);
  });

  it('treats an empty movement_type as no filter', async () => {
    expect((await parse({ movement_type: '' })).movement_type).toBeUndefined();
    expect((await parse({})).movement_type).toBeUndefined();
  });

  it.each(['ENTRADA', 'INOUT', 'x'])(
    'rejects movement_type "%s" with 400',
    async (movement_type) => {
      await expect(parse({ movement_type })).rejects.toMatchObject({
        status: 400,
      });
    },
  );
});

describe('MovementDTO / UpdateMovementDTO', () => {
  const pipe = new ValidationPipe({
    whitelist: true,
    forbidNonWhitelisted: true,
    transform: true,
  });

  const parse = <T>(metatype: new () => T, body: Record<string, unknown>) =>
    pipe.transform(body, { type: 'body', metatype }) as Promise<T>;

  // Mesmo formato que o modal do frontend envia ao criar
  const valid = {
    name: 'Mercado',
    value: 150.5,
    movement_type: 'OUT',
    painel_id: 1,
    category_id: 2,
    date: '2026-12-20T00:00:00.000Z',
  };

  it('accepts the body the frontend sends', async () => {
    const dto = await parse(MovementDTO, valid);

    expect(dto.movement_type).toBe('OUT');
    expect(dto.date).toBeInstanceOf(Date);
  });

  it('normalizes movement_type and trims the name', async () => {
    const dto = await parse(MovementDTO, {
      ...valid,
      name: '  Mercado  ',
      movement_type: 'in',
    });

    expect(dto.movement_type).toBe('IN');
    expect(dto.name).toBe('Mercado');
  });

  it.each([
    ['movement_type', 'ENTRADA'],
    ['movement_type', ''],
    ['name', '   '],
    ['value', 0],
    ['value', -10],
    ['value', 10.555],
    ['value', 100_000_000],
    ['painel_id', 1.5],
    ['category_id', '2'],
    ['date', 'not-a-date'],
  ])('rejects %s = %p with 400', async (field, value) => {
    await expect(
      parse(MovementDTO, { ...valid, [field]: value }),
    ).rejects.toMatchObject({ status: 400 });
  });

  it('validates the update body too', async () => {
    const dto = await parse(UpdateMovementDTO, { movement_type: 'out' });
    expect(dto.movement_type).toBe('OUT');

    await expect(
      parse(UpdateMovementDTO, { movement_type: 'ENTRADA' }),
    ).rejects.toMatchObject({ status: 400 });
    await expect(parse(UpdateMovementDTO, { value: -5 })).rejects.toMatchObject(
      { status: 400 },
    );
    await expect(parse(UpdateMovementDTO, { id: 10 })).rejects.toMatchObject({
      status: 400,
    });
  });

  it('accepts the update body the frontend sends', async () => {
    await expect(parse(UpdateMovementDTO, valid)).resolves.toBeDefined();
  });
});
