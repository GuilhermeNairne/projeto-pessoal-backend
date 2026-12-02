import { PanelDTO } from './panel.dto';
import { ForbiddenException, HttpException, Injectable } from '@nestjs/common';
import { PrismaService } from 'src/modules/prisma/prisma.service';

@Injectable()
export class PanelService {
  constructor(private prisma: PrismaService) {}

  async assertPanelOwnership(id: number, user_id: string) {
    const panel = await this.prisma.panels.findUnique({
      where: { id: Number(id) },
      select: { user_id: true },
    });

    if (!panel || panel.user_id !== user_id) {
      throw new ForbiddenException('Acesso negado a este painel');
    }
  }

  async createPanel(body: PanelDTO, user_id: string) {
    try {
      const result = await this.prisma.panels.create({
        data: { ...body, user_id },
      });

      return result;
    } catch (error: any) {
      console.log(error);
      throw new HttpException(
        error.response ?? 'Erro ao criar painel',
        error.status ?? 500,
      );
    }
  }

  async listPanels(user_id: string) {
    try {
      const panels = await this.prisma.panels.findMany({
        where: { user_id },
        include: {
          categories: {
            include: {
              movements: {
                where: {
                  movement_type: 'OUT',
                },
                select: {
                  value: true,
                },
              },
            },
          },
          movements: {
            include: {
              categories: {
                select: {
                  name: true,
                },
              },
            },
            orderBy: {
              date: 'desc',
            },
          },
        },
      });

      const result = panels.map((panel) => ({
        ...panel,
        categories: panel.categories.map((category) => {
          const totalSpent = category.movements.reduce(
            (acc, mov) => acc + Number(mov.value),
            0,
          );

          return {
            ...category,
            totalSpent,
          };
        }),
      }));

      return result;
    } catch (error: any) {
      console.log(error);
      throw new HttpException(
        error.response ?? 'Erro ao listar paineis',
        error.status ?? 500,
      );
    }
  }

  async updatePanel(id: number, body: Partial<PanelDTO>, user_id: string) {
    try {
      await this.assertPanelOwnership(id, user_id);

      const { user_id: _ignored, ...data } = body;

      const result = await this.prisma.panels.update({
        where: { id: Number(id) },
        data,
      });

      return result;
    } catch (error: any) {
      if (error instanceof HttpException) throw error;
      console.log(error);
      throw new HttpException(
        error.response ?? 'Erro ao alterar painel',
        error.status ?? 500,
      );
    }
  }

  async deletePanel(id: number, user_id: string) {
    try {
      await this.assertPanelOwnership(id, user_id);

      const result = await this.prisma.panels.delete({
        where: { id: Number(id) },
      });

      return result;
    } catch (error: any) {
      if (error instanceof HttpException) throw error;
      console.log(error);
      throw new HttpException(
        error.response ?? 'Erro ao deletar painel',
        error.status ?? 500,
      );
    }
  }

  async feesByMonth(id: number, user_id: string) {
    try {
      await this.assertPanelOwnership(id, user_id);

      const categories = await this.prisma.categories.findMany({
        where: {
          painel_id: id,
          name: {
            contains: 'juros',
            mode: 'insensitive',
          },
        },
        select: { id: true },
      });

      const categoryIds = categories.map((c) => c.id);

      const result = await this.prisma.$queryRaw`
  SELECT
    EXTRACT(YEAR FROM "date")::int AS year,
    EXTRACT(MONTH FROM "date")::int AS month,
    SUM(value) AS total
  FROM movements
  WHERE category_id = ANY(${categoryIds}::int[])
  GROUP BY year, month
  ORDER BY year, month;
`;

      return result;
    } catch (error: any) {
      if (error instanceof HttpException) throw error;
      console.log(error);
      throw new HttpException(
        'Erro ao listar juros dessa painel',
        error.status,
      );
    }
  }

  async expensesGraphics(
    id: number,
    month: number,
    year: number,
    user_id: string,
  ) {
    try {
      await this.assertPanelOwnership(id, user_id);

      const startDate = new Date(year, month - 1, 1);
      const endDate = new Date(year, month, 1);

      const panel = await this.prisma.panels.findUnique({
        where: { id },
        include: {
          categories: {
            include: {
              movements: {
                where: {
                  movement_type: 'OUT',
                  date: {
                    gte: startDate,
                    lt: endDate,
                  },
                },
                select: {
                  value: true,
                },
              },
            },
          },
        },
      });

      if (!panel) return null;

      const categories = panel.categories
        .map((category) => ({
          id: category.id,
          x: category.name,
          y: Number(
            category.movements
              .reduce((acc, mov) => acc + Number(mov.value), 0)
              .toFixed(2),
          ),
          color: category.color,
        }))
        .filter((category) => category.y > 0);

      const total_expenses = Number(
        categories.reduce((acc, category) => acc + category.y, 0).toFixed(2),
      );

      return { categories, total_expenses };
    } catch (error: any) {
      if (error instanceof HttpException) throw error;
      console.log(error);
      throw new HttpException('Erro ao listar gráfico de gastos', error.status);
    }
  }

  async totalSalary(id: number, month: number, year: number, user_id: string) {
    try {
      await this.assertPanelOwnership(id, user_id);

      const startDate = new Date(year, month - 1, 1);
      const endDate = new Date(year, month, 1);

      const categories = await this.prisma.categories.findMany({
        where: {
          painel_id: id,
          name: {
            equals: 'Salário',
            mode: 'insensitive',
          },
        },
        include: {
          movements: {
            where: {
              movement_type: 'IN',
              date: {
                gte: startDate,
                lt: endDate,
              },
            },
            select: {
              value: true,
            },
          },
        },
      });

      const total_salary = Number(
        categories
          .flatMap((category) => category.movements)
          .reduce((acc, mov) => acc + Number(mov.value), 0)
          .toFixed(2),
      );

      return { total_salary };
    } catch (error: any) {
      if (error instanceof HttpException) throw error;
      console.log(error);
      throw new HttpException('Erro ao calcular salário do mês', error.status);
    }
  }
}
