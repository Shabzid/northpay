import type { CatalogItemInput } from '@northpay/shared-types';
import { notFound } from '../lib/errors.js';
import type { Deps } from './deps.js';

/** Merchant item library, shared by the POS grid on every terminal and the portal. */
export class CatalogService {
  constructor(private readonly d: Deps) {}

  list(merchantId: string, includeInactive = false) {
    return this.d.db.catalogItem.findMany({
      where: { merchantId, active: includeInactive ? undefined : true },
      orderBy: [{ isFavorite: 'desc' }, { category: 'asc' }, { nameEn: 'asc' }],
    });
  }

  create(merchantId: string, input: CatalogItemInput) {
    return this.d.db.catalogItem.create({ data: { ...input, pricePaisa: BigInt(input.pricePaisa), merchantId } });
  }

  async update(merchantId: string, id: string, input: Partial<CatalogItemInput>) {
    const res = await this.d.db.catalogItem.updateMany({
      where: { id, merchantId },
      data: { ...input, pricePaisa: input.pricePaisa !== undefined ? BigInt(input.pricePaisa) : undefined },
    });
    if (res.count !== 1) throw notFound('Item');
    return this.d.db.catalogItem.findUniqueOrThrow({ where: { id } });
  }

  /** Soft delete: past receipts may still name the item. */
  async remove(merchantId: string, id: string) {
    const res = await this.d.db.catalogItem.updateMany({ where: { id, merchantId }, data: { active: false } });
    if (res.count !== 1) throw notFound('Item');
    return { id, active: false };
  }
}
