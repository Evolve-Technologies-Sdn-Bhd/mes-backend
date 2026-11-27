// Shared vocabulary for the engineering Bill of Material.
//
// The feature matrix is the important part: a BOM's type decides which rules
// apply to it. A disassembly BOM has a recovery configuration and no scrap; a
// manufacturing BOM has scrap and no recovery. Keeping that in one table means
// the server refuses what the form hides, rather than the two drifting apart.

export const BOM_TYPES = [
  'Manufacturing',
  'Assembly',
  'Disassembly',
  'Repair',
  'Rework',
  'Packaging',
] as const;

export const LIFECYCLE_STATUSES = ['Draft', 'Active', 'Obsolete'] as const;
export const REVISION_STATUSES = ['Draft', 'Under Review', 'Approved', 'Released', 'Obsolete'] as const;
export const APPROVAL_STATUSES = ['Pending', 'Approved', 'Rejected'] as const;

// What the component actually is. Which reference the row carries follows from
// this: a MATERIAL names a material, everything else names a product.
export const COMPONENT_TYPES = [
  'MATERIAL',
  'PRODUCT',
  'PACKAGING',
  'BY_PRODUCT',
  'CO_PRODUCT',
] as const;

// How the material reaches the operation that consumes it.
export const ISSUE_METHODS = ['Backflush', 'Manual Issue', 'Pick & Issue', 'Auto Issue'] as const;

export const SCRAP_METHODS = ['PERCENTAGE', 'FIXED_QUANTITY'] as const;

export const OUTPUT_CLASSIFICATIONS = [
  'REUSABLE_COMPONENT',
  'REPAIRABLE_COMPONENT',
  'RECYCLABLE_MATERIAL',
  'SCRAP',
  'WASTE',
] as const;

export const DISPOSITION_RULES = [
  'RETURN_TO_INVENTORY',
  'SCRAP',
  'REWORK',
  'RETURN_TO_PRODUCTION',
  'HOLD_FOR_INSPECTION',
  'RETURN_TO_SUPPLIER',
  'DISPOSE',
] as const;

type Applicability = 'yes' | 'optional' | 'no';

// Rows are the features; columns are the BOM types. 'no' means the server
// refuses it outright, 'optional' means allowed but not expected.
const F = (
  manufacturing: Applicability,
  assembly: Applicability,
  disassembly: Applicability,
  repair: Applicability,
  rework: Applicability,
  packaging: Applicability,
) => ({ Manufacturing: manufacturing, Assembly: assembly, Disassembly: disassembly, Repair: repair, Rework: rework, Packaging: packaging });

export const FEATURE_MATRIX = {
  //                        mfg      asm      dis        rep        rew        pkg
  subComponents:   F('yes', 'yes', 'no', 'yes', 'yes', 'optional'),
  scrap:           F('yes', 'yes', 'no', 'yes', 'yes', 'optional'),
  substitute:      F('yes', 'yes', 'optional', 'yes', 'yes', 'optional'),
  effectivity:     F('yes', 'yes', 'yes', 'yes', 'yes', 'optional'),
  alternative:     F('yes', 'yes', 'optional', 'yes', 'yes', 'optional'),
  recovery:        F('no', 'no', 'yes', 'optional', 'optional', 'no'),
} as const;

export type Feature = keyof typeof FEATURE_MATRIX;

export const applies = (feature: Feature, bomType: string): Applicability =>
  (FEATURE_MATRIX[feature] as Record<string, Applicability>)[bomType] ?? 'yes';

export const allowed = (feature: Feature, bomType: string) => applies(feature, bomType) !== 'no';

// A component of type PRODUCT is a sub-assembly only when that product has a
// BOM of its own; otherwise it is a bought or made part with no structure
// below it. These are the colours in the hierarchy legend.
export type NodeKind = 'Finished Good' | 'Subassembly' | 'Component' | 'Raw Material' | 'Purchased';

export function nodeKind(componentType: string, hasChildBom: boolean): NodeKind {
  if (componentType === 'MATERIAL') return 'Raw Material';
  if (componentType === 'PACKAGING') return 'Purchased';
  return hasChildBom ? 'Subassembly' : 'Component';
}
