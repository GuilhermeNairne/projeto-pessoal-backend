import { describe, it, expect } from '@jest/globals';
import { ArgumentMetadata, ValidationPipe } from '@nestjs/common';
import { MovementsFilterDTO } from './movement.dto';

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
