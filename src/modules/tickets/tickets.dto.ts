import { Transform, Type } from 'class-transformer';
import {
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import { TicketArea, TicketStatus } from 'src/generated/prisma/enums';

export const TICKET_TITLE_MAX = 120;
export const TICKET_TEXT_MAX = 5000;

const Trim = () =>
  Transform(({ value }) => (typeof value === 'string' ? value.trim() : value));

// Aceita maiúsculas ou minúsculas; vazio vira undefined (= "todos")
const NormalizeEnum = () =>
  Transform(({ value }) =>
    typeof value === 'string' ? value.trim().toUpperCase() || undefined : value,
  );

export class CreateTicketDTO {
  @Trim()
  @IsString()
  @IsNotEmpty()
  @MinLength(3)
  @MaxLength(TICKET_TITLE_MAX)
  title!: string;

  @Trim()
  @IsString()
  @IsNotEmpty()
  @MinLength(10)
  @MaxLength(TICKET_TEXT_MAX)
  description!: string;

  @NormalizeEnum()
  @IsEnum(TicketArea)
  area!: TicketArea;
}

export class TicketsFilterDTO {
  @NormalizeEnum()
  @IsOptional()
  @IsEnum(TicketStatus)
  status?: TicketStatus;

  @NormalizeEnum()
  @IsOptional()
  @IsEnum(TicketArea)
  area?: TicketArea;

  @Type(() => Number)
  @IsOptional()
  @IsInt()
  @Min(1)
  page?: number;
}

// Resposta do admin: muda o status, deixa uma mensagem, ou os dois
export class UpdateTicketDTO {
  @NormalizeEnum()
  @IsOptional()
  @IsEnum(TicketStatus)
  status?: TicketStatus;

  @Trim()
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(TICKET_TEXT_MAX)
  message?: string;
}
