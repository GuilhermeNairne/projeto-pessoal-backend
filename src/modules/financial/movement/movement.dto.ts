import { Transform, Type } from 'class-transformer';
import {
  IsDate,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsPositive,
  IsString,
  Max,
  Min,
} from 'class-validator';

export const MOVEMENT_TYPES = ['IN', 'OUT'] as const;
export type MovementType = (typeof MOVEMENT_TYPES)[number];

// Maior valor aceito pela coluna Decimal(10, 2)
const MAX_MOVEMENT_VALUE = 99_999_999.99;

// Aceita maiúsculas ou minúsculas; vazio vira undefined
const NormalizeMovementType = () =>
  Transform(({ value }) =>
    typeof value === 'string' ? value.trim().toUpperCase() || undefined : value,
  );

const Trim = () =>
  Transform(({ value }) => (typeof value === 'string' ? value.trim() : value));

export class MovementsByCategoryDTO {
  @Type(() => Number)
  @IsInt()
  category_id!: number;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(12)
  month!: number;

  @Type(() => Number)
  @IsInt()
  year!: number;
}

export class MovementDTO {
  @Trim()
  @IsString()
  @IsNotEmpty()
  name!: string;

  @IsNumber({ maxDecimalPlaces: 2 })
  @IsPositive()
  @Max(MAX_MOVEMENT_VALUE)
  value!: number;

  @NormalizeMovementType()
  @IsIn(MOVEMENT_TYPES)
  movement_type!: MovementType;

  @IsInt()
  painel_id!: number;

  @IsInt()
  category_id!: number;

  @Type(() => Date)
  @IsDate()
  date!: Date;
}

// Mesmas regras do MovementDTO, com todos os campos opcionais
export class UpdateMovementDTO {
  @Trim()
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  name?: string;

  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @IsPositive()
  @Max(MAX_MOVEMENT_VALUE)
  value?: number;

  @NormalizeMovementType()
  @IsOptional()
  @IsIn(MOVEMENT_TYPES)
  movement_type?: MovementType;

  @IsOptional()
  @IsInt()
  painel_id?: number;

  @IsOptional()
  @IsInt()
  category_id?: number;

  @IsOptional()
  @Type(() => Date)
  @IsDate()
  date?: Date;
}

export class MovementsFilterDTO {
  @IsString()
  @IsOptional()
  name?: string;

  // Vazio significa "todos os tipos"
  @NormalizeMovementType()
  @IsOptional()
  @IsIn(MOVEMENT_TYPES)
  movement_type?: MovementType;

  @Type(() => Number)
  @IsInt()
  @IsOptional()
  category_id?: number;

  @IsString()
  @IsOptional()
  order_date?: 'ASC' | 'DESC';

  @IsString()
  @IsOptional()
  page?: string;
}
