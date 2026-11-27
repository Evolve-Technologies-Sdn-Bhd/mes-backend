import { buildImportTemplate, TemplateSpec } from '../common/import-template';
import { IMPORT_COLUMNS, IMPORT_STEPS, IMPORT_TIPS } from './asset-import.service';

// The equipment import template. The workbook itself is built by the shared
// template builder; all this supplies is what goes in it.
export const ASSET_TEMPLATE: TemplateSpec = {
  title: 'How to import equipment',
  sheetName: 'Equipment',
  columns: IMPORT_COLUMNS,
  steps: IMPORT_STEPS,
  tips: IMPORT_TIPS,
};

export const buildAssetTemplate = () => buildImportTemplate(ASSET_TEMPLATE);
