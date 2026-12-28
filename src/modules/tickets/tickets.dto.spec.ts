import { describe, it, expect } from '@jest/globals';
import { ArgumentMetadata, ValidationPipe } from '@nestjs/common';
import {
  CreateTicketDTO,
  TicketsFilterDTO,
  UpdateTicketDTO,
} from './tickets.dto';

// Mesma configuração do pipe global em main.ts
const pipe = new ValidationPipe({
  whitelist: true,
  forbidNonWhitelisted: true,
  transform: true,
});

const parser =
  <T>(metatype: new () => T, type: ArgumentMetadata['type'] = 'body') =>
  (value: Record<string, unknown>) =>
    pipe.transform(value, { type, metatype }) as Promise<T>;

describe('CreateTicketDTO', () => {
  const parse = parser(CreateTicketDTO);
  const valid = {
    title: 'Exportar movimentações',
    description: 'Poder exportar as movimentações do mês em CSV.',
    area: 'FINANCEIRO',
  };

  it('accepts a valid ticket and trims the text', async () => {
    const result = await parse({ ...valid, title: '  Exportar  ' });
    expect(result.title).toBe('Exportar');
    expect(result.area).toBe('FINANCEIRO');
  });

  it('accepts the area in lowercase', async () => {
    expect((await parse({ ...valid, area: 'tarefas' })).area).toBe('TAREFAS');
  });

  it.each([
    ['without area', { area: undefined }],
    ['with an unknown area', { area: 'RH' }],
    ['with a blank title', { title: '   ' }],
    ['with a title over 120 chars', { title: 'a'.repeat(121) }],
    ['with a short description', { description: 'curta' }],
    ['with a description over 5000 chars', { description: 'a'.repeat(5001) }],
    ['with a userId in the body', { userId: 'other-user' }],
    ['with a status in the body', { status: 'CONCLUIDO' }],
  ])('rejects a ticket %s', async (_, override) => {
    await expect(parse({ ...valid, ...override })).rejects.toMatchObject({
      status: 400,
    });
  });
});

describe('TicketsFilterDTO', () => {
  const parse = parser(TicketsFilterDTO, 'query');

  it('normalizes the filters and converts page to a number', async () => {
    const result = await parse({
      status: 'em_andamento',
      area: 'geral',
      page: '2',
    });
    expect(result).toMatchObject({
      status: 'EM_ANDAMENTO',
      area: 'GERAL',
      page: 2,
    });
  });

  it('treats empty filters as "all"', async () => {
    const result = await parse({ status: '', area: '' });
    expect(result.status).toBeUndefined();
    expect(result.area).toBeUndefined();
  });

  it.each([
    { status: 'FECHADO' },
    { area: 'RH' },
    { page: '0' },
    { page: 'x' },
  ])('rejects %o with 400', async (query) => {
    await expect(parse(query)).rejects.toMatchObject({ status: 400 });
  });
});

describe('UpdateTicketDTO', () => {
  const parse = parser(UpdateTicketDTO);

  it('accepts only a status', async () => {
    expect((await parse({ status: 'concluido' })).status).toBe('CONCLUIDO');
  });

  it('accepts only a message', async () => {
    expect((await parse({ message: ' Feito! ' })).message).toBe('Feito!');
  });

  it.each([{ status: 'FECHADO' }, { message: '   ' }])(
    'rejects %o with 400',
    async (body) => {
      await expect(parse(body)).rejects.toMatchObject({ status: 400 });
    },
  );
});
