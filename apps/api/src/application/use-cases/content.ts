import { prisma } from '@prepromo/database';
import { AppError, ErrorCodes } from '@prepromo/shared';
import { toDraftPublic, draftInclude } from '../../domain/mappers/content.js';

export class ListTrendsUseCase {
  async execute(params: { status?: string; limit?: number }) {
    const trends = await prisma.trend.findMany({
      where: params.status ? { status: params.status as never } : undefined,
      orderBy: [{ score: 'desc' }, { discoveredAt: 'desc' }],
      take: params.limit ?? 50,
    });
    return trends;
  }
}

export class ListDraftsUseCase {
  async execute(params: { status?: string; limit?: number }) {
    const drafts = await prisma.contentDraft.findMany({
      where: params.status ? { status: params.status as never } : undefined,
      include: draftInclude,
      orderBy: { createdAt: 'desc' },
      take: params.limit ?? 50,
    });
    return drafts.map(toDraftPublic);
  }
}

export class GetDraftUseCase {
  async execute(id: string) {
    const draft = await prisma.contentDraft.findUnique({
      where: { id },
      include: draftInclude,
    });
    if (!draft) {
      throw new AppError(ErrorCodes.NOT_FOUND, 'Draft not found', 404);
    }
    return toDraftPublic(draft);
  }
}

export class ApproveDraftUseCase {
  async execute(id: string, userId: string, note?: string) {
    const draft = await prisma.contentDraft.findUnique({ where: { id } });
    if (!draft) {
      throw new AppError(ErrorCodes.NOT_FOUND, 'Draft not found', 404);
    }
    if (draft.status !== 'PENDING_REVIEW') {
      throw new AppError(ErrorCodes.CONFLICT, 'Draft is not pending review', 409);
    }

    const updated = await prisma.contentDraft.update({
      where: { id },
      data: {
        status: 'APPROVED',
        reviewedBy: userId,
        reviewNote: note ?? null,
      },
      include: draftInclude,
    });

    return toDraftPublic(updated);
  }
}

export class RejectDraftUseCase {
  async execute(id: string, userId: string, note?: string) {
    const draft = await prisma.contentDraft.findUnique({ where: { id } });
    if (!draft) {
      throw new AppError(ErrorCodes.NOT_FOUND, 'Draft not found', 404);
    }
    if (draft.status !== 'PENDING_REVIEW') {
      throw new AppError(ErrorCodes.CONFLICT, 'Draft is not pending review', 409);
    }

    const updated = await prisma.contentDraft.update({
      where: { id },
      data: {
        status: 'REJECTED',
        reviewedBy: userId,
        reviewNote: note ?? null,
      },
      include: draftInclude,
    });

    return toDraftPublic(updated);
  }
}
