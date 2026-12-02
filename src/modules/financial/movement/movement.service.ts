import {
  ForbiddenException,
  HttpException,
  Injectable,
} from '@nestjs/common';
import { PrismaService } from 'src/modules/prisma/prisma.service';
import {
  MovementDTO,
  MovementsByCategoryDTO,
  MovementsFilterDTO,
} from './movement.dto';

@Injectable()
export class MovementService {
  constructor(private prisma: PrismaService) {}

  private async assertPanelOwnership(panel_id: number, user_id: string) {
    const panel = await this.prisma.panels.findUnique({
      where: { id: Number(panel_id) },
      select: { user_id: true },
    });

    if (!panel || panel.user_id !== user_id) {
      throw new ForbiddenException('Acesso negado a este painel');
    }
  }

  private async assertMovementOwnership(id: number, user_id: string) {
    const movement = await this.prisma.movements.findUnique({
      where: { id: Number(id) },
      select: { painel_id: true },
    });

    if (!movement) {
      throw new ForbiddenException('Movimento não encontrado');
    }

    await this.assertPanelOwnership(movement.painel_id, user_id);
  }

  async createMovement(body: MovementDTO, user_id: string) {
    try {
      await this.assertPanelOwnership(body.painel_id, user_id);

      const result = await this.prisma.movements.create({ data: body });

      const panel = await this.prisma.panels.findUnique({
        where: {
          id: Number(body.painel_id),
        },
        select: {
          initial_value: true,
        },
      });

      const current_value = Number(panel?.initial_value || 0);
      const new_value =
        body.movement_type === 'IN'
          ? current_value + Number(body.value)
          : current_value - Number(body.value);

      await this.prisma.panels.update({
        where: {
          id: Number(body.painel_id),
        },
        data: {
          initial_value: new_value,
        },
      });

      return result;
    } catch (error: any) {
      if (error instanceof HttpException) throw error;
      console.log(error);
      throw new HttpException(
        error ?? 'Erro ao criar movimento',
        error.status ?? 500,
      );
    }
  }

  async listMovements(
    panel_id: number,
    filters: MovementsFilterDTO,
    user_id: string,
  ) {
    try {
      await this.assertPanelOwnership(panel_id, user_id);

      const perPage = 15;

      const hasActiveFilters = !!(
        filters.category_id ||
        filters.movement_type ||
        filters.name
      );

      const page = hasActiveFilters ? 1 : Number(filters.page) || 1;

      const where: any = {
        painel_id: Number(panel_id),
      };

      if (filters.category_id) {
        where.category_id = Number(filters.category_id);
      }

      if (filters.movement_type) {
        where.movement_type = filters.movement_type;
      }

      if (filters.name) {
        where.name = {
          contains: filters.name,
          mode: 'insensitive',
        };
      }

      const order: 'asc' | 'desc' =
        filters.order_date?.toLowerCase() === 'asc' ? 'asc' : 'desc';

      const result = await this.prisma.movements.findMany({
        where,
        orderBy: {
          date: order,
        },
        skip: (page - 1) * perPage,
        take: perPage,
        include: {
          categories: {
            select: {
              id: true,
              name: true,
            },
          },
        },
      });

      const total = await this.prisma.movements.count({ where });

      return {
        movements: result,
        pagination: {
          total,
          page,
          perPage,
          totalPages: Math.ceil(total / perPage),
        },
      };
    } catch (error: any) {
      if (error instanceof HttpException) throw error;
      console.log(error);
      throw new HttpException(
        error ?? 'Erro ao listar movimentações',
        error.status ?? 500,
      );
    }
  }

  async listExpensesByMonth(panel_id: number, month: number, user_id: string) {
    try {
      await this.assertPanelOwnership(panel_id, user_id);

      const year = new Date().getFullYear();

      const startDate = new Date(year, month - 1, 1);
      const endDate = new Date(year, month, 0);

      const grouped = await this.prisma.movements.groupBy({
        by: ['category_id'],
        where: {
          painel_id: panel_id,
          movement_type: 'OUT',
          date: {
            gte: startDate,
            lte: endDate,
          },
        },
        _sum: {
          value: true,
        },
      });

      const categories = await this.prisma.categories.findMany({
        where: {
          id: {
            in: grouped.map((g) => g.category_id).filter(Boolean) as number[],
          },
        },
        select: {
          id: true,
          name: true,
          color: true,
        },
      });

      const result = grouped.map((g) => {
        const category = categories.find((c) => c.id === g.category_id);

        return {
          x: category?.name ?? 'Unknown',
          y: g._sum.value ? g._sum.value.toNumber() : 0,
          color: category?.color ?? '#000',
        };
      });

      const total = Number(
        result.reduce((acc, item) => acc + item.y, 0).toFixed(3),
      );

      return {
        total,
        data: result,
      };
    } catch (error: any) {
      if (error instanceof HttpException) throw error;
      console.log(error);
      throw new HttpException('Erro ao trazer gastos do mês', error.status);
    }
  }

  async listMovementsByCategory(
    panel_id: number,
    query: MovementsByCategoryDTO,
    user_id: string,
  ) {
    try {
      await this.assertPanelOwnership(panel_id, user_id);

      // Mesmo intervalo usado no gráfico de gastos do mês (panel.service)
      const startDate = new Date(query.year, query.month - 1, 1);
      const endDate = new Date(query.year, query.month, 1);

      const movements = await this.prisma.movements.findMany({
        where: {
          painel_id: Number(panel_id),
          category_id: query.category_id,
          movement_type: 'OUT',
          date: {
            gte: startDate,
            lt: endDate,
          },
        },
        orderBy: {
          date: 'desc',
        },
        select: {
          id: true,
          name: true,
          value: true,
          date: true,
        },
      });

      const total = Number(
        movements
          .reduce((acc, movement) => acc + Number(movement.value), 0)
          .toFixed(2),
      );

      return { total, movements };
    } catch (error: any) {
      if (error instanceof HttpException) throw error;
      console.log(error);
      throw new HttpException(
        'Erro ao listar movimentações da categoria',
        error.status ?? 500,
      );
    }
  }

  async deleteMovement(id: number, user_id: string) {
    try {
      await this.assertMovementOwnership(id, user_id);

      const result = await this.prisma.movements.delete({
        where: {
          id: Number(id),
        },
      });

      const panel = await this.prisma.panels.findUnique({
        where: {
          id: result.painel_id,
        },
        select: {
          initial_value: true,
        },
      });

      const new_value =
        result.movement_type === 'IN'
          ? Number(panel?.initial_value) - Number(result.value)
          : Number(panel?.initial_value) + Number(result.value);

      await this.prisma.panels.update({
        where: {
          id: result.painel_id,
        },
        data: {
          initial_value: new_value,
        },
      });

      return result;
    } catch (error: any) {
      if (error instanceof HttpException) throw error;
      console.log(error);
      throw new HttpException(
        error ?? 'Erro ao deletar movimento',
        error.status ?? 500,
      );
    }
  }

  async updateMovement(
    id: number,
    body: Partial<MovementDTO>,
    user_id: string,
  ) {
    try {
      await this.assertMovementOwnership(id, user_id);

      if (body.painel_id) {
        await this.assertPanelOwnership(body.painel_id, user_id);
      }

      const result = await this.prisma.movements.update({
        where: {
          id: Number(id),
        },
        data: body,
      });

      return result;
    } catch (error: any) {
      if (error instanceof HttpException) throw error;
      console.log(error);
      throw new HttpException(
        error ?? 'Erro ao atualizar movimento',
        error.status ?? 500,
      );
    }
  }
}
