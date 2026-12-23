import { Type } from 'class-transformer';
import {
  IsDate,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  Max,
  Min,
} from 'class-validator';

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
  @IsString()
  @IsNotEmpty()
  name!: string;

  @IsNumber()
  @IsNotEmpty()
  value!: number;

  @IsString()
  @IsNotEmpty()
  movement_type!: string;

  @IsNumber()
  @IsNotEmpty()
  painel_id!: number;

  @IsNumber()
  @IsNotEmpty()
  category_id!: number;

  @Type(() => Date)
  @IsDate()
  date!: Date;
}

export class MovementsFilterDTO {
  @IsString()
  @IsOptional()
  name?: string;

  @IsString()
  @IsOptional()
  movement_type?: string;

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
