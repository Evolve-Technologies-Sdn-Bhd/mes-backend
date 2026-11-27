import { BadRequestException, Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma.service';
import { unique } from '../common/unique';

// The lookups behind Product Master's Classification and Attributes tabs.
// Same shape as the material classification service; kept separate because the
// vocabularies are different — a product family is not a material category.

export interface ProductCategoryDto {
  categoryCode?: string;
  categoryName?: string;
  status?: string;
}
export interface ProductGroupDto {
  groupCode?: string;
  groupName?: string;
  status?: string;
}
export interface ProductFamilyDto {
  familyCode?: string;
  familyName?: string;
  description?: string | null;
  status?: string;
}
export interface ProductAttributeDto {
  attributeCode?: string;
  attributeName?: string;
  dataType?: string | null;
  uomId?: number | null;
  status?: string;
}

const CODES: Record<string, string> = {
  product_categories_category_code_key: 'that Category Code',
  product_groups_group_code_key: 'that Group Code',
  product_families_family_code_key: 'that Family Code',
  product_attributes_attribute_code_key: 'that Attribute Code',
};

// The product count is what makes a row undeletable while it is in use.
const withUsage = { include: { _count: { select: { products: true } } } };

@Injectable()
export class ProductClassificationService {
  constructor(private prisma: PrismaService) {}

  // ── Categories ─────────────────────────────────────────────
  categories() {
    return this.prisma.productCategory.findMany({ ...withUsage, orderBy: { categoryName: 'asc' } });
  }
  createCategory(data: ProductCategoryDto) {
    return unique('product category', CODES, () => this.prisma.productCategory.create({ data: data as never }));
  }
  updateCategory(id: number, data: ProductCategoryDto) {
    return unique('product category', CODES, () => this.prisma.productCategory.update({ where: { id }, data: data as never }));
  }
  async removeCategory(id: number) {
    this.assertUnused('category', await this.prisma.product.count({ where: { categoryId: id } }));
    return this.prisma.productCategory.delete({ where: { id } });
  }

  // ── Groups ─────────────────────────────────────────────────
  groups() {
    return this.prisma.productGroup.findMany({ ...withUsage, orderBy: { groupName: 'asc' } });
  }
  createGroup(data: ProductGroupDto) {
    return unique('product group', CODES, () => this.prisma.productGroup.create({ data: data as never }));
  }
  updateGroup(id: number, data: ProductGroupDto) {
    return unique('product group', CODES, () => this.prisma.productGroup.update({ where: { id }, data: data as never }));
  }
  async removeGroup(id: number) {
    this.assertUnused('group', await this.prisma.product.count({ where: { groupId: id } }));
    return this.prisma.productGroup.delete({ where: { id } });
  }

  // ── Families ───────────────────────────────────────────────
  families() {
    return this.prisma.productFamily.findMany({ ...withUsage, orderBy: { familyName: 'asc' } });
  }
  createFamily(data: ProductFamilyDto) {
    return unique('product family', CODES, () => this.prisma.productFamily.create({ data: data as never }));
  }
  updateFamily(id: number, data: ProductFamilyDto) {
    return unique('product family', CODES, () => this.prisma.productFamily.update({ where: { id }, data: data as never }));
  }
  async removeFamily(id: number) {
    this.assertUnused('family', await this.prisma.product.count({ where: { familyId: id } }));
    return this.prisma.productFamily.delete({ where: { id } });
  }

  // ── Attributes ─────────────────────────────────────────────
  // Counted through the variant values rather than products: an attribute is
  // in use the moment one variant has a value for it.
  attributes() {
    return this.prisma.productAttribute.findMany({
      include: { uom: { select: { id: true, symbol: true, name: true } }, _count: { select: { values: true } } },
      orderBy: { attributeName: 'asc' },
    });
  }
  createAttribute(data: ProductAttributeDto) {
    return unique('product attribute', CODES, () => this.prisma.productAttribute.create({ data: data as never }));
  }
  updateAttribute(id: number, data: ProductAttributeDto) {
    return unique('product attribute', CODES, () => this.prisma.productAttribute.update({ where: { id }, data: data as never }));
  }
  async removeAttribute(id: number) {
    const inUse = await this.prisma.productVariantAttribute.count({ where: { attributeId: id } });
    if (inUse > 0) {
      throw new BadRequestException(
        `This attribute has a value on ${inUse} variant${inUse === 1 ? '' : 's'}. Remove those values before deleting it.`,
      );
    }
    return this.prisma.productAttribute.delete({ where: { id } });
  }

  // A classification still referenced by products must not vanish from under
  // them — the FK is ON DELETE SET NULL, so they would silently lose it.
  private assertUnused(kind: string, inUse: number) {
    if (inUse > 0) {
      throw new BadRequestException(
        `This ${kind} is used by ${inUse} product${inUse === 1 ? '' : 's'}. Reassign them before deleting it.`,
      );
    }
  }
}
