import {
  BadRequestException,
  ForbiddenException,
  HttpException,
  Injectable,
  InternalServerErrorException,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from 'src/generated/prisma/client';
import { PrismaService } from 'src/modules/prisma/prisma.service';
import {
  MovementDTO,
  MovementsByCategoryDTO,
  MovementsFilterDTO,
  UpdateMovementDTO,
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
      select: { painel_id: true, category_id: true },
    });

    if (!movement) {
      throw new NotFoundException('Movimento não encontrado');
    }

    await this.assertPanelOwnership(movement.painel_id, user_id);

    return movement;
  }

  // Impede usar a categoria de outro painel (inclusive de outro usuário)
  private async assertCategoryInPanel(category_id: number, painel_id: number) {
    const category = await this.prisma.categories.findUnique({
      where: { id: Number(category_id) },
      select: { painel_id: true },
    });

    if (!category || category.painel_id !== Number(painel_id)) {
      throw new BadRequestException('Categoria não pertence a este painel');
    }
  }

  // Erros já tratados seguem como estão; os demais viram 500 sem expor detalhes
  private handleError(error: unknown, message: string): never {
    if (error instanceof HttpException) throw error;
    console.log(error);
    throw new InternalServerErrorException(message);
  }

  // Aplica (ou desfaz) o efeito da movimentação no saldo do painel
  private async updatePanelBalance(
    tx: Prisma.TransactionClient,
    movement: {
      painel_id: number;
      movement_type: string;
      value: Prisma.Decimal;
    },
    action: 'apply' | 'undo',
  ) {
    const isIncrement =
      (movement.movement_type === 'IN') === (action === 'apply');

    await tx.panels.update({
      where: { id: movement.painel_id },
      data: {
        initial_value: isIncrement
          ? { increment: movement.value }
          : { decrement: movement.value },
      },
    });
  }

  async createMovement(body: MovementDTO, user_id: string) {
    try {
      await this.assertPanelOwnership(body.painel_id, user_id);
      await this.assertCategoryInPanel(body.category_id, body.painel_id);

      return await this.prisma.$transaction(async (tx) => {
        const result = await tx.movements.create({ data: body });
        await this.updatePanelBalance(tx, result, 'apply');

        return result;
      });
    } catch (error) {
      this.handleError(error, 'Erro ao criar movimento');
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

      const where: any = {
        painel_id: Number(panel_id),
      };

      if (filters.category_id) {
        where.category_id = filters.category_id;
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

      const total = await this.prisma.movements.count({ where });
      const totalPages = Math.ceil(total / perPage);

      // Se a página pedida não existe mais (ex.: filtro aplicado estando na
      // página 3 e o resultado só tem 1 página), devolve a última página válida
      const requestedPage = Math.max(1, Math.floor(Number(filters.page)) || 1);
      const page = Math.min(requestedPage, Math.max(totalPages, 1));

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

      return {
        movements: result,
        pagination: {
          total,
          page,
          perPage,
          totalPages,
        },
      };
    } catch (error) {
      this.handleError(error, 'Erro ao listar movimentações');
    }
  }

  async listExpensesByMonth(panel_id: number, month: number, user_id: string) {
    try {
      if (month < 1 || month > 12) {
        throw new BadRequestException('O mês deve estar entre 1 e 12');
      }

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
    } catch (error) {
      this.handleError(error, 'Erro ao trazer gastos do mês');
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
    } catch (error) {
      this.handleError(error, 'Erro ao listar movimentações da categoria');
    }
  }

  async deleteMovement(id: number, user_id: string) {
    try {
      await this.assertMovementOwnership(id, user_id);

      return await this.prisma.$transaction(async (tx) => {
        const result = await tx.movements.delete({
          where: {
            id: Number(id),
          },
        });
        await this.updatePanelBalance(tx, result, 'undo');

        return result;
      });
    } catch (error) {
      this.handleError(error, 'Erro ao deletar movimento');
    }
  }

  async updateMovement(id: number, body: UpdateMovementDTO, user_id: string) {
    try {
      const current = await this.assertMovementOwnership(id, user_id);

      if (body.painel_id !== undefined) {
        await this.assertPanelOwnership(body.painel_id, user_id);
      }

      // Só valida a categoria se o par painel/categoria mudar, para não
      // bloquear a edição de movimentos antigos
      const painel_id = body.painel_id ?? current.painel_id;
      const category_id = body.category_id ?? current.category_id;
      const pairChanged =
        painel_id !== current.painel_id || category_id !== current.category_id;

      if (pairChanged && category_id !== null) {
        await this.assertCategoryInPanel(category_id, painel_id);
      }

      return await this.prisma.$transaction(async (tx) => {
        // Trava a linha para que edições simultâneas não desfaçam o mesmo valor
        await tx.$queryRaw`SELECT id FROM movements WHERE id = ${Number(id)} FOR UPDATE`;

        const previous = await tx.movements.findUniqueOrThrow({
          where: {
            id: Number(id),
          },
        });
        const result = await tx.movements.update({
          where: {
            id: Number(id),
          },
          data: body,
        });

        await this.updatePanelBalance(tx, previous, 'undo');
        await this.updatePanelBalance(tx, result, 'apply');

        return result;
      });
    } catch (error) {
      this.handleError(error, 'Erro ao atualizar movimento');
    }
  }
}
